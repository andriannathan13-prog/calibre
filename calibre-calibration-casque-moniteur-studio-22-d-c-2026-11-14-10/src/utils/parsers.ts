import { EqBand, FilterType } from '../types/audio';

export interface ParsedProfileResult {
  name: string;
  bands: EqBand[];
  rawPoints?: Array<[number, number]>;
  preampDb?: number;
  formatDetected: 'equalizer_apo' | 'frequency_response' | 'json';
  warnings: string[];
}

function makeId(prefix = 'b'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Maps Equalizer APO filter tokens to internal FilterType.
 */
function parseApoFilterType(token: string): FilterType | null {
  const upper = token.toUpperCase();
  if (upper === 'PK' || upper === 'PEQ') return 'peaking';
  if (upper === 'LS' || upper === 'LSC' || upper === 'LSQ') return 'lowshelf';
  if (upper === 'HS' || upper === 'HSC' || upper === 'HSQ') return 'highshelf';
  if (upper === 'HP' || upper === 'HPQ' || upper === 'HPF') return 'highpass';
  if (upper === 'LP' || upper === 'LPQ' || upper === 'LPF') return 'lowpass';
  if (upper === 'NO') return 'notch';
  return null;
}

/**
 * Parses Equalizer APO / AutoEQ ParametricEQ.txt format.
 */
function parseEqualizerApo(text: string): ParsedProfileResult | null {
  const lines = text.split(/\r?\n/);
  const bands: EqBand[] = [];
  let preampDb: number | undefined;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const preMatch = line.match(/^Preamp:\s*([+-]?\d+(?:\.\d+)?)\s*dB/i);
    if (preMatch) {
      preampDb = parseFloat(preMatch[1]);
      continue;
    }

    const filterMatch = line.match(
      /^Filter\s*\d*:\s*(ON|OFF)\s+([A-Z]+)\s+Fc\s+(\d+(?:\.\d+)?)\s*Hz(?:\s+Gain\s+([+-]?\d+(?:\.\d+)?)\s*dB)?(?:\s+Q\s+(\d+(?:\.\d+)?))?/i
    );
    if (filterMatch) {
      const enabled = filterMatch[1].toUpperCase() === 'ON';
      const type = parseApoFilterType(filterMatch[2]);
      const freq = parseFloat(filterMatch[3]);
      const gain = filterMatch[4] ? parseFloat(filterMatch[4]) : 0;
      const q = filterMatch[5] ? parseFloat(filterMatch[5]) : 1.0;
      if (type && Number.isFinite(freq)) {
        bands.push({
          id: makeId('apo'),
          enabled,
          type,
          freq: Math.max(20, Math.min(20000, freq)),
          gain: Math.max(-20, Math.min(20, gain)),
          q: Math.max(0.2, Math.min(18, q)),
        });
      }
    }
  }

  if (bands.length === 0) return null;
  return {
    name: 'Profil importé (Equalizer APO)',
    bands: bands.slice(0, 16),
    preampDb,
    formatDetected: 'equalizer_apo',
    warnings:
      bands.length > 16
        ? ['Plus de 16 filtres détectés : les 16 premiers ont été importés.']
        : [],
  };
}

/**
 * Fits up to `maxBands` peaking filters automatically to invert a measured raw curve
 * (freq, dB) into a faithful linear correction profile.
 */
export function fitInverseEqBands(
  rawPoints: Array<[number, number]>,
  maxBands = 10
): EqBand[] {
  if (rawPoints.length < 2) return [];

  // Sample onto 64 log-spaced points from 25 Hz to 18 kHz
  const gridFreqs: number[] = [];
  const logMin = Math.log10(25);
  const logMax = Math.log10(18000);
  const numPts = 64;
  for (let i = 0; i < numPts; i++) {
    gridFreqs.push(Math.pow(10, logMin + (i / (numPts - 1)) * (logMax - logMin)));
  }

  // Linearly interpolate rawPoints in log-freq
  const rawDb = gridFreqs.map((f) => {
    const lf = Math.log10(f);
    if (lf <= Math.log10(rawPoints[0][0])) return rawPoints[0][1];
    const last = rawPoints[rawPoints.length - 1];
    if (lf >= Math.log10(last[0])) return last[1];
    for (let i = 0; i < rawPoints.length - 1; i++) {
      const f0 = Math.log10(rawPoints[i][0]);
      const f1 = Math.log10(rawPoints[i + 1][0]);
      if (lf >= f0 && lf <= f1) {
        const t = (lf - f0) / Math.max(1e-6, f1 - f0);
        return rawPoints[i][1] + t * (rawPoints[i + 1][1] - rawPoints[i][1]);
      }
    }
    return 0;
  });

  // Normalize around 1 kHz median (300 Hz - 3 kHz)
  const midSamples: number[] = [];
  for (let i = 0; i < numPts; i++) {
    if (gridFreqs[i] >= 300 && gridFreqs[i] <= 3000) midSamples.push(rawDb[i]);
  }
  const refDb =
    midSamples.length > 0
      ? midSamples.reduce((a, b) => a + b, 0) / midSamples.length
      : 0;

  const targetCorrection = rawDb.map((d) => -(d - refDb));
  const residual = [...targetCorrection];
  const bands: EqBand[] = [];

  // Greedy iterative bell fitter
  for (let b = 0; b < maxBands; b++) {
    let bestIdx = -1;
    let bestAbs = 0;
    for (let i = 1; i < numPts - 1; i++) {
      const a = Math.abs(residual[i]);
      if (a > bestAbs) {
        bestAbs = a;
        bestIdx = i;
      }
    }
    if (bestIdx === -1 || bestAbs < 0.7) break;

    const fc = gridFreqs[bestIdx];
    const gain = Math.max(-14, Math.min(14, residual[bestIdx]));
    // Estimate width from half-magnitude crossings
    let left = bestIdx;
    let right = bestIdx;
    while (left > 0 && Math.sign(residual[left]) === Math.sign(gain) && Math.abs(residual[left]) >= bestAbs * 0.48) {
      left--;
    }
    while (right < numPts - 1 && Math.sign(residual[right]) === Math.sign(gain) && Math.abs(residual[right]) >= bestAbs * 0.48) {
      right++;
    }
    const octWidth = Math.max(0.18, Math.log2(gridFreqs[right] / gridFreqs[left]));
    const q = Math.max(0.6, Math.min(8.5, Math.round((1.41 / octWidth) * 10) / 10));

    bands.push({
      id: makeId('fit'),
      enabled: true,
      type: bestIdx <= 4 ? 'lowshelf' : bestIdx >= numPts - 5 ? 'highshelf' : 'peaking',
      freq: Math.round(fc),
      gain: Math.round(gain * 10) / 10,
      q: bestIdx <= 4 || bestIdx >= numPts - 5 ? 0.71 : q,
    });

    // Subtract approximate Gaussian bell contribution in log-freq
    const sigma = octWidth * 0.55;
    for (let i = 0; i < numPts; i++) {
      const distOct = Math.log2(gridFreqs[i] / fc);
      const bell = Math.exp(-0.5 * Math.pow(distOct / Math.max(0.15, sigma), 2));
      residual[i] -= gain * bell;
    }
  }

  return bands.sort((a, b) => a.freq - b.freq);
}

