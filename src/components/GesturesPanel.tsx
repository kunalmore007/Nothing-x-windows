import React from 'react';
import { Disc3, RotateCcw } from 'lucide-react';
import { GESTURE_ACTION_LABELS, SMART_DIAL_LABELS } from '../data/devices';
import type {
  DeviceRuntimeState,
  EarbudGestures,
  GestureAction,
  GraphicsMode,
  NothingDeviceSpec,
  SmartDialAction,
  SmartDialConfig,
} from '../types/nothing';

interface GesturesPanelProps {
  device: NothingDeviceSpec;
  state: DeviceRuntimeState;
  graphicsMode: GraphicsMode;
  onUpdateGesture: (
    side: 'left' | 'right',
    gesture: keyof EarbudGestures,
    action: GestureAction
  ) => void;
  onUpdateSmartDial: (control: keyof SmartDialConfig, action: SmartDialAction) => void;
  onResetGestures: () => void;
}

const GESTURE_SLOTS: Array<{ key: keyof EarbudGestures; label: string; hint: string }> = [
  { key: 'doublePinch', label: 'Double Pinch', hint: 'Quick double squeeze on stem' },
  { key: 'triplePinch', label: 'Triple Pinch', hint: 'Three rapid squeezes on stem' },
  { key: 'pinchHold', label: 'Pinch & Hold', hint: 'Press and hold for 1 second' },
  {
    key: 'doublePinchHold',
    label: 'Double Pinch & Hold',
    hint: 'Double squeeze and keep holding',
  },
];

const DIAL_SLOTS: Array<{ key: keyof SmartDialConfig; label: string }> = [
  { key: 'rotate', label: 'Rotate Dial' },
  { key: 'singlePress', label: 'Single Press' },
  { key: 'doublePress', label: 'Double Press' },
  { key: 'pressHold', label: 'Press & Hold' },
];

export const GesturesPanel: React.FC<GesturesPanelProps> = ({
  device,
  state,
  graphicsMode,
  onUpdateGesture,
  onUpdateSmartDial,
  onResetGestures,
}) => {
  const surfaceClass = graphicsMode === 'acrylic' ? 'nx-surface' : 'nx-surface-lite';
  const gestureActions = Object.keys(GESTURE_ACTION_LABELS) as GestureAction[];
  const dialActions = Object.keys(SMART_DIAL_LABELS) as SmartDialAction[];

  const renderEarbudColumn = (side: 'left' | 'right', title: string) => (
    <div className={`rounded-xl p-5 space-y-4 ${surfaceClass}`}>
      <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
        <h2 className="text-sm font-semibold text-white">{title}</h2>
        <span className="font-mono-tabular text-xs text-zinc-400">
          {side === 'left' ? 'L' : 'R'}
        </span>
      </div>

      <div className="space-y-4">
        {GESTURE_SLOTS.map((slot) => (
          <div key={slot.key} className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-zinc-100">{slot.label}</div>
              <div className="text-xs text-zinc-500 truncate">{slot.hint}</div>
            </div>

            <select
              aria-label={`${title} ${slot.label}`}
              value={state.gestures[side][slot.key]}
              onChange={(e) =>
                onUpdateGesture(side, slot.key, e.target.value as GestureAction)
              }
              className="min-h-[38px] w-44 shrink-0 rounded-lg border border-white/[0.1] bg-[#14171D] px-3 py-1.5 text-xs font-medium text-zinc-100 transition-colors hover:border-white/20 focus:border-[#D71921] focus:outline-none cursor-pointer"
            >
              {gestureActions.map((act) => (
                <option key={act} value={act} className="bg-[#111318] text-zinc-100">
                  {GESTURE_ACTION_LABELS[act]}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Controls & Gestures
          </h1>
          <p className="text-sm text-zinc-400">
            Remap tactile pinch actions individually for {device.name}.
          </p>
        </div>

        <button
          type="button"
          onClick={onResetGestures}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.09] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset Defaults</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {renderEarbudColumn(
          'left',
          device.capabilities.isOverEar ? 'Left Earcup' : 'Left Earbud'
        )}
        {renderEarbudColumn(
          'right',
          device.capabilities.isOverEar ? 'Right Earcup' : 'Right Earbud'
        )}
      </div>

      {device.capabilities.hasSmartDial && (
        <section className={`rounded-xl p-5 space-y-4 ${surfaceClass}`}>
          <div className="flex items-center gap-2.5 border-b border-white/[0.07] pb-3">
            <Disc3 className="h-4 w-4 text-[#D71921]" />
            <div>
              <h2 className="text-sm font-semibold text-white">Smart Dial Control</h2>
              <p className="text-xs text-zinc-400">
                Customize the physical rotary wheel on {device.name}.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {DIAL_SLOTS.map((slot) => (
              <div key={slot.key} className="flex items-center justify-between gap-4">
                <span className="text-sm font-medium text-zinc-200">{slot.label}</span>
                <select
                  aria-label={`Smart Dial ${slot.label}`}
                  value={state.smartDial[slot.key]}
                  onChange={(e) =>
                    onUpdateSmartDial(slot.key, e.target.value as SmartDialAction)
                  }
                  className="min-h-[38px] w-44 shrink-0 rounded-lg border border-white/[0.1] bg-[#14171D] px-3 py-1.5 text-xs font-medium text-zinc-100 hover:border-white/20 focus:border-[#D71921] focus:outline-none cursor-pointer"
                >
                  {dialActions.map((act) => (
                    <option key={act} value={act} className="bg-[#111318] text-zinc-100">
                      {SMART_DIAL_LABELS[act]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
