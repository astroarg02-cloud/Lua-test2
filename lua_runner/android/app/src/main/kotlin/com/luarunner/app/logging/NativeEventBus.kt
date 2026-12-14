package com.luarunner.app.logging

import android.os.Handler
import android.os.Looper
import io.flutter.plugin.common.EventChannel

/**
 * Bus centralizado para enviar logs, stdout/stderr y cambios de estado
 * desde hilos nativos en segundo plano hacia EventChannel en el hilo principal.
 */
object NativeEventBus {
    private val mainHandler = Handler(Looper.getMainLooper())

    @Volatile
    private var eventSink: EventChannel.EventSink? = null

    fun attachSink(sink: EventChannel.EventSink?) {
        eventSink = sink
    }

    fun emitConsole(stream: String, line: String) {
        emit(
            mapOf(
                "type" to "console",
                "stream" to stream,
                "message" to line,
                "timestamp" to System.currentTimeMillis()
            )
        )
    }

    fun emitLog(level: String, tag: String, message: String) {
        emit(
            mapOf(
                "type" to "log",
                "level" to level,
                "tag" to tag,
                "message" to message,
                "timestamp" to System.currentTimeMillis()
            )
        )
    }

    fun emitState(
        running: Boolean,
        scriptName: String?,
        targetPackage: String?,
        reason: String? = null
    ) {
        emit(
            mapOf(
                "type" to "state",
                "running" to running,
                "scriptName" to scriptName,
                "targetPackage" to targetPackage,
                "reason" to reason,
                "timestamp" to System.currentTimeMillis()
            )
        )
    }

    fun emitPrivilegeChanged() {
        emit(
            mapOf(
                "type" to "privilege",
                "timestamp" to System.currentTimeMillis()
            )
        )
    }

    private fun emit(payload: Map<String, Any?>) {
        val sink = eventSink ?: return
        if (Looper.myLooper() == Looper.getMainLooper()) {
            sink.success(payload)
        } else {
            mainHandler.post { eventSink?.success(payload) }
        }
    }
}
