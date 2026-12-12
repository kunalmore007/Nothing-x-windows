import React from 'react';
import {
  Bluetooth,
  Maximize2,
  Minimize2,
  RefreshCw,
  Volume2,
  VolumeX,
  Waves,
  Zap,
} from 'lucide-react';
import { EQ_PRESETS, NOTHING_DEVICES } from '../data/devices';
import type {
  AncIntensity,
  AncMode,
  AppPreferences,
  ConnectionStatus,
  DeviceRuntimeState,
  EqPresetId,
  NothingDeviceSpec,
} from '../types/nothing';
import { DeviceVisual } from './DeviceVisual';

interface TrayFlyoutProps {
  open: boolean;
  standalone?: boolean;
  windowOpen: boolean;
  device: NothingDeviceSpec | null;
  state: DeviceRuntimeState | null;
  preferences: AppPreferences;
  connection: ConnectionStatus;
  ringingSide: 'left' | 'right' | 'both' | null;
  onSelectDevice: (deviceId: string) => void;
  onSetAncMode: (mode: AncMode) => void;
  onSetAncIntensity: (intensity: AncIntensity) => void;
  onSelectEqPreset: (preset: EqPresetId) => void;
  onToggleBassEnhance: (val: boolean) => void;
  onToggleLowLatency: (val: boolean) => void;
  onToggleInEar: (val: boolean) => void;
  onToggleSpatial: (val: boolean) => void;
  onToggleRing: () => void;
  onToggleWindow: () => void;
  onToggleLiteMode: () => void;
  onConnectBluetooth: () => void;
  onScanWindowsBluetooth: () => void;
  onRefreshBattery?: () => void;
  onClose: () => void;
}

