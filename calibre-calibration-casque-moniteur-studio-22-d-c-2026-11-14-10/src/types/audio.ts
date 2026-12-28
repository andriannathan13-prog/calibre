export type DeviceCategory = 'headphone' | 'monitor' | 'custom';

export type FilterType = 'peaking' | 'lowshelf' | 'highshelf' | 'highpass' | 'lowpass' | 'notch';

export type TargetPresetId = 'linear' | 'harman' | 'bk_room' | 'mastering_soft' | 'custom';

export type PhaseMode = 'zero_latency' | 'linear_phase';

export type SimulationId =
  | 'reference'
  | 'mixcube'
  | 'smartphone'
  | 'car'
  | 'club'
  | 'hifi'
  | 'laptop';

export type MonitorChannelMode = 'stereo' | 'mono' | 'mid' | 'side' | 'left' | 'right';

export type ActiveTab = 'calibration' | 'devices' | 'simulation' | 'export';

export type AudioSourceType =
  | 'music_loop'
  | 'pink_noise'
  | 'white_noise'
  | 'sweep'
  | 'sine_probe'
  | 'file'
  | 'mic';

export interface EqBand {
  id: string;
  enabled: boolean;
  type: FilterType;
  freq: number; // Hz (20 - 20000)
  gain: number; // dB (-20 - +20)
  q: number; // Q factor (0.2 - 18)
  label?: string;
}

export interface TargetPoint {
  freq: number;
  gain: number;
}

export interface DeviceProfile {
  id: string;
  brand: string;
  model: string;
  category: DeviceCategory;
  subtype: string; // e.g. "Ouvert · 250 Ω", "Actif 2 voies · 7\""
  notes: string;
  isCustom?: boolean;
  sourceLabel?: string; // e.g. "Modèle indicatif", "Import REW", "Mesure micro"
  /** Optional raw measured curve relative to 1 kHz (pairs of [freq, dB]). If omitted, derived from -correctionBands. */
  rawPoints?: Array<[number, number]>;
  bands: EqBand[];
  createdAt?: number;
}

export interface TargetSettings {
  presetId: TargetPresetId;
  tiltDbPerOct: number; // -3 to +3 dB/oct around 1 kHz
  bassTrimDb: number; // -6 to +6 dB low-shelf trim
  trebleTrimDb: number; // -6 to +6 dB high-shelf trim
  dryWet: number; // 0 to 100 %
  customPoints: TargetPoint[];
}

export interface MonitoringSettings {
  bypass: boolean;
  phaseMode: PhaseMode;
  autoHeadroom: boolean;
  manualPreampDb: number; // -20 to +6 dB
  outputGainDb: number; // -24 to +6 dB
  balanceLR: number; // -1 (L) to +1 (R)
  channelMode: MonitorChannelMode;
  polarityInvert: boolean;
  swapLR: boolean;
  dim: boolean;
  mute: boolean;
  crossfeed: number; // 0 to 100 %
  simulationId: SimulationId;
}

export interface SimulationProfile {
  id: SimulationId;
  name: string;
  shortName: string;
  description: string;
  mono: boolean;
  bands: Array<{
    type: FilterType;
    freq: number;
    gain: number;
    q: number;
  }>;
  compensationGainDb: number;
}
