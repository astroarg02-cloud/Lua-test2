import { useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  ACCENT_OPTIONS,
  AppSettings,
  ConsoleEntry,
  GameInfo,
  InjectionStatus,
  LuaScript,
  PrivilegeStatus,
} from '../types/domain';
import { ConsolePanel } from '../components/ConsolePanel';
import {
  EditScriptDialog,
  ImportMenuSheet,
  PasteScriptDialog,
  RenameScriptDialog,
} from '../components/Modals';
import { PillButton } from '../components/PillButton';
import { ScriptListTile } from '../components/ScriptListTile';
import { StatusChip } from '../components/StatusChip';
import { TargetGameCard } from '../components/TargetGameCard';

interface HomeScreenProps {
  settings: AppSettings;
  scripts: LuaScript[];
  selectedScriptId: string | null;
  privilege: PrivilegeStatus;
  games: GameInfo[];
  injection: InjectionStatus;
  consoleEntries: ConsoleEntry[];
  onOpenSettings: () => void;
  onSelectScript: (id: string) => void;
  onImportText: (name: string, content: string) => void;
  onRenameScript: (script: LuaScript, newName: string) => void;
  onUpdateScriptContent: (script: LuaScript, content: string) => void;
  onDeleteScript: (script: LuaScript) => void;
  onRefreshEnv: () => void;
  onAuthorizeShizuku: () => void;
  onClearConsole: () => void;
  onInject: (script: LuaScript) => void;
  onStop: () => void;
  onShowMessage: (msg: string) => void;
}

