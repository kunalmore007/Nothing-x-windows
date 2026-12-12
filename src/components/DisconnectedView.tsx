import React from 'react';
import { Bluetooth, RefreshCw } from 'lucide-react';
import { NOTHING_DEVICES } from '../data/devices';
import type { ConnectionStatus, GraphicsMode } from '../types/nothing';

interface DisconnectedViewProps {
  sectionTitle: string;
  connection: ConnectionStatus;
  graphicsMode: GraphicsMode;
  onConnectBluetooth: () => void;
  onScanWindowsBluetooth: () => void;
  onEnableDemoMode: () => void;
}

export const DisconnectedView: React.FC<DisconnectedViewProps> = ({
  sectionTitle,
  connection,
  graphicsMode,
  onConnectBluetooth,
  onScanWindowsBluetooth,
  onEnableDemoMode,
}) => {
  const surfaceClass = graphicsMode === 'acrylic' ? 'nx-surface' : 'nx-surface-lite';

  return (
    <div className="flex min-h-[520px] flex-col items-center justify-center py-8 text-center">
      <div className={`w-full max-w-lg rounded-2xl p-8 space-y-6 ${surfaceClass}`}>
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.1] bg-white/[0.04] text-zinc-300">
          <Bluetooth className="h-6 w-6" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-semibold tracking-tight text-white">
            No device connected
          </h1>
          <p className="text-sm leading-relaxed text-zinc-400">
            Pair and connect your Nothing or CMF earbuds in Windows Bluetooth settings to access{' '}
            {sectionTitle.toLowerCase()} controls. Nothing X will detect your active model
            automatically.
          </p>
        </div>

        {connection.lastError && (
          <p className="rounded-xl border border-[#D71921]/30 bg-[#D71921]/10 px-4 py-2.5 text-xs text-[#ff8a90]">
            {connection.lastError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={onConnectBluetooth}
            disabled={connection.connecting}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Bluetooth className="h-4 w-4" />
            <span>{connection.connecting ? 'Connecting...' : 'Connect Bluetooth (RFCOMM)'}</span>
          </button>

          <button
            type="button"
            onClick={onScanWindowsBluetooth}
            disabled={connection.scanning}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.1] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${connection.scanning ? 'animate-spin' : ''}`} />
            <span>{connection.scanning ? 'Scanning...' : 'Scan Windows Bluetooth'}</span>
          </button>
        </div>

        <div className="border-t border-white/[0.07] pt-5 space-y-3">
          <div className="text-xs text-zinc-500">
            {NOTHING_DEVICES.map((d, idx) => (
              <React.Fragment key={d.id}>
                <span>{d.name}</span>
                {idx < NOTHING_DEVICES.length - 1 && (
                  <span aria-hidden="true" className="mx-1.5 text-zinc-700">
                    ·
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>

          <button
            type="button"
            onClick={onEnableDemoMode}
            className="text-xs font-medium text-zinc-400 underline decoration-zinc-700 underline-offset-4 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            Explore interface in Demo Mode
          </button>
        </div>
      </div>
    </div>
  );
};
