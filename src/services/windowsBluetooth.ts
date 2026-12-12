import { matchNothingDevice } from '../data/devices';
import type { AncIntensity, AncMode, NothingDeviceSpec } from '../types/nothing';

export interface DetectedBluetoothDevice {
  name: string;
  address?: string;
  connected: boolean;
  battery?: number | null;
  source: 'win32' | 'media_devices';
  spec: NothingDeviceSpec;
}

interface RawWin32BluetoothDevice {
  name: string;
  address: string;
  connected: boolean;
  remembered: boolean;
  battery?: number | null;
}

export interface NativeBatterySnapshot {
  left: number | null;
  right: number | null;
  case: number | null;
  left_charging: boolean;
  right_charging: boolean;
  case_charging: boolean;
  system_level: number | null;
  source: 'rfcomm' | 'windows_bt' | null;
}

export interface NativeRfcommSnapshot {
  state_rev: number;
  connected: boolean;
  connecting: boolean;
  address?: string | null;
  name?: string | null;
  channel?: string | null;
  battery: NativeBatterySnapshot;
  anc_mode?: string | null;
  anc_intensity?: string | null;
  eq_preset?: string | null;
  bass_enhance?: boolean | null;
  bass_enhance_level?: number | null;
  spatial_audio?: boolean | null;
  in_ear_detection?: boolean | null;
  low_latency?: boolean | null;
  firmware?: string | null;
  last_error?: string | null;
  rx_packet_count: number;
}

type TauriInvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
type TauriUnlistenFn = () => void;
type TauriListenFn = <T>(
  event: string,
  handler: (event: { payload: T }) => void
) => Promise<TauriUnlistenFn>;

function getTauriInvoke(): TauriInvokeFn | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    __TAURI__?: { core?: { invoke?: TauriInvokeFn } };
    __TAURI_INTERNALS__?: { invoke?: TauriInvokeFn };
  };
  return w.__TAURI__?.core?.invoke ?? w.__TAURI_INTERNALS__?.invoke ?? null;
}

function getTauriListen(): TauriListenFn | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    __TAURI__?: { event?: { listen?: TauriListenFn } };
  };
  return w.__TAURI__?.event?.listen ?? null;
}

export function isRunningInWindowsDesktop(): boolean {
  return getTauriInvoke() !== null;
}

export async function openNativeMainWindow(): Promise<void> {
  const invoke = getTauriInvoke();
  if (invoke) await invoke('open_main_window');
}

export async function hideNativeMainWindow(): Promise<void> {
  const invoke = getTauriInvoke();
  if (invoke) await invoke('hide_main_window');
}

export async function toggleNativeTrayFlyout(): Promise<void> {
  const invoke = getTauriInvoke();
  if (invoke) await invoke('toggle_tray_flyout');
}

export async function hideNativeTrayFlyout(): Promise<void> {
  const invoke = getTauriInvoke();
  if (invoke) await invoke('hide_tray_flyout');
}

export async function getNativeWindowsStartup(): Promise<boolean | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    return await invoke<boolean>('get_windows_startup');
  } catch {
    return null;
  }
}

export async function setNativeWindowsStartup(enabled: boolean): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return enabled;
  return invoke<boolean>('set_windows_startup', { enabled });
}

export async function setNativeCloseToTray(enabled: boolean): Promise<void> {
  const invoke = getTauriInvoke();
  if (invoke) {
    try {
      await invoke('set_close_to_tray', { enabled });
    } catch {
      // ignore if unavailable
    }
  }
}

export async function quitNativeApp(): Promise<void> {
  const invoke = getTauriInvoke();
  if (invoke) await invoke('quit_app');
}

export async function nativeRfcommConnect(address: string, name: string): Promise<string> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    throw new Error('Native Windows Bluetooth RFCOMM is only available in the desktop app.');
  }
  return invoke<string>('rfcomm_connect', { address, name });
}

export async function nativeRfcommDisconnect(): Promise<void> {
  const invoke = getTauriInvoke();
  if (invoke) await invoke('rfcomm_disconnect');
}

export async function nativeRfcommSetAnc(
  mode: AncMode,
  intensity: AncIntensity
): Promise<NativeRfcommSnapshot | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  return invoke<NativeRfcommSnapshot>('rfcomm_set_anc', { mode, intensity });
}

export async function nativeRfcommSend(bytes: Uint8Array): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) return;
  await invoke('rfcomm_send', { bytes: Array.from(bytes) });
}

export async function nativeRfcommRefreshBattery(): Promise<void> {
  const invoke = getTauriInvoke();
  if (invoke) await invoke('rfcomm_refresh_battery');
}

export async function nativeRfcommPollState(): Promise<NativeRfcommSnapshot | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  return invoke<NativeRfcommSnapshot>('rfcomm_poll_state');
}

/**
 * Subscribes to live RFCOMM telemetry broadcasts pushed from Rust to both `main` and `tray-flyout`.
 */
export async function subscribeNativeRfcommState(
  onUpdate: (snapshot: NativeRfcommSnapshot) => void
): Promise<() => void> {
  const listen = getTauriListen();
  if (!listen) return () => {};
  try {
    return await listen<NativeRfcommSnapshot>('rfcomm://state', (event) => {
      if (event?.payload) {
        onUpdate(event.payload);
      }
    });
  } catch {
    return () => {};
  }
}

/**
 * Queries connected Nothing / CMF audio devices on Windows via native Win32 Bluetooth APIs
 * (when running inside the Windows desktop app) or browser MediaDevices audio endpoints.
 */
export async function detectConnectedNothingDevice(): Promise<DetectedBluetoothDevice | null> {
  // 1. Primary: Native Windows Win32 Bluetooth API (instant, zero-bloat, exact connected flag + OS battery)
  const invoke = getTauriInvoke();
  if (invoke) {
    try {
      const devices = await invoke<RawWin32BluetoothDevice[]>('list_windows_bluetooth_devices');
      const connectedMatch = devices.find(
        (d) => d.connected && matchNothingDevice(d.name) !== null
      );
      if (connectedMatch) {
        const spec = matchNothingDevice(connectedMatch.name)!;
        return {
          name: connectedMatch.name,
          address: connectedMatch.address,
          connected: true,
          battery: connectedMatch.battery ?? null,
          source: 'win32',
          spec,
        };
      }
      return null;
    } catch {
      // Fall through to mediaDevices check if needed
    }
  }

  // 2. Fallback (Browser / Edge / Chrome): inspect active audio endpoints
  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
    try {
      const mediaDevices = await navigator.mediaDevices.enumerateDevices();
      for (const dev of mediaDevices) {
        if (!dev.label) continue;
        const spec = matchNothingDevice(dev.label);
        if (spec) {
          return {
            name:
              dev.label
                .replace(/^(Headphones|Headset|Default|Communications)\s*-?\s*/i, '')
                .trim() || spec.name,
            connected: true,
            source: 'media_devices',
            spec,
          };
        }
      }
    } catch {
      // Permission or enumeration unavailable
    }
  }

  return null;
}
