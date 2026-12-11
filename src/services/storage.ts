import {
  ACCENT_OPTIONS,
  APP_LOG_LEVELS,
  AccentOption,
  AppLogLevel,
  AppSettings,
  LuaScript,
  PrivilegeMode,
  SimulatedEnvConfig,
} from '../types/domain';

const SETTINGS_KEY = 'lua6_settings_v1';
const SCRIPTS_KEY = 'lua6_scripts_v1';
const SEEDED_KEY = 'lua6_seeded_v1';
const SIM_ENV_KEY = 'lua6_sim_env_v1';
const VFS_PREFIX = 'lua6_vfs_v1:';

export const DEMO_SANDBOX_LUA = `-- Script de demostración para el motor Lua embebido (sandbox)
local pkg = host.target_package() or "ninguno"
print("Motor embebido iniciado. Objetivo: " .. pkg)

local i = 0
while i < 5 do
    i = i + 1
    print(string.format("Ciclo %d - clock=%.3fs", i, os.clock()))
    host.sleep(1000)
end

print("Demostración finalizada")
`;

export const DEFAULT_SETTINGS: AppSettings = {
  privilegeMode: 'auto',
  targetPackage: 'com.dts.freefireth',
  keepAliveInBackground: true,
  watchdogRetries: 2,
  logLevel: 'info',
  accent: 'iosBlue',
};

export const DEFAULT_SIM_ENV: SimulatedEnvConfig = {
  rootAvailable: false,
  shizukuInstalled: true,
  shizukuRunning: true,
  shizukuPermissionGranted: false,
  batteryIgnored: false,
  freeFireInstalled: true,
  freeFireRunning: true,
  freeFirePid: '14820',
  freeFireMaxInstalled: true,
  freeFireMaxRunning: false,
  freeFireMaxPid: '21408',
};

