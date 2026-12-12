import React from 'react';
import { Sliders, Volume2, VolumeX, Waves, Zap } from 'lucide-react';
import { EQ_PRESETS } from '../data/devices';
import type {
  AccentTone,
  AncIntensity,
  AncMode,
  DeviceRuntimeState,
  GraphicsMode,
  NavSection,
  NothingDeviceSpec,
} from '../types/nothing';
import { DeviceVisual } from './DeviceVisual';
import { ToggleSwitch } from './ToggleSwitch';

interface OverviewPanelProps {
  device: NothingDeviceSpec;
  state: DeviceRuntimeState;
  graphicsMode: GraphicsMode;
  accentTone: AccentTone;
  detectedName?: string;
  liveFirmware?: string;
  batteryLive: boolean;
  controlsLocked: boolean;
  onSetAncMode: (mode: AncMode) => void;
  onSetAncIntensity: (intensity: AncIntensity) => void;
  onToggleLowLatency: (val: boolean) => void;
  onToggleInEar: (val: boolean) => void;
  onToggleBassEnhance: (val: boolean) => void;
  onToggleSpatial: (val: boolean) => void;
  onNavigate: (section: NavSection) => void;
}

const BatteryRow: React.FC<{
  label: string;
  level: number;
  charging?: boolean;
  available: boolean;
}> = ({ label, level, charging, available }) => {
  const barColor =
    level <= 20 ? 'bg-[#D71921]' : level <= 45 ? 'bg-amber-400' : 'bg-zinc-100';

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-zinc-400">{label}</span>
        <div className="flex items-center gap-1.5 font-mono-tabular text-sm font-medium text-zinc-100">
          {available && charging && (
            <Zap className="h-3.5 w-3.5 text-amber-400" aria-label="Charging" />
          )}
          <span>{available ? `${level}%` : '--'}</span>
        </div>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
        <div
          className={`h-full rounded-full transition-transform duration-200 origin-left ${
            available ? barColor : 'bg-zinc-600'
          }`}
          style={{
            transform: `scaleX(${available ? Math.max(0, Math.min(100, level)) / 100 : 0})`,
          }}
        />
      </div>
    </div>
  );
};

