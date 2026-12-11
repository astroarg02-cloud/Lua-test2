package com.luarunner.app.privilege

import com.luarunner.app.logging.NativeEventBus
import java.io.File

/**
 * Implementación de privilegios mediante binario `su`.
 * Verifica disponibilidad real antes de cada operación.
 */
class RootPrivilegeProvider : PrivilegeProvider {
    override val type: ActivePrivilege = ActivePrivilege.ROOT

    private fun findSuBinary(): String? {
        val whichResult = runDirect(listOf("sh", "-c", "which su"))
        val path = whichResult.stdout.trim().lineSequence().firstOrNull()?.trim()
        if (!path.isNullOrEmpty() && File(path).exists()) {
            return path
        }
        val commonPaths = listOf(
            "/system/bin/su",
            "/system/xbin/su",
            "/sbin/su",
            "/su/bin/su",
            "/data/adb/magisk/su",
            "/data/adb/ksu/bin/su"
        )
        return commonPaths.firstOrNull { File(it).exists() }
    }

    override fun isAvailable(): Boolean {
        val suPath = findSuBinary() ?: return false
        val test = runDirect(listOf(suPath, "-c", "id"))
        val ok = test.exitCode == 0 && test.stdout.contains("uid=0")
        if (!ok) {
            NativeEventBus.emitLog("debug", "RootProvider", "Prueba su fallida: code=${test.exitCode}")
        }
        return ok
    }

    override fun execute(command: String): CommandResult {
        val suPath = findSuBinary()
            ?: return CommandResult(-1, "", "Binario su no encontrado")
        return runDirect(listOf(suPath, "-c", command))
    }

    override fun startInteractiveProcess(command: String): Process? {
        val suPath = findSuBinary() ?: return null
        return ProcessBuilder(suPath, "-c", command)
            .redirectErrorStream(false)
            .start()
    }

    override fun release() {
        // Sin recursos persistentes ligados a binder.
    }

    private fun runDirect(cmd: List<String>): CommandResult {
        return try {
            val process = ProcessBuilder(cmd)
                .redirectErrorStream(false)
                .start()
            val stdout = process.inputStream.bufferedReader().readText()
            val stderr = process.errorStream.bufferedReader().readText()
            val code = process.waitFor()
            CommandResult(code, stdout, stderr)
        } catch (e: Exception) {
            CommandResult(-1, "", e.message ?: "Error al ejecutar proceso")
        }
    }
}