function byteLengthUtf8(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const validModes: PrivilegeMode[] = ['auto', 'shizuku', 'root'];
    const privilegeMode = validModes.includes(parsed.privilegeMode as PrivilegeMode)
      ? (parsed.privilegeMode as PrivilegeMode)
      : DEFAULT_SETTINGS.privilegeMode;
    const targetPackage =
      parsed.targetPackage === 'com.dts.freefiremax' ? 'com.dts.freefiremax' : 'com.dts.freefireth';
    const keepAliveInBackground =
      typeof parsed.keepAliveInBackground === 'boolean'
        ? parsed.keepAliveInBackground
        : DEFAULT_SETTINGS.keepAliveInBackground;
    const watchdogRetries =
      typeof parsed.watchdogRetries === 'number'
        ? Math.min(5, Math.max(0, Math.round(parsed.watchdogRetries)))
        : DEFAULT_SETTINGS.watchdogRetries;
    const logLevel = APP_LOG_LEVELS.some((l) => l.value === parsed.logLevel)
      ? (parsed.logLevel as AppLogLevel)
      : DEFAULT_SETTINGS.logLevel;
    const accent =
      parsed.accent && parsed.accent in ACCENT_OPTIONS
        ? (parsed.accent as AccentOption)
        : DEFAULT_SETTINGS.accent;

    return {
      privilegeMode,
      targetPackage,
      keepAliveInBackground,
      watchdogRetries,
      logLevel,
      accent,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSimEnv(): SimulatedEnvConfig {
  try {
    const raw = localStorage.getItem(SIM_ENV_KEY);
    if (!raw) return DEFAULT_SIM_ENV;
    const parsed = JSON.parse(raw) as Partial<SimulatedEnvConfig>;
    return {
      ...DEFAULT_SIM_ENV,
      ...parsed,
    };
  } catch {
    return DEFAULT_SIM_ENV;
  }
}

export function saveSimEnv(config: SimulatedEnvConfig): void {
  try {
    localStorage.setItem(SIM_ENV_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function sanitizeScriptName(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!cleaned) {
    throw new Error('El nombre del script no es válido.');
  }
  return cleaned.endsWith('.lua') ? cleaned : `${cleaned}.lua`;
}

export function loadScripts(): LuaScript[] {
  try {
    const raw = localStorage.getItem(SCRIPTS_KEY);
    const seeded = localStorage.getItem(SEEDED_KEY);
    if (!raw && !seeded) {
      const initial: LuaScript[] = [
        {
          id: `script_${Date.now()}`,
          name: 'demo_sandbox.lua',
          content: DEMO_SANDBOX_LUA,
          sizeBytes: byteLengthUtf8(DEMO_SANDBOX_LUA),
          modifiedAt: Date.now(),
        },
      ];
      localStorage.setItem(SCRIPTS_KEY, JSON.stringify(initial));
      localStorage.setItem(SEEDED_KEY, '1');
      return initial;
    }
    if (!raw) return [];
    const list = JSON.parse(raw) as LuaScript[];
    return [...list].sort((a, b) => b.modifiedAt - a.modifiedAt);
  } catch {
    return [];
  }
}

function persistScripts(scripts: LuaScript[]): void {
  localStorage.setItem(SCRIPTS_KEY, JSON.stringify(scripts));
  localStorage.setItem(SEEDED_KEY, '1');
}

export function createScriptFromText(
  existing: LuaScript[],
  rawName: string,
  content: string
): { scripts: LuaScript[]; created: LuaScript } {
  if (!content.trim()) {
    throw new Error('El contenido del script está vacío.');
  }
  let safeName = sanitizeScriptName(rawName);
  if (existing.some((s) => s.name === safeName)) {
    const stem = safeName.slice(0, -4);
    safeName = `${stem}_${Date.now()}.lua`;
  }
  const now = Date.now();
  const created: LuaScript = {
    id: `script_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name: safeName,
    content,
    sizeBytes: byteLengthUtf8(content),
    modifiedAt: now,
  };
  const next = [created, ...existing].sort((a, b) => b.modifiedAt - a.modifiedAt);
  persistScripts(next);
  return { scripts: next, created };
}

export function renameScriptItem(
  existing: LuaScript[],
  script: LuaScript,
  newName: string
): { scripts: LuaScript[]; updated: LuaScript } {
  const safeName = sanitizeScriptName(newName);
  if (safeName === script.name) {
    return { scripts: existing, updated: script };
  }
  if (existing.some((s) => s.id !== script.id && s.name === safeName)) {
    throw new Error('Ya existe un script con ese nombre.');
  }
  const updated: LuaScript = {
    ...script,
    name: safeName,
    modifiedAt: Date.now(),
  };
  const next = existing
    .map((s) => (s.id === script.id ? updated : s))
    .sort((a, b) => b.modifiedAt - a.modifiedAt);
  persistScripts(next);
  return { scripts: next, updated };
}

export function updateScriptContentItem(
  existing: LuaScript[],
  script: LuaScript,
  content: string
): { scripts: LuaScript[]; updated: LuaScript } {
  if (!content.trim()) {
    throw new Error('El contenido del script está vacío.');
  }
  const updated: LuaScript = {
    ...script,
    content,
    sizeBytes: byteLengthUtf8(content),
    modifiedAt: Date.now(),
  };
  const next = existing
    .map((s) => (s.id === script.id ? updated : s))
    .sort((a, b) => b.modifiedAt - a.modifiedAt);
  persistScripts(next);
  return { scripts: next, updated };
}

export function deleteScriptItem(existing: LuaScript[], scriptId: string): LuaScript[] {
  const next = existing.filter((s) => s.id !== scriptId);
  persistScripts(next);
  return next;
}

export function readVirtualFile(relPath: string): string | null {
  try {
    return localStorage.getItem(`${VFS_PREFIX}${relPath}`);
  } catch {
    return null;
  }
}

export function writeVirtualFile(relPath: string, data: string): boolean {
  try {
    localStorage.setItem(`${VFS_PREFIX}${relPath}`, data);
    return true;
  } catch {
    return false;
  }
}
