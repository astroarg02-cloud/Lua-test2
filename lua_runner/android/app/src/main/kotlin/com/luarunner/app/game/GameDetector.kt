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

    fun inspectGames(): List<GamePackageInfo> {
        val provider = privilegeManager.activeProviderOrNull()
        return listOf(
            inspectSingle(PKG_FREE_FIRE, "Free Fire", provider != null),
            inspectSingle(PKG_FREE_FIRE_MAX, "Free Fire Max", provider != null)
        )
    }

    fun isProcessRunning(packageName: String): Pair<Boolean, String?> {
        val provider = privilegeManager.activeProviderOrNull() ?: return false to null
        // En algunos dispositivos toybox `pidof -s` falla o el nombre en /proc/stat se trunca a 15 chars;
        // combinamos pidof, pgrep y ps -A para detectar con precisión el paquete completo.
        val cmd = "pidof $packageName 2>/dev/null || pgrep -f '^$packageName\$' 2>/dev/null || ps -A -o PID,ARGS 2>/dev/null | grep -E '[[:space:]]$packageName([[:space:]]|\$)' | grep -v grep | head -n 1"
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
