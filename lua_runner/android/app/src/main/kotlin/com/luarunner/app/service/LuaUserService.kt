package com.luarunner.app.service

import android.os.Build
import com.luarunner.app.ILuaOutputCallback
import com.luarunner.app.ILuaUserService
import java.io.File
import kotlin.concurrent.thread
import kotlin.system.exitProcess

class LuaUserService : ILuaUserService.Stub() {

    @Volatile
    private var streamingProcess: Process? = null

    override fun destroy() {
        stopStreamingCommand()
        exitProcess(0)
    }

    override fun executeCommand(command: String): Int {
        return try {
            val process = ProcessBuilder("sh", "-c", command)
                .redirectErrorStream(true)
                .start()
            process.waitFor()
        } catch (_: Exception) {
            -1
        }
    }

    override fun executeCommandWithOutput(command: String): String {
        return try {
            val process = ProcessBuilder("sh", "-c", command)
                .redirectErrorStream(true)
                .start()
            val out = process.inputStream.bufferedReader().readText()
            process.waitFor()
            out
        } catch (e: Exception) {
            "ERROR:${e.message}"
        }
    }

    override fun writeStagingScript(targetPath: String, content: String): Boolean {
        return try {
            val target = File(targetPath)
            target.parentFile?.mkdirs()
            target.writeText(content)
            target.setReadable(true, false)
            true
        } catch (_: Exception) {
            false
        }
    }

    override fun stageExecutable(sourcePath: String, targetPath: String): Boolean {
        return try {
            val src = File(sourcePath)
            if (!src.exists() || !src.canRead()) return false
            val dst = File(targetPath)
            dst.parentFile?.mkdirs()
            src.copyTo(dst, overwrite = true)
            dst.setExecutable(true, false)
            dst.setReadable(true, false)
            true
        } catch (_: Exception) {
            false
        }
    }

    override fun startStreamingCommand(command: String, callback: ILuaOutputCallback?) {
        stopStreamingCommand()
        thread(start = true, name = "ShizukuLuaRunner") {
            var exitCode = -1
            try {
                val process = ProcessBuilder("sh", "-c", command)
                    .redirectErrorStream(false)
                    .start()
                streamingProcess = process

                val outThread = thread(start = true) {
                    try {
                        process.inputStream.bufferedReader().useLines { lines ->
                            lines.forEach { callback?.onStdout(it) }
                        }
                    } catch (_: Exception) {
                    }
                }
                val errThread = thread(start = true) {
                    try {
                        process.errorStream.bufferedReader().useLines { lines ->
                            lines.forEach { callback?.onStderr(it) }
                        }
                    } catch (_: Exception) {
                    }
                }

                exitCode = process.waitFor()
                outThread.join(500)
                errThread.join(500)
            } catch (e: Exception) {
                try {
                    callback?.onStderr(e.message ?: "Error al iniciar proceso en Shizuku")
                } catch (_: Exception) {
                }
            } finally {
                streamingProcess = null
                try {
                    callback?.onFinished(exitCode)
                } catch (_: Exception) {
                }
            }
        }
    }

    override fun stopStreamingCommand() {
        val proc = streamingProcess ?: return
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                proc.destroyForcibly()
            } else {
                proc.destroy()
            }
        } catch (_: Exception) {
        } finally {
            streamingProcess = null
        }
    }
}
