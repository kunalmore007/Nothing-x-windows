import React from 'react';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  compact?: boolean;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  label,
  disabled = false,
  compact = false,
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex shrink-0 items-center rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D71921] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0C0E12] ${
        compact ? 'h-5 w-9' : 'h-6 w-11'
      } ${
        disabled
          ? 'cursor-not-allowed opacity-40 border-white/10 bg-white/5'
          : checked
          ? 'cursor-pointer border-[#D71921]/70 bg-[#D71921]'
          : 'cursor-pointer border-white/15 bg-white/[0.08] hover:bg-white/[0.12]'
      }`}
    >
      <span
        className={`pointer-events-none block rounded-full bg-white shadow-sm transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          compact ? 'h-3.5 w-3.5' : 'h-4 w-4'
        } ${
          checked
            ? compact
              ? 'translate-x-[18px]'
              : 'translate-x-[22px]'
            : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
};
