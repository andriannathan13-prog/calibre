import { EqBand, FilterType, TargetPoint, TargetPresetId, TargetSettings } from '../types/audio';

export const MIN_FREQ = 20;
export const MAX_FREQ = 20000;
export const DEFAULT_SAMPLE_RATE = 48000;

/**
 * Generates logarithmically spaced frequencies between 20 Hz and 20 kHz.
 */
export function generateLogFrequencies(count = 256, minF = MIN_FREQ, maxF = MAX_FREQ): number[] {
  const out: number[] = new Array(count);
  const logMin = Math.log10(minF);
  const logMax = Math.log10(maxF);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    out[i] = Math.pow(10, logMin + t * (logMax - logMin));
  }
  return out;
}

export function freqToX(freq: number, width: number, minF = MIN_FREQ, maxF = MAX_FREQ): number {
  const clamped = Math.max(minF, Math.min(maxF, freq));
  return ((Math.log10(clamped) - Math.log10(minF)) / (Math.log10(maxF) - Math.log10(minF))) * width;
}

export function xToFreq(x: number, width: number, minF = MIN_FREQ, maxF = MAX_FREQ): number {
  const ratio = Math.max(0, Math.min(1, x / Math.max(1, width)));
  return Math.pow(10, Math.log10(minF) + ratio * (Math.log10(maxF) - Math.log10(minF)));
}

export function dbToY(db: number, height: number, rangeDb = 18): number {
  const clamped = Math.max(-rangeDb, Math.min(rangeDb, db));
  return height * 0.5 - (clamped / (rangeDb * 2)) * height;
}

export function yToDb(y: number, height: number, rangeDb = 18): number {
  const ratio = (height * 0.5 - y) / Math.max(1, height);
  return Math.max(-rangeDb, Math.min(rangeDb, ratio * rangeDb * 2));
}

export function formatFreq(freq: number): string {
  if (freq >= 1000) {
    const k = freq / 1000;
    return k >= 10 ? `${k.toFixed(1)} kHz` : `${k.toFixed(2)} kHz`;
  }
  return `${Math.round(freq)} Hz`;
}

