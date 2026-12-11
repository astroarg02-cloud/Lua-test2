interface PillButtonProps {
  label: string;
  onClick?: () => void;
  backgroundColor: string;
  foregroundColor?: string;
  visualEnabled?: boolean;
  disabled?: boolean;
}

export function PillButton({
  label,
  onClick,
  backgroundColor,
  foregroundColor = '#FFFFFF',
  visualEnabled = true,
  disabled = false,
}: PillButtonProps) {
  const active = !disabled && visualEnabled;

  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className="w-full h-[52px] rounded-[26px] flex items-center justify-center text-[16px] font-semibold tracking-[-0.2px] transition-all duration-150 active:scale-[0.98] cursor-pointer disabled:cursor-default"
      style={{
        backgroundColor,
        color: foregroundColor,
        opacity: active ? 1 : 0.42,
      }}
    >
      {label}
    </button>
  );
}
