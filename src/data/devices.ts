import type {
  CustomEqBands,
  DeviceRuntimeState,
  EqPresetId,
  GestureAction,
  NothingDeviceSpec,
  SmartDialAction,
} from '../types/nothing';

export const NOTHING_DEVICES: NothingDeviceSpec[] = [
  {
    id: 'ear-2024',
    name: 'Nothing Ear',
    series: 'Nothing',
    modelCode: 'B171',
    firmware: '1.0.1.54',
    codec: 'LDAC / AAC',
    image: '/src/assets/images/nothing_ear_black_1797049734797.jpg',
    capabilities: {
      supportsAdaptiveAnc: true,
      supportsBassEnhance: true,
      supportsSpatialAudio: true,
      supportsPersonalSound: true,
      supportsDualConnection: true,
      supportsWindReduction: true,
    },
    defaultBattery: {
      left: 88,
      right: 90,
      case: 74,
      leftCharging: false,
      rightCharging: false,
      caseCharging: false,
    },
  },
  {
    id: 'ear-a',
    name: 'Nothing Ear (a)',
    series: 'Nothing',
    modelCode: 'B162',
    firmware: '1.0.1.38',
    codec: 'LDAC / AAC',
    image: '/src/assets/images/nothing_ear_a_1797049735846.jpg',
    capabilities: {
      supportsAdaptiveAnc: true,
      supportsBassEnhance: true,
      supportsSpatialAudio: false,
      supportsPersonalSound: false,
      supportsDualConnection: true,
      supportsWindReduction: true,
    },
    defaultBattery: {
      left: 94,
      right: 92,
      case: 81,
      leftCharging: false,
      rightCharging: false,
      caseCharging: false,
    },
  },
  {
    id: 'ear-2',
    name: 'Nothing Ear (2)',
    series: 'Nothing',
    modelCode: 'B155',
    firmware: '1.0.1.102',
    codec: 'LHDC 5.0 / AAC',
    image: '/src/assets/images/nothing_ear_black_1797049734797.jpg',
    capabilities: {
      supportsAdaptiveAnc: true,
      supportsBassEnhance: false,
      supportsSpatialAudio: false,
      supportsPersonalSound: true,
      supportsDualConnection: true,
      supportsWindReduction: false,
    },
    defaultBattery: {
      left: 76,
      right: 78,
      case: 60,
      leftCharging: false,
      rightCharging: false,
      caseCharging: true,
    },
  },
  {
    id: 'cmf-buds-pro-2',
    name: 'CMF Buds Pro 2',
    series: 'CMF',
    modelCode: 'B172',
    firmware: '0.0.8.4',
    codec: 'LDAC / AAC',
    image: '/src/assets/images/cmf_buds_pro2_1797049736624.jpg',
    capabilities: {
      hasSmartDial: true,
      supportsAdaptiveAnc: true,
      supportsBassEnhance: true,
      supportsSpatialAudio: true,
      supportsPersonalSound: false,
      supportsDualConnection: true,
      supportsWindReduction: true,
    },
    defaultBattery: {
      left: 82,
      right: 85,
      case: 91,
      leftCharging: false,
      rightCharging: false,
      caseCharging: false,
    },
  },
  {
    id: 'cmf-buds-2',
    name: 'CMF Buds 2',
    series: 'CMF',
    modelCode: 'B181',
    firmware: '0.0.6.1',
    codec: 'AAC / SBC',
    image: '/src/assets/images/cmf_buds_pro2_1797049736624.jpg',
    capabilities: {
      supportsAdaptiveAnc: true,
      supportsBassEnhance: true,
      supportsSpatialAudio: true,
      supportsPersonalSound: false,
      supportsDualConnection: true,
      supportsWindReduction: true,
    },
    defaultBattery: {
      left: 96,
      right: 95,
      case: 68,
      leftCharging: false,
      rightCharging: false,
      caseCharging: false,
    },
  },
  {
    id: 'headphone-1',
    name: 'Nothing Headphone (1)',
    series: 'Nothing',
    modelCode: 'B190',
    firmware: '1.0.2.12',
    codec: 'LDAC / USB-C Lossless',
    image: '/src/assets/images/nothing_headphone_one_1797049737372.jpg',
    capabilities: {
      isOverEar: true,
      hasSmartDial: true,
      supportsAdaptiveAnc: true,
      supportsBassEnhance: true,
      supportsSpatialAudio: true,
      supportsPersonalSound: true,
      supportsDualConnection: true,
      supportsWindReduction: true,
    },
    defaultBattery: {
      left: 84,
      right: 84,
      case: 0,
      leftCharging: false,
      rightCharging: false,
      caseCharging: false,
    },
  },
];

export const EQ_PRESETS: Record<
  EqPresetId,
  { label: string; description: string; bands: CustomEqBands }
