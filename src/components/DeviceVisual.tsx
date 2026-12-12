import React, { useState } from 'react';
import { Headphones } from 'lucide-react';
import type { AccentTone, AncMode, GraphicsMode, NothingDeviceSpec } from '../types/nothing';

interface DeviceVisualProps {
  device: NothingDeviceSpec;
  ancMode: AncMode;
  graphicsMode: GraphicsMode;
  accentTone: AccentTone;
  size?: 'lg' | 'sm';
}

export const DeviceVisual: React.FC<DeviceVisualProps> = ({
  device,
  ancMode,
  graphicsMode,
  accentTone,
  size = 'lg',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const glowStyle = (() => {
    if (graphicsMode === 'lite' || accentTone === 'off') return undefined;
    if (ancMode === 'anc') {
      return accentTone === 'crimson'
        ? 'radial-gradient(circle at 50% 48%, rgba(215, 25, 33, 0.22) 0%, rgba(215, 25, 33, 0.05) 45%, transparent 74%)'
        : 'radial-gradient(circle at 50% 48%, rgba(228, 228, 231, 0.14) 0%, rgba(228, 228, 231, 0.03) 45%, transparent 74%)';
    }
    if (ancMode === 'transparency') {
      return 'radial-gradient(circle at 50% 48%, rgba(228, 228, 231, 0.16) 0%, rgba(161, 161, 170, 0.04) 48%, transparent 74%)';
    }
    return 'radial-gradient(circle at 50% 48%, rgba(113, 113, 122, 0.1) 0%, transparent 70%)';
  })();

  const dims = size === 'lg' ? 'h-56 w-56 sm:h-64 sm:w-64' : 'h-14 w-14';

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0A0B0F] ${dims}`}
    >
      {glowStyle && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{ background: glowStyle }}
        />
      )}

      {!imgFailed ? (
        <img
          src={device.image}
          alt={device.name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="relative z-10 h-full w-full object-cover transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.02]"
        />
      ) : (
        <div className="relative z-10 flex flex-col items-center justify-center gap-2 text-zinc-400">
          <Headphones className={size === 'lg' ? 'h-12 w-12' : 'h-6 w-6'} strokeWidth={1.5} />
          {size === 'lg' && <span className="text-xs font-medium text-zinc-400">{device.name}</span>}
        </div>
      )}

      {/* Subtle glossy top edge highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
      />
    </div>
  );
};
