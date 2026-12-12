import React, { useMemo } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import { EQ_PRESETS } from '../data/devices';
import { audioFeedback } from '../services/audioFeedback';
import type {
  CustomEqBands,
  DeviceRuntimeState,
  EqPresetId,
  GraphicsMode,
  NothingDeviceSpec,
} from '../types/nothing';
import { ToggleSwitch } from './ToggleSwitch';

interface EqualizerPanelProps {
  device: NothingDeviceSpec;
  state: DeviceRuntimeState;
  graphicsMode: GraphicsMode;
  onSelectPreset: (preset: EqPresetId) => void;
  onChangeCustomBand: (band: keyof CustomEqBands, value: number) => void;
  onResetCustomEq: () => void;
  onToggleBassEnhance: (val: boolean) => void;
  onChangeBassLevel: (level: number) => void;
  onToggleSpatial: (val: boolean) => void;
  onTogglePersonalSound: (val: boolean) => void;
}

export const EqualizerPanel: React.FC<EqualizerPanelProps> = ({
  device,
  state,
  graphicsMode,
  onSelectPreset,
  onChangeCustomBand,
  onResetCustomEq,
  onToggleBassEnhance,
  onChangeBassLevel,
  onToggleSpatial,
  onTogglePersonalSound,
}) => {
  const surfaceClass = graphicsMode === 'acrylic' ? 'nx-surface' : 'nx-surface-lite';

  const activeBands: CustomEqBands =
    state.eqPreset === 'custom' ? state.customEq : EQ_PRESETS[state.eqPreset].bands;

  // Compute ultra-lightweight SVG cubic spline for 3-band acoustic curve
  const { curvePath, areaPath, points } = useMemo(() => {
    const width = 520;
    const height = 160;
    const midY = height / 2;
    const dbToY = (db: number) => midY - (db / 6) * 52;

    const bassBoost = state.bassEnhance ? state.bassEnhanceLevel * 0.45 : 0;
    const yBass = dbToY(Math.max(-6, Math.min(6, activeBands.bass + bassBoost)));
    const yMid = dbToY(activeBands.mid);
    const yTreble = dbToY(activeBands.treble);

    const p0 = { x: 24, y: yBass };
    const p1 = { x: 110, y: yBass };
    const p2 = { x: 260, y: yMid };
    const p3 = { x: 410, y: yTreble };
    const p4 = { x: width - 24, y: yTreble };

    const d = [
      `M ${p0.x} ${p0.y}`,
      `L ${p1.x} ${p1.y}`,
      `C ${p1.x + 65} ${p1.y}, ${p2.x - 65} ${p2.y}, ${p2.x} ${p2.y}`,
      `C ${p2.x + 65} ${p2.y}, ${p3.x - 65} ${p3.y}, ${p3.x} ${p3.y}`,
      `L ${p4.x} ${p4.y}`,
    ].join(' ');

    const area = `${d} L ${p4.x} ${height} L ${p0.x} ${height} Z`;

    return {
      curvePath: d,
      areaPath: area,
      points: [
        { label: 'Bass', freq: '100 Hz', x: p1.x, y: p1.y, db: activeBands.bass },
        { label: 'Mid', freq: '1 kHz', x: p2.x, y: p2.y, db: activeBands.mid },
        { label: 'Treble', freq: '8 kHz', x: p3.x, y: p3.y, db: activeBands.treble },
      ],
    };
  }, [activeBands, state.bassEnhance, state.bassEnhanceLevel]);

  const presetKeys: EqPresetId[] = ['balanced', 'more_bass', 'more_treble', 'voice', 'custom'];

  const handleAudition = () => {
    audioFeedback.playEqAudition(
      activeBands,
      state.bassEnhance && device.capabilities.supportsBassEnhance,
      state.bassEnhanceLevel
    );
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-white">Equalizer</h1>
          <p className="text-sm text-zinc-400">
            Select a tuned preset or sculpt the 3-band acoustic curve directly.
          </p>
        </div>

        <button
          type="button"
          onClick={handleAudition}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/15 bg-white/[0.08] px-4 py-2 text-xs font-medium text-white hover:bg-white/[0.14] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D71921]"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>Audition Curve</span>
        </button>
      </div>

      {/* Preset Segmented Bar */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-1.5">
        {presetKeys.map((presetId) => {
          const active = state.eqPreset === presetId;
          return (
            <button
              key={presetId}
              type="button"
              onClick={() => onSelectPreset(presetId)}
              className={`flex-1 min-w-[96px] rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                  : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
              }`}
            >
              {EQ_PRESETS[presetId].label}
            </button>
          );
        })}
      </div>

      {/* Response Curve + Sliders */}
      <section className={`rounded-xl p-6 space-y-6 ${surfaceClass}`}>
        <div className="flex items-center justify-between gap-4">
          <div className="text-xs text-zinc-400">{EQ_PRESETS[state.eqPreset].description}</div>
          {state.eqPreset === 'custom' && (
            <button
              type="button"
              onClick={onResetCustomEq}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Flat</span>
            </button>
          )}
        </div>

        {/* Pure Lightweight SVG Frequency Curve */}
        <div className="relative w-full overflow-hidden rounded-lg border border-white/[0.06] bg-[#090B0E] p-3">
          <svg
            viewBox="0 0 520 160"
            className="h-40 w-full"
            role="img"
            aria-label="3-band equalizer frequency response curve"
          >
            <defs>
              <linearGradient id="nxEqArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#D71921" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#D71921" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Reference Grid Lines */}
            {[28, 80, 132].map((y, idx) => (
              <line
                key={y}
                x1="20"
                y1={y}
                x2="500"
                y2={y}
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray={idx === 1 ? 'none' : '3 4'}
                strokeWidth="1"
              />
            ))}

            <text x="6" y="32" fill="#71717a" fontSize="9" fontFamily="JetBrains Mono">
              +6
            </text>
            <text x="9" y="83" fill="#71717a" fontSize="9" fontFamily="JetBrains Mono">
              0
            </text>
            <text x="6" y="135" fill="#71717a" fontSize="9" fontFamily="JetBrains Mono">
              -6
            </text>

            <path d={areaPath} fill="url(#nxEqArea)" />
            <path
              d={curvePath}
              fill="none"
              stroke="#E4E4E7"
              strokeWidth="2.25"
              strokeLinecap="round"
            />

            {points.map((pt) => (
              <g key={pt.label}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="5.5"
                  fill="#0A0B0F"
                  stroke="#D71921"
                  strokeWidth="2.2"
                />
                <text
                  x={pt.x}
                  y="154"
                  textAnchor="middle"
                  fill="#a1a1aa"
                  fontSize="10"
                  fontFamily="JetBrains Mono"
                >
                  {pt.freq}
                </text>
              </g>
            ))}
          </svg>
        </div>

        {/* 3-Band Tactile Controls */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          {(
            [
              { key: 'bass', label: 'Bass', range: '60 – 250 Hz' },
              { key: 'mid', label: 'Mid', range: '500 Hz – 2 kHz' },
              { key: 'treble', label: 'Treble', range: '4 – 16 kHz' },
            ] as const
          ).map(({ key, label, range }) => {
            const val = activeBands[key];
            return (
              <div key={key} className="space-y-2.5">
                <div className="flex items-baseline justify-between">
                  <div>
                    <span className="text-sm font-medium text-zinc-100">{label}</span>
                    <span className="ml-2 text-xs text-zinc-500">{range}</span>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-zinc-200">
                    {val > 0 ? `+${val}` : val} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-6}
                  max={6}
                  step={1}
                  value={val}
                  aria-label={`${label} gain in decibels`}
                  onChange={(e) => onChangeCustomBand(key, Number(e.target.value))}
                  className="nx-slider w-full"
                />
              </div>
            );
          })}
        </div>
      </section>

      {/* Bass Enhance + Spatial + Personal Sound */}
      <section className={`divide-y divide-white/[0.07] rounded-xl px-5 ${surfaceClass}`}>
        {device.capabilities.supportsBassEnhance && (
          <div className="space-y-4 py-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-zinc-100">Ultra Bass Enhance</div>
                <div className="text-xs text-zinc-400">
                  Real-time sub-harmonic reinforcement in 5 calibrated intensity steps.
                </div>
              </div>
              <ToggleSwitch
                checked={state.bassEnhance}
                onChange={onToggleBassEnhance}
                label="Toggle Ultra Bass Enhance"
              />
            </div>

            {state.bassEnhance && (
              <div className="flex items-center gap-2 pt-1">
                {[1, 2, 3, 4, 5].map((lvl) => {
                  const active = state.bassEnhanceLevel === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => onChangeBassLevel(lvl)}
                      className={`flex-1 rounded-lg border py-2 font-mono-tabular text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[#D71921]/70 bg-[#D71921]/20 text-white'
                          : 'border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200'
                      }`}
                    >
                      Level {lvl}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {device.capabilities.supportsSpatialAudio && (
          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <div className="text-sm font-medium text-zinc-100">Spatial Audio</div>
              <div className="text-xs text-zinc-400">
                Directional acoustic widening for cinema and immersive playback.
              </div>
            </div>
            <ToggleSwitch
              checked={state.spatialAudio}
              onChange={onToggleSpatial}
              label="Toggle Spatial Audio"
            />
          </div>
        )}

        {device.capabilities.supportsPersonalSound && (
          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <div className="text-sm font-medium text-zinc-100">Personal Sound Profile</div>
              <div className="text-xs text-zinc-400">
                Applies Mimi hearing-tailored compensation stored on earbud flash memory.
              </div>
            </div>
            <ToggleSwitch
              checked={state.personalSound}
              onChange={onTogglePersonalSound}
              label="Toggle Personal Sound Profile"
            />
          </div>
        )}
      </section>
    </div>
  );
};
