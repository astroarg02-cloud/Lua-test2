import { ActivePrivilege } from '../types/domain';

interface StatusChipProps {
  privilege: ActivePrivilege;
  isScriptRunning: boolean;
  onTap: () => void;
}

export function StatusChip({ privilege, isScriptRunning, onTap }: StatusChipProps) {
  let color = '#8E8E93';
  let label = 'Sin privilegios';

  if (isScriptRunning) {
    color = '#007AFF';
    label = 'Script corriendo';
  } else if (privilege === 'root') {
    color = '#34C759';
    label = 'Root activo';
  } else if (privilege === 'shizuku') {
    color = '#FF9500';
    label = 'Shizuku conectado';
  }

  return (
    <button
      type="button"
      onClick={onTap}
      className="inline-flex items-center gap-[7px] px-3 py-1.5 rounded-[18px] transition-all duration-150 active:scale-95 cursor-pointer"
      style={{
        backgroundColor: `${color}29`,
        border: `0.8px solid ${color}73`,
      }}
    >
      <span
        className="w-2 h-2 rounded-full shrink-0"
        style={{ backgroundColor: color }}
      />
      <span
        className="text-[13px] font-semibold tracking-[-0.1px] leading-none"
        style={{ color }}
      >
        {label}
      </span>
    </button>
  );
}
