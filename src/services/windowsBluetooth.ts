import { matchNothingDevice } from '../data/devices';
import type { NothingDeviceSpec } from '../types/nothing';

export interface DetectedBluetoothDevice {
  name: string;
  address?: string;
  connected: boolean;
  source: 'win32' | 'media_devices';
  spec: NothingDeviceSpec;
}

interface RawWin32BluetoothDevice {
  name: string;
  address: string;
  connected: boolean;
  remembered: boolean;
}

type TauriInvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

function getTauriInvoke(): TauriInvokeFn | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    __TAURI__?: { core?: { invoke?: TauriInvokeFn } };
    __TAURI_INTERNALS__?: { invoke?: TauriInvokeFn };
  };
  return w.__TAURI__?.core?.invoke ?? w.__TAURI_INTERNALS__?.invoke ?? null;
}

export function isRunningInWindowsDesktop(): boolean {
  return getTauriInvoke() !== null;
}

/**
 * Queries connected Nothing / CMF audio devices on Windows via native Win32 Bluetooth APIs
 * (when running inside the Windows desktop app) or browser MediaDevices audio endpoints.
 */
export async function detectConnectedNothingDevice(): Promise<DetectedBluetoothDevice | null> {
  // 1. Primary: Native Windows Win32 Bluetooth API (instant, zero-bloat, exact connected flag)
  const invoke = getTauriInvoke();
  if (invoke) {
    try {
      const devices = await invoke<RawWin32BluetoothDevice[]>('list_windows_bluetooth_devices');
      const connectedMatch = devices.find((d) => d.connected && matchNothingDevice(d.name) !== null);
      if (connectedMatch) {
        const spec = matchNothingDevice(connectedMatch.name)!;
        return {
          name: connectedMatch.name,
          address: connectedMatch.address,
          connected: true,
          source: 'win32',
          spec,
        };
      }
      // If Win32 Bluetooth enumeration succeeded and no Nothing/CMF device is connected, return null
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
            name: dev.label.replace(/^(Headphones|Headset|Default|Communications)\s*-?\s*/i, '').trim() || spec.name,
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
