package com.luarunner.app.privilege

enum class PrivilegeMode(val wireValue: String) {
    AUTO("auto"),
    ROOT("root"),
    SHIZUKU("shizuku");

    companion object {
        fun fromWire(value: String?): PrivilegeMode =
            entries.firstOrNull { it.wireValue == value } ?: AUTO
    }
}

enum class ActivePrivilege(val wireValue: String) {
    NONE("none"),
    SHIZUKU("shizuku"),
    ROOT("root")
}

data class CommandResult(
    val exitCode: Int,
    val stdout: String,
    val stderr: String
)

data class PrivilegeCheckResult(
    val active: ActivePrivilege,
    val shizukuInstalled: Boolean,
    val shizukuRunning: Boolean,
    val shizukuPermissionGranted: Boolean,
    val rootAvailable: Boolean,
    val message: String
)

interface PrivilegeProvider {
    val type: ActivePrivilege
    fun isAvailable(): Boolean
    fun execute(command: String): CommandResult
    fun startInteractiveProcess(command: String): Process?
    fun release()
}
