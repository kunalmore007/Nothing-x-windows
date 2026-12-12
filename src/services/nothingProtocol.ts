import { matchNothingDevice } from '../data/devices';
import type {
  AncIntensity,
  AncMode,
  BatteryState,
  CustomEqBands,
  EarbudGestures,
  EqPresetId,
  GestureAction,
  NothingDeviceSpec,
  SmartDialAction,
  SmartDialConfig,
} from '../types/nothing';
import {
  isRunningInWindowsDesktop,
  nativeRfcommConnect,
  nativeRfcommDisconnect,
  nativeRfcommSend,
  nativeRfcommSetAnc,
} from './windowsBluetooth';

// Authentic Nothing / CMF Bluetooth RFCOMM Serial Port Profile UUIDs
export const NOTHING_RFCOMM_UUIDS = [
  'aeac4a03-dff5-498f-843a-34487cf133eb',
  '91c10d9c-aaef-42bd-b6d6-8a648c19213d',
];

interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort(options?: {
      filters?: Array<{ bluetoothServiceClassId?: string }>;
      allowedBluetoothServiceClassIds?: string[];
    }): Promise<SerialPortLike>;
  };
}

export interface RfcommCallbacks {
  onModelDetected?: (spec: NothingDeviceSpec, firmware?: string) => void;
  onBatteryUpdate?: (battery: Partial<BatteryState>) => void;
  onAncUpdate?: (mode: AncMode, intensity?: AncIntensity) => void;
  onDisconnect?: () => void;
}

/**
 * Standard CRC16-MODBUS checksum used in Nothing RFCOMM command frames.
 */
export function computeCrc16Modbus(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x0001) !== 0) {
        crc = (crc >>> 1) ^ 0xa001;
      } else {
        crc = crc >>> 1;
      }
    }
  }
  return crc & 0xffff;
}

/**
 * Encodes a Nothing RFCOMM binary packet:
 * [0x55, 0x60, 0x01, cmdLow, cmdHigh, payloadLen, 0x00, seq, ...payload, crcLow, crcHigh]
 */
export function buildNothingPacket(
  commandId: number,
  payload: number[],
  sequence: number
): Uint8Array {
  const headerAndPayload = new Uint8Array(8 + payload.length);
  headerAndPayload[0] = 0x55;
  headerAndPayload[1] = 0x60;
  headerAndPayload[2] = 0x01;
  headerAndPayload[3] = commandId & 0xff;
  headerAndPayload[4] = (commandId >> 8) & 0xff;
  headerAndPayload[5] = payload.length & 0xff;
  headerAndPayload[6] = 0x00;
  headerAndPayload[7] = sequence & 0xff;
  for (let i = 0; i < payload.length; i++) {
    headerAndPayload[8 + i] = payload[i] & 0xff;
  }

  const crc = computeCrc16Modbus(headerAndPayload);
  const frame = new Uint8Array(headerAndPayload.length + 2);
  frame.set(headerAndPayload, 0);
  frame[headerAndPayload.length] = crc & 0xff;
  frame[headerAndPayload.length + 1] = (crc >> 8) & 0xff;
  return frame;
}

export function isWebSerialSupported(): boolean {
  return (
    isRunningInWindowsDesktop() ||
    (typeof navigator !== 'undefined' && 'serial' in navigator)
  );
}

export class NothingRfcommBridge {
  private port: SerialPortLike | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private nativeConnected = false;
  private callbacks: RfcommCallbacks = {};
  private sequence = 1;
  private rxBuffer: number[] = [];
  private reading = false;
  private boundDisconnectHandler: (() => void) | null = null;

  get isConnected(): boolean {
    return this.nativeConnected || (this.port !== null && this.writer !== null);
  }

  setNativeConnected(connected: boolean): void {
    this.nativeConnected = connected;
  }

  setCallbacks(callbacks: RfcommCallbacks): void {
    this.callbacks = callbacks;
  }

