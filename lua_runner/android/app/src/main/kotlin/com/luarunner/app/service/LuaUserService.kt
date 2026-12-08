package com.luarunner.app.service

import com.luarunner.app.ILuaUserService
import java.io.File
import kotlin.system.exitProcess

class LuaUserService : ILuaUserService.Stub() {

    override fun destroy() {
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
}
