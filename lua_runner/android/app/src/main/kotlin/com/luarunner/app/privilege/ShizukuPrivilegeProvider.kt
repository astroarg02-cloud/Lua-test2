package com.luarunner.app.privilege

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.luarunner.app.BuildConfig
import com.luarunner.app.ILuaOutputCallback
import com.luarunner.app.ILuaUserService
import com.luarunner.app.MainActivity
import com.luarunner.app.R
import com.luarunner.app.logging.NativeEventBus
import com.luarunner.app.service.LuaUserService
import rikka.shizuku.Shizuku
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class ShizukuPrivilegeProvider(
    private val context: Context
) : PrivilegeProvider {

    companion object {
        const val SHIZUKU_PACKAGE = "moe.shizuku.privileged.api"
        const val REQUEST_CODE_SHIZUKU = 10042
        private const val SHIZUKU_CHANNEL_ID = "shizuku_status_channel"
        private const val SHIZUKU_NOTIFICATION_ID = 4402
    }

    override val type: ActivePrivilege = ActivePrivilege.SHIZUKU

    private val mainHandler = Handler(Looper.getMainLooper())

    @Volatile
    private var userService: ILuaUserService? = null
    @Volatile
    private var isBound = false
    @Volatile
    private var binderAlive = false
    @Volatile
    private var bindLatch: CountDownLatch? = null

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
            bindLatch?.countDown()
            NativeEventBus.emitLog("info", "Shizuku", "UserService conectado correctamente")
            onStateChanged?.invoke()
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            userService = null
            isBound = false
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
                showShizukuNotification(
                    title = "Shizuku conectado",
                    text = "Lua6 tiene permiso autorizado en Shizuku"
                )
            } else {
                showShizukuNotification(
                    title = "Shizuku sin permiso",
                    text = "Autoriza a Lua6 dentro de Shizuku para continuar"
                )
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
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.packageManager.getPackageInfo(
                    SHIZUKU_PACKAGE,
                    PackageManager.PackageInfoFlags.of(0)
                )
            } else {
                @Suppress("DEPRECATION")
                context.packageManager.getPackageInfo(SHIZUKU_PACKAGE, 0)
            }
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
            if (Shizuku.isPreV11()) false
            else Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED
        } catch (_: Throwable) {
            false
        }
    }

    fun requestPermission(callback: (Boolean) -> Unit) {
        if (!isShizukuRunning()) {
            showShizukuNotification(
                title = "Shizuku detenido",
                text = "Abre Shizuku e inicia el servicio para autorizar Lua6"
            )
            openShizukuManagerIfInstalled()
            callback(false)
            return
        }

        if (hasPermission()) {
            bindUserServiceIfNeeded()
            showShizukuNotification(
                title = "Shizuku conectado",
                text = "Servicio Shizuku activo y autorizado para Lua6"
            )
            callback(true)
            return
        }

        val rationale = try {
            Shizuku.shouldShowRequestPermissionRationale()
        } catch (_: Throwable) {
            false
        }

        if (rationale) {
            showShizukuNotification(
                title = "Permiso de Shizuku requerido",
                text = "Activa Lua6 en 'Aplicaciones autorizadas' dentro de Shizuku"
            )
            openShizukuManagerIfInstalled()
            callback(false)
            return
        }

        onPermissionCallback = callback
        mainHandler.post {
            try {
                Shizuku.requestPermission(REQUEST_CODE_SHIZUKU)
            } catch (e: Throwable) {
                NativeEventBus.emitLog("error", "Shizuku", "Error solicitando permiso: ${e.message}")
                onPermissionCallback?.invoke(false)
                onPermissionCallback = null
            }
        }
    }

    fun resolvePendingPermissionIfNeeded() {
        val cb = onPermissionCallback ?: return
        if (hasPermission()) {
            bindUserServiceIfNeeded()
            showShizukuNotification(
                title = "Shizuku conectado",
                text = "Lua6 tiene permiso autorizado en Shizuku"
            )
            onPermissionCallback = null
            cb(true)
        }
    }

    private fun openShizukuManagerIfInstalled() {
        try {
            val launchIntent = context.packageManager.getLaunchIntentForPackage(SHIZUKU_PACKAGE)
            if (launchIntent != null) {
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(launchIntent)
            }
        } catch (_: Throwable) {
        }
    }

    fun showShizukuNotification(title: String, text: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val notifGranted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!notifGranted) return
        }

        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                SHIZUKU_CHANNEL_ID,
                "Estado de Shizuku",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Notificaciones de conexión y autorización de Shizuku"
            }
            nm.createNotificationChannel(channel)
        }

        val openIntent = PendingIntent.getActivity(
            context,
            10,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val notification = NotificationCompat.Builder(context, SHIZUKU_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_lua)
            .setContentTitle(title)
            .setContentText(text)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(openIntent)
            .build()

        nm.notify(SHIZUKU_NOTIFICATION_ID, notification)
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
                NativeEventBus.emitLog("warn", "Shizuku", "Fallo en UserService: ${e.message}")
                userService = null
                isBound = false
                CommandResult(-1, "", "UserService interrumpido: ${e.message}")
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
        userService?.let { return it }
        if (!isAvailable()) return null
        val latch = CountDownLatch(1)
        bindLatch = latch
        try {
            Shizuku.bindUserService(userServiceArgs, serviceConnection)
            latch.await(3500, TimeUnit.MILLISECONDS)
        } catch (_: Throwable) {
        } finally {
            bindLatch = null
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
