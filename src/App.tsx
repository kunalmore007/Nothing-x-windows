import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { DisconnectedView } from './components/DisconnectedView';
import { EqualizerPanel } from './components/EqualizerPanel';
import { GesturesPanel } from './components/GesturesPanel';
import { NoiseControlPanel } from './components/NoiseControlPanel';
import { OverviewPanel } from './components/OverviewPanel';
import { TrayFlyout } from './components/TrayFlyout';
import { WindowsTaskbar } from './components/WindowsTaskbar';
import { createInitialDeviceState, matchNothingDevice, NOTHING_DEVICES } from './data/devices';
import { audioFeedback } from './services/audioFeedback';
import { nothingBridge } from './services/nothingProtocol';
import {
  detectConnectedNothingDevice,
  getNativeWindowsStartup,
  hideNativeMainWindow,
  hideNativeTrayFlyout,
  isRunningInWindowsDesktop,
  nativeRfcommPollState,
  nativeRfcommRefreshBattery,
  openNativeMainWindow,
  setNativeCloseToTray,
  setNativeWindowsStartup,
  subscribeNativeRfcommState,
  toggleNativeTrayFlyout,
  type NativeRfcommSnapshot,
} from './services/windowsBluetooth';
import type {
  AncIntensity,
  AncMode,
  AppPreferences,
  BatteryState,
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
  deviceStates: 'nothingx_win_device_states_v1',
  preferences: 'nothingx_win_preferences_v1',
};

const DEFAULT_PREFERENCES: AppPreferences = {
  graphicsMode: 'acrylic',
  accentTone: 'crimson',
  launchAtStartup: false,
  minimizeToTray: true,
  closeToTray: true,
  showBatteryInTray: true,
};

