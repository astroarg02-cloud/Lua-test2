import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  ACCENT_OPTIONS,
  AccentOption,
  APP_LOG_LEVELS,
  AppLogLevel,
  AppSettings,
  PRIVILEGE_MODE_LABELS,
  PrivilegeMode,
  SimulatedEnvConfig,
} from '../types/domain';
import { BatteryDialog } from '../components/Modals';

interface SettingsScreenProps {
  settings: AppSettings;
  simEnv: SimulatedEnvConfig;
  onBack: () => void;
  onUpdateSettings: (next: AppSettings) => void;
  onUpdateSimEnv: (next: SimulatedEnvConfig) => void;
  onRequestBatteryExclusion: () => void;
  onTriggerShizuku: (overrideSim?: SimulatedEnvConfig) => void;
}

const PRIVILEGE_MODES: PrivilegeMode[] = ['auto', 'shizuku', 'root'];
const ACCENT_KEYS: AccentOption[] = ['iosBlue', 'indigo', 'teal', 'orange'];

export function SettingsScreen({
  settings,
  simEnv,
  onBack,
  onUpdateSettings,
  onUpdateSimEnv,
  onRequestBatteryExclusion,
  onTriggerShizuku,
}: SettingsScreenProps) {
  const [batteryDialogOpen, setBatteryDialogOpen] = useState(false);

  return (
    <div className="flex flex-col h-full w-full max-w-lg mx-auto">
      <header
        className="h-[58px] shrink-0 px-2 flex items-center justify-between"
        style={{ backgroundColor: 'var(--bg-scaffold)' }}
      >
        <button
          type="button"
          onClick={onBack}
          aria-label="Volver"
          className="p-2 rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/10 active:scale-90 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[17px] font-semibold tracking-[-0.2px]">Ajustes</h1>
        <div className="w-9" />
      </header>

      <main className="flex-1 overflow-y-auto px-4 pb-8 pt-2">
        <SectionTitle text="VÍA DE PRIVILEGIOS" />
        <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)' }}>
          {PRIVILEGE_MODES.map((mode, idx) => (
            <div key={mode}>
              {idx > 0 && <InsetDivider />}
              <RadioRow
                title={PRIVILEGE_MODE_LABELS[mode]}
                selected={settings.privilegeMode === mode}
                onClick={() => {
                  onUpdateSettings({ ...settings, privilegeMode: mode });
                  if (mode === 'shizuku') {
                    onTriggerShizuku();
                  }
                }}
              />
            </div>
          ))}
        </div>

        <SectionTitle text="PAQUETE DESTINO" className="mt-[18px]" />
        <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)' }}>
          <RadioRow
            title="Free Fire"
            subtitle="com.dts.freefireth"
            selected={settings.targetPackage === 'com.dts.freefireth'}
            onClick={() =>
              onUpdateSettings({ ...settings, targetPackage: 'com.dts.freefireth' })
            }
          />
          <InsetDivider />
          <RadioRow
            title="Free Fire Max"
            subtitle="com.dts.freefiremax"
            selected={settings.targetPackage === 'com.dts.freefiremax'}
            onClick={() =>
              onUpdateSettings({ ...settings, targetPackage: 'com.dts.freefiremax' })
            }
          />
        </div>

        <SectionTitle text="SEGUNDO PLANO Y WATCHDOG" className="mt-[18px]" />
        <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)' }}>
          <SwitchRow
            title="Mantener en segundo plano"
            subtitle="Reinicia el proceso si finaliza inesperadamente"
            checked={settings.keepAliveInBackground}
            onChange={(val) =>
              onUpdateSettings({ ...settings, keepAliveInBackground: val })
            }
          />
          <InsetDivider />
          <div className="flex items-center justify-between px-4 py-3 gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-medium">Reintentos del watchdog</div>
              <div className="text-[12.5px]" style={{ color: 'var(--text-subtle)' }}>
                {settings.watchdogRetries} reintentos con backoff
              </div>
            </div>
            <select
              value={settings.watchdogRetries}
              onChange={(e) =>
                onUpdateSettings({ ...settings, watchdogRetries: Number(e.target.value) })
              }
              className="px-2.5 py-1.5 rounded-lg text-[14px] font-medium outline-none cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-console)',
                color: 'var(--text-primary)',
              }}
            >
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <InsetDivider />
          <div className="flex items-center justify-between px-4 py-3 gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-medium">
                Exclusión de optimización de batería
              </div>
              <div className="text-[12.5px]" style={{ color: 'var(--text-subtle)' }}>
                {simEnv.batteryIgnored
                  ? 'Activada: el sistema no suspenderá el servicio en segundo plano.'
                  : 'Desactivada: Android puede detener el servicio al cambiar al juego.'}
              </div>
            </div>
            <button
              type="button"
              disabled={simEnv.batteryIgnored}
              onClick={() => setBatteryDialogOpen(true)}
              className="text-[14px] font-semibold px-2.5 py-1 rounded-lg shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-default"
              style={{ color: 'var(--accent-color)' }}
            >
              {simEnv.batteryIgnored ? 'Activa' : 'Solicitar'}
            </button>
          </div>
        </div>

        <SectionTitle text="APARIENCIA Y REGISTRO" className="mt-[18px]" />
        <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)' }}>
          <div className="flex items-center justify-between px-4 py-3 gap-3">
            <span className="text-[15px] font-medium">Color de acento</span>
            <select
              value={settings.accent}
              onChange={(e) =>
                onUpdateSettings({ ...settings, accent: e.target.value as AccentOption })
              }
              className="px-2.5 py-1.5 rounded-lg text-[14px] font-medium outline-none cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-console)',
                color: 'var(--text-primary)',
              }}
            >
              {ACCENT_KEYS.map((key) => (
                <option key={key} value={key}>
                  {ACCENT_OPTIONS[key].label}
                </option>
              ))}
            </select>
          </div>
          <InsetDivider />
          <div className="flex items-center justify-between px-4 py-3 gap-3">
            <span className="text-[15px] font-medium">Nivel de log interno</span>
            <select
              value={settings.logLevel}
              onChange={(e) =>
                onUpdateSettings({ ...settings, logLevel: e.target.value as AppLogLevel })
              }
              className="px-2.5 py-1.5 rounded-lg text-[14px] font-medium outline-none cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-console)',
                color: 'var(--text-primary)',
              }}
            >
              {APP_LOG_LEVELS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <SectionTitle text="ENTORNO ANDROID (SIMULACIÓN WEB)" className="mt-[18px]" />
        <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)' }}>
          <SwitchRow
            title="Acceso Root (su)"
            subtitle="Simula binario su disponible en el dispositivo"
            checked={simEnv.rootAvailable}
            onChange={(val) => onUpdateSimEnv({ ...simEnv, rootAvailable: val })}
          />
          <InsetDivider />
          <SwitchRow
            title="Shizuku en ejecución"
            subtitle="Servicio Shizuku activo en segundo plano"
            checked={simEnv.shizukuRunning}
            onChange={(val) => {
              const next = {
                ...simEnv,
                shizukuInstalled: val ? true : simEnv.shizukuInstalled,
                shizukuRunning: val,
              };
              onUpdateSimEnv(next);
              if (val) {
                onTriggerShizuku(next);
              }
            }}
          />
          <InsetDivider />
          <SwitchRow
            title="Permiso de Shizuku concedido"
            subtitle="Autorización Binder para Lua6"
            checked={simEnv.shizukuPermissionGranted}
            onChange={(val) => {
              const next = { ...simEnv, shizukuPermissionGranted: val };
              onUpdateSimEnv(next);
              if (val) {
                onTriggerShizuku(next);
              }
            }}
          />
          <InsetDivider />
          <SwitchRow
            title="Free Fire en ejecución"
            subtitle={`com.dts.freefireth · PID ${simEnv.freeFirePid}`}
            checked={simEnv.freeFireRunning}
            onChange={(val) =>
              onUpdateSimEnv({
                ...simEnv,
                freeFireInstalled: val ? true : simEnv.freeFireInstalled,
                freeFireRunning: val,
              })
            }
          />
          <InsetDivider />
          <SwitchRow
            title="Free Fire Max en ejecución"
            subtitle={`com.dts.freefiremax · PID ${simEnv.freeFireMaxPid}`}
            checked={simEnv.freeFireMaxRunning}
            onChange={(val) =>
              onUpdateSimEnv({
                ...simEnv,
                freeFireMaxInstalled: val ? true : simEnv.freeFireMaxInstalled,
                freeFireMaxRunning: val,
              })
            }
          />
        </div>
      </main>

      <BatteryDialog
        open={batteryDialogOpen}
        onClose={() => setBatteryDialogOpen(false)}
        onConfirm={onRequestBatteryExclusion}
      />
    </div>
  );
}

