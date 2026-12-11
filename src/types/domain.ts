export type PrivilegeMode = 'auto' | 'shizuku' | 'root';

export const PRIVILEGE_MODE_LABELS: Record<PrivilegeMode, string> = {
  auto: 'Automático',
  shizuku: 'Shizuku',
  root: 'Root',
};

export type ActivePrivilege = 'none' | 'shizuku' | 'root';

export interface PrivilegeStatus {
  active: ActivePrivilege;
  shizukuInstalled: boolean;
  shizukuRunning: boolean;
  shizukuPermissionGranted: boolean;
  rootAvailable: boolean;
  message: string;
}

export interface GameInfo {
  packageName: string;
  displayName: string;
  installed: boolean;
  versionName?: string;
  versionCode?: number;
  apkPath?: string;
  isRunning: boolean;
  pid?: string;
}

export interface InjectionStatus {
  isRunning: boolean;
  activeScriptName?: string;
  targetPackage?: string;
  lastReason?: string;
}

export interface LuaScript {
  id: string;
  name: string;
  content: string;
  sizeBytes: number;
  modifiedAt: number;
}

export interface ConsoleEntry {
  id: string;
  stream: 'stdout' | 'stderr' | 'system';
  message: string;
  timestamp: number;
}

export type AppLogLevel = 'debug' | 'info' | 'warn' | 'error';

export const APP_LOG_LEVELS: { value: AppLogLevel; label: string; priority: number }[] = [
  { value: 'debug', label: 'Depuración', priority: 0 },
  { value: 'info', label: 'Información', priority: 1 },
  { value: 'warn', label: 'Advertencia', priority: 2 },
  { value: 'error', label: 'Error', priority: 3 },
];

export type AccentOption = 'iosBlue' | 'indigo' | 'teal' | 'orange';

export const ACCENT_OPTIONS: Record<AccentOption, { label: string; color: string }> = {
  iosBlue: { label: 'Azul', color: '#007AFF' },
  indigo: { label: 'Índigo', color: '#5856D6' },
  teal: { label: 'Turquesa', color: '#30B0C7' },
  orange: { label: 'Ámbar', color: '#FF9500' },
};

export interface AppSettings {
  privilegeMode: PrivilegeMode;
  targetPackage: string;
  keepAliveInBackground: boolean;
  watchdogRetries: number;
  logLevel: AppLogLevel;
  accent: AccentOption;
}

export interface SimulatedEnvConfig {
  rootAvailable: boolean;
  shizukuInstalled: boolean;
  shizukuRunning: boolean;
  shizukuPermissionGranted: boolean;
  batteryIgnored: boolean;
  freeFireInstalled: boolean;
  freeFireRunning: boolean;
  freeFirePid: string;
  freeFireMaxInstalled: boolean;
  freeFireMaxRunning: boolean;
  freeFireMaxPid: string;
}

export function formatScriptSize(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  const kb = sizeBytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}