export function HomeScreen({
  settings,
  scripts,
  selectedScriptId,
  privilege,
  games,
  injection,
  consoleEntries,
  onOpenSettings,
  onSelectScript,
  onImportText,
  onRenameScript,
  onUpdateScriptContent,
  onDeleteScript,
  onRefreshEnv,
  onAuthorizeShizuku,
  onClearConsole,
  onInject,
  onStop,
  onShowMessage,
}: HomeScreenProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importSheetOpen, setImportSheetOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<LuaScript | null>(null);
  const [editTarget, setEditTarget] = useState<LuaScript | null>(null);

  const accentColor = ACCENT_OPTIONS[settings.accent].color;
  const targetGame = games.find((g) => g.packageName === settings.targetPackage);
  const selectedScript = scripts.find((s) => s.id === selectedScriptId) ?? null;

  const canInject =
    !injection.isRunning &&
    selectedScript !== null &&
    privilege.active !== 'none' &&
    Boolean(targetGame?.installed) &&
    Boolean(targetGame?.isRunning);

  let blockerReason: string | null = null;
  if (!injection.isRunning) {
    if (privilege.active === 'none') {
      blockerReason = privilege.message;
    } else if (selectedScript === null) {
      blockerReason = 'Añade o selecciona un script Lua para continuar.';
    } else if (!targetGame?.installed) {
      blockerReason = `El paquete ${
        targetGame?.displayName ?? settings.targetPackage
      } no está instalado.`;
    } else if (!targetGame?.isRunning) {
      blockerReason = `Abre ${
        targetGame?.displayName ?? settings.targetPackage
      } para activar su proceso.`;
    }
  }

  const handlePrivilegeTap = () => {
    if (
      settings.privilegeMode === 'shizuku' ||
      privilege.active === 'shizuku' ||
      (privilege.shizukuRunning && !privilege.shizukuPermissionGranted) ||
      (!privilege.rootAvailable && !privilege.shizukuRunning)
    ) {
      onAuthorizeShizuku();
    } else {
      onRefreshEnv();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      onImportText(file.name, content);
    } catch {
      onShowMessage('No se pudo leer el archivo seleccionado.');
    }
  };

  return (
    <div className="flex flex-col h-full w-full max-w-lg mx-auto">
      <input
        ref={fileInputRef}
        type="file"
        accept=".lua,.txt,text/plain"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* AppBar */}
      <header
        className="h-[62px] shrink-0 px-3.5 flex items-center justify-between"
        style={{ backgroundColor: 'var(--bg-scaffold)' }}
      >
        <div className="w-10 flex items-center">
          <img
            src="/app_icon.png"
            alt="Lua6"
            className="w-[34px] h-[34px] rounded-[10px] object-cover"
          />
        </div>
        <div className="text-center leading-tight">
          <div className="text-[17px] font-semibold tracking-[-0.2px]">Lua6</div>
          <div
            className="text-[11.5px] font-medium tracking-[0.2px]"
            style={{ color: 'var(--text-subtle)' }}
          >
            𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺®
          </div>
        </div>
        <div className="w-10 flex items-center justify-end">
          <button
            type="button"
            onClick={onOpenSettings}
            title="Ajustes"
            aria-label="Ajustes"
            className="p-2 rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/10 active:scale-90 cursor-pointer"
          >
            <SlidersHorizontal className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Scrollable Body */}
      <main className="flex-1 overflow-y-auto px-4 pt-2 pb-5">
        <div className="flex items-center justify-between">
          <StatusChip
            privilege={privilege.active}
            isScriptRunning={injection.isRunning}
            onTap={handlePrivilegeTap}
          />
          <button
            type="button"
            onClick={() => setImportSheetOpen(true)}
            className="text-[14px] font-semibold px-2.5 py-1.5 rounded-lg transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ color: 'var(--accent-color)' }}
          >
            Añadir script
          </button>
        </div>

        {privilege.active === 'none' && (
          <div
            className="mt-2.5 rounded-2xl p-3.5 flex items-center gap-2"
            style={{ backgroundColor: 'var(--bg-surface)' }}
          >
            <p className="flex-1 text-[13px] leading-snug">{privilege.message}</p>
            {privilege.shizukuRunning && !privilege.shizukuPermissionGranted && (
              <button
                type="button"
                onClick={onAuthorizeShizuku}
                className="text-[13px] font-semibold px-2.5 py-1.5 rounded-lg shrink-0 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                style={{ color: 'var(--accent-color)' }}
              >
                Autorizar
              </button>
            )}
          </div>
        )}

        <div className="mt-3.5">
          <TargetGameCard
            game={targetGame}
            fallbackPackage={settings.targetPackage}
            onRefresh={onRefreshEnv}
          />
        </div>

        <div className="mt-[18px]">
          <div
            className="pl-1 pb-2 text-[12px] font-semibold tracking-[0.6px]"
            style={{ color: 'var(--text-subtle)' }}
          >
            SCRIPTS GUARDADOS
          </div>
          <div
            className="rounded-2xl overflow-hidden"
            style={{ backgroundColor: 'var(--bg-surface)' }}
          >
            {scripts.length === 0 ? (
              <div
                className="p-6 text-center text-[14px]"
                style={{ color: 'var(--text-subtle)' }}
              >
                No hay scripts. Usa &quot;Añadir script&quot; para importar o pegar código Lua.
              </div>
            ) : (
              <div>
                {scripts.map((script, idx) => (
                  <div key={script.id}>
                    {idx > 0 && (
                      <div
                        className="h-[0.5px] ml-[50px]"
                        style={{ backgroundColor: 'var(--border-divider)' }}
                      />
                    )}
                    <ScriptListTile
                      script={script}
                      selected={script.id === selectedScript?.id}
                      onSelect={() => onSelectScript(script.id)}
                      onRename={() => setRenameTarget(script)}
                      onEditCode={() => setEditTarget(script)}
                      onDelete={() => onDeleteScript(script)}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="mt-[18px]">
          <ConsolePanel entries={consoleEntries} onClear={onClearConsole} />
        </div>
      </main>

      {/* Bottom Action Bar */}
      <footer
        className="shrink-0 px-4 pt-2.5 pb-4"
        style={{
          borderTop: '0.5px solid var(--border-divider)',
          backgroundColor: 'var(--bg-scaffold)',
        }}
      >
        {blockerReason && (
          <p
            className="text-center text-[12px] mb-2 leading-snug"
            style={{ color: 'var(--text-subtle)' }}
          >
            {blockerReason}
          </p>
        )}
        <div className="flex items-center gap-3">
          <div className="flex-1">
            <PillButton
              label="Inyectar"
              backgroundColor={accentColor}
              visualEnabled={canInject}
              disabled={injection.isRunning}
              onClick={() => {
                if (!selectedScript || !canInject) {
                  onRefreshEnv();
                  if (blockerReason) onShowMessage(blockerReason);
                  return;
                }
                onInject(selectedScript);
              }}
            />
          </div>
          {injection.isRunning && (
            <div className="flex-1">
              <PillButton
                label="Detener"
                backgroundColor="#FF3B30"
                onClick={onStop}
              />
            </div>
          )}
        </div>
      </footer>

      <ImportMenuSheet
        open={importSheetOpen}
        onClose={() => setImportSheetOpen(false)}
        onPickFile={() => fileInputRef.current?.click()}
        onOpenPaste={() => setPasteOpen(true)}
      />

      <PasteScriptDialog
        open={pasteOpen}
        onClose={() => setPasteOpen(false)}
        onSave={(name, code) => {
          setPasteOpen(false);
          onImportText(name, code);
        }}
      />

      <RenameScriptDialog
        script={renameTarget}
        onClose={() => setRenameTarget(null)}
        onSave={(script, newName) => {
          setRenameTarget(null);
          onRenameScript(script, newName);
        }}
      />

      <EditScriptDialog
        script={editTarget}
        onClose={() => setEditTarget(null)}
        onSave={(script, content) => {
          setEditTarget(null);
          onUpdateScriptContent(script, content);
        }}
      />
    </div>
  );
}