export const TrayFlyout: React.FC<TrayFlyoutProps> = ({
  open,
  standalone = false,
  windowOpen,
  device,
  state,
  preferences,
  connection,
  ringingSide,
  onSelectDevice,
  onSetAncMode,
  onSetAncIntensity,
  onSelectEqPreset,
  onToggleBassEnhance,
  onToggleLowLatency,
  onToggleInEar,
  onToggleSpatial,
  onToggleRing,
  onToggleWindow,
  onToggleLiteMode,
  onConnectBluetooth,
  onScanWindowsBluetooth,
  onRefreshBattery,
  onClose,
}) => {
  if (!open && !standalone) return null;

  const flyoutClass =
    preferences.graphicsMode === 'acrylic' ? 'nx-flyout-acrylic' : 'nx-flyout-lite';

  const isDisconnected = connection.mode === 'disconnected' || !device || !state;
  const controlsReady = connection.mode === 'rfcomm' || connection.mode === 'demo';
  const isDemo = connection.mode === 'demo';
  const hasPerBudBattery =
    isDemo ||
    Boolean(state?.battery.leftLive || state?.battery.rightLive || state?.battery.caseLive);
  const systemBattery =
    !isDemo && typeof state?.battery.systemLevel === 'number'
      ? state.battery.systemLevel
      : null;

  const quickPresets: EqPresetId[] = ['balanced', 'more_bass', 'more_treble', 'voice'];
  const intensities: AncIntensity[] = device?.capabilities.supportsAdaptiveAnc
    ? ['high', 'mid', 'low', 'adaptive']
    : ['high', 'mid', 'low'];

  const containerClasses = standalone
    ? `flex min-h-screen w-full flex-col justify-between p-4 text-zinc-100 ${flyoutClass}`
    : `fixed bottom-16 right-4 z-50 w-[348px] max-w-[calc(100vw-2rem)] rounded-2xl p-4 text-zinc-100 transition-opacity duration-150 ${flyoutClass}`;

  return (
    <div
      role="dialog"
      aria-label="Nothing X Tray Quick Controls"
      className={containerClasses}
    >
      {isDisconnected ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-white/[0.08]">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-400">
              <Bluetooth className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-white">Not Connected</div>
              <div className="text-xs text-zinc-400">
                No Nothing or CMF audio device active
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-zinc-400">
            Connect your earbuds in Windows Bluetooth settings, then link RFCOMM for live ANC, EQ,
            and battery telemetry.
          </p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onConnectBluetooth}
              disabled={connection.connecting}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Bluetooth className="h-3.5 w-3.5" />
              <span>{connection.connecting ? 'Pairing...' : 'Connect'}</span>
            </button>
            <button
              type="button"
              onClick={onScanWindowsBluetooth}
              disabled={connection.scanning}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.09] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${connection.scanning ? 'animate-spin' : ''}`} />
              <span>Rescan</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Flyout Header: Detected Device Visual + Status */}
          <div className="flex items-center gap-3 pb-3.5 border-b border-white/[0.08]">
            <DeviceVisual
              device={device}
              ancMode={state.ancMode}
              graphicsMode={preferences.graphicsMode}
              accentTone={preferences.accentTone}
              size="sm"
            />

            <div className="min-w-0 flex-1 space-y-1">
              {connection.mode === 'demo' ? (
                <select
                  aria-label="Select demo device from tray"
                  value={device.id}
                  onChange={(e) => onSelectDevice(e.target.value)}
                  className="w-full truncate bg-transparent text-sm font-semibold text-white focus:outline-none cursor-pointer"
                >
                  {NOTHING_DEVICES.map((d) => (
                    <option key={d.id} value={d.id} className="bg-[#12141A] text-zinc-100">
                      {d.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="truncate text-sm font-semibold text-white">
                  {connection.detectedName || device.name}
                </div>
              )}

              <div className="text-xs text-zinc-400">
                {connection.mode === 'rfcomm'
                  ? 'RFCOMM Connected'
                  : connection.mode === 'bluetooth_audio'
                  ? 'Windows Bluetooth'
                  : 'Demo Mode'}
                <span aria-hidden="true" className="mx-1.5 text-zinc-600">
                  ·
                </span>
                <span>{device.codec.split(' ')[0]}</span>
                {!controlsReady && systemBattery !== null && (
                  <>
                    <span aria-hidden="true" className="mx-1.5 text-zinc-600">
                      ·
                    </span>
                    <span className="font-mono-tabular text-zinc-200">{systemBattery}%</span>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onConnectBluetooth}
              title="Link Bluetooth RFCOMM Controls"
              aria-label="Link Bluetooth RFCOMM Controls"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                connection.mode === 'rfcomm'
                  ? 'border-[#D71921]/60 bg-[#D71921]/15 text-[#D71921]'
                  : 'border-white/[0.1] bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1] hover:text-white'
              }`}
            >
              <Bluetooth className="h-4 w-4" />
            </button>
          </div>

          {!controlsReady ? (
            /* Detected via Windows Bluetooth Audio, awaiting RFCOMM link for real hardware control */
            <div className="space-y-3 py-4 border-b border-white/[0.08]">
              <p className="text-xs leading-relaxed text-zinc-400">
                <span className="font-medium text-zinc-200">
                  {connection.detectedName || device.name}
                </span>{' '}
                is active on Windows Bluetooth. Link the RFCOMM control channel to change Noise
                Cancellation, Equalizer, and view live battery levels.
              </p>
              {connection.lastError && (
                <p className="rounded-lg border border-[#D71921]/30 bg-[#D71921]/10 px-3 py-2 text-[11px] leading-relaxed text-[#ff8a90]">
                  {connection.lastError}
                </p>
              )}
              <button
                type="button"
                onClick={onConnectBluetooth}
                disabled={connection.connecting}
                className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Bluetooth className="h-3.5 w-3.5" />
                <span>
                  {connection.connecting ? 'Linking RFCOMM...' : 'Link RFCOMM Controls'}
                </span>
              </button>
            </div>
          ) : (
            <>
              {/* Compact Battery Strip */}
              <div className="py-3.5 border-b border-white/[0.08]">
                {device.capabilities.isOverEar ? (
                  (() => {
                    const overEarLive = isDemo || Boolean(state.battery.leftLive) || systemBattery !== null;
                    const overEarVal =
                      isDemo || state.battery.leftLive
                        ? state.battery.left
                        : systemBattery ?? 0;
                    return (
                      <div className="space-y-1.5 rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 py-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-400">Battery</span>
                          <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-white">
                            {overEarLive && state.battery.leftCharging && (
                              <Zap className="h-3 w-3 text-amber-400" />
                            )}
                            {overEarLive ? `${overEarVal}%` : '--'}
                          </span>
                        </div>
                        <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className={`h-full rounded-full origin-left ${
                              overEarVal <= 20 ? 'bg-[#D71921]' : 'bg-zinc-200'
                            }`}
                            style={{
                              transform: `scaleX(${overEarLive ? overEarVal / 100 : 0})`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })()
                ) : !hasPerBudBattery && systemBattery !== null ? (
                  /* Windows OS Bluetooth HFP/GATT battery fallback until per-bud RFCOMM battery arrives */
                  <div className="rounded-lg border border-white/[0.06] bg-white/[0.025] px-3 py-2 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400">Battery · Windows Bluetooth</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular font-semibold text-zinc-100">
                          {systemBattery}%
                        </span>
                        {onRefreshBattery && (
                          <button
                            type="button"
                            onClick={onRefreshBattery}
                            title="Refresh per-bud battery"
                            aria-label="Refresh per-bud battery"
                            className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className={`h-full rounded-full origin-left ${
                          systemBattery <= 20 ? 'bg-[#D71921]' : 'bg-zinc-200'
                        }`}
                        style={{ transform: `scaleX(${systemBattery / 100})` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        {
                          label: 'L',
                          val: state.battery.left,
                          chg: state.battery.leftCharging,
                          live: isDemo || Boolean(state.battery.leftLive),
                        },
                        {
                          label: 'R',
                          val: state.battery.right,
                          chg: state.battery.rightCharging,
                          live: isDemo || Boolean(state.battery.rightLive),
                        },
                        {
                          label: 'Case',
                          val: state.battery.case,
                          chg: state.battery.caseCharging,
                          live: isDemo || Boolean(state.battery.caseLive),
                        },
                      ] as const
                    ).map((item) => (
                      <div
                        key={item.label}
                        className="rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-2 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-400">{item.label}</span>
                          <span className="inline-flex items-center gap-0.5 font-mono-tabular font-medium text-zinc-100">
                            {item.live && item.chg && (
                              <Zap className="h-2.5 w-2.5 text-amber-400" />
                            )}
                            {item.live ? `${item.val}%` : '--'}
                          </span>
                        </div>
                        <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className={`h-full rounded-full origin-left ${
                              item.val <= 20 ? 'bg-[#D71921]' : 'bg-zinc-200'
                            }`}
                            style={{
                              transform: `scaleX(${item.live ? item.val / 100 : 0})`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Noise Control Quick Selector */}
              <div className="space-y-2.5 py-3.5 border-b border-white/[0.08]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-300">Noise Control</span>
                  <span className="text-zinc-400 capitalize">
                    {state.ancMode === 'anc' ? `ANC · ${state.ancIntensity}` : state.ancMode}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'anc', label: 'ANC', icon: <Waves className="h-3.5 w-3.5" /> },
                      { id: 'transparency', label: 'Aware', icon: <Volume2 className="h-3.5 w-3.5" /> },
                      { id: 'off', label: 'Off', icon: <VolumeX className="h-3.5 w-3.5" /> },
                    ] as const
                  ).map((m) => {
                    const active = state.ancMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSetAncMode(m.id)}
                        className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? m.id === 'anc'
                              ? 'border-[#D71921]/65 bg-[#D71921]/20 text-white'
                              : 'border-white/25 bg-white/[0.12] text-white'
                            : 'border-white/[0.07] bg-white/[0.025] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200'
                        }`}
                      >
                        {m.icon}
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                {state.ancMode === 'anc' && (
                  <div className="flex items-center gap-1 rounded-lg bg-white/[0.03] p-1">
                    {intensities.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => onSetAncIntensity(lvl)}
                        className={`flex-1 rounded-md py-1 text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                          state.ancIntensity === lvl
                            ? 'bg-white/[0.14] text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Quick EQ Presets */}
              <div className="space-y-2 py-3.5 border-b border-white/[0.08]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-300">Equalizer</span>
                  <span className="text-zinc-400">{EQ_PRESETS[state.eqPreset].label}</span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {quickPresets.map((id) => {
                    const active = state.eqPreset === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onSelectEqPreset(id)}
                        className={`rounded-md py-1.5 text-[11px] font-medium transition-colors cursor-pointer truncate px-1 ${
                          active
                            ? 'bg-white/[0.14] text-white'
                            : 'bg-white/[0.03] text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-200'
                        }`}
                      >
                        {id === 'more_bass'
                          ? 'Bass'
                          : id === 'more_treble'
                          ? 'Treble'
                          : EQ_PRESETS[id].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Instant Feature Grid */}
              <div className="grid grid-cols-2 gap-1.5 py-3.5 border-b border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => onToggleLowLatency(!state.lowLatency)}
                  className={`flex min-h-[38px] items-center justify-between rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                    state.lowLatency
                      ? 'border-white/25 bg-white/[0.11] text-white'
                      : 'border-white/[0.06] bg-white/[0.025] text-zinc-400 hover:bg-white/[0.06]'
                  }`}
                >
                  <span>Low Latency</span>
                  <span className="font-mono-tabular text-[11px]">
                    {state.lowLatency ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleInEar(!state.inEarDetection)}
                  className={`flex min-h-[38px] items-center justify-between rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                    state.inEarDetection
                      ? 'border-white/25 bg-white/[0.11] text-white'
                      : 'border-white/[0.06] bg-white/[0.025] text-zinc-400 hover:bg-white/[0.06]'
                  }`}
                >
                  <span>In-Ear</span>
                  <span className="font-mono-tabular text-[11px]">
                    {state.inEarDetection ? 'On' : 'Off'}
                  </span>
                </button>

                {device.capabilities.supportsBassEnhance ? (
                  <button
                    type="button"
                    onClick={() => onToggleBassEnhance(!state.bassEnhance)}
                    className={`flex min-h-[38px] items-center justify-between rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                      state.bassEnhance
                        ? 'border-[#D71921]/55 bg-[#D71921]/18 text-white'
                        : 'border-white/[0.06] bg-white/[0.025] text-zinc-400 hover:bg-white/[0.06]'
                    }`}
                  >
                    <span>Bass Boost</span>
                    <span className="font-mono-tabular text-[11px]">
                      {state.bassEnhance ? `L${state.bassEnhanceLevel}` : 'Off'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onToggleSpatial(!state.spatialAudio)}
                    disabled={!device.capabilities.supportsSpatialAudio}
                    className={`flex min-h-[38px] items-center justify-between rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                      state.spatialAudio
                        ? 'border-white/25 bg-white/[0.11] text-white'
                        : 'border-white/[0.06] bg-white/[0.025] text-zinc-400 hover:bg-white/[0.06]'
                    }`}
                  >
                    <span>Spatial</span>
                    <span className="font-mono-tabular text-[11px]">
                      {state.spatialAudio ? 'On' : 'Off'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onToggleRing}
                  className={`flex min-h-[38px] items-center justify-between rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                    ringingSide
                      ? 'border-[#D71921]/75 bg-[#D71921] text-white'
                      : 'border-white/[0.06] bg-white/[0.025] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200'
                  }`}
                >
                  <span>Find Buds</span>
                  <span className="font-mono-tabular text-[11px]">
                    {ringingSide ? 'Stop' : 'Ring'}
                  </span>
                </button>
              </div>
            </>
          )}
        </>
      )}

      {/* Footer Actions */}
      <div className="flex items-center justify-between gap-2 pt-3">
        <button
          type="button"
          onClick={() => {
            onToggleWindow();
            if (!windowOpen && !standalone) onClose();
          }}
          className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/[0.08] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/[0.14] transition-colors cursor-pointer whitespace-nowrap"
        >
          {standalone ? (
            <>
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Open Full Window</span>
            </>
          ) : windowOpen ? (
            <>
              <Minimize2 className="h-3.5 w-3.5" />
              <span>Minimize Window</span>
            </>
          ) : (
            <>
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Open Full Window</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleLiteMode}
          className="min-h-[36px] rounded-lg border border-white/[0.08] px-3 py-1.5 text-xs font-medium text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
          title="Toggle Low-RAM Lite graphics mode"
        >
          {preferences.graphicsMode === 'lite' ? 'Lite: On' : 'Acrylic'}
        </button>
      </div>
    </div>
  );
};
