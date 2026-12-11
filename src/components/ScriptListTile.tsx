import { useRef } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { formatScriptSize, LuaScript } from '../types/domain';

interface ScriptListTileProps {
  script: LuaScript;
  selected: boolean;
  onSelect: () => void;
  onRename: () => void;
  onEditCode: () => void;
  onDelete: () => void;
}

export function ScriptListTile({
  script,
  selected,
  onSelect,
  onRename,
  onEditCode,
  onDelete,
}: ScriptListTileProps) {
  const longPressTimer = useRef<number | null>(null);

  const date = new Date(script.modifiedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  const formattedDate = `${pad(date.getDate())}/${pad(date.getMonth() + 1)} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;

  const startLongPress = () => {
    longPressTimer.current = window.setTimeout(() => {
      longPressTimer.current = null;
      onRename();
    }, 550);
  };

  const cancelLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  return (
    <div
      onClick={onSelect}
      onPointerDown={startLongPress}
      onPointerUp={cancelLongPress}
      onPointerLeave={cancelLongPress}
      onContextMenu={(e) => {
        e.preventDefault();
        onRename();
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className="group flex items-center px-4 py-[13px] transition-colors duration-150 cursor-pointer select-none"
      style={{
        backgroundColor: selected
          ? 'color-mix(in srgb, var(--accent-color) 8%, transparent)'
          : 'transparent',
      }}
    >
      <div
        className="w-5 h-5 rounded-full shrink-0 transition-all duration-150"
        style={{
          border: selected
            ? '6px solid var(--accent-color)'
            : '1.5px solid var(--text-subtle)',
        }}
      />
      <div className="ml-3.5 min-w-0 flex-1">
        <div className="text-[15px] font-semibold tracking-[-0.1px] truncate">
          {script.name}
        </div>
        <div className="text-[12px] mt-0.5" style={{ color: 'var(--text-subtle)' }}>
          {formatScriptSize(script.sizeBytes)} &nbsp;-&nbsp; {formattedDate}
        </div>
      </div>
      <div
        className="flex items-center gap-1 ml-2 shrink-0"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onEditCode}
          title="Ver / Editar código"
          aria-label={`Editar código de ${script.name}`}
          className="px-2 py-1 text-[11px] font-semibold rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          style={{ color: 'var(--accent-color)' }}
        >
          Ver
        </button>
        <button
          type="button"
          onClick={onRename}
          title="Renombrar"
          aria-label={`Renombrar ${script.name}`}
          className="p-1.5 rounded-lg transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          style={{ color: 'var(--text-subtle)' }}
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          title="Eliminar"
          aria-label={`Eliminar ${script.name}`}
          className="p-1.5 rounded-lg transition-colors hover:bg-[#FF3B30]/12 cursor-pointer"
          style={{ color: '#FF3B30' }}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
