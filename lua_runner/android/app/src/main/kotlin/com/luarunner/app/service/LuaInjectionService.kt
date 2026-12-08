package com.luarunner.app.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.Process as AndroidProcess
import androidx.core.app.NotificationCompat
import com.luarunner.app.MainActivity
import com.luarunner.app.R
import com.luarunner.app.logging.NativeEventBus
import com.luarunner.app.privilege.ActivePrivilege
import com.luarunner.app.privilege.PrivilegeManager
import com.luarunner.app.privilege.PrivilegeMode
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

class LuaInjectionService : Service() {

    companion object {
        const val ACTION_START = "com.luarunner.app.ACTION_START_INJECTION"
        const val ACTION_STOP = "com.luarunner.app.ACTION_STOP_INJECTION"

        const val EXTRA_SCRIPT_PATH = "scriptPath"
        const val EXTRA_SCRIPT_NAME = "scriptName"
        const val EXTRA_TARGET_PACKAGE = "targetPackage"
        const val EXTRA_PRIVILEGE_MODE = "privilegeMode"
        const val EXTRA_KEEP_ALIVE = "keepAlive"
        const val EXTRA_MAX_RETRIES = "maxRetries"

        private const val CHANNEL_ID = "lua_injection_channel"
        private const val NOTIFICATION_ID = 4401

        @Volatile
        var isRunning: Boolean = false
            private set

        @Volatile
        var currentScriptName: String? = null
            private set

        @Volatile
        var currentTargetPackage: String? = null
            private set
    }

    private lateinit var privilegeManager: PrivilegeManager
    private val userStopRequested = AtomicBoolean(false)

    @Volatile
    private var activeProcess: Process? = null
    private var workerThread: Thread? = null