export function formatDb(db: number, showPlus = true): string {
  const rounded = Math.abs(db) < 0.04 ? 0 : db;
  const sign = showPlus && rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(1)} dB`;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function freqToNote(freq: number): string {
  const midi = Math.round(12 * Math.log2(freq / 440) + 69);
  if (midi < 0 || midi > 132) return '';
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

/**
 * RBJ Audio EQ Cookbook biquad coefficients.
 */
interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a0: number;
  a1: number;
  a2: number;
}

export function computeBiquadCoeffs(
  type: FilterType,
  freq: number,
  gainDb: number,
  q: number,
  sampleRate = DEFAULT_SAMPLE_RATE
): BiquadCoeffs {
  const f0 = Math.max(10, Math.min(sampleRate * 0.49, freq));
  const safeQ = Math.max(0.1, Math.min(24, q));
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * f0) / sampleRate;
  const cosw0 = Math.cos(w0);
  const sinw0 = Math.sin(w0);
  const alpha = sinw0 / (2 * safeQ);

  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;

  switch (type) {
    case 'peaking':
      b0 = 1 + alpha * A;
      b1 = -2 * cosw0;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cosw0;
      a2 = 1 - alpha / A;
      break;
    case 'lowshelf': {
      const sq = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 - (A - 1) * cosw0 + sq);
      b1 = 2 * A * (A - 1 - (A + 1) * cosw0);
      b2 = A * (A + 1 - (A - 1) * cosw0 - sq);
      a0 = A + 1 + (A - 1) * cosw0 + sq;
      a1 = -2 * (A - 1 + (A + 1) * cosw0);
      a2 = A + 1 + (A - 1) * cosw0 - sq;
      break;
    }
    case 'highshelf': {
      const sq = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 + (A - 1) * cosw0 + sq);
      b1 = -2 * A * (A - 1 + (A + 1) * cosw0);
      b2 = A * (A + 1 + (A - 1) * cosw0 - sq);
      a0 = A + 1 - (A - 1) * cosw0 + sq;
      a1 = 2 * (A - 1 - (A + 1) * cosw0);
      a2 = A + 1 - (A - 1) * cosw0 - sq;
      break;
    }
    case 'highpass':
      b0 = (1 + cosw0) / 2;
      b1 = -(1 + cosw0);
      b2 = (1 + cosw0) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosw0;
      a2 = 1 - alpha;
      break;
    case 'lowpass':
      b0 = (1 - cosw0) / 2;
      b1 = 1 - cosw0;
      b2 = (1 - cosw0) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosw0;
      a2 = 1 - alpha;
      break;
    case 'notch':
      b0 = 1;
      b1 = -2 * cosw0;
      b2 = 1;
      a0 = 1 + alpha;
      a1 = -2 * cosw0;
      a2 = 1 - alpha;
      break;
  }

  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a0: 1, a1: a1 / a0, a2: a2 / a0 };
}

/**
 * Evaluates a single biquad filter's magnitude (dB) and phase (degrees) at frequency `freq`.
 */
export function evaluateBiquad(
  type: FilterType,
  fc: number,
  gainDb: number,
  q: number,
  freq: number,
  sampleRate = DEFAULT_SAMPLE_RATE
): { magDb: number; phaseDeg: number } {
  const { b0, b1, b2, a1, a2 } = computeBiquadCoeffs(type, fc, gainDb, q, sampleRate);
  const w = (2 * Math.PI * freq) / sampleRate;
  const cos1 = Math.cos(w);
  const sin1 = Math.sin(w);
  const cos2 = Math.cos(2 * w);
  const sin2 = Math.sin(2 * w);

  const numRe = b0 + b1 * cos1 + b2 * cos2;
  const numIm = -(b1 * sin1 + b2 * sin2);
  const denRe = 1 + a1 * cos1 + a2 * cos2;
  const denIm = -(a1 * sin1 + a2 * sin2);

  const denMag2 = denRe * denRe + denIm * denIm;
  const re = (numRe * denRe + numIm * denIm) / (denMag2 || 1e-18);
  const im = (numIm * denRe - numRe * denIm) / (denMag2 || 1e-18);

  const mag = Math.sqrt(re * re + im * im);
  const magDb = 20 * Math.log10(Math.max(1e-6, mag));
  const phaseDeg = (Math.atan2(im, re) * 180) / Math.PI;

  return { magDb, phaseDeg };
}

/**
 * Evaluates total EQ correction curve (optionally scaled by dry/wet).
 */
export function evaluateBandsResponse(
  bands: EqBand[],
  freq: number,
  dryWet = 100,
  sampleRate = DEFAULT_SAMPLE_RATE
): { magDb: number; phaseDeg: number } {
  const mix = Math.max(0, Math.min(1, dryWet / 100));
  let magDb = 0;
  let phaseDeg = 0;
  for (const band of bands) {
    if (!band.enabled) continue;
    const isGainFilter = band.type === 'peaking' || band.type === 'lowshelf' || band.type === 'highshelf';
    const effectiveGain = isGainFilter ? band.gain * mix : band.gain;
    if (isGainFilter && Math.abs(effectiveGain) < 0.001) continue;
    const res = evaluateBiquad(band.type, band.freq, effectiveGain, band.q, freq, sampleRate);
    magDb += res.magDb;
    phaseDeg += res.phaseDeg;
  }
  // Wrap phase smoothly to [-180, 180]
  while (phaseDeg > 180) phaseDeg -= 360;
  while (phaseDeg < -180) phaseDeg += 360;
  return { magDb, phaseDeg };
}

/**
 * Interpolates sorted [freq, gain] pairs in log-frequency space.
 */
export function interpolateLogCurve(points: Array<[number, number]>, freq: number): number {
  if (points.length === 0) return 0;
  if (points.length === 1) return points[0][1];
  const logF = Math.log10(Math.max(10, freq));
  if (logF <= Math.log10(points[0][0])) return points[0][1];
  const last = points[points.length - 1];
  if (logF >= Math.log10(last[0])) return last[1];

  for (let i = 0; i < points.length - 1; i++) {
    const f0 = Math.log10(points[i][0]);
    const f1 = Math.log10(points[i + 1][0]);
    if (logF >= f0 && logF <= f1) {
      const t = (logF - f0) / Math.max(1e-6, f1 - f0);
      // Smooth cosine interpolation for realistic acoustic curve display
      const mu = (1 - Math.cos(t * Math.PI)) * 0.5;
      return points[i][1] * (1 - mu) + points[i + 1][1] * mu;
    }
  }
  return 0;
}

export const TARGET_PRESET_POINTS: Record<Exclude<TargetPresetId, 'custom'>, TargetPoint[]> = {
  linear: [
    { freq: 32, gain: 0 },
    { freq: 100, gain: 0 },
    { freq: 300, gain: 0 },
    { freq: 1000, gain: 0 },
    { freq: 3000, gain: 0 },
    { freq: 8000, gain: 0 },
    { freq: 16000, gain: 0 },
  ],
  harman: [
    { freq: 32, gain: 2.8 },
    { freq: 100, gain: 1.8 },
    { freq: 300, gain: 0.2 },
    { freq: 1000, gain: 0 },
    { freq: 3000, gain: -0.6 },
    { freq: 8000, gain: -1.4 },
    { freq: 16000, gain: -2.2 },
  ],
  bk_room: [
    { freq: 32, gain: 2.0 },
    { freq: 100, gain: 1.4 },
    { freq: 300, gain: 0.6 },
    { freq: 1000, gain: 0 },
    { freq: 3000, gain: -0.8 },
    { freq: 8000, gain: -1.8 },
    { freq: 16000, gain: -3.0 },
  ],
  mastering_soft: [
    { freq: 32, gain: 0.8 },
    { freq: 100, gain: 0.5 },
    { freq: 300, gain: 0.2 },
    { freq: 1000, gain: 0 },
    { freq: 3000, gain: -0.5 },
    { freq: 8000, gain: -1.0 },
    { freq: 16000, gain: -1.6 },
  ],
};

export function getTargetCurveGain(target: TargetSettings, freq: number): number {
  const basePoints: TargetPoint[] =
    target.presetId === 'custom'
      ? target.customPoints
      : TARGET_PRESET_POINTS[target.presetId];
  const pairs: Array<[number, number]> = [...basePoints]
    .sort((a, b) => a.freq - b.freq)
    .map((p) => [p.freq, p.gain]);
  let gain = interpolateLogCurve(pairs, freq);

  // Add tilt around 1 kHz (dB/octave)
  if (Math.abs(target.tiltDbPerOct) > 0.001) {
    const octavesFrom1k = Math.log2(Math.max(10, freq) / 1000);
    gain += target.tiltDbPerOct * octavesFrom1k * 0.5;
  }

  // Add macro bass / treble shelf trims
  if (Math.abs(target.bassTrimDb) > 0.01) {
    gain += evaluateBiquad('lowshelf', 110, target.bassTrimDb, 0.707, freq).magDb;
  }
  if (Math.abs(target.trebleTrimDb) > 0.01) {
    gain += evaluateBiquad('highshelf', 6500, target.trebleTrimDb, 0.707, freq).magDb;
  }

  return gain;
}

/**
 * Evaluates the net additional target EQ correction (target curve delta over flat).
 */
export function evaluateCombinedCorrection(
  bands: EqBand[],
  target: TargetSettings,
  freq: number,
  sampleRate = DEFAULT_SAMPLE_RATE
): { magDb: number; phaseDeg: number } {
  const bandRes = evaluateBandsResponse(bands, freq, target.dryWet, sampleRate);
  const targetDb = getTargetCurveGain(target, freq);
  return {
    magDb: bandRes.magDb + targetDb,
    phaseDeg: bandRes.phaseDeg,
  };
}

/**
 * Computes safe headroom preamp gain (in dB) so the peak boost never clips.
 */
export function computeSafeHeadroomDb(bands: EqBand[], target: TargetSettings): number {
  const freqs = generateLogFrequencies(180);
  let maxBoost = 0;
  for (const f of freqs) {
    const { magDb } = evaluateCombinedCorrection(bands, target, f);
    if (magDb > maxBoost) maxBoost = magDb;
  }
  if (maxBoost <= 0.1) return 0;
  return -Math.min(20, Math.round((maxBoost + 0.3) * 10) / 10);
}

/**
 * Generates a real linear-phase FIR convolution kernel from the combined EQ + target curve
 * using inverse DFT with a Blackman-Harris window (100% zero phase distortion).
 */
export function generateLinearPhaseFIR(
  bands: EqBand[],
  target: TargetSettings,
  sampleRate = DEFAULT_SAMPLE_RATE,
  numTaps = 1025 // odd length for exact integer group delay symmetry
): Float32Array {
  // Use radix-2 FFT size larger than numTaps
  const fftSize = 2048;
  const half = fftSize / 2;
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);

  for (let k = 0; k <= half; k++) {
    const freq = Math.max(20, (k * sampleRate) / fftSize);
    const { magDb } = evaluateCombinedCorrection(bands, target, freq, sampleRate);
    // Clamp extremes for numerical stability
    const safeDb = Math.max(-24, Math.min(24, magDb));
    const linMag = Math.pow(10, safeDb / 20);
    re[k] = linMag;
    im[k] = 0;
    if (k > 0 && k < half) {
      re[fftSize - k] = linMag;
      im[fftSize - k] = 0;
    }
  }

  // Inverse FFT via conjugate forward FFT
  radix2FFT(re, im, true);

  // Circular shift to center the impulse + apply Blackman-Harris window
  const kernel = new Float32Array(numTaps);
  const center = (numTaps - 1) / 2;
  for (let n = 0; n < numTaps; n++) {
    const idx = (n - center + fftSize) % fftSize;
    const w =
      0.35875 -
      0.48829 * Math.cos((2 * Math.PI * n) / (numTaps - 1)) +
      0.14128 * Math.cos((4 * Math.PI * n) / (numTaps - 1)) -
      0.01168 * Math.cos((6 * Math.PI * n) / (numTaps - 1));
    kernel[n] = re[idx] * w;
  }

  // Normalize preamp headroom so convolution never clips
  const headroomDb = computeSafeHeadroomDb(bands, target);
  const headroomLin = Math.pow(10, headroomDb / 20);
  for (let n = 0; n < numTaps; n++) {
    kernel[n] *= headroomLin;
  }

  return kernel;
}

/**
 * In-place iterative Cooley-Tukey radix-2 FFT.
 */
function radix2FFT(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + len / 2] * wRe - im[i + j + len / 2] * wIm;
        const vIm = re[i + j + len / 2] * wIm + im[i + j + len / 2] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe;
        im[i + j + len / 2] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

/**
 * Computes raw (uncalibrated) frequency deviation estimate for a profile.
 * If the profile includes explicit rawPoints, use them; otherwise invert the correction bands.
 */
export function evaluateRawDeviation(
  rawPoints: Array<[number, number]> | undefined,
  bands: EqBand[],
  freq: number
): number {
  if (rawPoints && rawPoints.length >= 2) {
    return interpolateLogCurve(rawPoints, freq);
  }
  return -evaluateBandsResponse(bands, freq, 100).magDb;
}

/**
 * Computes a deviation flatness metric (RMS deviation in dB across 40 Hz - 16 kHz).
 */
export function computeFlatnessRms(
  rawPoints: Array<[number, number]> | undefined,
  bands: EqBand[],
  dryWet = 100
): { beforeRms: number; afterRms: number; maxAbsAfter: number } {
  const freqs = generateLogFrequencies(96, 40, 16000);
  let sumBefore = 0;
  let sumAfter = 0;
  let maxAfter = 0;
  for (const f of freqs) {
    const raw = evaluateRawDeviation(rawPoints, bands, f);
    const eq = evaluateBandsResponse(bands, f, dryWet).magDb;
    const after = raw + eq;
    sumBefore += raw * raw;
    sumAfter += after * after;
    if (Math.abs(after) > maxAfter) maxAfter = Math.abs(after);
  }
  return {
    beforeRms: Math.sqrt(sumBefore / freqs.length),
    afterRms: Math.sqrt(sumAfter / freqs.length),
    maxAbsAfter: maxAfter,
  };
}
