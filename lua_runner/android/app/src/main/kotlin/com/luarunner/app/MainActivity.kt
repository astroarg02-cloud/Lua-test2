package com.luarunner.app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.luarunner.app.game.GameDetector
import com.luarunner.app.logging.NativeEventBus
import com.luarunner.app.lua.LuaBridge
import com.luarunner.app.privilege.PrivilegeManager
import com.luarunner.app.privilege.PrivilegeMode
import com.luarunner.app.service.LuaInjectionService
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import kotlin.concurrent.thread

class MainActivity : FlutterActivity() {

    companion object {
        private const val METHOD_CHANNEL = "com.luarunner.app/methods"
        private const val EVENT_CHANNEL = "com.luarunner.app/events"
        private const val REQ_POST_NOTIFICATIONS = 2001
    }

    private lateinit var privilegeManager: PrivilegeManager
    private lateinit var gameDetector: GameDetector

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        LuaBridge.nativeInit(applicationContext.assets, filesDir.absolutePath)
        privilegeManager = PrivilegeManager(applicationContext)
        gameDetector = GameDetector(applicationContext, privilegeManager)

        privilegeManager.shizukuProvider.registerListeners {
            NativeEventBus.emitPrivilegeChanged()
            thread(start = true) {
                val status = privilegeManager.evaluate()
                NativeEventBus.emitLog("info", "Privilege", status.message)
                NativeEventBus.emitPrivilegeChanged()
            }
        }

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, METHOD_CHANNEL)
            .setMethodCallHandler { call, result ->
                handleMethodCall(call, result)
            }

        EventChannel(flutterEngine.dartExecutor.binaryMessenger, EVENT_CHANNEL)
            .setStreamHandler(object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                    NativeEventBus.attachSink(events)
                }

                override fun onCancel(arguments: Any?) {
                    NativeEventBus.attachSink(null)
                }
            })
    }

    private fun handleMethodCall(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "checkPrivileges" -> {
                val modeStr = call.argument<String>("mode")
                privilegeManager.preferredMode = PrivilegeMode.fromWire(modeStr)
                thread(start = true) {
                    val status = privilegeManager.evaluate()
                    runOnUiThread {
                        result.success(
                            mapOf(
                                "active" to status.active.wireValue,
                                "shizukuInstalled" to status.shizukuInstalled,
                                "shizukuRunning" to status.shizukuRunning,
                                "shizukuPermissionGranted" to status.shizukuPermissionGranted,
                                "rootAvailable" to status.rootAvailable,
                                "message" to status.message
                            )
                        )
                    }
                }
            }

            "requestShizukuPermission" -> {
                val replied = java.util.concurrent.atomic.AtomicBoolean(false)
                privilegeManager.shizukuProvider.requestPermission(this) { res ->
                    if (replied.compareAndSet(false, true)) {
                        runOnUiThread {
                            result.success(
                                mapOf(
                                    "granted" to res.granted,
                                    "needsManualGrant" to res.needsManualGrant,
                                    "shizukuNotRunning" to res.shizukuNotRunning,
                                    "shizukuInstalled" to res.shizukuInstalled,
                                    "message" to res.message
                                )
                            )
                        }
                    }
                }
            }

            "openShizukuApp" -> {
                result.success(privilegeManager.shizukuProvider.openShizukuApp())
            }

            "inspectGames" -> {
                val modeStr = call.argument<String>("mode")
                val targetPkg = call.argument<String>("targetPackage")
                privilegeManager.preferredMode = PrivilegeMode.fromWire(modeStr)
                thread(start = true) {
                    val games = gameDetector.inspectGames(targetPkg).map { g ->
                        mapOf(
                            "packageName" to g.packageName,
                            "displayName" to g.displayName,
                            "installed" to g.installed,
                            "versionName" to g.versionName,
                            "versionCode" to g.versionCode,
                            "apkPath" to g.apkPath,
                            "isRunning" to g.isRunning,
                            "pid" to g.pid
                        )
                    }
                    runOnUiThread { result.success(games) }
                }
            }

            "startInjection" -> {
                ensureNotificationPermission()
                val scriptPath = call.argument<String>("scriptPath")
                val scriptName = call.argument<String>("scriptName") ?: "script.lua"
                val targetPackage = call.argument<String>("targetPackage") ?: GameDetector.PKG_FREE_FIRE
                val mode = call.argument<String>("mode") ?: "auto"
                val keepAlive = call.argument<Boolean>("keepAlive") ?: true
                val maxRetries = call.argument<Int>("maxRetries") ?: 2

                if (scriptPath.isNullOrBlank()) {
                    result.error("INVALID_ARGS", "Debes seleccionar un script válido", null)
                    return
                }

                val serviceIntent = Intent(this, LuaInjectionService::class.java).apply {
                    action = LuaInjectionService.ACTION_START
                    putExtra(LuaInjectionService.EXTRA_SCRIPT_PATH, scriptPath)
                    putExtra(LuaInjectionService.EXTRA_SCRIPT_NAME, scriptName)
                    putExtra(LuaInjectionService.EXTRA_TARGET_PACKAGE, targetPackage)
                    putExtra(LuaInjectionService.EXTRA_PRIVILEGE_MODE, mode)
                    putExtra(LuaInjectionService.EXTRA_KEEP_ALIVE, keepAlive)
                    putExtra(LuaInjectionService.EXTRA_MAX_RETRIES, maxRetries)
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(serviceIntent)
                } else {
                    startService(serviceIntent)
                }
                result.success(true)
            }

            "stopInjection" -> {
                val stopIntent = Intent(this, LuaInjectionService::class.java).apply {
                    action = LuaInjectionService.ACTION_STOP
                }
                startService(stopIntent)
                result.success(true)
            }

            "getServiceStatus" -> {
                result.success(
                    mapOf(
                        "running" to LuaInjectionService.isRunning,
                        "scriptName" to LuaInjectionService.currentScriptName,
                        "targetPackage" to LuaInjectionService.currentTargetPackage
                    )
                )
            }

            "isBatteryOptimizationIgnored" -> {
                val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
                result.success(pm.isIgnoringBatteryOptimizations(packageName))
            }

            "requestIgnoreBatteryOptimization" -> {
                try {
                    val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                        data = Uri.parse("package:$packageName")
                    }
                    startActivity(intent)
                    result.success(true)
                } catch (_: Exception) {
                    result.error("BATTERY_INTENT_ERROR", "No se pudo abrir la configuración de batería", null)
                }
            }

            else -> result.notImplemented()
        }
    }

    private fun ensureNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    REQ_POST_NOTIFICATIONS
                )
            }
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == com.luarunner.app.privilege.ShizukuPrivilegeProvider.REQUEST_CODE_SHIZUKU) {
            privilegeManager.shizukuProvider.handlePreV11PermissionResult(requestCode, grantResults)
        }
    }

    override fun onDestroy() {
        privilegeManager.shizukuProvider.unregisterListeners()
        privilegeManager.shizukuProvider.release()
        super.onDestroy()
    }
}