export const OverviewPanel: React.FC<OverviewPanelProps> = ({
  device,
  state,
  graphicsMode,
  accentTone,
  detectedName,
  liveFirmware,
  batteryLive,
  controlsLocked,
  onSetAncMode,
  onSetAncIntensity,
  onToggleLowLatency,
  onToggleInEar,
  onToggleBassEnhance,
  onToggleSpatial,
  onNavigate,
}) => {
  const surfaceClass = graphicsMode === 'acrylic' ? 'nx-surface' : 'nx-surface-lite';
  const activePreset = EQ_PRESETS[state.eqPreset];

  const ancModes: Array<{ id: AncMode; label: string; icon: React.ReactNode }> = [
    { id: 'anc', label: 'Noise Cancellation', icon: <Waves className="h-4 w-4" /> },
    { id: 'transparency', label: 'Transparency', icon: <Volume2 className="h-4 w-4" /> },
    { id: 'off', label: 'Off', icon: <VolumeX className="h-4 w-4" /> },
  ];

  const intensities: Array<{ id: AncIntensity; label: string }> = [
    { id: 'high', label: 'High' },
    { id: 'mid', label: 'Mid' },
    { id: 'low', label: 'Low' },
    ...(device.capabilities.supportsAdaptiveAnc
      ? [{ id: 'adaptive' as const, label: 'Adaptive' }]
      : []),
  ];

  return (
    <div className="space-y-8">
      {/* Primary Focal Anchor: Hardware Showcase + Live Battery Readout */}
      <section className="flex flex-col gap-8 lg:flex-row lg:items-center">
        <DeviceVisual
          device={device}
          ancMode={state.ancMode}
          graphicsMode={graphicsMode}
          accentTone={accentTone}
          size="lg"
        />

        <div className="flex-1 space-y-6 min-w-0">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl [text-wrap:balance]">
              {detectedName || device.name}
            </h1>
            <p className="text-xs text-zinc-400">
              <span>{device.series} Audio</span>
              <span aria-hidden="true" className="mx-2 text-zinc-600">
                ·
              </span>
              <span className="font-mono-tabular">Model {device.modelCode}</span>
              <span aria-hidden="true" className="mx-2 text-zinc-600">
                ·
              </span>
              <span className="font-mono-tabular">
                Firmware {liveFirmware || device.firmware}
              </span>
              <span aria-hidden="true" className="mx-2 text-zinc-600">
                ·
              </span>
              <span>{device.codec}</span>
            </p>
          </div>

          <div
            className={`grid gap-5 rounded-xl p-5 ${surfaceClass} ${
              device.capabilities.isOverEar
                ? 'grid-cols-1 sm:grid-cols-2'
                : !state.battery.leftLive &&
                  !state.battery.rightLive &&
                  !state.battery.caseLive &&
                  typeof state.battery.systemLevel === 'number' &&
                  !batteryLive
                ? 'grid-cols-1'
                : 'grid-cols-1 sm:grid-cols-3'
            }`}
          >
            {device.capabilities.isOverEar ? (
              (() => {
                const overEarLive =
                  batteryLive ||
                  Boolean(state.battery.leftLive) ||
                  typeof state.battery.systemLevel === 'number';
                const overEarVal =
                  state.battery.leftLive || (batteryLive && state.battery.source !== 'windows_bt')
                    ? state.battery.left
                    : state.battery.systemLevel ?? state.battery.left;
                return (
                  <>
                    <BatteryRow
                      label="Headphones"
                      level={overEarVal}
                      charging={state.battery.leftCharging}
                      available={overEarLive}
                    />
                    <div className="flex flex-col justify-between">
                      <span className="text-xs font-medium text-zinc-400">Estimated Playback</span>
                      <span className="font-mono-tabular text-sm font-medium text-zinc-100">
                        {overEarLive ? `${Math.round(overEarVal * 0.42)} hrs remaining` : '--'}
                      </span>
                    </div>
                  </>
                );
              })()
            ) : !state.battery.leftLive &&
              !state.battery.rightLive &&
              !state.battery.caseLive &&
              typeof state.battery.systemLevel === 'number' &&
              state.battery.source === 'windows_bt' ? (
              <div className="sm:col-span-3">
                <BatteryRow
                  label="Earbuds Battery (Windows Bluetooth)"
                  level={state.battery.systemLevel}
                  available
                />
              </div>
            ) : (
              <>
                <BatteryRow
                  label="Left Bud"
                  level={state.battery.left}
                  charging={state.battery.leftCharging}
                  available={
                    Boolean(state.battery.leftLive) ||
                    (batteryLive && state.battery.source !== 'rfcomm' && state.battery.source !== 'windows_bt')
                  }
                />
                <BatteryRow
                  label="Right Bud"
                  level={state.battery.right}
                  charging={state.battery.rightCharging}
                  available={
                    Boolean(state.battery.rightLive) ||
                    (batteryLive && state.battery.source !== 'rfcomm' && state.battery.source !== 'windows_bt')
                  }
                />
                <BatteryRow
                  label="Charging Case"
                  level={state.battery.case}
                  charging={state.battery.caseCharging}
                  available={
                    Boolean(state.battery.caseLive) ||
                    (batteryLive && state.battery.source !== 'rfcomm' && state.battery.source !== 'windows_bt')
                  }
                />
              </>
            )}
          </div>
        </div>
      </section>

      {/* Hairline Divider */}
      <div className="border-t border-white/[0.07]" />

      {/* Quick Noise Control Deck */}
      <section
        className={`space-y-4 transition-opacity ${
          controlsLocked ? 'opacity-45 pointer-events-none select-none' : ''
        }`}
        aria-disabled={controlsLocked}
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">Noise Control</h2>
            <p className="text-xs text-zinc-400">
              {controlsLocked
                ? 'Link RFCOMM controls above to switch acoustic isolation modes.'
                : 'Switch acoustic isolation modes instantaneously.'}
            </p>
          </div>
          <button
            type="button"
            disabled={controlsLocked}
            onClick={() => onNavigate('noise')}
            className="text-xs font-medium text-zinc-400 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Configure details
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {ancModes.map((item) => {
            const active = state.ancMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={controlsLocked}
                onClick={() => onSetAncMode(item.id)}
                className={`flex min-h-[46px] items-center justify-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D71921] ${
                  active
                    ? 'border-white/25 bg-white/[0.11] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                    : 'border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:border-white/15 hover:bg-white/[0.05] hover:text-zinc-200'
                }`}
              >
                <span className={active && item.id === 'anc' ? 'text-[#D71921]' : ''}>
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {state.ancMode === 'anc' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs font-medium text-zinc-400">Cancellation Intensity</span>
            <div className="flex items-center gap-1 rounded-lg border border-white/[0.07] bg-white/[0.02] p-1">
              {intensities.map((level) => {
                const selected = state.ancIntensity === level.id;
                return (
                  <button
                    key={level.id}
                    type="button"
                    disabled={controlsLocked}
                    onClick={() => onSetAncIntensity(level.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selected
                        ? 'bg-white/[0.14] text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {level.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <div className="border-t border-white/[0.07]" />

      {/* Sound Profile & Essential Toggles */}
      <section
        className={`grid grid-cols-1 gap-8 lg:grid-cols-2 transition-opacity ${
          controlsLocked ? 'opacity-45 pointer-events-none select-none' : ''
        }`}
        aria-disabled={controlsLocked}
      >
        {/* Equalizer Snapshot */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-white">Sound Profile</h2>
              <p className="text-xs text-zinc-400">
                Active preset: <span className="text-zinc-200">{activePreset.label}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('equalizer')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sliders className="h-3.5 w-3.5" />
              <span>Open Equalizer</span>
            </button>
          </div>

          <div className={`rounded-xl p-5 space-y-4 ${surfaceClass}`}>
            <div className="grid grid-cols-3 gap-4 text-center">
              {(['bass', 'mid', 'treble'] as const).map((band) => {
                const val =
                  state.eqPreset === 'custom'
                    ? state.customEq[band]
                    : EQ_PRESETS[state.eqPreset].bands[band];
                return (
                  <div key={band} className="space-y-1">
                    <div className="text-xs text-zinc-400 capitalize">{band}</div>
                    <div className="font-mono-tabular text-base font-semibold text-zinc-100">
                      {val > 0 ? `+${val}` : val} dB
                    </div>
                  </div>
                );
              })}
            </div>

            {device.capabilities.supportsBassEnhance && (
              <div className="flex items-center justify-between border-t border-white/[0.07] pt-3.5">
                <div>
                  <div className="text-sm font-medium text-zinc-100">Bass Enhance</div>
                  <div className="text-xs text-zinc-400">
                    {state.bassEnhance
                      ? `Level ${state.bassEnhanceLevel} of 5 active`
                      : 'Dynamic sub-bass boost off'}
                  </div>
                </div>
                <ToggleSwitch
                  checked={state.bassEnhance}
                  onChange={onToggleBassEnhance}
                  label="Toggle Bass Enhance"
                />
              </div>
            )}
          </div>
        </div>

        {/* Instant Hardware Toggles */}
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-white">Quick Settings</h2>
            <p className="text-xs text-zinc-400">
              Synced directly to your Windows tray flyout.
            </p>
          </div>

          <div className={`divide-y divide-white/[0.07] rounded-xl px-5 ${surfaceClass}`}>
            <div className="flex items-center justify-between gap-4 py-3.5">
              <div>
                <div className="text-sm font-medium text-zinc-100">Low Latency Mode</div>
                <div className="text-xs text-zinc-400">
                  Reduces Bluetooth audio lag for gaming and video editing.
                </div>
              </div>
              <ToggleSwitch
                checked={state.lowLatency}
                onChange={onToggleLowLatency}
                label="Toggle Low Latency Mode"
              />
            </div>

            <div className="flex items-center justify-between gap-4 py-3.5">
              <div>
                <div className="text-sm font-medium text-zinc-100">In-Ear Detection</div>
                <div className="text-xs text-zinc-400">
                  Auto-pause Windows media when removing an earbud.
                </div>
              </div>
              <ToggleSwitch
                checked={state.inEarDetection}
                onChange={onToggleInEar}
                label="Toggle In-Ear Detection"
              />
            </div>

            {device.capabilities.supportsSpatialAudio && (
              <div className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <div className="text-sm font-medium text-zinc-100">Spatial Audio</div>
                  <div className="text-xs text-zinc-400">
                    Expanded soundstage for movies and studio mixes.
                  </div>
                </div>
                <ToggleSwitch
                  checked={state.spatialAudio}
                  onChange={onToggleSpatial}
                  label="Toggle Spatial Audio"
                />
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
