import React from 'react';
import { Volume2, VolumeX, Waves, Wind } from 'lucide-react';
import type {
  AncIntensity,
  AncMode,
  DeviceRuntimeState,
  GraphicsMode,
  NothingDeviceSpec,
} from '../types/nothing';
import { ToggleSwitch } from './ToggleSwitch';

interface NoiseControlPanelProps {
  device: NothingDeviceSpec;
  state: DeviceRuntimeState;
  graphicsMode: GraphicsMode;
  onSetAncMode: (mode: AncMode) => void;
  onSetAncIntensity: (intensity: AncIntensity) => void;
  onToggleWindReduction: (val: boolean) => void;
  onTogglePersonalizedAnc: (val: boolean) => void;
}

export const NoiseControlPanel: React.FC<NoiseControlPanelProps> = ({
  device,
  state,
  graphicsMode,
  onSetAncMode,
  onSetAncIntensity,
  onToggleWindReduction,
  onTogglePersonalizedAnc,
}) => {
  const surfaceClass = graphicsMode === 'acrylic' ? 'nx-surface' : 'nx-surface-lite';

  const modes: Array<{
    id: AncMode;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'anc',
      title: 'Noise Cancellation',
      subtitle: 'Blocks ambient desk fans, traffic, and background chatter up to 45–50 dB.',
      icon: <Waves className="h-5 w-5" />,
    },
    {
      id: 'transparency',
      title: 'Transparency',
      subtitle: 'Passes through external voices and room awareness naturally.',
      icon: <Volume2 className="h-5 w-5" />,
    },
    {
      id: 'off',
      title: 'Off',
      subtitle: 'Disables active processing to maximize earbud battery runtime.',
      icon: <VolumeX className="h-5 w-5" />,
    },
  ];

  const intensityOptions: Array<{ id: AncIntensity; label: string; detail: string }> = [
    { id: 'high', label: 'High', detail: 'Maximum isolation for flights, trains, and loud offices.' },
    { id: 'mid', label: 'Mid', detail: 'Balanced daily reduction with gentle ear pressure.' },
    { id: 'low', label: 'Low', detail: 'Light attenuation for quiet workspaces and libraries.' },
    ...(device.capabilities.supportsAdaptiveAnc
      ? [
          {
            id: 'adaptive' as const,
            label: 'Adaptive',
            detail: 'Continuously adjusts suppression depth to surrounding room noise.',
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Noise Control</h1>
        <p className="text-sm text-zinc-400">
          Tune active cancellation levels and environmental acoustics for {device.name}.
        </p>
      </div>

      {/* Mode Selector */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {modes.map((m) => {
          const active = state.ancMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSetAncMode(m.id)}
              className={`flex flex-col items-start gap-3 rounded-xl border p-5 text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D71921] ${
                active
                  ? 'border-white/25 bg-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]'
                  : 'border-white/[0.07] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.04]'
              }`}
            >
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
                  active
                    ? m.id === 'anc'
                      ? 'border-[#D71921]/50 bg-[#D71921]/15 text-[#D71921]'
                      : 'border-white/20 bg-white/10 text-white'
                    : 'border-white/[0.08] bg-white/[0.03] text-zinc-400'
                }`}
              >
                {m.icon}
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-white">{m.title}</div>
                <p className="text-xs leading-relaxed text-zinc-400">{m.subtitle}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Intensity Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">ANC Intensity</h2>
          <span className="text-xs text-zinc-400">
            {state.ancMode === 'anc' ? 'Active' : 'Enable Noise Cancellation to adjust'}
          </span>
        </div>

        <div
          className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 ${
            state.ancMode !== 'anc' ? 'opacity-45 pointer-events-none' : ''
          }`}
        >
          {intensityOptions.map((opt) => {
            const selected = state.ancIntensity === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSetAncIntensity(opt.id)}
                className={`flex flex-col items-start gap-1.5 rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  selected
                    ? 'border-[#D71921]/60 bg-[#D71921]/12 text-white'
                    : 'border-white/[0.07] bg-white/[0.02] text-zinc-300 hover:border-white/15 hover:bg-white/[0.05]'
                }`}
              >
                <span className="text-sm font-semibold">{opt.label}</span>
                <span className="text-xs leading-relaxed text-zinc-400">{opt.detail}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="border-t border-white/[0.07]" />

      {/* Acoustic Refinements */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-white">Acoustic Refinements</h2>
        <div className={`divide-y divide-white/[0.07] rounded-xl px-5 ${surfaceClass}`}>
          {device.capabilities.supportsWindReduction && (
            <div className="flex items-center justify-between gap-4 py-4">
              <div className="flex items-start gap-3">
                <Wind className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                <div>
                  <div className="text-sm font-medium text-zinc-100">Wind Noise Reduction</div>
                  <div className="text-xs text-zinc-400">
                    Suppresses airflow turbulence across feed-forward microphones.
                  </div>
                </div>
              </div>
              <ToggleSwitch
                checked={state.windReduction}
                onChange={onToggleWindReduction}
                label="Toggle Wind Noise Reduction"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <div className="text-sm font-medium text-zinc-100">Personalized ANC Seal</div>
              <div className="text-xs text-zinc-400">
                Adapts internal ear-canal acoustic profile based on current fit.
              </div>
            </div>
            <ToggleSwitch
              checked={state.personalizedAnc}
              onChange={onTogglePersonalizedAnc}
              label="Toggle Personalized ANC"
            />
          </div>
        </div>
      </section>
    </div>
  );
};
