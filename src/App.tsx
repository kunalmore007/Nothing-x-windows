import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bluetooth,
  Fingerprint,
  Headphones,
  Maximize2,
  Minimize2,
  Minus,
  PanelBottomOpen,
  Settings2,
  Sliders,
  Waves,
  X,
} from 'lucide-react';
import { DeviceSystemPanel } from './components/DeviceSystemPanel';
import { EqualizerPanel } from './components/EqualizerPanel';
import { GesturesPanel } from './components/GesturesPanel';
import { NoiseControlPanel } from './components/NoiseControlPanel';
import { OverviewPanel } from './components/OverviewPanel';
import { TrayFlyout } from './components/TrayFlyout';
import { WindowsTaskbar } from './components/WindowsTaskbar';
import { createInitialDeviceState, NOTHING_DEVICES } from './data/devices';
import { audioFeedback } from './services/audioFeedback';
import { nothingBridge } from './services/nothingProtocol';
import type {
  AncIntensity,
  AncMode,
  AppPreferences,
  ConnectionStatus,
  CustomEqBands,
  DeviceRuntimeState,
  EarbudGestures,
  EqPresetId,
  GestureAction,
  NavSection,
  SmartDialAction,
  SmartDialConfig,
} from './types/nothing';

const STORAGE_KEYS = {
  deviceId: 'nothingx_win_device_id_v1',
  deviceStates: 'nothingx_win_device_states_v1',
  preferences: 'nothingx_win_preferences_v1',
};

const DEFAULT_PREFERENCES: AppPreferences = {
  graphicsMode: 'acrylic',
  accentTone: 'crimson',
  launchAtStartup: true,
  minimizeToTray: true,
  closeToTray: true,
  showBatteryInTray: true,
};

function loadInitialStates(): Record<string, DeviceRuntimeState> {
  const defaults: Record<string, DeviceRuntimeState> = {};
  for (const d of NOTHING_DEVICES) {
    defaults[d.id] = createInitialDeviceState(d);
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.deviceStates);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, Partial<DeviceRuntimeState>>;
    for (const d of NOTHING_DEVICES) {
      if (parsed[d.id]) {
        defaults[d.id] = {
          ...defaults[d.id],
          ...parsed[d.id],
          battery: { ...defaults[d.id].battery, ...(parsed[d.id]?.battery ?? {}) },
          customEq: { ...defaults[d.id].customEq, ...(parsed[d.id]?.customEq ?? {}) },
          gestures: {
            left: {
              ...defaults[d.id].gestures.left,
              ...(parsed[d.id]?.gestures?.left ?? {}),
            },
            right: {
              ...defaults[d.id].gestures.right,
              ...(parsed[d.id]?.gestures?.right ?? {}),
            },
          },
          smartDial: { ...defaults[d.id].smartDial, ...(parsed[d.id]?.smartDial ?? {}) },
        };
      }
    }
  } catch {
    // Ignore corrupted storage and fall back cleanly
  }
  return defaults;
}

function loadPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.preferences);
    if (!raw) return DEFAULT_PREFERENCES;
    return { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<AppPreferences>) };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export default function App() {
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.deviceId);
      if (saved && NOTHING_DEVICES.some((d) => d.id === saved)) return saved;
    } catch {
      // ignore
    }
    return NOTHING_DEVICES[0].id;
  });

  const [deviceStates, setDeviceStates] =
    useState<Record<string, DeviceRuntimeState>>(loadInitialStates);
  const [preferences, setPreferences] = useState<AppPreferences>(loadPreferences);
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [windowOpen, setWindowOpen] = useState(true);
  const [windowMaximized, setWindowMaximized] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const [ringingSide, setRingingSide] = useState<'left' | 'right' | 'both' | null>(null);
  const [connection, setConnection] = useState<ConnectionStatus>({
    transport: 'preview',
    connected: false,
    connecting: false,
  });

  const activeDevice = useMemo(
    () => NOTHING_DEVICES.find((d) => d.id === selectedDeviceId) ?? NOTHING_DEVICES[0],
    [selectedDeviceId]
  );

  const activeState = deviceStates[activeDevice.id] ?? createInitialDeviceState(activeDevice);

  // Persist user preferences & device configurations locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.deviceId, selectedDeviceId);
    } catch {
      // ignore storage quota errors
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.deviceStates, JSON.stringify(deviceStates));
    } catch {
      // ignore
    }
  }, [deviceStates]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(preferences));
    } catch {
      // ignore
    }
  }, [preferences]);

  // Global keyboard shortcut: Alt+N toggles Tray Quick Controls, Escape closes flyout
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setTrayOpen((prev) => !prev);
      } else if (e.key === 'Escape' && trayOpen) {
        setTrayOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [trayOpen]);

  // Cleanup audio chirp on unmount
  useEffect(() => {
    return () => {
      audioFeedback.stopLocatorChirp();
    };
  }, []);

  const updateActiveDeviceState = useCallback(
    (updater: (prev: DeviceRuntimeState) => DeviceRuntimeState) => {
      setDeviceStates((prev) => {
        const current = prev[activeDevice.id] ?? createInitialDeviceState(activeDevice);
        return {
          ...prev,
          [activeDevice.id]: updater(current),
        };
      });
    },
    [activeDevice]
  );

  // Handlers wired to both local UI state and real Web Serial Bluetooth RFCOMM bridge
  const handleSetAncMode = useCallback(
    (mode: AncMode) => {
      updateActiveDeviceState((prev) => {
        if (nothingBridge.isConnected) {
          void nothingBridge.setAnc(mode, prev.ancIntensity);
        }
        return { ...prev, ancMode: mode };
      });
    },
    [updateActiveDeviceState]
  );

  const handleSetAncIntensity = useCallback(
    (intensity: AncIntensity) => {
      updateActiveDeviceState((prev) => {
        if (nothingBridge.isConnected) {
          void nothingBridge.setAnc(prev.ancMode, intensity);
        }
        return { ...prev, ancIntensity: intensity };
      });
    },
    [updateActiveDeviceState]
  );

  const handleSelectEqPreset = useCallback(
    (preset: EqPresetId) => {
      updateActiveDeviceState((prev) => {
        if (nothingBridge.isConnected) {
          void nothingBridge.setEqPreset(preset);
        }
        return { ...prev, eqPreset: preset };
      });
    },
    [updateActiveDeviceState]
  );

  const handleChangeCustomBand = useCallback(
    (band: keyof CustomEqBands, value: number) => {
      updateActiveDeviceState((prev) => {
        const nextBands = { ...prev.customEq, [band]: value };
        if (nothingBridge.isConnected) {
          void nothingBridge.setEqPreset('custom');
          void nothingBridge.setCustomEq(nextBands);
        }
        return {
          ...prev,
          eqPreset: 'custom',
          customEq: nextBands,
        };
      });
    },
    [updateActiveDeviceState]
  );

  const handleResetCustomEq = useCallback(() => {
    const flat: CustomEqBands = { bass: 0, mid: 0, treble: 0 };
    updateActiveDeviceState((prev) => {
      if (nothingBridge.isConnected) {
        void nothingBridge.setCustomEq(flat);
      }
      return { ...prev, eqPreset: 'custom', customEq: flat };
    });
  }, [updateActiveDeviceState]);

  const handleToggleBassEnhance = useCallback(
    (enabled: boolean) => {
      updateActiveDeviceState((prev) => {
        if (nothingBridge.isConnected) {
          void nothingBridge.setBassEnhance(enabled, prev.bassEnhanceLevel);
        }
        return { ...prev, bassEnhance: enabled };
      });
    },
    [updateActiveDeviceState]
  );

  const handleChangeBassLevel = useCallback(
    (level: number) => {
      updateActiveDeviceState((prev) => {
        if (nothingBridge.isConnected) {
          void nothingBridge.setBassEnhance(prev.bassEnhance, level);
        }
        return { ...prev, bassEnhanceLevel: level };
      });
    },
    [updateActiveDeviceState]
  );

  const handleToggleInEar = useCallback(
    (enabled: boolean) => {
      updateActiveDeviceState((prev) => {
        if (nothingBridge.isConnected) {
          void nothingBridge.setInEarDetection(enabled);
        }
        return { ...prev, inEarDetection: enabled };
      });
    },
    [updateActiveDeviceState]
  );

  const handleToggleLowLatency = useCallback(
    (enabled: boolean) => {
      updateActiveDeviceState((prev) => {
        if (nothingBridge.isConnected) {
          void nothingBridge.setLowLatency(enabled);
        }
        return { ...prev, lowLatency: enabled };
      });
    },
    [updateActiveDeviceState]
  );

  const handleRingBuds = useCallback((side: 'left' | 'right' | 'both' | null) => {
    setRingingSide(side);
    if (side === null) {
      audioFeedback.stopLocatorChirp();
      if (nothingBridge.isConnected) void nothingBridge.setRingBuds('stop');
    } else {
      audioFeedback.startLocatorChirp(side);
      if (nothingBridge.isConnected) void nothingBridge.setRingBuds(side);
    }
  }, []);

  const handleConnectBluetooth = useCallback(async () => {
    setConnection((prev) => ({ ...prev, connecting: true, lastError: undefined }));
    try {
      const info = await nothingBridge.connect();
      setConnection({
        transport: 'rfcomm',
        connected: true,
        connecting: false,
        portLabel: info.label,
        lastSyncedAt: Date.now(),
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Bluetooth pairing was canceled or unavailable.';
      setConnection({
        transport: 'preview',
        connected: false,
        connecting: false,
        lastError: message,
      });
    }
  }, []);

  const handleDisconnectBluetooth = useCallback(async () => {
    await nothingBridge.disconnect();
    setConnection({
      transport: 'preview',
      connected: false,
      connecting: false,
    });
  }, []);

  const handleUpdateGesture = useCallback(
    (side: 'left' | 'right', gesture: keyof EarbudGestures, action: GestureAction) => {
      updateActiveDeviceState((prev) => ({
        ...prev,
        gestures: {
          ...prev.gestures,
          [side]: {
            ...prev.gestures[side],
            [gesture]: action,
          },
        },
      }));
    },
    [updateActiveDeviceState]
  );

  const handleUpdateSmartDial = useCallback(
    (control: keyof SmartDialConfig, action: SmartDialAction) => {
      updateActiveDeviceState((prev) => ({
        ...prev,
        smartDial: {
          ...prev.smartDial,
          [control]: action,
        },
      }));
    },
    [updateActiveDeviceState]
  );

  const handleResetGestures = useCallback(() => {
    const fresh = createInitialDeviceState(activeDevice);
    updateActiveDeviceState((prev) => ({
      ...prev,
      gestures: fresh.gestures,
      smartDial: fresh.smartDial,
    }));
  }, [activeDevice, updateActiveDeviceState]);

  const handleActivateHost = useCallback(
    (hostId: string) => {
      updateActiveDeviceState((prev) => ({
        ...prev,
        pairedHosts: prev.pairedHosts.map((h) => ({
          ...h,
          active: h.id === hostId,
        })),
      }));
    },
    [updateActiveDeviceState]
  );

  const handleUpdatePreferences = useCallback((patch: Partial<AppPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const navItems: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <Headphones className="h-4 w-4" /> },
    { id: 'noise', label: 'Noise Control', icon: <Waves className="h-4 w-4" /> },
    { id: 'equalizer', label: 'Equalizer', icon: <Sliders className="h-4 w-4" /> },
    { id: 'gestures', label: 'Gestures', icon: <Fingerprint className="h-4 w-4" /> },
    { id: 'device', label: 'Device & System', icon: <Settings2 className="h-4 w-4" /> },
  ];

  const activeNavTitle = navItems.find((n) => n.id === activeNav)?.label ?? 'Overview';

  // Subtle ambient lighting backdrop (disabled completely in Low-RAM Lite mode)
  const ambientBackdrop = useMemo(() => {
    if (preferences.graphicsMode === 'lite' || preferences.accentTone === 'off') {
      return undefined;
    }
    if (preferences.accentTone === 'crimson') {
      return 'radial-gradient(64% 48% at 18% 8%, rgba(215, 25, 33, 0.12) 0%, transparent 65%), radial-gradient(50% 42% at 85% 92%, rgba(255, 255, 255, 0.04) 0%, transparent 65%)';
    }
    return 'radial-gradient(62% 46% at 20% 10%, rgba(228, 228, 231, 0.08) 0%, transparent 65%), radial-gradient(48% 42% at 84% 90%, rgba(161, 161, 170, 0.04) 0%, transparent 65%)';
  }, [preferences.graphicsMode, preferences.accentTone]);

  const windowClass =
    preferences.graphicsMode === 'acrylic' ? 'nx-window-acrylic' : 'nx-window-lite';

  return (
    <div
      className="relative flex min-h-screen w-full flex-col bg-[#07080B] text-zinc-100 pb-12"
      style={ambientBackdrop ? { backgroundImage: ambientBackdrop } : undefined}
    >
      {/* Desktop Canvas Area */}
      <div
        className={`flex flex-1 items-center justify-center ${
          windowMaximized ? 'p-0' : 'p-3 sm:p-6 lg:p-8'
        }`}
      >
        {windowOpen ? (
          <main
            className={`flex w-full flex-col overflow-hidden transition-all duration-200 ${windowClass} ${
              windowMaximized
                ? 'h-[calc(100vh-3rem)] max-w-none rounded-none'
                : 'min-h-[680px] max-w-[1200px] rounded-2xl'
            }`}
          >
            {/* Windows 11 Translucent Title Bar (3-zone contract) */}
            <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] px-5 select-none">
              {/* Zone 1: Brand Wordmark + Context Breadcrumb */}
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-sm font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
                  Nothing X
                </span>
                <span aria-hidden="true" className="text-zinc-600">
                  /
                </span>
                <span className="text-xs font-medium text-zinc-400 truncate">
                  {activeNavTitle}
                </span>
              </div>

              {/* Zone 2 & 3: Single Bluetooth Action + Native Windows Window Controls */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={
                    connection.connected
                      ? handleDisconnectBluetooth
                      : handleConnectBluetooth
                  }
                  disabled={connection.connecting}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D71921] ${
                    connection.connected
                      ? 'border-[#D71921]/50 bg-[#D71921]/15 text-white hover:bg-[#D71921]/25'
                      : 'border-white/[0.1] bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]'
                  }`}
                >
                  <Bluetooth className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {connection.connecting
                      ? 'Pairing...'
                      : connection.connected
                      ? 'Bluetooth Connected'
                      : 'Connect Bluetooth'}
                  </span>
                </button>

                <div className="ml-1 flex items-center gap-1 border-l border-white/[0.08] pl-2">
                  <button
                    type="button"
                    onClick={() => {
                      setWindowOpen(false);
                      if (preferences.minimizeToTray) setTrayOpen(true);
                    }}
                    title="Minimize to System Tray"
                    aria-label="Minimize to System Tray"
                    className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setWindowMaximized((m) => !m)}
                    title={windowMaximized ? 'Restore Window' : 'Maximize Window'}
                    aria-label={windowMaximized ? 'Restore Window' : 'Maximize Window'}
                    className="hidden sm:flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
                  >
                    {windowMaximized ? (
                      <Minimize2 className="h-3.5 w-3.5" />
                    ) : (
                      <Maximize2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWindowOpen(false);
                      setTrayOpen(false);
                    }}
                    title="Close to System Tray"
                    aria-label="Close to System Tray"
                    className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-[#D71921] hover:text-white transition-colors cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </header>

            {/* Body Split: Sidebar Rail + Active Workspace */}
            <div className="flex flex-1 flex-col md:flex-row min-h-0">
              {/* Left Sidebar Navigation */}
              <aside className="flex w-full shrink-0 flex-col justify-between border-b border-white/[0.08] md:w-60 md:border-b-0 md:border-r p-4 gap-5">
                <div className="space-y-5">
                  {/* Device Selector */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="device-selector"
                      className="block px-1 text-xs font-medium text-zinc-400"
                    >
                      Active Device
                    </label>
                    <select
                      id="device-selector"
                      value={activeDevice.id}
                      onChange={(e) => {
                        setSelectedDeviceId(e.target.value);
                        handleRingBuds(null);
                      }}
                      className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#14171E] px-3 py-2 text-sm font-medium text-white hover:border-white/20 focus:border-[#D71921] focus:outline-none cursor-pointer"
                    >
                      {NOTHING_DEVICES.map((d) => (
                        <option key={d.id} value={d.id} className="bg-[#111318] text-zinc-100">
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Navigation Links */}
                  <nav
                    aria-label="Primary sections"
                    className="flex flex-row gap-1 overflow-x-auto md:flex-col"
                  >
                    {navItems.map((item) => {
                      const active = activeNav === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveNav(item.id)}
                          className={`flex min-h-[40px] items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D71921] ${
                            active
                              ? 'bg-white/[0.1] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                              : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                          }`}
                        >
                          <span className={active ? 'text-[#D71921]' : 'text-zinc-400'}>
                            {item.icon}
                          </span>
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </nav>
                </div>

                {/* Quick Tray Flyout Trigger */}
                <div className="hidden md:block border-t border-white/[0.07] pt-4">
                  <button
                    type="button"
                    onClick={() => setTrayOpen((prev) => !prev)}
                    className="flex w-full min-h-[40px] items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <PanelBottomOpen className="h-3.5 w-3.5 text-zinc-400" />
                      <span>Tray Quick Controls</span>
                    </span>
                    <span className="font-mono-tabular text-[11px] text-zinc-500">Alt+N</span>
                  </button>
                </div>
              </aside>

              {/* Main Scrollable Content Area */}
              <div className="flex-1 overflow-y-auto p-6 sm:p-8">
                {activeNav === 'overview' && (
                  <OverviewPanel
                    device={activeDevice}
                    state={activeState}
                    graphicsMode={preferences.graphicsMode}
                    accentTone={preferences.accentTone}
                    onSetAncMode={handleSetAncMode}
                    onSetAncIntensity={handleSetAncIntensity}
                    onToggleLowLatency={handleToggleLowLatency}
                    onToggleInEar={handleToggleInEar}
                    onToggleBassEnhance={handleToggleBassEnhance}
                    onToggleSpatial={(val) =>
                      updateActiveDeviceState((prev) => ({ ...prev, spatialAudio: val }))
                    }
                    onNavigate={setActiveNav}
                  />
                )}

                {activeNav === 'noise' && (
                  <NoiseControlPanel
                    device={activeDevice}
                    state={activeState}
                    graphicsMode={preferences.graphicsMode}
                    onSetAncMode={handleSetAncMode}
                    onSetAncIntensity={handleSetAncIntensity}
                    onToggleWindReduction={(val) =>
                      updateActiveDeviceState((prev) => ({ ...prev, windReduction: val }))
                    }
                    onTogglePersonalizedAnc={(val) =>
                      updateActiveDeviceState((prev) => ({ ...prev, personalizedAnc: val }))
                    }
                  />
                )}

                {activeNav === 'equalizer' && (
                  <EqualizerPanel
                    device={activeDevice}
                    state={activeState}
                    graphicsMode={preferences.graphicsMode}
                    onSelectPreset={handleSelectEqPreset}
                    onChangeCustomBand={handleChangeCustomBand}
                    onResetCustomEq={handleResetCustomEq}
                    onToggleBassEnhance={handleToggleBassEnhance}
                    onChangeBassLevel={handleChangeBassLevel}
                    onToggleSpatial={(val) =>
                      updateActiveDeviceState((prev) => ({ ...prev, spatialAudio: val }))
                    }
                    onTogglePersonalSound={(val) =>
                      updateActiveDeviceState((prev) => ({ ...prev, personalSound: val }))
                    }
                  />
                )}

                {activeNav === 'gestures' && (
                  <GesturesPanel
                    device={activeDevice}
                    state={activeState}
                    graphicsMode={preferences.graphicsMode}
                    onUpdateGesture={handleUpdateGesture}
                    onUpdateSmartDial={handleUpdateSmartDial}
                    onResetGestures={handleResetGestures}
                  />
                )}

                {activeNav === 'device' && (
                  <DeviceSystemPanel
                    device={activeDevice}
                    state={activeState}
                    preferences={preferences}
                    connection={connection}
                    ringingSide={ringingSide}
                    onToggleInEar={handleToggleInEar}
                    onToggleLowLatency={handleToggleLowLatency}
                    onToggleDualConnection={(val) =>
                      updateActiveDeviceState((prev) => ({ ...prev, dualConnection: val }))
                    }
                    onActivateHost={handleActivateHost}
                    onRingBuds={handleRingBuds}
                    onUpdatePreferences={handleUpdatePreferences}
                    onConnectBluetooth={handleConnectBluetooth}
                    onDisconnectBluetooth={handleDisconnectBluetooth}
                  />
                )}
              </div>
            </div>
          </main>
        ) : (
          /* Minimized to Windows System Tray state */
          <div className="flex max-w-md flex-col items-center gap-5 text-center px-6">
            <div className="space-y-2">
              <h1 className="text-xl font-semibold text-white">
                Nothing X is running in the system tray
              </h1>
              <p className="text-sm text-zinc-400">
                Click the Nothing X icon in the bottom-right taskbar tray for instant noise
                control, EQ, and battery checks, or restore the full window anytime.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setWindowOpen(true)}
                className="min-h-[42px] rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                Open Nothing X
              </button>
              <button
                type="button"
                onClick={() => setTrayOpen((prev) => !prev)}
                className="min-h-[42px] rounded-xl border border-white/15 bg-white/[0.06] px-5 py-2.5 text-sm font-medium text-white hover:bg-white/[0.12] transition-colors cursor-pointer whitespace-nowrap"
              >
                {trayOpen ? 'Hide Tray Flyout' : 'Open Tray Flyout'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* System Tray Quick-Control Flyout */}
      <TrayFlyout
        open={trayOpen}
        windowOpen={windowOpen}
        device={activeDevice}
        state={activeState}
        preferences={preferences}
        connection={connection}
        ringingSide={ringingSide}
        onSelectDevice={(id) => {
          setSelectedDeviceId(id);
          handleRingBuds(null);
        }}
        onSetAncMode={handleSetAncMode}
        onSetAncIntensity={handleSetAncIntensity}
        onSelectEqPreset={handleSelectEqPreset}
        onToggleBassEnhance={handleToggleBassEnhance}
        onToggleLowLatency={handleToggleLowLatency}
        onToggleInEar={handleToggleInEar}
        onToggleSpatial={(val) =>
          updateActiveDeviceState((prev) => ({ ...prev, spatialAudio: val }))
        }
        onToggleRing={() => handleRingBuds(ringingSide ? null : 'both')}
        onToggleWindow={() => setWindowOpen((prev) => !prev)}
        onToggleLiteMode={() =>
          handleUpdatePreferences({
            graphicsMode: preferences.graphicsMode === 'acrylic' ? 'lite' : 'acrylic',
          })
        }
        onConnectBluetooth={handleConnectBluetooth}
        onClose={() => setTrayOpen(false)}
      />

      {/* Windows 11-style Bottom Taskbar + System Tray Icon */}
      <WindowsTaskbar
        windowOpen={windowOpen}
        trayOpen={trayOpen}
        device={activeDevice}
        state={activeState}
        graphicsMode={preferences.graphicsMode}
        onToggleWindow={() => setWindowOpen((prev) => !prev)}
        onToggleTray={() => setTrayOpen((prev) => !prev)}
      />
    </div>
  );
}
