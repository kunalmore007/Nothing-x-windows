import type { AncIntensity, AncMode, CustomEqBands, EqPresetId } from '../types/nothing';

// Authentic Nothing / CMF Bluetooth RFCOMM Serial Port Profile UUIDs (used by ear-web & nothing-x-mac)
export const NOTHING_RFCOMM_UUIDS = [
  '91c10d9c-aaef-42bd-b6d6-8a648c19213d',
  'aeac4a03-dff5-498f-843a-34487cf133eb',
];

interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo?: () => { bluetoothServiceClassId?: string; usbVendorId?: number };
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort(options?: {
      filters?: Array<{ bluetoothServiceClassId?: string }>;
      allowedBluetoothServiceClassIds?: string[];
    }): Promise<SerialPortLike>;
  };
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
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export class NothingRfcommBridge {
  private port: SerialPortLike | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private sequence = 1;

  get isConnected(): boolean {
    return this.port !== null && this.writer !== null;
  }

  async connect(): Promise<{ label: string }> {
    const nav = navigator as NavigatorWithSerial;
    if (!nav.serial) {
      throw new Error(
        'Web Serial Bluetooth is unavailable in this browser. Use Chrome or Edge on Windows 10/11 to pair directly over Bluetooth RFCOMM.'
      );
    }

    const port = await nav.serial.requestPort({
      allowedBluetoothServiceClassIds: NOTHING_RFCOMM_UUIDS,
      filters: NOTHING_RFCOMM_UUIDS.map((id) => ({ bluetoothServiceClassId: id })),
    });

    await port.open({ baudRate: 115200 });
    this.port = port;
    this.writer = port.writable ? port.writable.getWriter() : null;

    // Request battery & firmware telemetry upon connecting
    await this.sendCommand(0xc007, []);

    return { label: 'Bluetooth RFCOMM (Windows)' };
  }

  async disconnect(): Promise<void> {
    try {
      if (this.writer) {
        this.writer.releaseLock();
        this.writer = null;
      }
      if (this.port) {
        await this.port.close();
        this.port = null;
      }
    } catch {
      this.writer = null;
      this.port = null;
    }
  }

  private async sendCommand(commandId: number, payload: number[]): Promise<void> {
    if (!this.writer) return;
    const frame = buildNothingPacket(commandId, payload, this.sequence);
    this.sequence = (this.sequence + 1) & 0xff;
    await this.writer.write(frame);
  }

  async setAnc(mode: AncMode, intensity: AncIntensity): Promise<void> {
    let modeByte = 0x05; // Off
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
