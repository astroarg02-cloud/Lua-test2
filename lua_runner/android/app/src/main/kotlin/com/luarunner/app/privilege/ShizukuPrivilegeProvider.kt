package com.luarunner.app.privilege

import android.content.ComponentName
import android.content.Context
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.IBinder
import com.luarunner.app.BuildConfig
import com.luarunner.app.ILuaUserService
import com.luarunner.app.logging.NativeEventBus
import com.luarunner.app.service.LuaUserService
import rikka.shizuku.Shizuku
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Proveedor basado en Shizuku (dev.rikka.shizuku).
 *
 * 1. Escucha BinderReceivedListener y BinderDeadListener para manejar muerte y reconexión.
 * 2. Usa UserService vía AIDL para operaciones repetidas sin crear procesos en cada consulta.
 * 3. En Shizuku API 13+, `Shizuku.newProcess` es privado en la librería Java; se deja el TODO
 *    documentado por si se compila contra una variante que lo exponga.
 */
class ShizukuPrivilegeProvider(
    private val context: Context
) : PrivilegeProvider {

    companion object {
        const val SHIZUKU_PACKAGE = "moe.shizuku.manager"
        const val REQUEST_CODE_SHIZUKU = 10042
    }

    override val type: ActivePrivilege = ActivePrivilege.SHIZUKU

    @Volatile
    private var userService: ILuaUserService? = null
    @Volatile
    private var isBound = false
    @Volatile
    private var binderAlive = false

    private var onStateChanged: (() -> Unit)? = null
    private var onPermissionCallback: ((Boolean) -> Unit)? = null

    private val userServiceArgs by lazy {
        Shizuku.UserServiceArgs(ComponentName(context.packageName, LuaUserService::class.java.name))
            .daemon(false)
            .processNameSuffix("lua_user_service")
            .debuggable(BuildConfig.DEBUG)
            .version(BuildConfig.VERSION_CODE)
    }

    private val serviceConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            userService = ILuaUserService.Stub.asInterface(service)
            isBound = true
            NativeEventBus.emitLog("info", "Shizuku", "UserService conectado correctamente")
            onStateChanged?.invoke()
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            userService = null
            isBound = false
            NativeEventBus.emitLog("warn", "Shizuku", "UserService desconectado; intentando reconexión si el binder sigue vivo")
            onStateChanged?.invoke()
        }
    }

    private val binderReceivedListener = Shizuku.OnBinderReceivedListener {
        binderAlive = true
        NativeEventBus.emitLog("info", "Shizuku", "Binder recibido")
        if (hasPermission()) {
            bindUserServiceIfNeeded()
        }
        onStateChanged?.invoke()
    }

    private val binderDeadListener = Shizuku.OnBinderDeadListener {
        binderAlive = false
        userService = null
        isBound = false
        NativeEventBus.emitLog("warn", "Shizuku", "Binder de Shizuku cerrado")
        onStateChanged?.invoke()
    }

    private val permissionListener = Shizuku.OnRequestPermissionResultListener { requestCode, grantResult ->
        if (requestCode == REQUEST_CODE_SHIZUKU) {
            val granted = grantResult == PackageManager.PERMISSION_GRANTED
            if (granted) {
                bindUserServiceIfNeeded()
            }
            onPermissionCallback?.invoke(granted)
            onPermissionCallback = null
            onStateChanged?.invoke()
        }
    }

    fun registerListeners(onStateChanged: () -> Unit) {
        this.onStateChanged = onStateChanged
        Shizuku.addBinderReceivedListenerSticky(binderReceivedListener)
        Shizuku.addBinderDeadListener(binderDeadListener)
        Shizuku.addRequestPermissionResultListener(permissionListener)
    }

    fun unregisterListeners() {
        Shizuku.removeBinderReceivedListener(binderReceivedListener)
        Shizuku.removeBinderDeadListener(binderDeadListener)
        Shizuku.removeRequestPermissionResultListener(permissionListener)
        onStateChanged = null
    }

    fun isShizukuAppInstalled(): Boolean {
        return try {
            context.packageManager.getPackageInfo(SHIZUKU_PACKAGE, 0)
            true
        } catch (_: PackageManager.NameNotFoundException) {
            false
        }
    }

    fun isShizukuRunning(): Boolean {
        return try {
            val alive = Shizuku.pingBinder()
            binderAlive = alive
            alive
        } catch (_: Throwable) {
            false
        }
    }

    fun hasPermission(): Boolean {
        if (!isShizukuRunning()) return false
        return try {
            Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED
        } catch (_: Throwable) {
            false
        }
    }

    fun requestPermission(callback: (Boolean) -> Unit) {
        if (!isShizukuRunning()) {
            callback(false)
            return
        }
        if (hasPermission()) {
            bindUserServiceIfNeeded()
            callback(true)
            return
        }
        onPermissionCallback = callback
        Shizuku.requestPermission(REQUEST_CODE_SHIZUKU)
    }

    fun bindUserServiceIfNeeded() {
        if (isBound && userService != null) return
        if (!isShizukuRunning() || !hasPermission()) return
        try {
            Shizuku.bindUserService(userServiceArgs, serviceConnection)
        } catch (e: Throwable) {
            NativeEventBus.emitLog("error", "Shizuku", "Error al enlazar UserService: ${e.message}")
        }
    }

    override fun isAvailable(): Boolean {
        return isShizukuRunning() && hasPermission()
    }

    override fun execute(command: String): CommandResult {
        if (!isAvailable()) {
            return CommandResult(-1, "", "Shizuku no está activo o sin permiso")
        }

        val service = ensureUserServiceBlocking()
        if (service != null) {
            return try {
                val out = service.executeCommandWithOutput(command) ?: ""
                CommandResult(0, out, "")
            } catch (e: Exception) {
                NativeEventBus.emitLog("warn", "Shizuku", "Fallo en UserService, reintentando enlace: ${e.message}")
                userService = null
                isBound = false
                CommandResult(-1, "", "UserService interrumpido: ${e.message}")
            }
        }

        // TODO: Verificar visibilidad de `Shizuku.newProcess(String[], String[], String)` según versión del SDK.
        return CommandResult(-1, "", "UserService de Shizuku aún no enlazado")
    }

    fun writeStagingScript(targetPath: String, content: String): Boolean {
        val service = ensureUserServiceBlocking() ?: return false
        return try {
            service.writeStagingScript(targetPath, content)
        } catch (e: Exception) {
            NativeEventBus.emitLog("error", "Shizuku", "Error escribiendo script staging: ${e.message}")
            false
        }
    }

    override fun startInteractiveProcess(command: String): Process? {
        // TODO: `Shizuku.newProcess` es privado en dev.rikka.shizuku:api 13.1.5.
        // Para streaming en tiempo real bajo Shizuku, usar socket Unix / FIFO entre LuaUserService y la app.
        return null
    }

    private fun ensureUserServiceBlocking(): ILuaUserService? {
        userService?.let { return it }
        if (!isAvailable()) return null
        val latch = CountDownLatch(1)
        val tempConn = object : ServiceConnection {
            override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
                userService = ILuaUserService.Stub.asInterface(service)
                isBound = true
                latch.countDown()
            }

            override fun onServiceDisconnected(name: ComponentName?) {
                userService = null
                isBound = false
            }
        }
        try {
            Shizuku.bindUserService(userServiceArgs, tempConn)
            latch.await(2500, TimeUnit.MILLISECONDS)
        } catch (_: Throwable) {
        }
        return userService
    }

    override fun release() {
        try {
            if (isBound) {
                Shizuku.unbindUserService(userServiceArgs, serviceConnection, true)
            }
        } catch (_: Throwable) {
        } finally {
            userService = null
            isBound = false
        }
    }
}
