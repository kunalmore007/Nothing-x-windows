export type AncMode = 'anc' | 'transparency' | 'off';

export type AncIntensity = 'high' | 'mid' | 'low' | 'adaptive';

export type EqPresetId = 'balanced' | 'more_bass' | 'more_treble' | 'voice' | 'custom';

export type NavSection = 'overview' | 'noise' | 'equalizer' | 'gestures' | 'device';

export type GraphicsMode = 'acrylic' | 'lite';

export type AccentTone = 'crimson' | 'silver' | 'off';

export type GestureAction =
  | 'play_pause'
  | 'next_track'
  | 'prev_track'
  | 'noise_control'
  | 'volume_up'
  | 'volume_down'
  | 'voice_assistant'
  | 'none';

export type SmartDialAction =
  | 'volume'
  | 'noise_control'
  | 'play_pause'
  | 'low_latency'
  | 'voice_assistant'
  | 'none';

export interface BatteryState {
  left: number;
  right: number;
  case: number;
  leftCharging: boolean;
  rightCharging: boolean;
  caseCharging: boolean;
  leftLive?: boolean;
  rightLive?: boolean;
  caseLive?: boolean;
  systemLevel?: number | null;
  source?: 'rfcomm' | 'windows_bt';
}

export interface CustomEqBands {
  bass: number; // -6 to +6 dB
  mid: number; // -6 to +6 dB
  treble: number; // -6 to +6 dB
}

export interface EarbudGestures {
  doublePinch: GestureAction;
  triplePinch: GestureAction;
  pinchHold: GestureAction;
  doublePinchHold: GestureAction;
}

export interface SmartDialConfig {
  rotate: SmartDialAction;
  singlePress: SmartDialAction;
  doublePress: SmartDialAction;
  pressHold: SmartDialAction;
}

export interface PairedHost {
  id: string;
  name: string;
  platform: 'Windows' | 'Android' | 'macOS' | 'iOS';
  active: boolean;
  connected: boolean;
}

export interface DeviceCapabilities {
  isOverEar?: boolean;
  hasSmartDial?: boolean;
  supportsAdaptiveAnc: boolean;
  supportsBassEnhance: boolean;
  supportsSpatialAudio: boolean;
  supportsPersonalSound: boolean;
  supportsDualConnection: boolean;
  supportsWindReduction: boolean;
}

export interface NothingDeviceSpec {
  id: string;
  name: string;
  series: 'Nothing' | 'CMF';
  modelCode: string;
  firmware: string;
  codec: string;
  image: string;
  capabilities: DeviceCapabilities;
  defaultBattery: BatteryState;
}

export interface DeviceRuntimeState {
  battery: BatteryState;
  ancMode: AncMode;
  ancIntensity: AncIntensity;
  windReduction: boolean;
  personalizedAnc: boolean;
  eqPreset: EqPresetId;
  customEq: CustomEqBands;
  bassEnhance: boolean;
  bassEnhanceLevel: number; // 1 to 5
  spatialAudio: boolean;
  personalSound: boolean;
  inEarDetection: boolean;
  lowLatency: boolean;
  dualConnection: boolean;
  pairedHosts: PairedHost[];
  gestures: {
    left: EarbudGestures;
    right: EarbudGestures;
  };
  smartDial: SmartDialConfig;
}

export interface AppPreferences {
  graphicsMode: GraphicsMode;
  accentTone: AccentTone;
  launchAtStartup: boolean;
  minimizeToTray: boolean;
  closeToTray: boolean;
  showBatteryInTray: boolean;
}

export type ConnectionMode = 'disconnected' | 'bluetooth_audio' | 'rfcomm' | 'demo';

export interface ConnectionStatus {
  mode: ConnectionMode;
  connecting: boolean;
  scanning: boolean;
  detectedName?: string;
  detectedAddress?: string;
  portLabel?: string;
  liveFirmware?: string;
  batteryLive?: boolean;
  lastError?: string;
  lastSyncedAt?: number;
}
