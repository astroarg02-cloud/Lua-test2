package com.luarunner.app.privilege

import android.content.Context
import com.luarunner.app.logging.NativeEventBus

/**
 * Selecciona y verifica privilegios antes de cada operación crítica.
 * Regla Auto: Root -> Shizuku -> Bloqueado.
 */
class PrivilegeManager(context: Context) {

    val rootProvider = RootPrivilegeProvider()
    val shizukuProvider = ShizukuPrivilegeProvider(context.applicationContext)

    @Volatile
    var preferredMode: PrivilegeMode = PrivilegeMode.AUTO

    fun evaluate(): PrivilegeCheckResult {
        val shizukuInstalled = shizukuProvider.isShizukuAppInstalled()
        val shizukuRunning = shizukuProvider.isShizukuRunning()
        val shizukuPerm = shizukuProvider.hasPermission()
        val rootOk = rootProvider.isAvailable()

        val active = when (preferredMode) {
            PrivilegeMode.ROOT -> if (rootOk) ActivePrivilege.ROOT else ActivePrivilege.NONE
            PrivilegeMode.SHIZUKU -> if (shizukuRunning && shizukuPerm) ActivePrivilege.SHIZUKU else ActivePrivilege.NONE
            PrivilegeMode.AUTO -> when {
                rootOk -> ActivePrivilege.ROOT
                shizukuRunning && shizukuPerm -> ActivePrivilege.SHIZUKU
                else -> ActivePrivilege.NONE
            }
        }

        if (active == ActivePrivilege.SHIZUKU) {
            shizukuProvider.bindUserServiceIfNeeded()
        }

        val message = when (active) {
            ActivePrivilege.ROOT -> "Acceso Root verificado"
            ActivePrivilege.SHIZUKU -> "Shizuku conectado y autorizado"
            ActivePrivilege.NONE -> buildGuidanceMessage(
                preferredMode,
                shizukuInstalled,
                shizukuRunning,
                shizukuPerm,
                rootOk
            )
        }

        return PrivilegeCheckResult(
            active = active,
            shizukuInstalled = shizukuInstalled,
            shizukuRunning = shizukuRunning,
            shizukuPermissionGranted = shizukuPerm,
            rootAvailable = rootOk,
            message = message
        )
    }

    fun activeProviderOrNull(): PrivilegeProvider? {
        val status = evaluate()
        return when (status.active) {
            ActivePrivilege.ROOT -> rootProvider
            ActivePrivilege.SHIZUKU -> shizukuProvider
            ActivePrivilege.NONE -> {
                NativeEventBus.emitLog("warn", "PrivilegeManager", status.message)
                null
            }
        }
    }

    private fun buildGuidanceMessage(
        mode: PrivilegeMode,
        shizukuInstalled: Boolean,
        shizukuRunning: Boolean,
        shizukuPerm: Boolean,
        rootOk: Boolean
    ): String {
        return when {
            mode == PrivilegeMode.ROOT && !rootOk ->
                "Modo Root seleccionado, pero no se detectó acceso su válido."
            mode == PrivilegeMode.SHIZUKU && !shizukuInstalled ->
                "Shizuku no detectado. Instala Shizuku e inicia su servicio."
            mode == PrivilegeMode.SHIZUKU && !shizukuRunning ->
                "Shizuku instalado pero detenido. Abre Shizuku e inicia el servicio."
            mode == PrivilegeMode.SHIZUKU && !shizukuPerm ->
                "Shizuku activo sin permiso. Pulsa Autorizar o actívalo en Shizuku."
            !shizukuInstalled && !rootOk ->
                "Sin privilegios. Concede acceso Root o instala y activa Shizuku."
            shizukuInstalled && !shizukuRunning ->
                "Shizuku instalado pero detenido. Abre Shizuku e inicia el servicio."
            shizukuRunning && !shizukuPerm ->
                "Shizuku activo sin permiso. Pulsa para autorizar esta aplicación."
            else -> "No hay vía de privilegios disponible."
        }
    }
}
