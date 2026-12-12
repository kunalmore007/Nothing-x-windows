import React, { useEffect, useState } from 'react';
import { Bluetooth, ChevronUp, Volume2, Wifi } from 'lucide-react';
import type {
  ConnectionStatus,
  DeviceRuntimeState,
  GraphicsMode,
  NothingDeviceSpec,
} from '../types/nothing';

interface WindowsTaskbarProps {
  windowOpen: boolean;
  trayOpen: boolean;
  device: NothingDeviceSpec | null;
  state: DeviceRuntimeState | null;
  connection: ConnectionStatus;
  graphicsMode: GraphicsMode;
  onToggleWindow: () => void;
  onToggleTray: () => void;
}

const NothingTrayGlyph: React.FC<{ active: boolean; connected: boolean }> = ({
  active,
  connected,
}) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <circle
      cx="12"
      cy="12"
      r="8.5"
      stroke={active ? '#FFFFFF' : connected ? '#D4D4D8' : '#71717A'}
      strokeWidth="1.75"
    />
    <circle
      cx="9.2"
      cy="12"
      r="2.2"
      fill={active ? '#FFFFFF' : connected ? '#D4D4D8' : '#71717A'}
    />
    <circle cx="15.2" cy="9.2" r="1.75" fill={connected ? '#D71921' : '#52525B'} />
    <path
      d="M14.2 14.8C15.5 14.8 16.5 13.8 16.5 12.5"
      stroke={active ? '#FFFFFF' : '#71717A'}
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

export const WindowsTaskbar: React.FC<WindowsTaskbarProps> = ({
  windowOpen,
  trayOpen,
  device,
  state,
  connection,
  graphicsMode,
  onToggleWindow,
  onToggleTray,
}) => {
  const [clock, setClock] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const isConnected = connection.mode !== 'disconnected' && device !== null && state !== null;
  const batteryLive = Boolean(connection.batteryLive || connection.mode === 'demo');

  const trayTooltip = !isConnected
    ? 'Nothing X · Not Connected'
    : !batteryLive
    ? `${connection.detectedName || device.name} · Connected`
    : device.capabilities.isOverEar
    ? `${connection.detectedName || device.name} · ${state.battery.left}%`
    : `${connection.detectedName || device.name} · L ${state.battery.left}% · R ${state.battery.right}% · Case ${state.battery.case}%`;

  const trayShortLabel = !isConnected
    ? 'Not Connected'
    : batteryLive
    ? device.capabilities.isOverEar
      ? `${state.battery.left}%`
      : `${Math.min(state.battery.left, state.battery.right)}%`
    : 'Connected';

  const barBg =
    graphicsMode === 'acrylic'
      ? 'bg-[#0C0E13]/85 backdrop-blur-xl border-t border-white/[0.08]'
      : 'bg-[#0E1015] border-t border-white/[0.09]';

  return (
    <footer
      aria-label="Windows Taskbar and System Tray"
      className={`fixed inset-x-0 bottom-0 z-40 flex h-12 items-center justify-between px-4 ${barBg}`}
    >
      <div className="hidden w-40 sm:flex items-center text-xs text-zinc-500">
        <span className="truncate">Windows Tray</span>
      </div>

      {/* Center: Pinned Nothing X Application Icon */}
      <div className="flex items-center justify-center gap-1.5">
        <button
          type="button"
          onClick={onToggleWindow}
          title={windowOpen ? 'Minimize Nothing X' : 'Restore Nothing X'}
          className={`relative flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D71921] ${
            windowOpen
              ? 'bg-white/[0.11] text-white'
              : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200'
          }`}
        >
          <NothingTrayGlyph active={windowOpen} connected={isConnected} />
          <span>Nothing X</span>
          <span
            aria-hidden="true"
            className={`absolute bottom-0.5 left-1/2 h-0.5 -translate-x-1/2 rounded-full transition-all duration-150 ${
              windowOpen ? 'w-5 bg-[#D71921]' : 'w-1.5 bg-zinc-500'
            }`}
          />
        </button>
      </div>

      {/* Right: Windows System Tray Notification Area */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleTray}
          aria-expanded={trayOpen}
          aria-label="Toggle Nothing X System Tray Quick Controls"
          title={trayTooltip}
          className={`flex h-9 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D71921] ${
            trayOpen
              ? 'border-white/25 bg-white/[0.14] text-white'
              : 'border-white/[0.08] bg-white/[0.04] text-zinc-200 hover:bg-white/[0.09]'
          }`}
        >
          <ChevronUp
            className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-150 ${
              trayOpen ? 'rotate-180 text-white' : ''
            }`}
          />
          <NothingTrayGlyph active={trayOpen} connected={isConnected} />
          <span className="hidden md:inline font-mono-tabular text-[11px] text-zinc-300">
            {trayShortLabel}
          </span>
        </button>

        <div
          aria-hidden="true"
          className="hidden sm:flex items-center gap-2.5 px-2 text-zinc-400"
        >
          <Bluetooth className="h-3.5 w-3.5" />
          <Wifi className="h-3.5 w-3.5" />
          <Volume2 className="h-3.5 w-3.5" />
        </div>

        <div className="pl-1 font-mono-tabular text-xs font-medium text-zinc-300 select-none">
          {clock}
        </div>
      </div>
    </footer>
  );
};
