import {
  ActivePrivilege,
  AppLogLevel,
  APP_LOG_LEVELS,
  GameInfo,
  PrivilegeMode,
  PrivilegeStatus,
  SimulatedEnvConfig,
} from '../types/domain';

function buildGuidanceMessage(
  mode: PrivilegeMode,
  shizukuInstalled: boolean,
  shizukuRunning: boolean,
  shizukuPerm: boolean,
  rootOk: boolean
): string {
  if (mode === 'root' && !rootOk) {
    return 'Modo Root seleccionado, pero no se detectó acceso su válido.';
  }
  if (!shizukuInstalled && !rootOk) {
    return 'Sin privilegios. Concede acceso Root o instala y activa Shizuku.';
  }
  if (shizukuInstalled && !shizukuRunning) {
    return 'Shizuku instalado pero detenido. Abre Shizuku e inicia el servicio.';
  }
  if (shizukuRunning && !shizukuPerm) {
    return 'Shizuku activo sin permiso. Pulsa para autorizar esta aplicación.';
  }
  return 'No hay vía de privilegios disponible.';
}

export function evaluatePrivileges(
  mode: PrivilegeMode,
  sim: SimulatedEnvConfig
): PrivilegeStatus {
  const { shizukuInstalled, shizukuRunning, shizukuPermissionGranted, rootAvailable } = sim;

  let active: ActivePrivilege = 'none';
  if (mode === 'root') {
    active = rootAvailable ? 'root' : 'none';
  } else if (mode === 'shizuku') {
    active = shizukuRunning && shizukuPermissionGranted ? 'shizuku' : 'none';
  } else {
    if (rootAvailable) {
      active = 'root';
    } else if (shizukuRunning && shizukuPermissionGranted) {
      active = 'shizuku';
    } else {
      active = 'none';
    }
  }

  let message: string;
  if (active === 'root') {
    message = 'Acceso Root verificado';
  } else if (active === 'shizuku') {
    message = 'Shizuku conectado y autorizado';
  } else {
    message = buildGuidanceMessage(
      mode,
      shizukuInstalled,
      shizukuRunning,
      shizukuPermissionGranted,
      rootAvailable
    );
  }

  return {
    active,
    shizukuInstalled,
    shizukuRunning,
    shizukuPermissionGranted,
    rootAvailable,
    message,
  };
}

export function inspectGames(
  privilege: PrivilegeStatus,
  sim: SimulatedEnvConfig,
  targetPackage?: string
): GameInfo[] {
  const hasPrivileges = privilege.active !== 'none';

  const ffCanCheckPid =
    hasPrivileges && (!targetPackage || targetPackage === 'com.dts.freefireth');
  const ffMaxCanCheckPid =
    hasPrivileges && (!targetPackage || targetPackage === 'com.dts.freefiremax');

  return [
    {
      packageName: 'com.dts.freefireth',
      displayName: 'Free Fire',
      installed: sim.freeFireInstalled,
      versionName: sim.freeFireInstalled ? '1.108.1' : undefined,
      versionCode: sim.freeFireInstalled ? 2019118273 : undefined,
      apkPath: sim.freeFireInstalled
        ? '/data/app/~~k9x2p==/com.dts.freefireth-M8wQ==/base.apk'
        : undefined,
      isRunning: sim.freeFireInstalled && ffCanCheckPid && sim.freeFireRunning,
      pid:
        sim.freeFireInstalled && ffCanCheckPid && sim.freeFireRunning
          ? sim.freeFirePid
          : undefined,
    },
    {
      packageName: 'com.dts.freefiremax',
      displayName: 'Free Fire Max',
      installed: sim.freeFireMaxInstalled,
      versionName: sim.freeFireMaxInstalled ? '2.108.1' : undefined,
      versionCode: sim.freeFireMaxInstalled ? 2019118274 : undefined,
      apkPath: sim.freeFireMaxInstalled
        ? '/data/app/~~r7t1n==/com.dts.freefiremax-Q3zL==/base.apk'
        : undefined,
      isRunning: sim.freeFireMaxInstalled && ffMaxCanCheckPid && sim.freeFireMaxRunning,
      pid:
        sim.freeFireMaxInstalled && ffMaxCanCheckPid && sim.freeFireMaxRunning
          ? sim.freeFireMaxPid
          : undefined,
    },
  ];
}

export function logWithLevel(
  minLevel: AppLogLevel,
  level: AppLogLevel,
  tag: string,
  message: string
): void {
  const minPrio = APP_LOG_LEVELS.find((l) => l.value === minLevel)?.priority ?? 1;
  const prio = APP_LOG_LEVELS.find((l) => l.value === level)?.priority ?? 1;
  if (prio < minPrio) return;
  console.debug(`[${level.toUpperCase()}][${tag}] ${message}`);
}
