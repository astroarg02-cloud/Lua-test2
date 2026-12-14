package com.luarunner.app.privilege

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.luarunner.app.BuildConfig
import com.luarunner.app.ILuaOutputCallback
import com.luarunner.app.ILuaUserService
import com.luarunner.app.logging.NativeEventBus
import com.luarunner.app.service.LuaUserService
import rikka.shizuku.Shizuku
import rikka.shizuku.ShizukuProvider
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

data class ShizukuRequestResult(
    val granted: Boolean,
    val needsManualGrant: Boolean = false,
    val shizukuNotRunning: Boolean = false,
    val shizukuInstalled: Boolean = true,
    val message: String = ""
)

class ShizukuPrivilegeProvider(
    private val context: Context
) : PrivilegeProvider {

    companion object {
        val SHIZUKU_PACKAGES = listOf(
            "moe.shizuku.privileged.api",
            "moe.shizuku.manager"
        )
        const val REQUEST_CODE_SHIZUKU = 10042
    }

    override val type: ActivePrivilege = ActivePrivilege.SHIZUKU

    @Volatile
    private var userService: ILuaUserService? = null
    @Volatile
    private var isBound = false
    @Volatile
    private var binderAlive = false
    @Volatile
    private var bindInProgress = false
    @Volatile
    private var bindLatch: CountDownLatch? = null
    private val bindLock = Any()

    @Volatile
    private var onStateChanged: (() -> Unit)? = null
    @Volatile
    private var onPermissionCallback: ((ShizukuRequestResult) -> Unit)? = null

    private val userServiceArgs by lazy {
        Shizuku.UserServiceArgs(ComponentName(context.packageName, LuaUserService::class.java.name))
            .daemon(false)
            .processNameSuffix("lua_user_service")
            .debuggable(BuildConfig.DEBUG)
            .version(BuildConfig.VERSION_CODE)
    }

    private val serviceConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            synchronized(bindLock) {
                userService = ILuaUserService.Stub.asInterface(service)
                isBound = userService != null
                bindInProgress = false
                bindLatch?.countDown()
                bindLatch = null
            }
            NativeEventBus.emitLog("info", "Shizuku", "UserService conectado correctamente")
            onStateChanged?.invoke()
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            synchronized(bindLock) {
                userService = null
                isBound = false
                bindInProgress = false
                bindLatch?.countDown()
                bindLatch = null
            }
            NativeEventBus.emitLog("warn", "Shizuku", "UserService desconectado")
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
        synchronized(bindLock) {
            binderAlive = false
            userService = null
            isBound = false
            bindInProgress = false
            bindLatch?.countDown()
            bindLatch = null
        }
        NativeEventBus.emitLog("warn", "Shizuku", "Binder de Shizuku cerrado")
        onStateChanged?.invoke()
    }

    private val permissionListener = Shizuku.OnRequestPermissionResultListener { requestCode, grantResult ->
        if (requestCode == REQUEST_CODE_SHIZUKU) {
            val granted = grantResult == PackageManager.PERMISSION_GRANTED
            handlePermissionDecision(granted)
        }
    }

    fun handlePreV11PermissionResult(requestCode: Int, grantResults: IntArray) {
        if (requestCode == REQUEST_CODE_SHIZUKU) {
            val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            handlePermissionDecision(granted)
        }
    }

    private fun handlePermissionDecision(granted: Boolean) {
        val cb = onPermissionCallback
        onPermissionCallback = null
        val installed = isShizukuAppInstalled()
        if (granted) {
            bindUserServiceIfNeeded()
            cb?.invoke(
                ShizukuRequestResult(
                    granted = true,
                    shizukuInstalled = installed,
                    message = "Shizuku autorizado correctamente."
                )
            )
        } else {
            val rationale = try {
                !Shizuku.isPreV11() && Shizuku.shouldShowRequestPermissionRationale()
            } catch (_: Throwable) {
                false
            }
            cb?.invoke(
                ShizukuRequestResult(
                    granted = false,
                    needsManualGrant = rationale,
                    shizukuInstalled = installed,
                    message = if (rationale) {
                        "Android/Shizuku bloqueó la solicitud automática. Abre la app Shizuku -> Aplicaciones autorizadas y activa Lua6."
                    } else {
                        "Permiso de Shizuku denegado. Puedes activarlo manualmente en Shizuku -> Aplicaciones autorizadas."
                    }
                )
            )
        }
        onStateChanged?.invoke()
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

    fun findInstalledShizukuPackage(): String? {
        val pm = context.packageManager
        for (pkg in SHIZUKU_PACKAGES) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
                } else {
                    @Suppress("DEPRECATION")
                    pm.getPackageInfo(pkg, 0)
                }
                return pkg
            } catch (_: PackageManager.NameNotFoundException) {
            }
        }
        return null
    }

    fun isShizukuAppInstalled(): Boolean {
        return findInstalledShizukuPackage() != null || isShizukuRunning()
    }

    fun isShizukuRunning(): Boolean {
        return try {
            val alive = Shizuku.pingBinder()
            binderAlive = alive
            alive
        } catch (_: Throwable) {
            binderAlive = false
            false
        }
    }

    fun hasPermission(): Boolean {
        if (!isShizukuRunning()) return false
        return try {
            if (Shizuku.isPreV11()) {
                ContextCompat.checkSelfPermission(
                    context,
                    ShizukuProvider.PERMISSION
                ) == PackageManager.PERMISSION_GRANTED
            } else {
                Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED
            }
        } catch (_: Throwable) {
            false
        }
    }

    fun requestPermission(activity: Activity?, callback: (ShizukuRequestResult) -> Unit) {
        val installedPkg = findInstalledShizukuPackage()
        val running = isShizukuRunning()
        val installed = installedPkg != null || running

        // Comprobar primero si el binder de Shizuku/Sui está vivo (Sui puede no tener paquete instalado)
        if (!running) {
            callback(
                ShizukuRequestResult(
                    granted = false,
                    shizukuNotRunning = true,
                    shizukuInstalled = installed,
                    message = if (installed) {
                        "Shizuku está instalado pero detenido. Abre Shizuku e inicia el servicio antes de autorizar."
                    } else {
                        "Shizuku no está instalado en el dispositivo. Instálalo e inicia el servicio."
                    }
                )
            )
            return
        }

        if (hasPermission()) {
            bindUserServiceIfNeeded()
            onStateChanged?.invoke()
            callback(
                ShizukuRequestResult(
                    granted = true,
                    shizukuInstalled = true,
                    message = "Shizuku ya está autorizado."
                )
            )
            return
        }

        val rationale = try {
            !Shizuku.isPreV11() && Shizuku.shouldShowRequestPermissionRationale()
        } catch (_: Throwable) {
            false
        }
        if (rationale) {
            callback(
                ShizukuRequestResult(
                    granted = false,
                    needsManualGrant = true,
                    shizukuInstalled = installed,
                    message = "El permiso fue denegado previamente. Abre Shizuku -> Aplicaciones autorizadas y activa Lua6 manualmente."
                )
            )
            return
        }

        onPermissionCallback?.invoke(
            ShizukuRequestResult(
                granted = false,
                shizukuInstalled = installed,
                message = "Solicitud de permiso reemplazada por una nueva."
            )
        )
        onPermissionCallback = callback

        try {
            if (Shizuku.isPreV11()) {
                if (activity != null) {
                    ActivityCompat.requestPermissions(
                        activity,
                        arrayOf(ShizukuProvider.PERMISSION),
                        REQUEST_CODE_SHIZUKU
                    )
                } else {
                    onPermissionCallback = null
                    callback(
                        ShizukuRequestResult(
                            granted = false,
                            needsManualGrant = true,
                            shizukuInstalled = installed,
                            message = "No se pudo mostrar el diálogo de permiso Shizuku."
                        )
                    )
                }
            } else {
                Shizuku.requestPermission(REQUEST_CODE_SHIZUKU)
            }
        } catch (e: Throwable) {
            onPermissionCallback = null
            callback(
                ShizukuRequestResult(
                    granted = false,
                    needsManualGrant = true,
                    shizukuInstalled = installed,
                    message = "Error al solicitar permiso a Shizuku (${e.message}). Actívalo en Shizuku -> Aplicaciones autorizadas."
                )
            )
        }
    }

    fun openShizukuApp(): Boolean {
        val pm = context.packageManager
        val pkg = findInstalledShizukuPackage() ?: return false
        val flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED

        try {
            val launchIntent = pm.getLaunchIntentForPackage(pkg)
            if (launchIntent != null) {
                launchIntent.addFlags(flags)
                context.startActivity(launchIntent)
                return true
            }
        } catch (_: Throwable) {
        }

        try {
            val queryIntent = Intent(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .setPackage(pkg)
            val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.queryIntentActivities(queryIntent, PackageManager.ResolveInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.queryIntentActivities(queryIntent, 0)
            }.firstOrNull()
            if (resolved != null) {
                val explicit = Intent(Intent.ACTION_MAIN)
                    .addCategory(Intent.CATEGORY_LAUNCHER)
                    .setClassName(resolved.activityInfo.packageName, resolved.activityInfo.name)
                    .addFlags(flags)
                context.startActivity(explicit)
                return true
            }
        } catch (_: Throwable) {
        }

        return try {
            val detailsIntent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.fromParts("package", pkg, null)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(detailsIntent)
            true
        } catch (_: Throwable) {
            false
        }
    }

    private fun activeUserServiceOrNull(): ILuaUserService? {
        val svc = userService ?: return null
        return try {
            if (svc.asBinder().isBinderAlive && svc.asBinder().pingBinder()) {
                svc
            } else {
                synchronized(bindLock) {
                    if (userService === svc) {
                        userService = null
                        isBound = false
                    }
                }
                null
            }
        } catch (_: Throwable) {
            synchronized(bindLock) {
                if (userService === svc) {
                    userService = null
                    isBound = false
                }
            }
            null
        }
    }

    fun bindUserServiceIfNeeded() {
        if (activeUserServiceOrNull() != null) return
        if (!isShizukuRunning() || !hasPermission()) return
        synchronized(bindLock) {
            if (activeUserServiceOrNull() != null || bindInProgress) return
            val latch = CountDownLatch(1)
            bindLatch = latch
            bindInProgress = true
            try {
                Shizuku.bindUserService(userServiceArgs, serviceConnection)
            } catch (e: Throwable) {
                bindInProgress = false
                if (bindLatch === latch) {
                    bindLatch = null
                }
                latch.countDown()
                NativeEventBus.emitLog("error", "Shizuku", "Error al enlazar UserService: ${e.message}")
            }
        }
    }

    override fun isAvailable(): Boolean {
        return isShizukuRunning() && hasPermission()
    }

    override fun execute(command: String): CommandResult {
        if (!isAvailable()) {
            return CommandResult(-1, "", "Shizuku no está activo o sin permiso")
        }

        var service = ensureUserServiceBlocking()
        if (service != null) {
            try {
                val out = service.executeCommandWithOutput(command) ?: ""
                return CommandResult(0, out, "")
            } catch (e: Exception) {
                NativeEventBus.emitLog("warn", "Shizuku", "Reintentando UserService tras fallo: ${e.message}")
                synchronized(bindLock) {
                    userService = null
                    isBound = false
                    bindInProgress = false
                }
                service = ensureUserServiceBlocking()
                if (service != null) {
                    try {
                        val out = service.executeCommandWithOutput(command) ?: ""
                        return CommandResult(0, out, "")
                    } catch (retryErr: Exception) {
                        return CommandResult(-1, "", "UserService interrumpido: ${retryErr.message}")
                    }
                }
                return CommandResult(-1, "", "UserService interrumpido: ${e.message}")
            }
        }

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

    fun stageExecutable(sourcePath: String, targetPath: String): Boolean {
        val service = ensureUserServiceBlocking() ?: return false
        return try {
            service.stageExecutable(sourcePath, targetPath)
        } catch (_: Exception) {
            false
        }
    }

    fun runStreamingBlocking(
        command: String,
        onStdout: (String) -> Unit,
        onStderr: (String) -> Unit
    ): Int {
        val service = ensureUserServiceBlocking() ?: return -1
        val doneLatch = CountDownLatch(1)
        var exitCode = -1

        val callback = object : ILuaOutputCallback.Stub() {
            override fun onStdout(line: String?) {
                if (line != null) onStdout(line)
            }

            override fun onStderr(line: String?) {
                if (line != null) onStderr(line)
            }

            override fun onFinished(code: Int) {
                exitCode = code
                doneLatch.countDown()
            }
        }

        return try {
            service.startStreamingCommand(command, callback)
            doneLatch.await()
            exitCode
        } catch (e: Exception) {
            onStderr(e.message ?: "Error de comunicación con Shizuku UserService")
            -1
        }
    }

    fun stopStreamingCommand() {
        try {
            userService?.stopStreamingCommand()
        } catch (_: Exception) {
        }
    }

    override fun startInteractiveProcess(command: String): Process? = null

    private fun ensureUserServiceBlocking(): ILuaUserService? {
        activeUserServiceOrNull()?.let { return it }
        if (!isAvailable()) return null

        val latchToAwait: CountDownLatch
        val shouldBind: Boolean
        synchronized(bindLock) {
            activeUserServiceOrNull()?.let { return it }
            val existingLatch = bindLatch
            if (existingLatch != null && bindInProgress) {
                latchToAwait = existingLatch
                shouldBind = false
            } else {
                latchToAwait = CountDownLatch(1)
                bindLatch = latchToAwait
                bindInProgress = true
                shouldBind = true
            }
        }

        if (shouldBind) {
            try {
                Shizuku.bindUserService(userServiceArgs, serviceConnection)
            } catch (e: Throwable) {
                synchronized(bindLock) {
                    bindInProgress = false
                    if (bindLatch === latchToAwait) {
                        bindLatch = null
                    }
                    latchToAwait.countDown()
                }
                NativeEventBus.emitLog("error", "Shizuku", "No se pudo enlazar UserService: ${e.message}")
                return null
            }
        }

        if (Looper.myLooper() != Looper.getMainLooper()) {
            try {
                val completed = latchToAwait.await(4000, TimeUnit.MILLISECONDS)
                if (!completed) {
                    synchronized(bindLock) {
                        if (bindLatch === latchToAwait) {
                            bindLatch = null
                            bindInProgress = false
                        }
                    }
                }
            } catch (_: InterruptedException) {
            }
        }
        return activeUserServiceOrNull()
    }

    override fun release() {
        try {
            if (isBound) {
                Shizuku.unbindUserService(userServiceArgs, serviceConnection, true)
            }
        } catch (_: Throwable) {
        } finally {
            synchronized(bindLock) {
                userService = null
                isBound = false
                bindInProgress = false
                bindLatch?.countDown()
                bindLatch = null
            }
        }
    }
}