    override fun onCreate() {
        super.onCreate()
        privilegeManager = PrivilegeManager(applicationContext)
        createNotificationChannel()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopInjection("Detenido manualmente desde notificación o interfaz")
                return START_NOT_STICKY
            }
            ACTION_START -> {
                val scriptPath = intent.getStringExtra(EXTRA_SCRIPT_PATH)
                val scriptName = intent.getStringExtra(EXTRA_SCRIPT_NAME) ?: "script.lua"
                val targetPackage = intent.getStringExtra(EXTRA_TARGET_PACKAGE) ?: "com.dts.freefireth"
                val mode = PrivilegeMode.fromWire(intent.getStringExtra(EXTRA_PRIVILEGE_MODE))
                val keepAlive = intent.getBooleanExtra(EXTRA_KEEP_ALIVE, true)
                val maxRetries = intent.getIntExtra(EXTRA_MAX_RETRIES, 2).coerceIn(0, 5)

                if (scriptPath.isNullOrBlank()) {
                    NativeEventBus.emitLog("error", "Service", "Ruta de script vacía")
                    stopSelf()
                    return START_NOT_STICKY
                }

                privilegeManager.preferredMode = mode
                startForegroundWithNotification(scriptName, targetPackage)
                launchWorker(scriptPath, scriptName, targetPackage, keepAlive, maxRetries)
            }
        }
        return START_REDELIVER_INTENT
    }

    private fun startForegroundWithNotification(scriptName: String, targetPackage: String) {
        val notification = buildNotification(
            title = "Script activo: $scriptName",
            text = "Objetivo: $targetPackage"
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun launchWorker(
        sourceScriptPath: String,
        scriptName: String,
        targetPackage: String,
        keepAlive: Boolean,
        maxRetries: Int
    ) {
        killChildProcess()
        userStopRequested.set(false)
        isRunning = true
        currentScriptName = scriptName
        currentTargetPackage = targetPackage
        NativeEventBus.emitState(true, scriptName, targetPackage)

        workerThread = thread(start = true, name = "LuaWatchdogWorker") {
            AndroidProcess.setThreadPriority(AndroidProcess.THREAD_PRIORITY_BACKGROUND)
            var attempt = 0
            val effectiveMaxRetries = if (keepAlive) maxRetries else 0

            try {
                while (!userStopRequested.get()) {
                    val privilegeCheck = privilegeManager.evaluate()
                    if (privilegeCheck.active == ActivePrivilege.NONE) {
                        NativeEventBus.emitConsole("stderr", privilegeCheck.message)
                        stopInjection("Privilegios perdidos o no disponibles")
                        return@thread
                    }

                    val preparedPath = prepareWorkingScript(sourceScriptPath, privilegeCheck.active)
                    if (preparedPath == null) {
                        stopInjection("No se pudo preparar o leer el script en el directorio de trabajo")
                        return@thread
                    }

                    val luaBinary = resolveLuaInterpreter(privilegeCheck.active)
                    if (luaBinary == null) {
                        NativeEventBus.emitConsole(
                            "stderr",
                            "No se encontró el intérprete 'lua' ejecutable en el dispositivo."
                        )
                        stopInjection("Intérprete Lua no disponible")
                        return@thread
                    }

                    NativeEventBus.emitLog(
                        "info",
                        "Watchdog",
                        "Iniciando proceso (intento ${attempt + 1}/${effectiveMaxRetries + 1})"
                    )

                    val exitCode = executeLuaProcess(
                        privilege = privilegeCheck.active,
                        luaBinary = luaBinary,
                        scriptPath = preparedPath,
                        targetPackage = targetPackage
                    )

                    if (userStopRequested.get()) {
                        break
                    }

                    NativeEventBus.emitConsole("stderr", "El proceso finalizó con código $exitCode")

                    if (attempt >= effectiveMaxRetries) {
                        stopInjection("Proceso finalizado (código salida $exitCode)")
                        break
                    }

                    attempt++
                    val backoffMs = (1000L * (1 shl (attempt - 1))).coerceAtMost(16000L)
                    NativeEventBus.emitLog(
                        "warn",
                        "Watchdog",
                        "Reintentando en ${backoffMs} ms..."
                    )
                    Thread.sleep(backoffMs)
                }
            } catch (_: InterruptedException) {
                NativeEventBus.emitLog("info", "Watchdog", "Hilo detenido por interrupción")
            } catch (e: Exception) {
                NativeEventBus.emitConsole("stderr", "Error en servicio de ejecución: ${e.message}")
                stopInjection("Error inesperado en el trabajador")
            }
        }
    }

    private fun prepareWorkingScript(sourcePath: String, privilege: ActivePrivilege): String? {
        val sourceFile = File(sourcePath)
        if (!sourceFile.exists() || !sourceFile.canRead()) {
            NativeEventBus.emitLog("error", "Storage", "Archivo origen ilegible: $sourcePath")
            return null
        }

        val workDir = File(filesDir, "workdir").apply { mkdirs() }
        val workFile = File(workDir, "active_script.lua")
        sourceFile.copyTo(workFile, overwrite = true)
        workFile.setReadable(true, false)

        if (!workFile.canRead()) {
            NativeEventBus.emitLog("error", "Storage", "Sin permisos de lectura en ${workFile.absolutePath}")
            return null
        }

        if (privilege == ActivePrivilege.SHIZUKU) {
            val shizukuPath = "/data/local/tmp/lua_runner_active.lua"
            val ok = privilegeManager.shizukuProvider.writeStagingScript(
                shizukuPath,
                workFile.readText()
            )
            if (ok) return shizukuPath
            NativeEventBus.emitLog("warn", "Shizuku", "Fallo staging en /data/local/tmp; usando ruta local")
        }

        return workFile.absolutePath
    }

    private fun resolveLuaInterpreter(privilege: ActivePrivilege): String? {
        val jniLua = File(applicationInfo.nativeLibraryDir, "liblua.so")
        if (jniLua.exists()) {
            if (privilege == ActivePrivilege.SHIZUKU) {
                // Comprueba si Shizuku (shell) puede ejecutar directamente desde nativeLibraryDir;
                // si SELinux lo impide, copia el binario a /data/local/tmp/lua_runner_bin.
                val test = privilegeManager.shizukuProvider.execute("'${jniLua.absolutePath}' -v")
                if (test.stdout.contains("Lua")) {
                    return jniLua.absolutePath
                }
                val tmpBin = "/data/local/tmp/lua_runner_bin"
                if (privilegeManager.shizukuProvider.stageExecutable(jniLua.absolutePath, tmpBin)) {
                    return tmpBin
                }
            }
            if (jniLua.canExecute()) {
                return jniLua.absolutePath
            }
        }

        val localLua = File(filesDir, "bin/lua")
        if (localLua.exists()) {
            localLua.setExecutable(true, true)
            if (localLua.canExecute()) return localLua.absolutePath
        }

        val checkSystem = privilegeManager.activeProviderOrNull()?.execute("which lua")
        val sysPath = checkSystem?.stdout?.trim()?.lineSequence()?.firstOrNull()
        if (!sysPath.isNullOrBlank()) return sysPath

        return null
    }

    private fun executeLuaProcess(
        privilege: ActivePrivilege,
        luaBinary: String,
        scriptPath: String,
        targetPackage: String
    ): Int {
        val scriptsDir = File(filesDir, "scripts").absolutePath
        val luaPathEnv = "$scriptsDir/?.lua;;"
        val luaExec = "'$luaBinary' -e \"io.stdout:setvbuf('line');io.stderr:setvbuf('line')\" '$scriptPath'"
        val command =
            "export LUA_PATH='$luaPathEnv' TARGET_PKG='$targetPackage'; " +
                "if command -v nice >/dev/null 2>&1; then exec nice -n 15 $luaExec; else exec $luaExec; fi"

        if (privilege == ActivePrivilege.ROOT) {
            val process = privilegeManager.rootProvider.startInteractiveProcess(command) ?: return -1
            activeProcess = process

            val outThread = thread(start = true) {
                process.inputStream.bufferedReader().useLines { lines ->
                    lines.forEach { NativeEventBus.emitConsole("stdout", it) }
                }
            }
            val errThread = thread(start = true) {
                process.errorStream.bufferedReader().useLines { lines ->
                    lines.forEach { NativeEventBus.emitConsole("stderr", it) }
                }
            }

            val exitCode = process.waitFor()
            outThread.join(500)
            errThread.join(500)
            activeProcess = null
            return exitCode
        }

        return privilegeManager.shizukuProvider.runStreamingBlocking(
            command = command,
            onStdout = { line -> NativeEventBus.emitConsole("stdout", line) },
            onStderr = { line -> NativeEventBus.emitConsole("stderr", line) }
        )
    }

    private fun stopInjection(reason: String) {
        userStopRequested.set(true)
        killChildProcess()
        isRunning = false
        val stoppedScript = currentScriptName
        val stoppedTarget = currentTargetPackage
        currentScriptName = null
        currentTargetPackage = null

        NativeEventBus.emitLog("info", "Service", "Ejecución detenida: $reason")
        NativeEventBus.emitState(false, stoppedScript, stoppedTarget, reason)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stopSelf()
    }

    private fun killChildProcess() {
        privilegeManager.shizukuProvider.stopStreamingCommand()
        val proc = activeProcess ?: return
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                proc.destroyForcibly()
            } else {
                proc.destroy()
            }
        } catch (_: Exception) {
        } finally {
            activeProcess = null
        }
    }

    override fun onDestroy() {
        userStopRequested.set(true)
        killChildProcess()
        workerThread?.interrupt()
        isRunning = false
        super.onDestroy()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Ejecución en segundo plano",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Mantiene activo el script Lua mientras el juego está abierto"
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(title: String, text: String): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, LuaInjectionService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_stat_lua)
            .setOngoing(true)
            .setContentIntent(openIntent)
            .addAction(0, "Detener", stopIntent)
            .build()
    }
}
