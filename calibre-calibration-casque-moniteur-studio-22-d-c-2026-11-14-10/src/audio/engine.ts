import {
  AudioSourceType,
  EqBand,
  MonitoringSettings,
  SimulationProfile,
  TargetSettings,
} from '../types/audio';
import {
  computeSafeHeadroomDb,
  generateLinearPhaseFIR,
  TARGET_PRESET_POINTS,
} from '../utils/dsp';
import { SIMULATION_PROFILES } from '../data/profiles';

export interface MeterSnapshot {
  peakL: number; // dBFS (-90 to +6)
  peakR: number;
  rmsL: number;
  rmsR: number;
  lufsMomentary: number;
  clipped: boolean;
  playing: boolean;
  currentTime: number;
  duration: number;
  fileName: string | null;
}

const MAX_IIR_BANDS = 16;
const TARGET_SHELF_COUNT = 5; // low/mid-low/mid-high/high approximations for smooth target curve in IIR mode

function dbToLin(db: number): number {
  return Math.pow(10, db / 20);
}

function linToDb(lin: number): number {
  return 20 * Math.log10(Math.max(1e-5, lin));
}

export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private sourceBus: GainNode | null = null;
  private preAnalyser: AnalyserNode | null = null;
  private postAnalyser: AnalyserNode | null = null;
  private splitterPost: ChannelSplitterNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private micAnalyser: AnalyserNode | null = null;

  // Calibration paths
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private preampNode: GainNode | null = null;
  private iirPathGain: GainNode | null = null;
  private firPathGain: GainNode | null = null;
  private iirFilters: BiquadFilterNode[] = [];
  private targetFilters: BiquadFilterNode[] = [];
  private firConvolver: ConvolverNode | null = null;

  // Crossfeed network
  private cfSplitter: ChannelSplitterNode | null = null;
  private cfMerger: ChannelMergerNode | null = null;
  private cfDirectL: GainNode | null = null;
  private cfDirectR: GainNode | null = null;
  private cfCrossLtoR: GainNode | null = null;
  private cfCrossRtoL: GainNode | null = null;
  private cfFilterL: BiquadFilterNode | null = null;
  private cfFilterR: BiquadFilterNode | null = null;
  private cfDelayL: DelayNode | null = null;
  private cfDelayR: DelayNode | null = null;

  // Simulation chain (max 5 filters)
  private simFilters: BiquadFilterNode[] = [];
  private simGain: GainNode | null = null;

  // Routing / Monitoring matrix
  private matSplitter: ChannelSplitterNode | null = null;
  private matMerger: ChannelMergerNode | null = null;
  private matLL: GainNode | null = null;
  private matLR: GainNode | null = null;
  private matRL: GainNode | null = null;
  private matRR: GainNode | null = null;
  private outputGain: GainNode | null = null;

  // Active source nodes
  private currentSourceType: AudioSourceType = 'music_loop';
  private activeNodes: AudioNode[] = [];
  private loopTimer: number | null = null;
  private isPlaying = false;
  private sineOsc: OscillatorNode | null = null;
  private sineFreq = 1000;
  private soloBandNode: BiquadFilterNode | null = null;
  private soloEnabled = false;

  // Uploaded file state
  private fileBuffer: AudioBuffer | null = null;
  private fileName: string | null = null;
  private fileSource: AudioBufferSourceNode | null = null;
  private fileStartTime = 0;
  private fileOffset = 0;

  // Mic stream
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;

  // Metering scratch buffers
  private timeBufL = new Float32Array(512);
  private timeBufR = new Float32Array(512);
  private preFreqBuf = new Float32Array(1024);
  private postFreqBuf = new Float32Array(1024);
  private micFreqBuf = new Float32Array(1024);
  private clipLatch = false;
  private lastFirKey = '';

  // Cached state
  private lastBands: EqBand[] = [];
  private lastTarget: TargetSettings | null = null;
  private lastMonitoring: MonitoringSettings | null = null;

  private ensureContext(): AudioContext {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.ctx = ctx;

    this.sourceBus = ctx.createGain();
    this.sourceBus.gain.value = 1;

    // Pre analyser (raw input)
    this.preAnalyser = ctx.createAnalyser();
    this.preAnalyser.fftSize = 2048;
    this.preAnalyser.smoothingTimeConstant = 0.78;
    this.preFreqBuf = new Float32Array(this.preAnalyser.frequencyBinCount);

    // Optional solo audition bandpass filter (inactive by default)
    this.soloBandNode = ctx.createBiquadFilter();
    this.soloBandNode.type = 'bandpass';
    this.soloBandNode.frequency.value = 1000;
    this.soloBandNode.Q.value = 4.0;

    // Dry/Wet bypass crossfade
    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();
    this.dryGain.gain.value = 0;
    this.wetGain.gain.value = 1;

    // Safe headroom preamp
    this.preampNode = ctx.createGain();
    this.preampNode.gain.value = 1;

    // IIR path: cascaded bands + target filters
    this.iirPathGain = ctx.createGain();
    this.iirPathGain.gain.value = 1;

    this.iirFilters = [];
    for (let i = 0; i < MAX_IIR_BANDS; i++) {
      const f = ctx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = 1000;
      f.Q.value = 1;
      f.gain.value = 0;
      this.iirFilters.push(f);
    }

    this.targetFilters = [];
    for (let i = 0; i < TARGET_SHELF_COUNT; i++) {
      const f = ctx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = 1000;
      f.Q.value = 0.7;
      f.gain.value = 0;
      this.targetFilters.push(f);
    }

    // FIR linear phase path
    this.firPathGain = ctx.createGain();
    this.firPathGain.gain.value = 0;
    this.firConvolver = ctx.createConvolver();
    this.firConvolver.normalize = false;

    const calSum = ctx.createGain();
    calSum.gain.value = 1;

    // Wire sourceBus -> preAnalyser -> dry/wet
    this.sourceBus.connect(this.preAnalyser);
    this.sourceBus.connect(this.dryGain);
    this.sourceBus.connect(this.preampNode);

    // Preamp -> IIR chain -> iirPathGain -> wetGain
    let prev: AudioNode = this.preampNode;
    for (const f of this.iirFilters) {
      prev.connect(f);
      prev = f;
    }
    for (const tf of this.targetFilters) {
      prev.connect(tf);
      prev = tf;
    }
    prev.connect(this.iirPathGain);
    this.iirPathGain.connect(this.wetGain);

    // SourceBus (FIR already includes headroom normalization) -> firConvolver -> firPathGain -> wetGain
    this.sourceBus.connect(this.firConvolver);
    this.firConvolver.connect(this.firPathGain);
    this.firPathGain.connect(this.wetGain);

    this.dryGain.connect(calSum);
    this.wetGain.connect(calSum);

    // Crossfeed network
    this.cfSplitter = ctx.createChannelSplitter(2);
    this.cfMerger = ctx.createChannelMerger(2);
    this.cfDirectL = ctx.createGain();
    this.cfDirectR = ctx.createGain();
    this.cfCrossLtoR = ctx.createGain();
    this.cfCrossRtoL = ctx.createGain();
    this.cfDelayL = ctx.createDelay(0.01);
    this.cfDelayR = ctx.createDelay(0.01);
    this.cfDelayL.delayTime.value = 0.00028;
    this.cfDelayR.delayTime.value = 0.00028;
    this.cfFilterL = ctx.createBiquadFilter();
    this.cfFilterR = ctx.createBiquadFilter();
    this.cfFilterL.type = 'lowpass';
    this.cfFilterR.type = 'lowpass';
    this.cfFilterL.frequency.value = 720;
    this.cfFilterR.frequency.value = 720;

    calSum.connect(this.cfSplitter);
    this.cfSplitter.connect(this.cfDirectL, 0);
    this.cfDirectL.connect(this.cfMerger, 0, 0);
    this.cfSplitter.connect(this.cfDirectR, 1);
    this.cfDirectR.connect(this.cfMerger, 0, 1);
    // L -> R crossfeed
    this.cfSplitter.connect(this.cfDelayL, 0);
    this.cfDelayL.connect(this.cfFilterL);
    this.cfFilterL.connect(this.cfCrossLtoR);
    this.cfCrossLtoR.connect(this.cfMerger, 0, 1);
    // R -> L crossfeed
    this.cfSplitter.connect(this.cfDelayR, 1);
    this.cfDelayR.connect(this.cfFilterR);
    this.cfFilterR.connect(this.cfCrossRtoL);
    this.cfCrossRtoL.connect(this.cfMerger, 0, 0);

    // Simulation chain
    this.simFilters = [];
    let simPrev: AudioNode = this.cfMerger;
    for (let i = 0; i < 5; i++) {
      const sf = ctx.createBiquadFilter();
      sf.type = 'peaking';
      sf.gain.value = 0;
      sf.frequency.value = 1000;
      sf.Q.value = 1;
      simPrev.connect(sf);
      simPrev = sf;
      this.simFilters.push(sf);
    }
    this.simGain = ctx.createGain();
    this.simGain.gain.value = 1;
    simPrev.connect(this.simGain);

    // Channel routing matrix (Mono, Mid, Side, Swap, Balance, Polarity)
    this.matSplitter = ctx.createChannelSplitter(2);
    this.matMerger = ctx.createChannelMerger(2);
    this.matLL = ctx.createGain();
    this.matLR = ctx.createGain();
    this.matRL = ctx.createGain();
    this.matRR = ctx.createGain();

    this.simGain.connect(this.matSplitter);
    this.matSplitter.connect(this.matLL, 0);
    this.matSplitter.connect(this.matRL, 0);
    this.matSplitter.connect(this.matLR, 1);
    this.matSplitter.connect(this.matRR, 1);
    this.matLL.connect(this.matMerger, 0, 0);
    this.matLR.connect(this.matMerger, 0, 0);
    this.matRL.connect(this.matMerger, 0, 1);
    this.matRR.connect(this.matMerger, 0, 1);

    // Output gain
    this.outputGain = ctx.createGain();
    this.outputGain.gain.value = 1;
    this.matMerger.connect(this.outputGain);

    // Post analyser & stereo meters
    this.postAnalyser = ctx.createAnalyser();
    this.postAnalyser.fftSize = 2048;
    this.postAnalyser.smoothingTimeConstant = 0.78;
    this.postFreqBuf = new Float32Array(this.postAnalyser.frequencyBinCount);

    this.splitterPost = ctx.createChannelSplitter(2);
    this.analyserL = ctx.createAnalyser();
    this.analyserR = ctx.createAnalyser();
    this.analyserL.fftSize = 512;
    this.analyserR.fftSize = 512;
    this.timeBufL = new Float32Array(this.analyserL.fftSize);
    this.timeBufR = new Float32Array(this.analyserR.fftSize);

    this.outputGain.connect(this.postAnalyser);
    this.outputGain.connect(this.splitterPost);
    this.splitterPost.connect(this.analyserL, 0);
    this.splitterPost.connect(this.analyserR, 1);
    this.outputGain.connect(ctx.destination);

    // Apply cached params if any
    if (this.lastBands.length || this.lastTarget) {
      this.updateCalibration(this.lastBands, this.lastTarget ?? {
        presetId: 'linear',
        tiltDbPerOct: 0,
        bassTrimDb: 0,
        trebleTrimDb: 0,
        dryWet: 100,
        customPoints: [],
      });
    }
    if (this.lastMonitoring) {
      this.updateMonitoring(this.lastMonitoring);
    }

    return ctx;
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  public updateCalibration(bands: EqBand[], target: TargetSettings): void {
    this.lastBands = bands;
    this.lastTarget = target;
    if (!this.ctx || !this.preampNode) return;

    const now = this.ctx.currentTime;
    const mix = Math.max(0, Math.min(1, target.dryWet / 100));

    // Update IIR biquad filters
    for (let i = 0; i < MAX_IIR_BANDS; i++) {
      const node = this.iirFilters[i];
      const band = bands[i];
      if (!band || !band.enabled) {
        node.type = 'peaking';
        node.gain.setTargetAtTime(0, now, 0.015);
        continue;
      }
      node.type = band.type;
      node.frequency.setTargetAtTime(Math.max(20, Math.min(20000, band.freq)), now, 0.015);
      node.Q.setTargetAtTime(Math.max(0.2, Math.min(18, band.q)), now, 0.015);
      const isGain = band.type === 'peaking' || band.type === 'lowshelf' || band.type === 'highshelf';
      node.gain.setTargetAtTime(isGain ? band.gain * mix : 0, now, 0.015);
    }

    // Approximate target curve + tilt + macro trims in IIR path
    const pts =
      target.presetId === 'custom'
        ? target.customPoints
        : TARGET_PRESET_POINTS[target.presetId];
    const findPoint = (f: number) => {
      if (!pts.length) return 0;
      const sorted = [...pts].sort((a, b) => Math.abs(a.freq - f) - Math.abs(b.freq - f));
      return sorted[0].gain;
    };

    // Shelf 0: Bass macro + low target
    this.targetFilters[0].type = 'lowshelf';
    this.targetFilters[0].frequency.setTargetAtTime(110, now, 0.02);
    this.targetFilters[0].gain.setTargetAtTime(target.bassTrimDb + findPoint(80), now, 0.02);

    // Band 1: Tilt low side
    this.targetFilters[1].type = 'lowshelf';
    this.targetFilters[1].frequency.setTargetAtTime(650, now, 0.02);
    this.targetFilters[1].gain.setTargetAtTime(-target.tiltDbPerOct * 1.4, now, 0.02);

    // Band 2: Mid-presence target
    this.targetFilters[2].type = 'peaking';
    this.targetFilters[2].frequency.setTargetAtTime(3000, now, 0.02);
    this.targetFilters[2].Q.setTargetAtTime(1.1, now, 0.02);
    this.targetFilters[2].gain.setTargetAtTime(findPoint(3000), now, 0.02);

    // Band 3: Tilt high side
    this.targetFilters[3].type = 'highshelf';
    this.targetFilters[3].frequency.setTargetAtTime(1400, now, 0.02);
    this.targetFilters[3].gain.setTargetAtTime(target.tiltDbPerOct * 1.4, now, 0.02);

    // Band 4: Treble macro + high target
    this.targetFilters[4].type = 'highshelf';
    this.targetFilters[4].frequency.setTargetAtTime(6500, now, 0.02);
    this.targetFilters[4].gain.setTargetAtTime(target.trebleTrimDb + findPoint(10000), now, 0.02);

    // Auto safe headroom preamp
    const mon = this.lastMonitoring;
    const preampDb = mon?.autoHeadroom === false
      ? mon.manualPreampDb
      : computeSafeHeadroomDb(bands, target);
    this.preampNode.gain.setTargetAtTime(dbToLin(preampDb), now, 0.02);

    // Update FIR kernel if in linear phase mode (cached by key)
    if (mon?.phaseMode === 'linear_phase') {
      const key = JSON.stringify({ b: bands, t: target });
      if (key !== this.lastFirKey) {
        this.lastFirKey = key;
        this.rebuildFirBuffer(bands, target);
      }
    }
  }

  private rebuildFirBuffer(bands: EqBand[], target: TargetSettings): void {
    if (!this.ctx || !this.firConvolver) return;
    const sr = this.ctx.sampleRate;
    const kernel = generateLinearPhaseFIR(bands, target, sr, 1025);
    const buf = this.ctx.createBuffer(2, kernel.length, sr);
    buf.getChannelData(0).set(kernel);
    buf.getChannelData(1).set(kernel);
    this.firConvolver.buffer = buf;
  }

  public updateMonitoring(mon: MonitoringSettings): void {
    this.lastMonitoring = mon;
    if (!this.ctx || !this.dryGain || !this.wetGain || !this.iirPathGain || !this.firPathGain || !this.outputGain) {
      return;
    }
    const now = this.ctx.currentTime;

    // Bypass crossfade (click-free A/B)
    this.dryGain.gain.setTargetAtTime(mon.bypass ? 1 : 0, now, 0.012);
    this.wetGain.gain.setTargetAtTime(mon.bypass ? 0 : 1, now, 0.012);

    // Phase mode crossfade
    const useFir = mon.phaseMode === 'linear_phase';
    if (useFir && this.lastTarget) {
      const key = JSON.stringify({ b: this.lastBands, t: this.lastTarget });
      if (key !== this.lastFirKey) {
        this.lastFirKey = key;
        this.rebuildFirBuffer(this.lastBands, this.lastTarget);
      }
    }
    this.iirPathGain.gain.setTargetAtTime(useFir ? 0 : 1, now, 0.02);
    this.firPathGain.gain.setTargetAtTime(useFir ? 1 : 0, now, 0.02);

    // Preamp headroom
    if (this.preampNode && this.lastTarget) {
      const preampDb = mon.autoHeadroom
        ? computeSafeHeadroomDb(this.lastBands, this.lastTarget)
        : mon.manualPreampDb;
      this.preampNode.gain.setTargetAtTime(dbToLin(preampDb), now, 0.02);
    }

    // Crossfeed (headphone speaker virtualization)
    if (this.cfDirectL && this.cfDirectR && this.cfCrossLtoR && this.cfCrossRtoL) {
      const amt = Math.max(0, Math.min(1, mon.crossfeed / 100));
      const direct = 1 - amt * 0.25;
      const cross = amt * 0.42;
      this.cfDirectL.gain.setTargetAtTime(direct, now, 0.02);
      this.cfDirectR.gain.setTargetAtTime(direct, now, 0.02);
      this.cfCrossLtoR.gain.setTargetAtTime(cross, now, 0.02);
      this.cfCrossRtoL.gain.setTargetAtTime(cross, now, 0.02);
    }

    // Simulation profile
    const sim: SimulationProfile =
      SIMULATION_PROFILES.find((s) => s.id === mon.simulationId) ?? SIMULATION_PROFILES[0];
    for (let i = 0; i < this.simFilters.length; i++) {
      const sf = this.simFilters[i];
      const sb = sim.bands[i];
      if (!sb) {
        sf.type = 'peaking';
        sf.gain.setTargetAtTime(0, now, 0.02);
        sf.frequency.setTargetAtTime(1000, now, 0.02);
        sf.Q.setTargetAtTime(1, now, 0.02);
      } else {
        sf.type = sb.type;
        sf.frequency.setTargetAtTime(sb.freq, now, 0.02);
        sf.Q.setTargetAtTime(sb.q, now, 0.02);
        sf.gain.setTargetAtTime(sb.gain, now, 0.02);
      }
    }
    if (this.simGain) {
      this.simGain.gain.setTargetAtTime(dbToLin(sim.compensationGainDb), now, 0.02);
    }

    // Channel routing matrix
    if (this.matLL && this.matLR && this.matRL && this.matRR) {
      const pol = mon.polarityInvert ? -1 : 1;
      const balL = mon.balanceLR > 0 ? 1 - mon.balanceLR : 1;
      const balR = mon.balanceLR < 0 ? 1 + mon.balanceLR : 1;
      const effectiveMono = mon.channelMode === 'mono' || sim.mono;

      let ll = 1, lr = 0, rl = 0, rr = 1;
      if (effectiveMono) {
        ll = 0.5; lr = 0.5; rl = 0.5; rr = 0.5;
      } else if (mon.channelMode === 'mid') {
        ll = 0.5; lr = 0.5; rl = 0.5; rr = 0.5;
      } else if (mon.channelMode === 'side') {
        ll = 0.5; lr = -0.5; rl = -0.5; rr = 0.5;
      } else if (mon.channelMode === 'left') {
        ll = 1; lr = 0; rl = 1; rr = 0;
      } else if (mon.channelMode === 'right') {
        ll = 0; lr = 1; rl = 0; rr = 1;
      }

      if (mon.swapLR) {
        const tmpLL = ll; ll = rl; rl = tmpLL;
        const tmpLR = lr; lr = rr; rr = tmpLR;
      }

      this.matLL.gain.setTargetAtTime(ll * pol * balL, now, 0.015);
      this.matLR.gain.setTargetAtTime(lr * pol * balL, now, 0.015);
      this.matRL.gain.setTargetAtTime(rl * pol * balR, now, 0.015);
      this.matRR.gain.setTargetAtTime(rr * pol * balR, now, 0.015);
    }

    // Master output gain (dim & mute)
    const dimOffset = mon.dim ? -18 : 0;
    const targetOut = mon.mute ? 0 : dbToLin(mon.outputGainDb + dimOffset);
    this.outputGain.gain.setTargetAtTime(targetOut, now, 0.015);
  }

  public setSoloFrequency(freq: number | null): void {
    this.soloEnabled = freq !== null;
    if (!this.ctx || !this.sourceBus || !this.soloBandNode || !this.dryGain || !this.preampNode) return;
    if (freq !== null) {
      this.soloBandNode.frequency.setTargetAtTime(Math.max(25, Math.min(18000, freq)), this.ctx.currentTime, 0.01);
      // Route gently when soloing
      try {
        this.sourceBus.disconnect(this.dryGain);
        this.sourceBus.disconnect(this.preampNode);
      } catch {
        // ignore
      }
      this.sourceBus.connect(this.soloBandNode);
      this.soloBandNode.connect(this.dryGain);
      this.soloBandNode.connect(this.preampNode);
    } else if (this.soloEnabled === false) {
      try {
        this.sourceBus.disconnect(this.soloBandNode);
        this.soloBandNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceBus.connect(this.dryGain);
      this.sourceBus.connect(this.preampNode);
    }
  }

  public setSineProbeFreq(freq: number): void {
    this.sineFreq = Math.max(20, Math.min(20000, freq));
    if (this.sineOsc && this.ctx) {
      this.sineOsc.frequency.setTargetAtTime(this.sineFreq, this.ctx.currentTime, 0.015);
    }
  }

  public async loadAudioFile(file: File): Promise<{ duration: number; name: string }> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') await ctx.resume();
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    this.fileBuffer = decoded;
    this.fileName = file.name;
    this.fileOffset = 0;
    return { duration: decoded.duration, name: file.name };
  }

  public seekFile(timeSec: number): void {
    if (!this.fileBuffer) return;
    this.fileOffset = Math.max(0, Math.min(this.fileBuffer.duration - 0.05, timeSec));
    if (this.isPlaying && this.currentSourceType === 'file') {
      this.startFilePlayback();
    }
  }

  public stopSource(): void {
    this.isPlaying = false;
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    if (this.fileSource && this.ctx && this.fileBuffer) {
      this.fileOffset =
        (this.fileOffset + (this.ctx.currentTime - this.fileStartTime)) %
        this.fileBuffer.duration;
      try {
        this.fileSource.stop();
        this.fileSource.disconnect();
      } catch {
        // already stopped
      }
      this.fileSource = null;
    }
    if (this.sineOsc) {
      try {
        this.sineOsc.stop();
        this.sineOsc.disconnect();
      } catch {
        // ignore
      }
      this.sineOsc = null;
    }
    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeNodes = [];
  }

  public async startSource(type: AudioSourceType): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    this.stopSource();
    this.currentSourceType = type;
    this.isPlaying = true;
    this.clipLatch = false;

    if (!this.sourceBus) return;

    if (type === 'pink_noise' || type === 'white_noise') {
      const length = ctx.sampleRate * 4;
      const buf = ctx.createBuffer(2, length, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const out = buf.getChannelData(ch);
        if (type === 'white_noise') {
          for (let i = 0; i < length; i++) out[i] = (Math.random() * 2 - 1) * 0.2;
        } else {
          // Paul Kellet pink noise filter
          let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
          for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
            b6 = white * 0.115926;
          }
        }
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(this.sourceBus);
      src.start();
      this.activeNodes.push(src);
      return;
    }

    if (type === 'sweep') {
      const dur = 8;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(2, len, ctx.sampleRate);
      const left = buf.getChannelData(0);
      const right = buf.getChannelData(1);
      const f0 = 20;
      const f1 = 20000;
      const k = Math.log(f1 / f0);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const phase = (2 * Math.PI * f0 * dur * (Math.exp(t * k) - 1)) / k;
        // Soft fade in/out to eliminate clicks at loop boundary
        const env = Math.min(1, t * 40, (1 - t) * 40);
        const s = Math.sin(phase) * 0.28 * env;
        left[i] = s;
        right[i] = s;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(this.sourceBus);
      src.start();
      this.activeNodes.push(src);
      return;
    }

    if (type === 'sine_probe') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = this.sineFreq;
      const g = ctx.createGain();
      g.gain.value = 0.22;
      osc.connect(g);
      g.connect(this.sourceBus);
      osc.start();
      this.sineOsc = osc;
      this.activeNodes.push(osc, g);
      return;
    }

    if (type === 'file' && this.fileBuffer) {
      this.startFilePlayback();
      return;
    }

    if (type === 'mic') {
      await this.startMicMonitor();
      return;
    }

    // Default: Synthesized full-spectrum studio reference loop (MAO track)
    this.startMusicLoop();
  }

  private startFilePlayback(): void {
    if (!this.ctx || !this.sourceBus || !this.fileBuffer) return;
    if (this.fileSource) {
      try {
        this.fileSource.stop();
        this.fileSource.disconnect();
      } catch {
        // ignore
      }
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.fileBuffer;
    src.loop = true;
    src.connect(this.sourceBus);
    this.fileStartTime = this.ctx.currentTime;
    src.start(0, this.fileOffset);
    this.fileSource = src;
  }

  private async startMicMonitor(): Promise<void> {
    const ctx = this.ensureContext();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone non supporté par ce navigateur.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    this.micStream = stream;
    const src = ctx.createMediaStreamSource(stream);
    this.micSource = src;

    if (!this.micAnalyser) {
      this.micAnalyser = ctx.createAnalyser();
      this.micAnalyser.fftSize = 2048;
      this.micAnalyser.smoothingTimeConstant = 0.85;
      this.micFreqBuf = new Float32Array(this.micAnalyser.frequencyBinCount);
    }
    src.connect(this.micAnalyser);
    // Intentionally NOT routing mic straight to speakers to prevent acoustic feedback howling!
  }

  public stopMic(): void {
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // ignore
      }
      this.micSource = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  public async ensureMicForMeasurement(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') await ctx.resume();
    if (!this.micStream) {
      await this.startMicMonitor();
    }
  }

  public readMicSpectrum(): Float32Array | null {
    if (!this.micAnalyser || !this.micStream) return null;
    this.micAnalyser.getFloatFrequencyData(this.micFreqBuf);
    return this.micFreqBuf;
  }

  /**
   * Synthesizes a clean, full-spectrum neo-soul/electronic studio reference loop (108 BPM)
   * covering sub-bass (41–82 Hz), warm chords (165–1300 Hz), transient snare (200 Hz–6 kHz),
   * and stereo shimmer hi-hats (6–16 kHz) for zero-asset studio auditioning.
   */
  private startMusicLoop(): void {
    if (!this.ctx || !this.sourceBus) return;
    const ctx = this.ctx;
    const bus = this.sourceBus;

    const bpm = 108;
    const stepMs = (60 / bpm / 4) * 1000; // 16th note
    let step = 0;

    // 4-bar chord progression (Dm9 -> G13 -> Cmaj9 -> A7alt)
    const chords = [
      [146.83, 220.0, 261.63, 329.63, 440.0],
      [196.0, 246.94, 349.23, 440.0, 523.25],
      [130.81, 196.0, 246.94, 293.66, 392.0],
      [110.0, 207.65, 261.63, 329.63, 493.88],
    ];
    const bassRoots = [73.42, 49.0, 65.41, 55.0];

    // Pre-generate short noise buffer for snare & hats
    const nBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
    const nData = nBuf.getChannelData(0);
    for (let i = 0; i < nData.length; i++) nData[i] = Math.random() * 2 - 1;

    const triggerStep = () => {
      if (!this.isPlaying || !this.ctx || !this.sourceBus) return;
      const now = ctx.currentTime;
      const bar = Math.floor(step / 16) % 4;
      const pos = step % 16;

      // Kick drum
      if (pos === 0 || pos === 6 || pos === 10 || (bar === 3 && pos === 14)) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.085);
        g.gain.setValueAtTime(0.45, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        osc.connect(g);
        g.connect(bus);
        osc.start(now);
        osc.stop(now + 0.34);
      }

      // Snare / Clap on 4 & 12
      if (pos === 4 || pos === 12) {
        const ns = ctx.createBufferSource();
        ns.buffer = nBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.value = 1850;
        hp.Q.value = 0.85;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        ns.connect(hp);
        hp.connect(g);
        g.connect(bus);
        ns.start(now);
        ns.stop(now + 0.21);
      }

      // Stereo Hi-hats on every 8th + subtle ghost 16th
      if (pos % 2 === 0 || pos === 7 || pos === 15) {
        const ns = ctx.createBufferSource();
        ns.buffer = nBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = pos % 4 === 2 ? 7800 : 9400;
        const pan = ctx.createStereoPanner();
        pan.pan.value = pos % 4 === 0 ? -0.45 : 0.45;
        const g = ctx.createGain();
        const vel = pos % 2 === 0 ? 0.1 : 0.045;
        g.gain.setValueAtTime(vel, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + (pos === 14 ? 0.11 : 0.055));
        ns.connect(hp);
        hp.connect(pan);
        pan.connect(g);
        g.connect(bus);
        ns.start(now);
        ns.stop(now + 0.13);
      }

      // Sub bass
      if (pos === 0 || pos === 10) {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 260;
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = bassRoots[bar];
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.22, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + (pos === 0 ? 0.72 : 0.42));
        osc.connect(lp);
        lp.connect(g);
        g.connect(bus);
        osc.start(now);
        osc.stop(now + 0.78);
      }

      // Warm electric piano chord pad on beat 1 & subtle stab on pos 12
      if (pos === 0) {
        const chord = chords[bar];
        chord.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
          osc.frequency.value = freq;
          const pan = ctx.createStereoPanner();
          pan.pan.value = (idx - 2) * 0.28;
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(2400, now);
          lp.frequency.exponentialRampToValueAtTime(780, now + 1.4);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.055, now + 0.03);
          g.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
          osc.connect(lp);
          lp.connect(pan);
          pan.connect(g);
          g.connect(bus);
          osc.start(now);
          osc.stop(now + 1.7);
        });
      }

      step = (step + 1) % 64;
    };

    triggerStep();
    this.loopTimer = window.setInterval(triggerStep, stepMs);
  }

  public getSpectrumData(): { pre: Float32Array | null; post: Float32Array | null } {
    if (!this.preAnalyser || !this.postAnalyser || !this.isPlaying) {
      return { pre: null, post: null };
    }
    this.preAnalyser.getFloatFrequencyData(this.preFreqBuf);
    this.postAnalyser.getFloatFrequencyData(this.postFreqBuf);
    return { pre: this.preFreqBuf, post: this.postFreqBuf };
  }

  public resetClip(): void {
    this.clipLatch = false;
  }

  public getMeters(): MeterSnapshot {
    if (!this.analyserL || !this.analyserR || !this.isPlaying) {
      return {
        peakL: -90,
        peakR: -90,
        rmsL: -90,
        rmsR: -90,
        lufsMomentary: -90,
        clipped: this.clipLatch,
        playing: this.isPlaying,
        currentTime: this.fileOffset,
        duration: this.fileBuffer?.duration ?? 0,
        fileName: this.fileName,
      };
    }

    this.analyserL.getFloatTimeDomainData(this.timeBufL);
    this.analyserR.getFloatTimeDomainData(this.timeBufR);

    let peakL = 0, peakR = 0, sumL = 0, sumR = 0;
    for (let i = 0; i < this.timeBufL.length; i++) {
      const al = Math.abs(this.timeBufL[i]);
      const ar = Math.abs(this.timeBufR[i]);
      if (al > peakL) peakL = al;
      if (ar > peakR) peakR = ar;
      sumL += al * al;
      sumR += ar * ar;
    }

    const rmsL = Math.sqrt(sumL / this.timeBufL.length);
    const rmsR = Math.sqrt(sumR / this.timeBufR.length);
    const combinedRms = Math.sqrt((sumL + sumR) / (2 * this.timeBufL.length));
    if (peakL >= 0.995 || peakR >= 0.995) {
      this.clipLatch = true;
    }

    let curTime = this.fileOffset;
    if (this.currentSourceType === 'file' && this.fileBuffer && this.ctx && this.fileSource) {
      curTime = (this.fileOffset + (this.ctx.currentTime - this.fileStartTime)) % this.fileBuffer.duration;
    }

    return {
      peakL: Math.max(-90, linToDb(peakL)),
      peakR: Math.max(-90, linToDb(peakR)),
      rmsL: Math.max(-90, linToDb(rmsL)),
      rmsR: Math.max(-90, linToDb(rmsR)),
      lufsMomentary: Math.max(-90, linToDb(combinedRms) - 0.691),
      clipped: this.clipLatch,
      playing: this.isPlaying,
      currentTime: curTime,
      duration: this.fileBuffer?.duration ?? 0,
      fileName: this.fileName,
    };
  }

  public dispose(): void {
    this.stopSource();
    this.stopMic();
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}

export const audioEngine = new StudioAudioEngine();