  feedIncomingBytes(bytes: Uint8Array | number[]): void {
    for (let i = 0; i < bytes.length; i++) {
      this.rxBuffer.push(bytes[i]);
    }
    this.drainFrames();
  }

  async connect(targetAddress?: string, targetName?: string): Promise<{ label: string }> {
    // 1. Native Windows Desktop App: direct Win32 Winsock2 Bluetooth RFCOMM socket (zero browser popup)
    if (isRunningInWindowsDesktop()) {
      if (!targetAddress) {
        throw new Error(
          'No connected Nothing or CMF Bluetooth device found on Windows. Connect your earbuds in Windows Bluetooth settings first.'
        );
      }
      const channelLabel = await nativeRfcommConnect(
        targetAddress,
        targetName || 'Nothing Audio'
      );
      this.nativeConnected = true;
      this.rxBuffer = [];

      // Rust handles the paced RFCOMM battery/ANC/firmware handshake & periodic keep-alive automatically
      return { label: channelLabel };
    }

    // 2. Browser mode (Chrome / Edge): Web Serial Bluetooth RFCOMM
    const nav = navigator as NavigatorWithSerial;
    if (!nav.serial) {
      throw new Error(
        'Web Serial Bluetooth is unavailable in this browser. Use the Windows app or Chrome/Edge on Windows 10/11.'
      );
    }

    const port = await nav.serial.requestPort({
      allowedBluetoothServiceClassIds: NOTHING_RFCOMM_UUIDS,
      filters: NOTHING_RFCOMM_UUIDS.map((id) => ({ bluetoothServiceClassId: id })),
    });

    await port.open({ baudRate: 115200 });
    this.port = port;
    this.writer = port.writable ? port.writable.getWriter() : null;
    this.rxBuffer = [];

    this.boundDisconnectHandler = () => {
      void this.disconnect();
      this.callbacks.onDisconnect?.();
    };
    port.addEventListener?.('disconnect', this.boundDisconnectHandler);

    if (port.readable) {
      void this.startReadLoop(port.readable);
    }

    await this.requestInitialTelemetry();
    return { label: 'Bluetooth RFCOMM (Web Serial)' };
  }

  async requestInitialTelemetry(): Promise<void> {
    const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    await this.sendCommand(0xc007, []);
    await pause(90);
    await this.sendCommand(0xc01e, []);
    await pause(90);
    await this.sendCommand(0xc042, []);
  }

  async disconnect(): Promise<void> {
    this.reading = false;
    if (this.nativeConnected || isRunningInWindowsDesktop()) {
      this.nativeConnected = false;
      try {
        await nativeRfcommDisconnect();
      } catch {
        // ignore
      }
    }
    try {
      if (this.port && this.boundDisconnectHandler) {
        this.port.removeEventListener?.('disconnect', this.boundDisconnectHandler);
        this.boundDisconnectHandler = null;
      }
      if (this.reader) {
        try {
          await this.reader.cancel();
        } catch {
          // ignore
        }
        try {
          this.reader.releaseLock();
        } catch {
          // ignore
        }
        this.reader = null;
      }
      if (this.writer) {
        try {
          this.writer.releaseLock();
        } catch {
          // ignore
        }
        this.writer = null;
      }
      if (this.port) {
        try {
          await this.port.close();
        } catch {
          // ignore
        }
        this.port = null;
      }
    } catch {
      this.reader = null;
      this.writer = null;
      this.port = null;
    }
  }