function SectionTitle({ text, className = '' }: { text: string; className?: string }) {
  return (
    <div
      className={`pl-1 pb-2 text-[12px] font-semibold tracking-[0.6px] ${className}`}
      style={{ color: 'var(--text-subtle)' }}
    >
      {text}
    </div>
  );
}

function InsetDivider() {
  return (
    <div
      className="h-[0.5px] ml-4"
      style={{ backgroundColor: 'var(--border-divider)' }}
    />
  );
}

function RadioRow({
  title,
  subtitle,
  selected,
  onClick,
}: {
  title: string;
  subtitle?: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center justify-between px-4 py-3 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03] cursor-pointer"
    >
      <div className="min-w-0 pr-3">
        <div className="text-[15px] font-medium">{title}</div>
        {subtitle && (
          <div className="text-[12.5px]" style={{ color: 'var(--text-subtle)' }}>
            {subtitle}
          </div>
        )}
      </div>
      <div
        className="w-5 h-5 rounded-full shrink-0 transition-all duration-150"
        style={{
          border: selected
            ? '6px solid var(--accent-color)'
            : '1.5px solid var(--text-subtle)',
        }}
      />
    </button>
  );
}

function SwitchRow({
  title,
  subtitle,
  checked,
  onChange,
}: {
  title: string;
  subtitle?: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between px-4 py-3 gap-3">
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-medium">{title}</div>
        {subtitle && (
          <div className="text-[12.5px]" style={{ color: 'var(--text-subtle)' }}>
            {subtitle}
          </div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="w-[50px] h-[30px] rounded-full p-0.5 transition-colors duration-200 shrink-0 cursor-pointer"
        style={{
          backgroundColor: checked ? 'var(--accent-color)' : 'rgba(142, 142, 147, 0.35)',
        }}
      >
        <div
          className="w-[26px] h-[26px] rounded-full bg-white shadow transition-transform duration-200"
          style={{
            transform: checked ? 'translateX(20px)' : 'translateX(0px)',
          }}
        />
      </button>
    </div>
  );
}
