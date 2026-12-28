import { DeviceProfile, TargetSettings } from '../types/audio';
import {
  computeSafeHeadroomDb,
  evaluateCombinedCorrection,
  generateLinearPhaseFIR,
  generateLogFrequencies,
} from './dsp';

function filterTypeToApo(type: string): string {
  switch (type) {
    case 'peaking':
      return 'PK';
    case 'lowshelf':
      return 'LSC';
    case 'highshelf':
      return 'HSC';
    case 'highpass':
      return 'HP';
    case 'lowpass':
      return 'LP';
    case 'notch':
      return 'NO';
    default:
      return 'PK';
  }
}

export function exportEqualizerAPO(
  profile: DeviceProfile,
  target: TargetSettings
): string {
  const preamp = computeSafeHeadroomDb(profile.bands, target);
  const lines: string[] = [
    `# Calibre — Profil de calibration studio`,
    `# Appareil : ${profile.brand} ${profile.model}`,
    `# Cible : ${target.presetId} (Tilt ${target.tiltDbPerOct >= 0 ? '+' : ''}${target.tiltDbPerOct.toFixed(1)} dB/oct, Intensité ${target.dryWet}%)`,
    `Preamp: ${preamp.toFixed(1)} dB`,
  ];

  const mix = target.dryWet / 100;
  let idx = 1;
  for (const band of profile.bands) {
    if (!band.enabled) continue;
    const isGain = band.type === 'peaking' || band.type === 'lowshelf' || band.type === 'highshelf';
    const gain = isGain ? band.gain * mix : 0;
    const fc = Math.round(band.freq * 10) / 10;
    const q = Math.round(band.q * 100) / 100;
    if (isGain) {
      lines.push(
        `Filter ${idx}: ON ${filterTypeToApo(band.type)} Fc ${fc} Hz Gain ${gain.toFixed(2)} dB Q ${q}`
      );
    } else {
      lines.push(`Filter ${idx}: ON ${filterTypeToApo(band.type)} Fc ${fc} Hz Q ${q}`);
    }
    idx++;
  }

  // Append target shelf trims if active
  if (Math.abs(target.bassTrimDb) >= 0.1) {
    lines.push(
      `Filter ${idx}: ON LSC Fc 110 Hz Gain ${target.bassTrimDb.toFixed(2)} dB Q 0.71`
    );
    idx++;
  }
  if (Math.abs(target.trebleTrimDb) >= 0.1) {
    lines.push(
      `Filter ${idx}: ON HSC Fc 6500 Hz Gain ${target.trebleTrimDb.toFixed(2)} dB Q 0.71`
    );
  }

  return lines.join('\n') + '\n';
}

/**
 * Generates Wavelet / AutoEQ 127-band GraphicEQ string.
 */
export function exportWaveletGraphicEQ(
  profile: DeviceProfile,
  target: TargetSettings
): string {
  const freqs = generateLogFrequencies(127, 20, 20000);
  const pairs = freqs.map((f) => {
    const { magDb } = evaluateCombinedCorrection(profile.bands, target, f);
    return `${Math.round(f)} ${magDb.toFixed(2)}`;
  });
  return `GraphicEQ: ${pairs.join('; ')}\n`;
}

/**
 * Generates CSV table of parametric filters for FabFilter Pro-Q, ReaEQ, Logic Channel EQ, etc.
 */
export function exportCsvFilters(
  profile: DeviceProfile,
  target: TargetSettings
): string {
  const mix = target.dryWet / 100;
  const rows = ['Index,Actif,Type,Frequence_Hz,Gain_dB,Q'];
  profile.bands.forEach((b, i) => {
    const isGain = b.type === 'peaking' || b.type === 'lowshelf' || b.type === 'highshelf';
    rows.push(
      [
        i + 1,
        b.enabled ? 'OUI' : 'NON',
        b.type,
        b.freq.toFixed(1),
        (isGain ? b.gain * mix : 0).toFixed(2),
        b.q.toFixed(2),
      ].join(',')
    );
  });
  return rows.join('\n') + '\n';
}

/**
 * Generates a real stereo 32-bit IEEE Float WAV Impulse Response file containing the
 * linear-phase FIR calibration filter (48 kHz, ready for any DAW convolution plugin).
 */
export function exportWavImpulseResponseBlob(
  profile: DeviceProfile,
  target: TargetSettings,
  sampleRate = 48000,
  numTaps = 1025
): Blob {
  const kernel = generateLinearPhaseFIR(profile.bands, target, sampleRate, numTaps);
  const numChannels = 2;
  const bytesPerSample = 4; // 32-bit float
  const dataSize = numTaps * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 3, true); // IEEE Float format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 32, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numTaps; i++) {
    view.setFloat32(offset, kernel[i], true);
    view.setFloat32(offset + 4, kernel[i], true);
    offset += 8;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export function exportCalibreFullPackJson(params: {
  allProfiles: DeviceProfile[];
  customProfiles: DeviceProfile[];
  activeProfileId: string;
  target: TargetSettings;
  monitoring: {
    phaseMode: string;
    autoHeadroom: boolean;
    manualPreampDb: number;
    outputGainDb: number;
    balanceLR: number;
    channelMode: string;
    polarityInvert: boolean;
    swapLR: boolean;
    crossfeed: number;
    simulationId: string;
  };
}): string {
  return JSON.stringify(
    {
      format: 'calibre-full-pack',
      version: 1,
      exportedAt: new Date().toISOString(),
      activeProfileId: params.activeProfileId,
      target: params.target,
      monitoring: params.monitoring,
      customProfiles: params.customProfiles,
      profiles: params.allProfiles,
    },
    null,
    2
  );
}

export function triggerDownload(content: string | Blob, filename: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
