package com.luarunner.app.game

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.luarunner.app.privilege.PrivilegeManager

data class GamePackageInfo(
    val packageName: String,
    val displayName: String,
    val installed: Boolean,
    val versionName: String?,
    val versionCode: Long?,
    val apkPath: String?,
    val isRunning: Boolean,
    val pid: String?
)

class GameDetector(
    private val context: Context,
    private val privilegeManager: PrivilegeManager
) {
    companion object {
        const val PKG_FREE_FIRE = "com.dts.freefireth"
        const val PKG_FREE_FIRE_MAX = "com.dts.freefiremax"
    }

    fun inspectGames(targetPackage: String? = null): List<GamePackageInfo> {
        val hasPrivileges = privilegeManager.activeProviderOrNull() != null
        return listOf(
            inspectSingle(
                packageName = PKG_FREE_FIRE,
                displayName = "Free Fire",
                canCheckPid = hasPrivileges && (targetPackage == null || targetPackage == PKG_FREE_FIRE)
            ),
            inspectSingle(
                packageName = PKG_FREE_FIRE_MAX,
                displayName = "Free Fire Max",
                canCheckPid = hasPrivileges && (targetPackage == null || targetPackage == PKG_FREE_FIRE_MAX)
            )
        )
    }

    fun isProcessRunning(packageName: String): Pair<Boolean, String?> {
        val provider = privilegeManager.activeProviderOrNull() ?: return false to null
        val cmd = "pidof $packageName 2>/dev/null || pgrep -x $packageName 2>/dev/null || pgrep -f '^$packageName\$' 2>/dev/null"
        val res = provider.execute(cmd)
        val pid = res.stdout.trim().split(Regex("\\s+")).firstOrNull()?.takeIf {
            it.isNotEmpty() && it.all(Char::isDigit)
        }
        return (pid != null) to pid
    }

    private fun inspectSingle(
        packageName: String,
        displayName: String,
        canCheckPid: Boolean
    ): GamePackageInfo {
        val pm = context.packageManager
        return try {
            val pkgInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(packageName, 0)
            }
            val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                pkgInfo.longVersionCode
            } else {
                @Suppress("DEPRECATION")
                pkgInfo.versionCode.toLong()
            }
            val apkPath = pkgInfo.applicationInfo?.sourceDir
            val (running, pid) = if (canCheckPid) isProcessRunning(packageName) else (false to null)

            GamePackageInfo(
                packageName = packageName,
                displayName = displayName,
                installed = true,
                versionName = pkgInfo.versionName,
                versionCode = versionCode,
                apkPath = apkPath,
                isRunning = running,
                pid = pid
            )
        } catch (_: PackageManager.NameNotFoundException) {
            GamePackageInfo(
                packageName = packageName,
                displayName = displayName,
                installed = false,
                versionName = null,
                versionCode = null,
                apkPath = null,
                isRunning = false,
                pid = null
            )
        }
    }
}
