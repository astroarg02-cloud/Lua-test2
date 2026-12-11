import { useEffect, useRef } from 'react';
import { ConsoleEntry } from '../types/domain';

interface ConsolePanelProps {
  entries: ConsoleEntry[];
  onClear: () => void;
}

export function ConsolePanel({ entries, onClear }: ConsolePanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [entries.length]);

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{ backgroundColor: 'var(--bg-surface)' }}
    >
      <div className="flex items-center justify-between px-4 pt-3 pb-2">
        <span className="text-[15px] font-semibold">Consola</span>
        <button
          type="button"
          onClick={onClear}
          disabled={entries.length === 0}
          className="text-[13px] font-semibold px-2 py-1 rounded-lg transition-opacity cursor-pointer disabled:opacity-40 disabled:cursor-default"
          style={{ color: 'var(--accent-color)' }}
        >
          Limpiar
        </button>
      </div>
      <div
        className="h-[0.5px] w-full"
        style={{ backgroundColor: 'var(--border-divider)' }}
      />
      <div
        ref={scrollRef}
        className="h-[210px] p-3 overflow-y-auto font-mono text-[12px] leading-[1.35] select-text"
        style={{ backgroundColor: 'var(--bg-console)' }}
      >
        {entries.length === 0 ? (
          <div
            className="h-full flex items-center justify-center font-sans text-[13px]"
            style={{ color: 'var(--text-subtle)' }}
          >
            Sin salida registrada.
          </div>
        ) : (
          <div className="space-y-[3px]">
            {entries.map((entry) => {
              const color =
                entry.stream === 'stderr'
                  ? '#FF453A'
                  : entry.stream === 'system'
                  ? '#0A84FF'
                  : 'var(--text-stdout)';
              return (
                <div
                  key={entry.id}
                  className="whitespace-pre-wrap break-words"
                  style={{ color }}
                >
                  {entry.message}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