  private async startReadLoop(readable: ReadableStream<Uint8Array>): Promise<void> {
    this.reading = true;
    this.reader = readable.getReader();
    try {
      while (this.reading && this.reader) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value && value.length > 0) {
          this.feedIncomingBytes(value);
        }
      }
    } catch {
      // Port closed or disconnected
    } finally {
      if (this.reading) {
        this.reading = false;
        await this.disconnect();
        this.callbacks.onDisconnect?.();
      }
    }
  }

  private drainFrames(): void {
    while (this.rxBuffer.length >= 10) {
      if (this.rxBuffer[0] !== 0x55 || this.rxBuffer[1] !== 0x60) {
        this.rxBuffer.shift();
        continue;
      }
      const payloadLen = this.rxBuffer[5];
      const totalLen = 8 + payloadLen + 2;
      if (this.rxBuffer.length < totalLen) {
        return;
      }
      const frame = this.rxBuffer.splice(0, totalLen);
      const cmdId = frame[3] | (frame[4] << 8);
      const payload = frame.slice(8, 8 + payloadLen);
      this.handlePacket(cmdId, payload);
    }
  }

  private handlePacket(cmdId: number, payload: number[]): void {
    // Battery telemetry packets (0x4007 response, 0xC007, 0xE001 unsolicited battery update, 0x8007)
    if (cmdId === 0xc007 || cmdId === 0xe001 || cmdId === 0x4007 || cmdId === 0x8007) {
      const update: Partial<BatteryState> = {};
      if (payload.length >= 3) {
        const count = payload[0];
        for (let i = 0; i < count; i++) {
          const offset = 1 + i * 2;
          if (offset + 1 >= payload.length) break;
          const id = payload[offset];
          const rawVal = payload[offset + 1];
          const charging = (rawVal & 0x80) !== 0;
          const pct = rawVal & 0x7f;
          if (rawVal !== 0xff && pct <= 100) {
            if (id === 0x02 || id === 0x01) {
              update.left = pct;
              update.leftCharging = charging;
              update.leftLive = true;
            } else if (id === 0x03) {
              update.right = pct;
              update.rightCharging = charging;
              update.rightLive = true;
            } else if (id === 0x04) {
              update.case = pct;
              update.caseCharging = charging;
              update.caseLive = true;
            }
          }
        }
      }
      if (Object.keys(update).length > 0) {
        update.source = 'rfcomm';
        this.callbacks.onBatteryUpdate?.(update);
      }
      return;
    }

    // Firmware / Model ASCII string packets (0xC042 / 0x4042 / 0xC006)
    if (cmdId === 0xc042 || cmdId === 0x4042 || cmdId === 0xc006) {
      const ascii = String.fromCharCode(...payload.filter((b) => b >= 32 && b <= 126)).trim();
      if (ascii) {
        const matched = matchNothingDevice(ascii);
        if (matched) {
          this.callbacks.onModelDetected?.(matched, ascii);
        }
      }
      return;
    }

    // ANC state packet (0xC01E / 0xE003 / 0x401E)
    if ((cmdId === 0xc01e || cmdId === 0xe003 || cmdId === 0x401e) && payload.length >= 2) {
      const modeByte = payload[1];
      if (modeByte === 0x05) {
        this.callbacks.onAncUpdate?.('off');
      } else if (modeByte === 0x07) {
        this.callbacks.onAncUpdate?.('transparency');
      } else if (modeByte === 0x01) {
        this.callbacks.onAncUpdate?.('anc', 'high');
      } else if (modeByte === 0x02) {
        this.callbacks.onAncUpdate?.('anc', 'mid');
      } else if (modeByte === 0x03) {
        this.callbacks.onAncUpdate?.('anc', 'low');
      } else if (modeByte === 0x04) {
        this.callbacks.onAncUpdate?.('anc', 'adaptive');
      }
    }
  }

  private async sendCommand(commandId: number, payload: number[]): Promise<void> {
    const frame = buildNothingPacket(commandId, payload, this.sequence);
    this.sequence = (this.sequence + 1) & 0xff;

    if (this.nativeConnected) {
      await nativeRfcommSend(frame);
      return;
    }
    if (this.writer) {
      await this.writer.write(frame);
    }
  }

  async setAnc(mode: AncMode, intensity: AncIntensity): Promise<void> {
    if (this.nativeConnected) {
      await nativeRfcommSetAnc(mode, intensity);
      return;
    }
    let modeByte = 0x05;
    if (mode === 'transparency') {
      modeByte = 0x07;
    } else if (mode === 'anc') {
      const intensityMap: Record<AncIntensity, number> = {
        high: 0x01,
        mid: 0x02,
        low: 0x03,
        adaptive: 0x04,
      };
      modeByte = intensityMap[intensity];
    }
    await this.sendCommand(0xf00f, [0x01, modeByte, 0x00]);
  }

  async setPersonalizedAnc(enabled: boolean): Promise<void> {
    await this.sendCommand(0xf011, [enabled ? 0x01 : 0x00]);
  }

  async setEqPreset(preset: EqPresetId): Promise<void> {
    const map: Record<EqPresetId, number> = {
      balanced: 0x00,
      voice: 0x01,
      more_treble: 0x02,
      more_bass: 0x03,
      custom: 0x05,
    };
    await this.sendCommand(0xf01f, [map[preset], 0x00]);
  }

  async setCustomEq(bands: CustomEqBands): Promise<void> {
    const encodeBand = (db: number) => Math.max(0, Math.min(12, Math.round(db + 6)));
    await this.sendCommand(0xf044, [
      0x03,
      encodeBand(bands.bass),
      encodeBand(bands.mid),
      encodeBand(bands.treble),
    ]);
  }

  async setBassEnhance(enabled: boolean, level: number): Promise<void> {
    const clamped = Math.max(1, Math.min(5, level));
    await this.sendCommand(0xf051, [enabled ? 0x01 : 0x00, clamped * 2]);
  }

  async setSpatialAudio(enabled: boolean): Promise<void> {
    await this.sendCommand(0xf04f, [enabled ? 0x01 : 0x00]);
  }

  async setPersonalSound(enabled: boolean): Promise<void> {
    await this.sendCommand(0xf015, [enabled ? 0x01 : 0x00]);
  }

  async setGesture(
    side: 'left' | 'right',
    gesture: keyof EarbudGestures,
    action: GestureAction
  ): Promise<void> {
    const deviceByte = side === 'left' ? 0x02 : 0x03;
    const gestureTypeMap: Record<keyof EarbudGestures, number> = {
      doublePinch: 0x02,
      triplePinch: 0x03,
      pinchHold: 0x07,
      doublePinchHold: 0x09,
    };
    const actionMap: Record<GestureAction, number> = {
      none: 0x01,
      play_pause: 0x02,
      prev_track: 0x08,
      next_track: 0x09,
      noise_control: 0x0a,
      voice_assistant: 0x0b,
      volume_up: 0x12,
      volume_down: 0x13,
    };
    await this.sendCommand(0xf003, [
      0x01,
      deviceByte,
      0x01,
      gestureTypeMap[gesture],
      actionMap[action],
    ]);
  }

  async setSmartDial(control: keyof SmartDialConfig, action: SmartDialAction): Promise<void> {
    const controlTypeMap: Record<keyof SmartDialConfig, number> = {
      singlePress: 0x01,
      doublePress: 0x02,
      pressHold: 0x07,
      rotate: 0x0a,
    };
    const actionMap: Record<SmartDialAction, number> = {
      none: 0x01,
      play_pause: 0x02,
      noise_control: 0x0a,
      voice_assistant: 0x0b,
      low_latency: 0x14,
      volume: 0x15,
    };
    await this.sendCommand(0xf003, [
      0x01,
      0x04,
      0x01,
      controlTypeMap[control],
      actionMap[action],
    ]);
  }

  async setInEarDetection(enabled: boolean): Promise<void> {
    await this.sendCommand(0xf004, [0x01, 0x01, enabled ? 0x01 : 0x00]);
  }

  async setLowLatency(enabled: boolean): Promise<void> {
    await this.sendCommand(0xf040, [enabled ? 0x01 : 0x02, 0x00]);
  }

  async setRingBuds(side: 'left' | 'right' | 'both' | 'stop'): Promise<void> {
    if (side === 'stop') {
      await this.sendCommand(0xf002, [0x00]);
      return;
    }
    const sideByte = side === 'left' ? 0x02 : side === 'right' ? 0x03 : 0x01;
    await this.sendCommand(0xf002, [sideByte]);
  }
}

export const nothingBridge = new NothingRfcommBridge();