function loadInitialStates(preserveLiveFlags = false): Record<string, DeviceRuntimeState> {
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
        const mergedBattery: BatteryState = {
          ...defaults[d.id].battery,
          ...(parsed[d.id]?.battery ?? {}),
        };
        if (!preserveLiveFlags) {
          mergedBattery.leftLive = false;
          mergedBattery.rightLive = false;
          mergedBattery.caseLive = false;
          mergedBattery.systemLevel = null;
          mergedBattery.source = undefined;
        }
        defaults[d.id] = {
          ...defaults[d.id],
          ...parsed[d.id],
          battery: mergedBattery,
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
    // Ignore corrupted storage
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
  const isStandaloneTray = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('view') === 'tray';
  }, []);
  const isNativeDesktop = useMemo(() => isRunningInWindowsDesktop(), []);

  // Start with no active device selected until real Windows Bluetooth or RFCOMM connects
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [deviceStates, setDeviceStates] =
    useState<Record<string, DeviceRuntimeState>>(loadInitialStates);
  const [preferences, setPreferences] = useState<AppPreferences>(loadPreferences);
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [windowOpen, setWindowOpen] = useState(true);
  const [windowMaximized, setWindowMaximized] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const [ringingSide, setRingingSide] = useState<'left' | 'right' | 'both' | null>(null);
  const [connection, setConnection] = useState<ConnectionStatus>({
    mode: 'disconnected',
    connecting: false,
    scanning: false,
  });

  const connectionModeRef = useRef(connection.mode);
  connectionModeRef.current = connection.mode;
  const activeDeviceIdRef = useRef(activeDeviceId);
  activeDeviceIdRef.current = activeDeviceId;
  const deviceStatesRef = useRef(deviceStates);
  deviceStatesRef.current = deviceStates;
  const lastAppliedRevRef = useRef<number>(-1);
  const customEqTimerRef = useRef<number | null>(null);

  const activeDevice = useMemo(() => {
    if (!activeDeviceId) return null;
    return NOTHING_DEVICES.find((d) => d.id === activeDeviceId) ?? null;
  }, [activeDeviceId]);

  const activeState = useMemo(() => {
    if (!activeDevice) return null;
    return deviceStates[activeDevice.id] ?? createInitialDeviceState(activeDevice);
  }, [activeDevice, deviceStates]);

  const controlsLocked = connection.mode !== 'rfcomm' && connection.mode !== 'demo';
  const batteryLive = Boolean(connection.batteryLive || connection.mode === 'demo');

  // Persist user preferences & per-device settings and sync across native main/tray windows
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

  // Sync real Windows startup registry state & close-to-tray behavior on native desktop startup
  useEffect(() => {
    if (!isNativeDesktop) return;
    void setNativeCloseToTray(preferences.closeToTray);
    void getNativeWindowsStartup().then((actualEnabled) => {
      if (typeof actualEnabled === 'boolean') {
        setPreferences((prev) =>
          prev.launchAtStartup === actualEnabled
            ? prev
            : { ...prev, launchAtStartup: actualEnabled }
        );
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNativeDesktop]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.deviceStates) {
        const incoming = loadInitialStates(true);
        setDeviceStates((prev) => {
          // On native Windows desktop while RFCOMM is live, Rust owns live hardware telemetry fields
          // so localStorage sync must never overwrite them with stale cached values.
          if (isNativeDesktop && connectionModeRef.current === 'rfcomm') {
            const merged: Record<string, DeviceRuntimeState> = {};
            for (const d of NOTHING_DEVICES) {
              const cur = prev[d.id];
              const inc = incoming[d.id];
              merged[d.id] = cur
                ? {
                    ...inc,
                    battery: cur.battery,
                    ancMode: cur.ancMode,
                    ancIntensity: cur.ancIntensity,
                    eqPreset: cur.eqPreset,
                    bassEnhance: cur.bassEnhance,
                    bassEnhanceLevel: cur.bassEnhanceLevel,
                    spatialAudio: cur.spatialAudio,
                    inEarDetection: cur.inEarDetection,
                    lowLatency: cur.lowLatency,
                  }
                : inc;
            }
            return merged;
          }
          return incoming;
        });
      } else if (e.key === STORAGE_KEYS.preferences) {
        const nextPrefs = loadPreferences();
        setPreferences(nextPrefs);
        if (isNativeDesktop) {
          void setNativeCloseToTray(nextPrefs.closeToTray);
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [isNativeDesktop]);

  const autoLinkAttemptedAddrRef = useRef<string | null>(null);

  // Apply canonical Rust RFCOMM telemetry snapshot (non-destructive, monotonic state_rev across main & tray-flyout)
  const applyNativeRfcommSnapshot = useCallback((snap: NativeRfcommSnapshot): boolean => {
    if (connectionModeRef.current === 'demo') return false;
    nothingBridge.setNativeConnected(snap.connected);

    // Drop out-of-order snapshots; skip redundant re-applies when this exact revision is already reflected
    if (snap.state_rev < lastAppliedRevRef.current) {
      return snap.connected;
    }
    const alreadySyncedThisRev =
      snap.state_rev === lastAppliedRevRef.current &&
      snap.connected &&
      connectionModeRef.current === 'rfcomm' &&
      activeDeviceIdRef.current !== null;
    if (alreadySyncedThisRev) {
      return true;
    }
    lastAppliedRevRef.current = snap.state_rev;

    const hasRfcommBattery =
      snap.battery.left !== null ||
      snap.battery.right !== null ||
      snap.battery.case !== null;
    const hasSystemBattery = snap.battery.system_level !== null;
    const hasAnyBattery = hasRfcommBattery || hasSystemBattery;

    const matched = snap.name ? matchNothingDevice(snap.name) : null;
    const targetId = matched?.id ?? activeDeviceIdRef.current;

    if (snap.connected) {
      if (matched) {
        setActiveDeviceId(matched.id);
      }

      const hasFeatureTelemetry =
        Boolean(snap.anc_mode) ||
        Boolean(snap.anc_intensity) ||
        Boolean(snap.eq_preset) ||
        typeof snap.bass_enhance === 'boolean' ||
        typeof snap.bass_enhance_level === 'number' ||
        typeof snap.spatial_audio === 'boolean' ||
        typeof snap.in_ear_detection === 'boolean' ||
        typeof snap.low_latency === 'boolean';

      if (targetId && (hasAnyBattery || hasFeatureTelemetry)) {
        setDeviceStates((prevStates) => {
          const spec = NOTHING_DEVICES.find((d) => d.id === targetId);
          if (!spec) return prevStates;
          const current = prevStates[targetId] ?? createInitialDeviceState(spec);

          const nextBattery: BatteryState = {
            ...current.battery,
            left: snap.battery.left ?? current.battery.left,
            right: snap.battery.right ?? current.battery.right,
            case: snap.battery.case ?? current.battery.case,
            leftCharging:
              snap.battery.left !== null
                ? snap.battery.left_charging
                : current.battery.leftCharging,
            rightCharging:
              snap.battery.right !== null
                ? snap.battery.right_charging
                : current.battery.rightCharging,
            caseCharging:
              snap.battery.case !== null
                ? snap.battery.case_charging
                : current.battery.caseCharging,
            leftLive: snap.battery.left !== null ? true : current.battery.leftLive,
            rightLive: snap.battery.right !== null ? true : current.battery.rightLive,
            caseLive: snap.battery.case !== null ? true : current.battery.caseLive,
            systemLevel:
              snap.battery.system_level !== null
                ? snap.battery.system_level
                : current.battery.systemLevel ?? null,
            source: hasRfcommBattery
              ? 'rfcomm'
              : hasSystemBattery
              ? 'windows_bt'
              : current.battery.source,
          };

          const nextAncMode: AncMode =
            snap.anc_mode === 'anc' || snap.anc_mode === 'transparency' || snap.anc_mode === 'off'
              ? snap.anc_mode
              : current.ancMode;
          const nextAncIntensity: AncIntensity =
            snap.anc_intensity === 'high' ||
            snap.anc_intensity === 'mid' ||
            snap.anc_intensity === 'low' ||
            snap.anc_intensity === 'adaptive'
              ? snap.anc_intensity
              : current.ancIntensity;
          const nextEqPreset: EqPresetId =
            snap.eq_preset === 'balanced' ||
            snap.eq_preset === 'voice' ||
            snap.eq_preset === 'more_treble' ||
            snap.eq_preset === 'more_bass' ||
            snap.eq_preset === 'custom'
              ? snap.eq_preset
              : current.eqPreset;
          const nextBassEnhance =
            typeof snap.bass_enhance === 'boolean' ? snap.bass_enhance : current.bassEnhance;
          const nextBassLevel =
            typeof snap.bass_enhance_level === 'number' &&
            snap.bass_enhance_level >= 1 &&
            snap.bass_enhance_level <= 5
              ? snap.bass_enhance_level
              : current.bassEnhanceLevel;
          const nextSpatialAudio =
            typeof snap.spatial_audio === 'boolean' ? snap.spatial_audio : current.spatialAudio;
          const nextInEar =
            typeof snap.in_ear_detection === 'boolean'
              ? snap.in_ear_detection
              : current.inEarDetection;
          const nextLowLatency =
            typeof snap.low_latency === 'boolean' ? snap.low_latency : current.lowLatency;

          return {
            ...prevStates,
            [targetId]: {
              ...current,
              battery: nextBattery,
              ancMode: nextAncMode,
              ancIntensity: nextAncIntensity,
              eqPreset: nextEqPreset,
              bassEnhance: nextBassEnhance,
              bassEnhanceLevel: nextBassLevel,
              spatialAudio: nextSpatialAudio,
              inEarDetection: nextInEar,
              lowLatency: nextLowLatency,
            },
          };
        });
      }

      setConnection((prev) => ({
        ...prev,
        mode: 'rfcomm',
        connecting: snap.connecting,
        scanning: false,
        detectedName: snap.name ?? prev.detectedName,
        detectedAddress: snap.address ?? prev.detectedAddress,
        portLabel: snap.channel ?? prev.portLabel ?? 'Windows RFCOMM',
        liveFirmware: snap.firmware ?? prev.liveFirmware,
        batteryLive: hasAnyBattery || prev.batteryLive,
        lastError: undefined,
        lastSyncedAt: Date.now(),
      }));
      return true;
    }

    if (snap.last_error) {
      setConnection((prev) => ({
        ...prev,
        connecting: snap.connecting,
        lastError: snap.last_error ?? prev.lastError,
      }));
    }
    return false;
  }, []);

  // Automatic Windows Bluetooth detection + shared native RFCOMM state polling
  const scanWindowsBluetooth = useCallback(
    async (manual = false) => {
      if (connectionModeRef.current === 'demo') return;
      if (manual) {
        setConnection((prev) => ({ ...prev, scanning: true, lastError: undefined }));
      }

      // 1. Check canonical Rust RFCOMM telemetry snapshot first (non-destructive across main & tray-flyout)
      let nativeConnecting = false;
      if (isNativeDesktop) {
        const snap = await nativeRfcommPollState();
        if (snap) {
          nativeConnecting = snap.connecting;
          if (applyNativeRfcommSnapshot(snap)) {
            return;
          }
        }
      }

      // 2. Check Windows Bluetooth connected devices (Win32 API + OS PnP battery fallback)
      const detected = await detectConnectedNothingDevice();

      if (detected) {
        setActiveDeviceId(detected.spec.id);

        if (typeof detected.battery === 'number') {
          setDeviceStates((prevStates) => {
            const current = prevStates[detected.spec.id] ?? createInitialDeviceState(detected.spec);
            return {
              ...prevStates,
              [detected.spec.id]: {
                ...current,
                battery: {
                  ...current.battery,
                  systemLevel: detected.battery,
                  source: current.battery.source ?? 'windows_bt',
                },
              },
            };
          });
        }

        setConnection((prev) => {
          if (prev.mode === 'demo') return prev;
          if (prev.mode === 'rfcomm' && nothingBridge.isConnected) {
            return {
              ...prev,
              scanning: false,
              detectedName: detected.name,
              detectedAddress: detected.address,
              batteryLive: prev.batteryLive || typeof detected.battery === 'number',
            };
          }
          return {
            ...prev,
            mode: 'bluetooth_audio',
            connecting: nativeConnecting || prev.connecting,
            scanning: false,
            detectedName: detected.name,
            detectedAddress: detected.address,
            batteryLive: prev.batteryLive || typeof detected.battery === 'number',
            lastError: manual ? undefined : prev.lastError,
          };
        });

        // Auto-link native Windows RFCOMM socket once automatically (safe in both main & tray-flyout thanks to Rust mutex guard)
        if (
          isNativeDesktop &&
          detected.address &&
          !nativeConnecting &&
          autoLinkAttemptedAddrRef.current !== detected.address &&
          !nothingBridge.isConnected
        ) {
          autoLinkAttemptedAddrRef.current = detected.address;
          setConnection((prev) => ({ ...prev, connecting: true, lastError: undefined }));
          try {
            const info = await nothingBridge.connect(detected.address, detected.name);
            setConnection((prev) => ({
              ...prev,
              mode: 'rfcomm',
              connecting: false,
              scanning: false,
              detectedName: detected.name,
              detectedAddress: detected.address,
              portLabel: info.label,
              lastError: undefined,
              lastSyncedAt: Date.now(),
            }));
            const freshSnap = await nativeRfcommPollState();
            if (freshSnap) applyNativeRfcommSnapshot(freshSnap);
          } catch (err) {
            const message =
              err instanceof Error ? err.message : 'Native RFCOMM auto-link failed.';
            // If another window (main vs tray) was already connecting, poll its resulting state cleanly
            if (message.includes('already in progress')) {
              setConnection((prev) => ({ ...prev, connecting: false }));
            } else {
              setConnection((prev) => ({
                ...prev,
                connecting: false,
                lastError: message,
              }));
            }
          }
        }
      } else {
        autoLinkAttemptedAddrRef.current = null;
        setConnection((prev) => {
          if (prev.mode === 'demo') return prev;
          if (prev.mode === 'rfcomm' && nothingBridge.isConnected) {
            return { ...prev, scanning: false };
          }
          setActiveDeviceId(null);
          return {
            mode: 'disconnected',
            connecting: false,
            scanning: false,
            lastError: manual
              ? 'No connected Nothing or CMF Bluetooth audio device was found on Windows. Connect your earbuds in Windows Bluetooth settings first.'
              : prev.lastError,
          };
        });
      }
    },
    [isNativeDesktop, applyNativeRfcommSnapshot]
  );

  // Subscribe to instant Rust RFCOMM telemetry push events across both main & tray-flyout windows
  useEffect(() => {
    if (!isNativeDesktop) return;
    let unlisten: (() => void) | null = null;
    let active = true;

    void subscribeNativeRfcommState((snap) => {
      if (!active) return;
      applyNativeRfcommSnapshot(snap);
    }).then((fn) => {
      if (active) {
        unlisten = fn;
      } else {
        fn();
      }
    });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [isNativeDesktop, applyNativeRfcommSnapshot]);

  // Poll cleanly when visible + refresh battery immediately whenever window/tray regains focus
  useEffect(() => {
    void scanWindowsBluetooth(false);

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void scanWindowsBluetooth(false);
      }
    }, isNativeDesktop ? 1500 : 3000);

    const onDeviceChange = () => {
      void scanWindowsBluetooth(false);
    };

    const onWindowFocus = () => {
      void scanWindowsBluetooth(false);
      if (isNativeDesktop && nothingBridge.isConnected) {
        void nativeRfcommRefreshBattery();
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void scanWindowsBluetooth(false);
        if (isNativeDesktop && nothingBridge.isConnected) {
          void nativeRfcommRefreshBattery();
        }
      }
    };

    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);
    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(interval);
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [scanWindowsBluetooth, isNativeDesktop]);

  // Wire bidirectional RFCOMM callbacks for live model auto-detection, battery, ANC, and disconnect
  useEffect(() => {
    nothingBridge.setCallbacks({
      onModelDetected: (spec, firmware) => {
        setActiveDeviceId(spec.id);
        setConnection((prev) => ({
          ...prev,
          mode: 'rfcomm',
          detectedName: prev.detectedName || spec.name,
          liveFirmware: firmware,
          lastSyncedAt: Date.now(),
        }));
      },
      onBatteryUpdate: (batteryPatch) => {
        setConnection((prev) => ({
          ...prev,
          batteryLive: true,
          lastSyncedAt: Date.now(),
        }));
        setActiveDeviceId((currentId) => {
          if (!currentId) return currentId;
          setDeviceStates((prevStates) => {
            const spec = NOTHING_DEVICES.find((d) => d.id === currentId);
            if (!spec) return prevStates;
            const current = prevStates[currentId] ?? createInitialDeviceState(spec);
            return {
              ...prevStates,
              [currentId]: {
                ...current,
                battery: { ...current.battery, ...batteryPatch },
              },
            };
          });
          return currentId;
        });
      },
      onAncUpdate: (mode, intensity) => {
        setActiveDeviceId((currentId) => {
          if (!currentId) return currentId;
          setDeviceStates((prevStates) => {
            const spec = NOTHING_DEVICES.find((d) => d.id === currentId);
            if (!spec) return prevStates;
            const current = prevStates[currentId] ?? createInitialDeviceState(spec);
            return {
              ...prevStates,
              [currentId]: {
                ...current,
                ancMode: mode,
                ancIntensity: intensity ?? current.ancIntensity,
              },
            };
          });
          return currentId;
        });
      },
      onDisconnect: () => {
        audioFeedback.stopLocatorChirp();
        setRingingSide(null);
        setConnection({
          mode: 'disconnected',
          connecting: false,
          scanning: false,
        });
        setActiveDeviceId(null);
        void scanWindowsBluetooth(false);
      },
    });
  }, [scanWindowsBluetooth]);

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

  useEffect(() => {
    return () => {
      audioFeedback.stopLocatorChirp();
      if (customEqTimerRef.current !== null) {
        window.clearTimeout(customEqTimerRef.current);
      }
    };
  }, []);

  const updateActiveDeviceState = useCallback(
    (updater: (prev: DeviceRuntimeState) => DeviceRuntimeState) => {
      if (!activeDevice || controlsLocked) return;
      setDeviceStates((prev) => {
        const current = prev[activeDevice.id] ?? createInitialDeviceState(activeDevice);
        return {
          ...prev,
          [activeDevice.id]: updater(current),
        };
      });
    },
    [activeDevice, controlsLocked]
  );

  const handleSetAncMode = useCallback(
    (mode: AncMode) => {
      if (!activeDevice || controlsLocked) return;
      const current =
        deviceStatesRef.current[activeDevice.id] ?? createInitialDeviceState(activeDevice);
      const intensity = current.ancIntensity;

      updateActiveDeviceState((prev) => ({ ...prev, ancMode: mode }));
      if (nothingBridge.isConnected) {
        void nothingBridge.setAnc(mode, intensity);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleSetAncIntensity = useCallback(
    (intensity: AncIntensity) => {
      if (!activeDevice || controlsLocked) return;
      // Selecting an intensity always activates ANC mode cleanly alongside the chosen strength
      updateActiveDeviceState((prev) => ({
        ...prev,
        ancMode: 'anc',
        ancIntensity: intensity,
      }));
      if (nothingBridge.isConnected) {
        void nothingBridge.setAnc('anc', intensity);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleTogglePersonalizedAnc = useCallback(
    (enabled: boolean) => {
      if (!activeDevice || controlsLocked) return;
      updateActiveDeviceState((prev) => ({ ...prev, personalizedAnc: enabled }));
      if (nothingBridge.isConnected) {
        void nothingBridge.setPersonalizedAnc(enabled);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleSelectEqPreset = useCallback(
    (preset: EqPresetId) => {
      if (!activeDevice || controlsLocked) return;
      updateActiveDeviceState((prev) => ({ ...prev, eqPreset: preset }));
      if (nothingBridge.isConnected) {
        void nothingBridge.setEqPreset(preset);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleChangeCustomBand = useCallback(
    (band: keyof CustomEqBands, value: number) => {
      if (!activeDevice || controlsLocked) return;
      const current =
        deviceStatesRef.current[activeDevice.id] ?? createInitialDeviceState(activeDevice);
      const switchingToCustom = current.eqPreset !== 'custom';
      const nextBands = { ...current.customEq, [band]: value };

      updateActiveDeviceState((prev) => ({
        ...prev,
        eqPreset: 'custom',
        customEq: nextBands,
      }));

      if (nothingBridge.isConnected) {
        if (switchingToCustom) {
          void nothingBridge.setEqPreset('custom');
        }
        if (customEqTimerRef.current !== null) {
          window.clearTimeout(customEqTimerRef.current);
        }
        customEqTimerRef.current = window.setTimeout(() => {
          customEqTimerRef.current = null;
          if (nothingBridge.isConnected) {
            void nothingBridge.setCustomEq(nextBands);
          }
        }, 120);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleResetCustomEq = useCallback(() => {
    if (!activeDevice || controlsLocked) return;
    const flat: CustomEqBands = { bass: 0, mid: 0, treble: 0 };
    if (customEqTimerRef.current !== null) {
      window.clearTimeout(customEqTimerRef.current);
      customEqTimerRef.current = null;
    }
    updateActiveDeviceState((prev) => ({ ...prev, eqPreset: 'custom', customEq: flat }));
    if (nothingBridge.isConnected) {
      void nothingBridge.setEqPreset('custom');
      void nothingBridge.setCustomEq(flat);
    }
  }, [activeDevice, controlsLocked, updateActiveDeviceState]);

  const handleToggleBassEnhance = useCallback(
    (enabled: boolean) => {
      if (!activeDevice || controlsLocked) return;
      const current =
        deviceStatesRef.current[activeDevice.id] ?? createInitialDeviceState(activeDevice);
      updateActiveDeviceState((prev) => ({ ...prev, bassEnhance: enabled }));
      if (nothingBridge.isConnected) {
        void nothingBridge.setBassEnhance(enabled, current.bassEnhanceLevel);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleChangeBassLevel = useCallback(
    (level: number) => {
      if (!activeDevice || controlsLocked) return;
      const current =
        deviceStatesRef.current[activeDevice.id] ?? createInitialDeviceState(activeDevice);
      updateActiveDeviceState((prev) => ({ ...prev, bassEnhanceLevel: level }));
      if (nothingBridge.isConnected) {
        void nothingBridge.setBassEnhance(current.bassEnhance, level);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleToggleSpatial = useCallback(
    (enabled: boolean) => {
      if (!activeDevice || controlsLocked) return;
      updateActiveDeviceState((prev) => ({ ...prev, spatialAudio: enabled }));
      if (nothingBridge.isConnected) {
        void nothingBridge.setSpatialAudio(enabled);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleTogglePersonalSound = useCallback(
    (enabled: boolean) => {
      if (!activeDevice || controlsLocked) return;
      updateActiveDeviceState((prev) => ({ ...prev, personalSound: enabled }));
      if (nothingBridge.isConnected) {
        void nothingBridge.setPersonalSound(enabled);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleToggleInEar = useCallback(
    (enabled: boolean) => {
      if (!activeDevice || controlsLocked) return;
      updateActiveDeviceState((prev) => ({ ...prev, inEarDetection: enabled }));
      if (nothingBridge.isConnected) {
        void nothingBridge.setInEarDetection(enabled);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleToggleLowLatency = useCallback(
    (enabled: boolean) => {
      if (!activeDevice || controlsLocked) return;
      updateActiveDeviceState((prev) => ({ ...prev, lowLatency: enabled }));
      if (nothingBridge.isConnected) {
        void nothingBridge.setLowLatency(enabled);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleRingBuds = useCallback(
    (side: 'left' | 'right' | 'both' | null) => {
      if (controlsLocked && side !== null) return;
      setRingingSide(side);
      if (side === null) {
        audioFeedback.stopLocatorChirp();
        if (nothingBridge.isConnected) void nothingBridge.setRingBuds('stop');
      } else {
        audioFeedback.startLocatorChirp(side);
        if (nothingBridge.isConnected) void nothingBridge.setRingBuds(side);
      }
    },
    [controlsLocked]
  );

  const handleConnectBluetooth = useCallback(async () => {
    setConnection((prev) => ({ ...prev, connecting: true, lastError: undefined }));
    try {
      // Detect active Windows Bluetooth Nothing/CMF device first to get exact model + MAC address
      const detected = await detectConnectedNothingDevice();
      const info = await nothingBridge.connect(detected?.address, detected?.name);

      if (detected) {
        setActiveDeviceId(detected.spec.id);
      } else {
        setActiveDeviceId((prev) => prev ?? NOTHING_DEVICES[0].id);
      }

      setConnection((prev) => ({
        ...prev,
        mode: 'rfcomm',
        connecting: false,
        scanning: false,
        detectedName: detected?.name ?? prev.detectedName,
        detectedAddress: detected?.address ?? prev.detectedAddress,
        portLabel: info.label,
        lastError: undefined,
        lastSyncedAt: Date.now(),
      }));

      if (isNativeDesktop) {
        const snap = await nativeRfcommPollState();
        if (snap) applyNativeRfcommSnapshot(snap);
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
          ? err
          : 'Bluetooth RFCOMM pairing was canceled or unavailable.';
      setConnection((prev) => ({
        ...prev,
        connecting: false,
        lastError: message,
      }));
    }
  }, [isNativeDesktop, applyNativeRfcommSnapshot]);

  const handleDisconnectBluetooth = useCallback(async () => {
    audioFeedback.stopLocatorChirp();
    setRingingSide(null);
    await nothingBridge.disconnect();
    setConnection({
      mode: 'disconnected',
      connecting: false,
      scanning: false,
    });
    setActiveDeviceId(null);
    void scanWindowsBluetooth(false);
  }, [scanWindowsBluetooth]);

  const handleToggleDemoMode = useCallback(
    (enabled: boolean) => {
      audioFeedback.stopLocatorChirp();
      setRingingSide(null);
      if (enabled) {
        setActiveDeviceId((prev) => prev ?? 'cmf-buds-pro-2');
        setConnection({
          mode: 'demo',
          connecting: false,
          scanning: false,
          batteryLive: true,
        });
      } else {
        setActiveDeviceId(null);
        setConnection({
          mode: 'disconnected',
          connecting: false,
          scanning: false,
        });
        connectionModeRef.current = 'disconnected';
        void scanWindowsBluetooth(false);
      }
    },
    [scanWindowsBluetooth]
  );

  const handleUpdateGesture = useCallback(
    (side: 'left' | 'right', gesture: keyof EarbudGestures, action: GestureAction) => {
      if (!activeDevice || controlsLocked) return;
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
      if (nothingBridge.isConnected) {
        void nothingBridge.setGesture(side, gesture, action);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleUpdateSmartDial = useCallback(
    (control: keyof SmartDialConfig, action: SmartDialAction) => {
      if (!activeDevice || controlsLocked) return;
      updateActiveDeviceState((prev) => ({
        ...prev,
        smartDial: {
          ...prev.smartDial,
          [control]: action,
        },
      }));
      if (nothingBridge.isConnected) {
        void nothingBridge.setSmartDial(control, action);
      }
    },
    [activeDevice, controlsLocked, updateActiveDeviceState]
  );

  const handleResetGestures = useCallback(() => {
    if (!activeDevice || controlsLocked) return;
    const fresh = createInitialDeviceState(activeDevice);
    updateActiveDeviceState((prev) => ({
      ...prev,
      gestures: fresh.gestures,
      smartDial: fresh.smartDial,
    }));

    if (nothingBridge.isConnected) {
      const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      void (async () => {
        const sides: Array<'left' | 'right'> = ['left', 'right'];
        const slots: Array<keyof EarbudGestures> = [
          'doublePinch',
          'triplePinch',
          'pinchHold',
          'doublePinchHold',
        ];
        for (const side of sides) {
          for (const slot of slots) {
            if (!nothingBridge.isConnected) return;
            await nothingBridge.setGesture(side, slot, fresh.gestures[side][slot]);
            await pause(55);
          }
        }
        if (activeDevice.capabilities.hasSmartDial) {
          const dialSlots: Array<keyof SmartDialConfig> = [
            'rotate',
            'singlePress',
            'doublePress',
            'pressHold',
          ];
          for (const slot of dialSlots) {
            if (!nothingBridge.isConnected) return;
            await nothingBridge.setSmartDial(slot, fresh.smartDial[slot]);
            await pause(55);
          }
        }
      })();
    }
  }, [activeDevice, controlsLocked, updateActiveDeviceState]);

  const handleUpdatePreferences = useCallback(
    (patch: Partial<AppPreferences>) => {
      setPreferences((prev) => ({ ...prev, ...patch }));

      if (isNativeDesktop && typeof patch.closeToTray === 'boolean') {
        void setNativeCloseToTray(patch.closeToTray);
      }

      if (isNativeDesktop && typeof patch.launchAtStartup === 'boolean') {
        const requested = patch.launchAtStartup;
        void setNativeWindowsStartup(requested)
          .then((actual) => {
            setPreferences((prev) =>
              prev.launchAtStartup === actual ? prev : { ...prev, launchAtStartup: actual }
            );
          })
          .catch(() => {
            setPreferences((prev) => ({ ...prev, launchAtStartup: !requested }));
          });
      }
    },
    [isNativeDesktop]
  );

  const navItems: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <Headphones className="h-4 w-4" /> },
    { id: 'noise', label: 'Noise Control', icon: <Waves className="h-4 w-4" /> },
    { id: 'equalizer', label: 'Equalizer', icon: <Sliders className="h-4 w-4" /> },
    { id: 'gestures', label: 'Gestures', icon: <Fingerprint className="h-4 w-4" /> },
    { id: 'device', label: 'Device & System', icon: <Settings2 className="h-4 w-4" /> },
  ];

  const activeNavTitle = navItems.find((n) => n.id === activeNav)?.label ?? 'Overview';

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

  // Independent native Windows system tray flyout window (?view=tray)
  if (isStandaloneTray) {
    return (
      <TrayFlyout
        open
        standalone
        windowOpen={false}
        device={activeDevice}
        state={activeState}
        preferences={preferences}
        connection={connection}
        ringingSide={ringingSide}
        onSelectDevice={(id) => {
          setActiveDeviceId(id);
          handleRingBuds(null);
        }}
        onSetAncMode={handleSetAncMode}
        onSetAncIntensity={handleSetAncIntensity}
        onSelectEqPreset={handleSelectEqPreset}
        onToggleBassEnhance={handleToggleBassEnhance}
        onToggleLowLatency={handleToggleLowLatency}
        onToggleInEar={handleToggleInEar}
        onToggleSpatial={handleToggleSpatial}
        onToggleRing={() => handleRingBuds(ringingSide ? null : 'both')}
        onToggleWindow={() => void openNativeMainWindow()}
        onToggleLiteMode={() =>
          handleUpdatePreferences({
            graphicsMode: preferences.graphicsMode === 'acrylic' ? 'lite' : 'acrylic',
          })
        }
        onConnectBluetooth={handleConnectBluetooth}
        onScanWindowsBluetooth={() => void scanWindowsBluetooth(true)}
        onRefreshBattery={() => void nativeRfcommRefreshBattery()}
        onClose={() => void hideNativeTrayFlyout()}
      />
    );
  }

  return (
    <div
      className={`relative flex min-h-screen w-full flex-col bg-[#07080B] text-zinc-100 ${
        isNativeDesktop ? 'pb-0' : 'pb-12'
      }`}
      style={ambientBackdrop ? { backgroundImage: ambientBackdrop } : undefined}
    >
      {/* Desktop Canvas Area */}
      <div
        className={`flex flex-1 items-center justify-center ${
          isNativeDesktop || windowMaximized ? 'p-0' : 'p-3 sm:p-6 lg:p-8'
        }`}
      >
        {windowOpen || isNativeDesktop ? (
          <main
            className={`flex w-full flex-col overflow-hidden transition-all duration-200 ${windowClass} ${
              isNativeDesktop
                ? 'h-screen max-w-none rounded-none border-0'
                : windowMaximized
                ? 'h-[calc(100vh-3rem)] max-w-none rounded-none'
                : 'min-h-[680px] max-w-[1200px] rounded-2xl'
            }`}
          >
            {/* Windows 11 Translucent Title Bar */}
            <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] px-5 select-none">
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

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={
                    connection.mode === 'rfcomm'
                      ? handleDisconnectBluetooth
                      : handleConnectBluetooth
                  }
                  disabled={connection.connecting}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D71921] ${
                    connection.mode === 'rfcomm'
                      ? 'border-[#D71921]/50 bg-[#D71921]/15 text-white hover:bg-[#D71921]/25'
                      : 'border-white/[0.1] bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]'
                  }`}
                >
                  <Bluetooth className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {connection.connecting
                      ? 'Pairing...'
                      : connection.mode === 'rfcomm'
                      ? 'RFCOMM Connected'
                      : connection.mode === 'bluetooth_audio'
                      ? 'Link RFCOMM'
                      : 'Connect Bluetooth'}
                  </span>
                </button>

                {isNativeDesktop ? (
                  <button
                    type="button"
                    onClick={() => void hideNativeMainWindow()}
                    title="Hide to Windows System Tray"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-xs font-medium text-zinc-300 hover:bg-white/[0.08] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                    <span>Hide to Tray</span>
                  </button>
                ) : (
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
                )}
              </div>
            </header>

            {/* Body Split: Sidebar Rail + Active Workspace */}
            <div className="flex flex-1 flex-col md:flex-row min-h-0">
              <aside className="flex w-full shrink-0 flex-col justify-between border-b border-white/[0.08] md:w-60 md:border-b-0 md:border-r p-4 gap-5">
                <div className="space-y-5">
                  {/* Honest Active Device Indicator (or Demo Switcher when Demo Mode is explicitly enabled) */}
                  <div className="space-y-1.5">
                    <span className="block px-1 text-xs font-medium text-zinc-400">
                      {connection.mode === 'demo' ? 'Demo Device' : 'Active Device'}
                    </span>

                    {connection.mode === 'demo' && activeDevice ? (
                      <select
                        aria-label="Select demo device"
                        value={activeDevice.id}
                        onChange={(e) => {
                          setActiveDeviceId(e.target.value);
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
                    ) : activeDevice && connection.mode !== 'disconnected' ? (
                      <div className="rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5">
                        <div className="truncate text-sm font-semibold text-white">
                          {connection.detectedName || activeDevice.name}
                        </div>
                        <div className="text-xs text-zinc-400">
                          {connection.mode === 'rfcomm'
                            ? 'RFCOMM Active'
                            : 'Windows Bluetooth'}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5">
                        <div className="text-sm font-medium text-zinc-300">Not Connected</div>
                        <div className="text-xs text-zinc-500">Waiting for Bluetooth</div>
                      </div>
                    )}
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
                    onClick={() => {
                      if (isNativeDesktop) {
                        void toggleNativeTrayFlyout();
                      } else {
                        setTrayOpen((prev) => !prev);
                      }
                    }}
                    className="flex w-full min-h-[40px] items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <PanelBottomOpen className="h-3.5 w-3.5 text-zinc-400" />
                      <span>Tray Quick Controls</span>
                    </span>
                    <span className="font-mono-tabular text-[11px] text-zinc-500">
                      {isNativeDesktop ? 'Popout' : 'Alt+N'}
                    </span>
                  </button>
                </div>
              </aside>

              {/* Main Scrollable Content Area */}
              <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6">
                {/* Inline Banner when detected via Windows Bluetooth Audio but RFCOMM controls are not yet linked */}
                {connection.mode === 'bluetooth_audio' && activeDevice && activeNav !== 'device' && (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/15 bg-white/[0.05] px-5 py-3.5">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-sm font-semibold text-white">
                        {connection.detectedName || activeDevice.name} connected via Windows
                        Bluetooth
                      </div>
                      <p className="text-xs text-zinc-400">
                        Link the Bluetooth RFCOMM control channel to unlock live Noise Cancellation,
                        Equalizer, Gestures, and battery percentages.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleConnectBluetooth}
                      disabled={connection.connecting}
                      className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <Bluetooth className="h-3.5 w-3.5" />
                      <span>
                        {connection.connecting ? 'Linking...' : 'Link RFCOMM Controls'}
                      </span>
                    </button>
                  </div>
                )}

                {activeNav === 'device' ? (
                  <DeviceSystemPanel
                    device={activeDevice}
                    state={activeState}
                    preferences={preferences}
                    connection={connection}
                    ringingSide={ringingSide}
                    onToggleInEar={handleToggleInEar}
                    onToggleLowLatency={handleToggleLowLatency}
                    onRingBuds={handleRingBuds}
                    onUpdatePreferences={handleUpdatePreferences}
                    onConnectBluetooth={handleConnectBluetooth}
                    onDisconnectBluetooth={handleDisconnectBluetooth}
                    onScanWindowsBluetooth={() => void scanWindowsBluetooth(true)}
                    onToggleDemoMode={handleToggleDemoMode}
                  />
                ) : !activeDevice || !activeState || connection.mode === 'disconnected' ? (
                  <DisconnectedView
                    sectionTitle={activeNavTitle}
                    connection={connection}
                    graphicsMode={preferences.graphicsMode}
                    onConnectBluetooth={handleConnectBluetooth}
                    onScanWindowsBluetooth={() => void scanWindowsBluetooth(true)}
                    onEnableDemoMode={() => handleToggleDemoMode(true)}
                  />
                ) : (
                  <>
                    {activeNav === 'overview' && (
                      <OverviewPanel
                        device={activeDevice}
                        state={activeState}
                        graphicsMode={preferences.graphicsMode}
                        accentTone={preferences.accentTone}
                        detectedName={connection.detectedName}
                        liveFirmware={connection.liveFirmware}
                        batteryLive={batteryLive}
                        controlsLocked={controlsLocked}
                        onSetAncMode={handleSetAncMode}
                        onSetAncIntensity={handleSetAncIntensity}
                        onToggleLowLatency={handleToggleLowLatency}
                        onToggleInEar={handleToggleInEar}
                        onToggleBassEnhance={handleToggleBassEnhance}
                        onToggleSpatial={handleToggleSpatial}
                        onNavigate={setActiveNav}
                      />
                    )}

                    {activeNav === 'noise' && (
                      <div
                        className={
                          controlsLocked ? 'opacity-45 pointer-events-none select-none' : ''
                        }
                        aria-disabled={controlsLocked}
                      >
                        <NoiseControlPanel
                          device={activeDevice}
                          state={activeState}
                          graphicsMode={preferences.graphicsMode}
                          onSetAncMode={handleSetAncMode}
                          onSetAncIntensity={handleSetAncIntensity}
                          onTogglePersonalizedAnc={handleTogglePersonalizedAnc}
                        />
                      </div>
                    )}

                    {activeNav === 'equalizer' && (
                      <div
                        className={
                          controlsLocked ? 'opacity-45 pointer-events-none select-none' : ''
                        }
                        aria-disabled={controlsLocked}
                      >
                        <EqualizerPanel
                          device={activeDevice}
                          state={activeState}
                          graphicsMode={preferences.graphicsMode}
                          onSelectPreset={handleSelectEqPreset}
                          onChangeCustomBand={handleChangeCustomBand}
                          onResetCustomEq={handleResetCustomEq}
                          onToggleBassEnhance={handleToggleBassEnhance}
                          onChangeBassLevel={handleChangeBassLevel}
                          onToggleSpatial={handleToggleSpatial}
                          onTogglePersonalSound={handleTogglePersonalSound}
                        />
                      </div>
                    )}

                    {activeNav === 'gestures' && (
                      <div
                        className={
                          controlsLocked ? 'opacity-45 pointer-events-none select-none' : ''
                        }
                        aria-disabled={controlsLocked}
                      >
                        <GesturesPanel
                          device={activeDevice}
                          state={activeState}
                          graphicsMode={preferences.graphicsMode}
                          onUpdateGesture={handleUpdateGesture}
                          onUpdateSmartDial={handleUpdateSmartDial}
                          onResetGestures={handleResetGestures}
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </main>
        ) : (
          <div className="flex max-w-md flex-col items-center gap-5 text-center px-6">
            <div className="space-y-2">
              <h1 className="text-xl font-semibold text-white">
                Nothing X is running in the system tray
              </h1>
              <p className="text-sm text-zinc-400">
                Click the Nothing X icon in the bottom-right taskbar tray for instant quick
                controls, or restore the full window anytime.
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

      {/* In-browser preview tray & taskbar (hidden in native Windows .exe where real Windows taskbar + tray-flyout window are used) */}
      {!isNativeDesktop && (
        <>
          <TrayFlyout
            open={trayOpen}
            windowOpen={windowOpen}
            device={activeDevice}
            state={activeState}
            preferences={preferences}
            connection={connection}
            ringingSide={ringingSide}
            onSelectDevice={(id) => {
              setActiveDeviceId(id);
              handleRingBuds(null);
            }}
            onSetAncMode={handleSetAncMode}
            onSetAncIntensity={handleSetAncIntensity}
            onSelectEqPreset={handleSelectEqPreset}
            onToggleBassEnhance={handleToggleBassEnhance}
            onToggleLowLatency={handleToggleLowLatency}
            onToggleInEar={handleToggleInEar}
            onToggleSpatial={handleToggleSpatial}
            onToggleRing={() => handleRingBuds(ringingSide ? null : 'both')}
            onToggleWindow={() => setWindowOpen((prev) => !prev)}
            onToggleLiteMode={() =>
              handleUpdatePreferences({
                graphicsMode: preferences.graphicsMode === 'acrylic' ? 'lite' : 'acrylic',
              })
            }
            onConnectBluetooth={handleConnectBluetooth}
            onScanWindowsBluetooth={() => void scanWindowsBluetooth(true)}
            onClose={() => setTrayOpen(false)}
          />

          <WindowsTaskbar
            windowOpen={windowOpen}
            trayOpen={trayOpen}
            device={activeDevice}
            state={activeState}
            connection={connection}
            graphicsMode={preferences.graphicsMode}
            onToggleWindow={() => setWindowOpen((prev) => !prev)}
            onToggleTray={() => setTrayOpen((prev) => !prev)}
          />
        </>
      )}
    </div>
  );
}
