import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ACCENT_OPTIONS,
  AppSettings,
  ConsoleEntry,
  InjectionStatus,
  LuaScript,
  SimulatedEnvConfig,
} from './types/domain';
import { evaluatePrivileges, inspectGames, logWithLevel } from './services/environmentEngine';
import { LuaExecutionHandle, runSandboxedLua } from './services/luaSandbox';
import {
  createScriptFromText,
  deleteScriptItem,
  DEMO_SANDBOX_LUA,
  loadScripts,
  loadSettings,
  loadSimEnv,
  readVirtualFile,
  renameScriptItem,
  saveSettings,
  saveSimEnv,
  updateScriptContentItem,
  writeVirtualFile,
} from './services/storage';
import { HomeScreen } from './screens/HomeScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import {
  ShizukuBannerState,
  ShizukuHeadsUpNotification,
  ShizukuPermissionDialog,
} from './components/ShizukuNotification';

export default function App() {
  const [screen, setScreen] = useState<'home' | 'settings'>('home');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [simEnv, setSimEnv] = useState<SimulatedEnvConfig>(() => loadSimEnv());
  const [scripts, setScripts] = useState<LuaScript[]>(() => loadScripts());
  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(() => {
    const initial = loadScripts();
    return initial.length > 0 ? initial[0].id : null;
  });
  const [injection, setInjection] = useState<InjectionStatus>({ isRunning: false });
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [shizukuBanner, setShizukuBanner] = useState<ShizukuBannerState | null>(null);
  const [shizukuDialogOpen, setShizukuDialogOpen] = useState(false);

  const activeHandleRef = useRef<LuaExecutionHandle | null>(null);
  const stopRequestedRef = useRef(false);
  const runGenRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const shizukuTimerRef = useRef<number | null>(null);

  // Sync accent CSS variable
  useEffect(() => {
    const color = ACCENT_OPTIONS[settings.accent].color;
    document.documentElement.style.setProperty('--accent-color', color);
  }, [settings.accent]);

  // Cleanup active Lua execution on unmount
  useEffect(() => {
    return () => {
      activeHandleRef.current?.cancel();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (shizukuTimerRef.current !== null) {
        window.clearTimeout(shizukuTimerRef.current);
      }
    };
  }, []);

  const showMessage = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const appendConsole = useCallback(
    (stream: 'stdout' | 'stderr' | 'system', message: string) => {
      const entry: ConsoleEntry = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        stream,
        message,
        timestamp: Date.now(),
      };
      setConsoleEntries((prev) => {
        const combined = [...prev, entry];
        return combined.length > 250 ? combined.slice(combined.length - 250) : combined;
      });
    },
    []
  );

  const privilege = useMemo(
    () => evaluatePrivileges(settings.privilegeMode, simEnv),
    [settings.privilegeMode, simEnv]
  );

  const games = useMemo(
    () => inspectGames(privilege, simEnv, settings.targetPackage),
    [privilege, simEnv, settings.targetPackage]
  );

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleUpdateSimEnv = (next: SimulatedEnvConfig) => {
    setSimEnv(next);
    saveSimEnv(next);
  };

  const handleImportText = (name: string, content: string) => {
    try {
      const { scripts: next, created } = createScriptFromText(scripts, name, content);
      setScripts(next);
      setSelectedScriptId(created.id);
    } catch (err) {
      showMessage(err instanceof Error ? err.message : 'Error al guardar el script.');
    }
  };

  const handleRenameScript = (script: LuaScript, newName: string) => {
    try {
      const { scripts: next, updated } = renameScriptItem(scripts, script, newName);
      setScripts(next);
      setSelectedScriptId(updated.id);
    } catch (err) {
      showMessage(err instanceof Error ? err.message : 'No se pudo renombrar el script.');
    }
  };

  const handleUpdateScriptContent = (script: LuaScript, content: string) => {
    try {
      const { scripts: next, updated } = updateScriptContentItem(scripts, script, content);
      setScripts(next);
      setSelectedScriptId(updated.id);
    } catch (err) {
      showMessage(err instanceof Error ? err.message : 'No se pudo actualizar el script.');
    }
  };

  const handleDeleteScript = (script: LuaScript) => {
    const next = deleteScriptItem(scripts, script.id);
    setScripts(next);
    if (selectedScriptId === script.id) {
      setSelectedScriptId(next.length > 0 ? next[0].id : null);
    }
  };

  const handleRefreshEnv = () => {
    const latestPriv = evaluatePrivileges(settings.privilegeMode, simEnv);
    logWithLevel(settings.logLevel, 'debug', 'Environment', `Estado actualizado: ${latestPriv.active}`);
  };

  const showShizukuBanner = useCallback(
    (banner: Omit<ShizukuBannerState, 'id'>, autoDismissMs = 5500) => {
      setShizukuBanner({ ...banner, id: Date.now() });
      if (shizukuTimerRef.current !== null) {
        window.clearTimeout(shizukuTimerRef.current);
        shizukuTimerRef.current = null;
      }
      if (autoDismissMs > 0) {
        shizukuTimerRef.current = window.setTimeout(() => {
          setShizukuBanner(null);
          shizukuTimerRef.current = null;
        }, autoDismissMs);
      }
    },
    []
  );

  const handleTriggerShizuku = useCallback(
    (overrideSim?: SimulatedEnvConfig) => {
      const target = overrideSim ?? simEnv;
      if (!target.shizukuInstalled || !target.shizukuRunning) {
        showShizukuBanner(
          {
            variant: 'stopped',
            title: 'Servicio Shizuku detenido',
            body: 'Shizuku no está en ejecución. Inicia el servicio Binder para autorizar Lua6.',
          },
          0
        );
        return;
      }

      if (!target.shizukuPermissionGranted) {
        showShizukuBanner(
          {
            variant: 'request',
            title: 'Solicitud de permiso de Shizuku',
            body: 'Lua6 solicita acceso al servicio Binder (UID 2000).',
          },
          0
        );
        setShizukuDialogOpen(true);
        return;
      }

      showShizukuBanner(
        {
          variant: 'connected',
          title: 'Shizuku en ejecución',
          body: 'Lua6 autorizado · Servicio Binder conectado (UID 2000).',
        },
        5500
      );
    },
    [simEnv, showShizukuBanner]
  );

  const handleStartShizukuService = () => {
    const next = { ...simEnv, shizukuInstalled: true, shizukuRunning: true };
    handleUpdateSimEnv(next);
    handleTriggerShizuku(next);
  };

  const handleShizukuAllow = () => {
    setShizukuDialogOpen(false);
    const next = {
      ...simEnv,
      shizukuInstalled: true,
      shizukuRunning: true,
      shizukuPermissionGranted: true,
    };
    handleUpdateSimEnv(next);
    appendConsole('system', 'Shizuku conectado y autorizado');
    showShizukuBanner(
      {
        variant: 'connected',
        title: 'Permiso de Shizuku concedido',
        body: 'Lua6 autorizado mediante Shizuku (UID 2000).',
      },
      5000
    );
  };

  const handleShizukuDeny = () => {
    setShizukuDialogOpen(false);
    const next = { ...simEnv, shizukuPermissionGranted: false };
    handleUpdateSimEnv(next);
    appendConsole('system', 'Permiso de Shizuku denegado.');
    showShizukuBanner(
      {
        variant: 'denied',
        title: 'Permiso de Shizuku denegado',
        body: 'Concede acceso en Shizuku para usar privilegios sin Root.',
      },
      5000
    );
  };

  const handleShizukuRevoke = () => {
    const next = { ...simEnv, shizukuPermissionGranted: false };
    handleUpdateSimEnv(next);
    appendConsole('system', 'Permiso de Shizuku revocado');
    showShizukuBanner(
      {
        variant: 'request',
        title: 'Permiso de Shizuku revocado',
        body: 'Pulsa Permitir siempre para volver a autorizar Lua6.',
      },
      0
    );
  };

  const handleRequestBatteryExclusion = () => {
    const next = { ...simEnv, batteryIgnored: true };
    handleUpdateSimEnv(next);
    showMessage('Exclusión de optimización de batería activada.');
  };

  const handleStop = useCallback(() => {
    runGenRef.current += 1;
    stopRequestedRef.current = true;
    activeHandleRef.current?.cancel();
    activeHandleRef.current = null;
    const reason = 'Detenido manualmente desde notificación o interfaz';
    setInjection((prev) => ({
      isRunning: false,
      activeScriptName: prev.activeScriptName,
      targetPackage: prev.targetPackage,
      lastReason: reason,
    }));
    appendConsole('system', reason);
    logWithLevel(settings.logLevel, 'info', 'Service', `Ejecución detenida: ${reason}`);
  }, [appendConsole, settings.logLevel]);

  const handleInject = async (script: LuaScript) => {
    if (privilege.active === 'none') {
      showMessage(privilege.message);
      return;
    }
    const targetGame = games.find((g) => g.packageName === settings.targetPackage);
    if (!targetGame || !targetGame.installed) {
      showMessage('El paquete destino no está instalado en el dispositivo.');
      return;
    }
    if (!targetGame.isRunning) {
      showMessage(`El proceso de ${targetGame.displayName} no está en ejecución.`);
      return;
    }

    const gen = ++runGenRef.current;
    stopRequestedRef.current = false;
    activeHandleRef.current?.cancel();

    appendConsole('system', `Iniciando ${script.name} sobre ${targetGame.packageName}`);
    setInjection({
      isRunning: true,
      activeScriptName: script.name,
      targetPackage: targetGame.packageName,
    });

    const maxRetries = settings.keepAliveInBackground
      ? Math.min(5, Math.max(0, settings.watchdogRetries))
      : 0;
    let attempt = 0;

    while (!stopRequestedRef.current && runGenRef.current === gen) {
      logWithLevel(
        settings.logLevel,
        'info',
        'Watchdog',
        `Iniciando motor Lua embebido (intento ${attempt + 1}/${maxRetries + 1})`
      );

      const handle = runSandboxedLua(script.name, script.content, {
        targetPackage: targetGame.packageName,
        onConsole: (stream, message) => {
          if (runGenRef.current === gen) {
            appendConsole(stream, message);
          }
        },
        readVirtualFile,
        writeVirtualFile,
        readAsset: (name) => (name === 'demo_sandbox.lua' ? DEMO_SANDBOX_LUA : null),
      });
      activeHandleRef.current = handle;

      const result = await handle.promise;
      if (stopRequestedRef.current || runGenRef.current !== gen) {
        break;
      }

      if (result.ok) {
        const reason = 'Script finalizado correctamente';
        setInjection({
          isRunning: false,
          activeScriptName: script.name,
          targetPackage: targetGame.packageName,
          lastReason: reason,
        });
        appendConsole('system', reason);
        break;
      }

      if (attempt >= maxRetries) {
        const reason = 'Límite de reintentos alcanzado tras error en el script';
        setInjection({
          isRunning: false,
          activeScriptName: script.name,
          targetPackage: targetGame.packageName,
          lastReason: reason,
        });
        appendConsole('system', reason);
        break;
      }

      attempt += 1;
      const backoffMs = Math.min(16000, 1000 * (1 << (attempt - 1)));
      logWithLevel(settings.logLevel, 'warn', 'Watchdog', `Reintentando en ${backoffMs} ms...`);
      appendConsole('system', `Reintentando (${attempt}/${maxRetries}) en ${backoffMs} ms...`);

      await new Promise<void>((res) => {
        window.setTimeout(res, backoffMs);
      });
    }

    if (runGenRef.current === gen) {
      activeHandleRef.current = null;
    }
  };

  return (
    <div className="h-dvh w-full overflow-hidden relative">
      {screen === 'home' ? (
        <HomeScreen
          settings={settings}
          scripts={scripts}
          selectedScriptId={selectedScriptId}
          privilege={privilege}
          games={games}
          injection={injection}
          consoleEntries={consoleEntries}
          onOpenSettings={() => setScreen('settings')}
          onSelectScript={setSelectedScriptId}
          onImportText={handleImportText}
          onRenameScript={handleRenameScript}
          onUpdateScriptContent={handleUpdateScriptContent}
          onDeleteScript={handleDeleteScript}
          onRefreshEnv={handleRefreshEnv}
          onAuthorizeShizuku={() => handleTriggerShizuku()}
          onClearConsole={() => setConsoleEntries([])}
          onInject={handleInject}
          onStop={handleStop}
          onShowMessage={showMessage}
        />
      ) : (
        <SettingsScreen
          settings={settings}
          simEnv={simEnv}
          onBack={() => setScreen('home')}
          onUpdateSettings={handleUpdateSettings}
          onUpdateSimEnv={handleUpdateSimEnv}
          onRequestBatteryExclusion={handleRequestBatteryExclusion}
          onTriggerShizuku={handleTriggerShizuku}
        />
      )}

      <ShizukuHeadsUpNotification
        notification={shizukuBanner}
        onDismiss={() => setShizukuBanner(null)}
        onStartService={handleStartShizukuService}
        onOpenPermissionDialog={() => setShizukuDialogOpen(true)}
        onAllow={handleShizukuAllow}
        onDeny={handleShizukuDeny}
        onRevoke={handleShizukuRevoke}
      />

      <ShizukuPermissionDialog
        open={shizukuDialogOpen}
        onAllow={handleShizukuAllow}
        onDeny={handleShizukuDeny}
        onClose={() => setShizukuDialogOpen(false)}
      />

      {toastMessage && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-[14px] bg-[#1C1C1E] dark:bg-[#2C2C2E] text-white text-[13.5px] font-medium shadow-lg max-w-[90vw] text-center pointer-events-none">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
