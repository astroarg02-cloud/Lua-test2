import { RefreshCw } from 'lucide-react';
import { GameInfo } from '../types/domain';

interface TargetGameCardProps {
  game: GameInfo | undefined;
  fallbackPackage: string;
  onRefresh: () => void;
}

export function TargetGameCard({ game, fallbackPackage, onRefresh }: TargetGameCardProps) {
  const title = game?.displayName ?? fallbackPackage;
  const installed = game?.installed ?? false;
  const running = game?.isRunning ?? false;

  return (
    <div
      className="rounded-2xl p-4"
      style={{ backgroundColor: 'var(--bg-surface)' }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[16px] font-semibold tracking-[-0.2px] truncate">
            Objetivo: {title}
          </div>
          <div
            className="text-[13px] mt-0.5 truncate"
            style={{ color: 'var(--text-subtle)' }}
          >
            {game?.packageName ?? fallbackPackage}
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          title="Actualizar estado"
          aria-label="Actualizar estado"
          className="p-2 -mr-1 -mt-1 rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/10 active:scale-90 cursor-pointer"
        >
          <RefreshCw className="w-[18px] h-[18px]" style={{ color: 'var(--text-subtle)' }} />
        </button>
      </div>

      <div
        className="my-2.5 h-[0.5px] w-full"
        style={{ backgroundColor: 'var(--border-divider)' }}
      />

      {!installed ? (
        <div className="text-[13px]" style={{ color: 'var(--text-subtle)' }}>
          Aplicación no instalada en el dispositivo.
        </div>
      ) : (
        <div className="space-y-1">
          <InfoRow
            label="Versión"
            value={`${game?.versionName ?? '-'} (${game?.versionCode ?? '-'})`}
          />
          <InfoRow
            label="Proceso"
            value={running ? `Activo (PID ${game?.pid ?? '-'})` : 'Detenido'}
            valueColor={running ? '#34C759' : undefined}
          />
          <InfoRow
            label="Ruta APK"
            value={game?.apkPath ?? 'No disponible'}
          />
        </div>
      )}
    </div>
  );
}

function InfoRow({
  label,
  value,
  valueColor,
}: {
  label: string;
  value: string;
  valueColor?: string;
}) {
  return (
    <div className="flex items-start text-[13px]">
      <span className="w-[72px] shrink-0" style={{ color: 'var(--text-subtle)' }}>
        {label}
      </span>
      <span
        className="flex-1 font-medium break-all line-clamp-2"
        style={{ color: valueColor ?? 'var(--text-primary)' }}
      >
        {value}
      </span>
    </div>
  );
}
