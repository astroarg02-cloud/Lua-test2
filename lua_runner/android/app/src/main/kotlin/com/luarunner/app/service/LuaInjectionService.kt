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
import com.luarunner.app.lua.LuaBridge
import com.luarunner.app.privilege.ActivePrivilege
import com.luarunner.app.privilege.PrivilegeManager
import com.luarunner.app.privilege.PrivilegeMode
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

/**
 * Servicio en primer plano (specialUse) que ejecuta el motor Lua 5.4 embebido (liblua_engine.so)
 * sobre un hilo dedicado de prioridad baja, manteniendo vivo el script en segundo plano.
 */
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
    private val runGeneration = java.util.concurrent.atomic.AtomicLong(0L)
    @Volatile
    private var currentStartId: Int = -1
    private var workerThread: Thread? = null

    override fun onCreate() {
        super.onCreate()
        LuaBridge.nativeInit(applicationContext.assets, filesDir.absolutePath)
        privilegeManager = PrivilegeManager(applicationContext)
        createNotificationChannel()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        currentStartId = startId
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
                    stopSelfResult(startId)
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
        val gen = runGeneration.incrementAndGet()
        cancelAndJoinWorker()
        userStopRequested.set(false)
        isRunning = true
        currentScriptName = scriptName
        currentTargetPackage = targetPackage
        NativeEventBus.emitState(true, scriptName, targetPackage)

        workerThread = thread(start = true, name = "LuaWatchdogWorker-$gen") {
            AndroidProcess.setThreadPriority(AndroidProcess.THREAD_PRIORITY_BACKGROUND)
            var attempt = 0
            val effectiveMaxRetries = if (keepAlive) maxRetries else 0

            try {
                while (!userStopRequested.get() && runGeneration.get() == gen) {
                    val privilegeCheck = privilegeManager.evaluate()
                    if (runGeneration.get() != gen || userStopRequested.get()) {
                        return@thread
                    }
                    if (privilegeCheck.active == ActivePrivilege.NONE) {
                        NativeEventBus.emitConsole("stderr", privilegeCheck.message)
                        stopInjectionIfCurrent(gen, "Privilegios perdidos o no disponibles")
                        return@thread
                    }

                    val preparedPath = prepareWorkingScript(sourceScriptPath)
                    if (preparedPath == null) {
                        stopInjectionIfCurrent(gen, "No se pudo preparar o leer el script en el directorio de trabajo")
                        return@thread
                    }

                    NativeEventBus.emitLog(
                        "info",
                        "Watchdog",
                        "Iniciando motor Lua embebido (intento ${attempt + 1}/${effectiveMaxRetries + 1})"
                    )

                    val ok = LuaBridge.nativeRunFile(
                        filePath = preparedPath,
                        targetPackage = targetPackage,
                        maxInstructions = 0L
                    )

                    if (userStopRequested.get() || runGeneration.get() != gen) {
                        break
                    }

                    if (ok) {
                        stopInjectionIfCurrent(gen, "Script finalizado correctamente")
                        break
                    }

                    if (attempt >= effectiveMaxRetries) {
                        stopInjectionIfCurrent(gen, "Límite de reintentos alcanzado tras error en el script")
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
                if (runGeneration.get() == gen && !userStopRequested.get()) {
                    NativeEventBus.emitConsole("stderr", "Error en servicio de ejecución: ${e.message}")
                    stopInjectionIfCurrent(gen, "Error inesperado en el trabajador")
                }
            }
        }
    }

    private fun prepareWorkingScript(sourcePath: String): String? {
        val sourceFile = File(sourcePath)
        if (!sourceFile.exists() || !sourceFile.canRead()) {
            NativeEventBus.emitLog("error", "Storage", "Archivo origen ilegible: $sourcePath")
            return null
        }

        val workDir = File(filesDir, "workdir").apply { mkdirs() }
        val workFile = File(workDir, "active_script.lua")
        sourceFile.copyTo(workFile, overwrite = true)
        workFile.setReadable(true, true)
        return if (workFile.canRead()) workFile.absolutePath else null
    }

    private fun stopInjectionIfCurrent(gen: Long, reason: String) {
        if (runGeneration.get() == gen) {
            stopInjection(reason)
        }
    }

    private fun stopInjection(reason: String) {
        runGeneration.incrementAndGet()
        userStopRequested.set(true)
        LuaBridge.nativeCancel()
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
        val sid = currentStartId
        if (sid >= 0) {
            stopSelfResult(sid)
        } else {
            stopSelf()
        }
    }

    private fun cancelAndJoinWorker() {
        LuaBridge.nativeCancel()
        val prev = workerThread
        if (prev != null && prev != Thread.currentThread() && prev.isAlive) {
            prev.interrupt()
            try {
                prev.join(2000)
            } catch (_: InterruptedException) {
            }
        }
        workerThread = null
    }

    override fun onDestroy() {
        runGeneration.incrementAndGet()
        userStopRequested.set(true)
        cancelAndJoinWorker()
        if (::privilegeManager.isInitialized) {
            privilegeManager.shizukuProvider.release()
        }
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