/**
 * Parses CSV / TXT frequency response measurements (e.g. REW, AutoEQ, Squiglink).
 */
function parseFrequencyResponseTable(text: string): ParsedProfileResult | null {
  const lines = text.split(/\r?\n/);
  const pairs: Array<[number, number]> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('*') || line.startsWith('#') || line.startsWith('"')) continue;
    const parts = line.split(/[\s,;\t]+/).filter(Boolean);
    if (parts.length < 2) continue;
    const freq = parseFloat(parts[0]);
    const db = parseFloat(parts[1]);
    if (Number.isFinite(freq) && Number.isFinite(db) && freq >= 10 && freq <= 24000 && Math.abs(db) < 120) {
      pairs.push([freq, db]);
    }
  }

  if (pairs.length < 5) return null;
  pairs.sort((a, b) => a[0] - b[0]);

  // Normalize relative to 1 kHz average
  const mid = pairs.filter(([f]) => f >= 400 && f <= 2500).map(([, d]) => d);
  const offset = mid.length > 0 ? mid.reduce((a, b) => a + b, 0) / mid.length : 0;
  const normalizedPairs: Array<[number, number]> = pairs.map(([f, d]) => [
    Math.round(f * 10) / 10,
    Math.round((d - offset) * 100) / 100,
  ]);

  // Downsample rawPoints for fast rendering (max 64 points)
  const step = Math.max(1, Math.floor(normalizedPairs.length / 64));
  const rawPoints = normalizedPairs.filter((_, i) => i % step === 0 || i === normalizedPairs.length - 1);

  const bands = fitInverseEqBands(normalizedPairs, 10);
  return {
    name: 'Profil mesuré (Import CSV/TXT)',
    bands,
    rawPoints,
    formatDetected: 'frequency_response',
    warnings: [
      `${pairs.length} points analysés · ${bands.length} filtres de correction linéaire générés automatiquement.`,
    ],
  };
}

/**
 * Universal profile parser supporting JSON backup, Equalizer APO, AutoEQ, and REW CSV/TXT.
 */
export function parseCalibrationFile(text: string, filename = ''): ParsedProfileResult {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Le fichier est vide.');
  }

  // Try JSON
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const json = JSON.parse(trimmed);
      const item = Array.isArray(json) ? json[0] : json;
      if (item && Array.isArray(item.bands)) {
        return {
          name: item.model || item.name || filename.replace(/\.[^.]+$/, '') || 'Profil JSON importé',
          bands: item.bands.map((b: Partial<EqBand>) => ({
            id: b.id || makeId('j'),
            enabled: b.enabled ?? true,
            type: (b.type as FilterType) || 'peaking',
            freq: Number(b.freq) || 1000,
            gain: Number(b.gain) || 0,
            q: Number(b.q) || 1.4,
          })),
          rawPoints: Array.isArray(item.rawPoints) ? item.rawPoints : undefined,
          formatDetected: 'json',
          warnings: [],
        };
      }
    } catch {
      // fall through to text parsers
    }
  }

  // Try Equalizer APO / AutoEQ ParametricEQ
  const apo = parseEqualizerApo(trimmed);
  if (apo) {
    const cleanName = filename ? filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') : apo.name;
    return { ...apo, name: cleanName };
  }

  // Try REW / Squiglink frequency response table
  const fr = parseFrequencyResponseTable(trimmed);
  if (fr) {
    const cleanName = filename ? filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') : fr.name;
    return { ...fr, name: cleanName };
  }

  throw new Error(
    'Format non reconnu. Formats pris en charge : Equalizer APO (.txt), AutoEQ ParametricEQ (.txt), REW / Squiglink (CSV/TXT freq dB) ou sauvegarde JSON Calibre.'
  );
}