> = {
  balanced: {
    label: 'Balanced',
    description: 'Neutral acoustic signature tuned for clarity across all frequencies.',
    bands: { bass: 0, mid: 0, treble: 0 },
  },
  more_bass: {
    label: 'More Bass',
    description: 'Elevated low-end punch with warm sub-bass body.',
    bands: { bass: 4, mid: 0, treble: -1 },
  },
  more_treble: {
    label: 'More Treble',
    description: 'Crisp upper harmonics and airy vocal shimmer.',
    bands: { bass: -1, mid: 1, treble: 4 },
  },
  voice: {
    label: 'Voice',
    description: 'Focused midrange clarity for calls, meetings, and podcasts.',
    bands: { bass: -2, mid: 4, treble: 1 },
  },
  custom: {
    label: 'Custom',
    description: 'User-tuned 3-band graphic curve synced directly to the device.',
    bands: { bass: 2, mid: 0, treble: 2 },
  },
};

export const GESTURE_ACTION_LABELS: Record<GestureAction, string> = {
  play_pause: 'Play / Pause',
  next_track: 'Skip Forward',
  prev_track: 'Skip Back',
  noise_control: 'Switch Noise Control',
  volume_up: 'Volume Up',
  volume_down: 'Volume Down',
  voice_assistant: 'Voice Assistant',
  none: 'No Action',
};

export const SMART_DIAL_LABELS: Record<SmartDialAction, string> = {
  volume: 'Adjust Volume',
  noise_control: 'Switch Noise Control',
  play_pause: 'Play / Pause',
  low_latency: 'Toggle Low Latency',
  voice_assistant: 'Voice Assistant',
  none: 'Disabled',
};

export function createInitialDeviceState(spec: NothingDeviceSpec): DeviceRuntimeState {
  return {
    battery: { ...spec.defaultBattery },
    ancMode: 'anc',
    ancIntensity: spec.capabilities.supportsAdaptiveAnc ? 'adaptive' : 'high',
    windReduction: spec.capabilities.supportsWindReduction,
    personalizedAnc: false,
    eqPreset: 'balanced',
    customEq: { bass: 2, mid: 0, treble: 2 },
    bassEnhance: spec.capabilities.supportsBassEnhance,
    bassEnhanceLevel: 3,
    spatialAudio: false,
    personalSound: false,
    inEarDetection: true,
    lowLatency: false,
    dualConnection: spec.capabilities.supportsDualConnection,
    pairedHosts: [
      {
        id: 'win-desktop',
        name: 'Windows Workstation',
        platform: 'Windows',
        active: true,
        connected: true,
      },
      {
        id: 'phone-2a',
        name: 'Nothing Phone (2a)',
        platform: 'Android',
        active: false,
        connected: true,
      },
    ],
    gestures: {
      left: {
        doublePinch: 'next_track',
        triplePinch: 'prev_track',
        pinchHold: 'noise_control',
        doublePinchHold: 'volume_down',
      },
      right: {
        doublePinch: 'play_pause',
        triplePinch: 'next_track',
        pinchHold: 'noise_control',
        doublePinchHold: 'volume_up',
      },
    },
    smartDial: {
      rotate: 'volume',
      singlePress: 'play_pause',
      doublePress: 'noise_control',
      pressHold: 'low_latency',
    },
  };
}

/**
 * Matches a Windows Bluetooth device name (e.g. "CMF Buds Pro 2", "CMF Buds 2 Pro",
 * "Nothing Ear (a)") or RFCOMM SKU code (e.g. "B172", "B171") to a supported NothingDeviceSpec.
 */
export function matchNothingDevice(input: string): NothingDeviceSpec | null {
  const normalized = input.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!normalized) return null;

  // Match exact hardware SKU model codes first (from RFCOMM firmware responses)
  for (const device of NOTHING_DEVICES) {
    if (normalized.includes(device.modelCode.toLowerCase())) {
      return device;
    }
  }

  // Match specific CMF and Nothing product names (most specific first)
  if (
    (normalized.includes('cmf') || normalized.includes('buds')) &&
    normalized.includes('pro') &&
    normalized.includes('2')
  ) {
    return NOTHING_DEVICES.find((d) => d.id === 'cmf-buds-pro-2') ?? null;
  }

  if (normalized.includes('cmf') && normalized.includes('buds') && normalized.includes('2')) {
    return NOTHING_DEVICES.find((d) => d.id === 'cmf-buds-2') ?? null;
  }

  if (normalized.includes('cmf') && normalized.includes('buds')) {
    return NOTHING_DEVICES.find((d) => d.id === 'cmf-buds-2') ?? null;
  }

  if (normalized.includes('headphone') && (normalized.includes('nothing') || normalized.includes('1'))) {
    return NOTHING_DEVICES.find((d) => d.id === 'headphone-1') ?? null;
  }

  if (normalized.includes('ear') && /\ba\b/.test(normalized)) {
    return NOTHING_DEVICES.find((d) => d.id === 'ear-a') ?? null;
  }

  if (normalized.includes('ear') && /\b2\b/.test(normalized)) {
    return NOTHING_DEVICES.find((d) => d.id === 'ear-2') ?? null;
  }

  if (normalized.includes('nothing') && normalized.includes('ear')) {
    return NOTHING_DEVICES.find((d) => d.id === 'ear-2024') ?? null;
  }

  return null;
}
