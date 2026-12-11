import { useEffect, useState } from 'react';
import { LuaScript } from '../types/domain';

export function ImportMenuSheet({
  open,
  onClose,
  onPickFile,
  onOpenPaste,
}: {
  open: boolean;
  onClose: () => void;
  onPickFile: () => void;
  onOpenPaste: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-[18px] py-2 pb-6 animate-[fadeIn_150ms_ease-out]"
        style={{ backgroundColor: 'var(--bg-surface)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => {
            onClose();
            onPickFile();
          }}
          className="w-full py-3.5 text-[15px] font-medium text-center transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
        >
          Importar archivo .lua
        </button>
        <div
          className="h-[0.5px] w-full"
          style={{ backgroundColor: 'var(--border-divider)' }}
        />
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenPaste();
          }}
          className="w-full py-3.5 text-[15px] font-medium text-center transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
        >
          Pegar código desde texto
        </button>
      </div>
    </div>
  );
}

export function PasteScriptDialog({
  open,
  onClose,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (name: string, code: string) => void;
}) {
  const [name, setName] = useState('nuevo_script.lua');
  const [code, setCode] = useState('');

  useEffect(() => {
    if (open) {
      setName('nuevo_script.lua');
      setCode('');
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-[18px] p-5 shadow-xl"
        style={{ backgroundColor: 'var(--bg-surface)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-[18px] font-semibold mb-3">Nuevo script Lua</h2>
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] mb-1" style={{ color: 'var(--text-subtle)' }}>
              Nombre del archivo
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-[14px] outline-none border"
              style={{
                backgroundColor: 'var(--bg-console)',
                borderColor: 'var(--border-divider)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label className="block text-[12px] mb-1" style={{ color: 'var(--text-subtle)' }}>
              Código Lua
            </label>
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              rows={7}
              placeholder='print("Hola desde Lua6")'
              className="w-full px-3 py-2 rounded-xl font-mono text-[12.5px] outline-none border resize-y"
              style={{
                backgroundColor: 'var(--bg-console)',
                borderColor: 'var(--border-divider)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-[14px] font-medium rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ color: 'var(--text-subtle)' }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onSave(name, code)}
            className="px-4 py-2 text-[14px] font-semibold rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ color: 'var(--accent-color)' }}
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

export function EditScriptDialog({
  script,
  onClose,
  onSave,
}: {
  script: LuaScript | null;
  onClose: () => void;
  onSave: (script: LuaScript, content: string) => void;
}) {
  const [content, setContent] = useState('');

  useEffect(() => {
    if (script) setContent(script.content);
  }, [script]);

  if (!script) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-[18px] p-5 shadow-xl"
        style={{ backgroundColor: 'var(--bg-surface)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-[17px] font-semibold mb-1 truncate">{script.name}</h2>
        <p className="text-[12px] mb-3" style={{ color: 'var(--text-subtle)' }}>
          Editor de script Lua (sandbox)
        </p>
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={11}
          spellCheck={false}
          className="w-full px-3 py-2.5 rounded-xl font-mono text-[12.5px] leading-[1.4] outline-none border resize-y"
          style={{
            backgroundColor: 'var(--bg-console)',
            borderColor: 'var(--border-divider)',
            color: 'var(--text-primary)',
          }}
        />
        <div className="flex justify-end gap-2 mt-4">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-[14px] font-medium rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ color: 'var(--text-subtle)' }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onSave(script, content)}
            className="px-4 py-2 text-[14px] font-semibold rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ color: 'var(--accent-color)' }}
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

export function RenameScriptDialog({
  script,
  onClose,
  onSave,
}: {
  script: LuaScript | null;
  onClose: () => void;
  onSave: (script: LuaScript, newName: string) => void;
}) {
  const [name, setName] = useState('');

  useEffect(() => {
    if (script) setName(script.name);
  }, [script]);

  if (!script) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-[18px] p-5 shadow-xl"
        style={{ backgroundColor: 'var(--bg-surface)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-[18px] font-semibold mb-3">Renombrar script</h2>
        <label className="block text-[12px] mb-1" style={{ color: 'var(--text-subtle)' }}>
          Nuevo nombre
        </label>
        <input
          type="text"
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onSave(script, name);
          }}
          className="w-full px-3 py-2 rounded-xl text-[14px] outline-none border"
          style={{
            backgroundColor: 'var(--bg-console)',
            borderColor: 'var(--border-divider)',
            color: 'var(--text-primary)',
          }}
        />
        <div className="flex justify-end gap-2 mt-4">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-[14px] font-medium rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ color: 'var(--text-subtle)' }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onSave(script, name)}
            className="px-4 py-2 text-[14px] font-semibold rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ color: 'var(--accent-color)' }}
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

export function BatteryDialog({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-[18px] p-5 shadow-xl"
        style={{ backgroundColor: 'var(--bg-surface)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-[18px] font-semibold mb-2">Optimización de batería</h2>
        <p className="text-[14px] leading-relaxed" style={{ color: 'var(--text-subtle)' }}>
          Mientras el juego está en primer plano, Android puede limitar o cerrar servicios en
          segundo plano para ahorrar energía. Excluir esta aplicación evita que el script se
          detenga de forma inesperada.
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-[14px] font-medium rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ color: 'var(--text-subtle)' }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onConfirm();
            }}
            className="px-4 py-2 text-[14px] font-semibold rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ color: 'var(--accent-color)' }}
          >
            Continuar
          </button>
        </div>
      </div>
    </div>
  );
}
