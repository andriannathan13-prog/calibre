import React, { useEffect, useRef, useState } from 'react';
import {
  DeviceProfile,
  EqBand,
  PhaseMode,
  TargetPoint,
  TargetSettings,
} from '../types/audio';
import {
  dbToY,
  evaluateCombinedCorrection,
  evaluateRawDeviation,
  formatDb,
  formatFreq,
  freqToNote,
  freqToX,
  generateLogFrequencies,
  getTargetCurveGain,
  xToFreq,
  yToDb,
} from '../utils/dsp';
import { audioEngine } from '../audio/engine';

interface FrequencyCanvasProps {
  profile: DeviceProfile;
  target: TargetSettings;
  phaseMode: PhaseMode;
  bypass: boolean;
  selectedBandId: string | null;
  editMode: 'eq' | 'target';
  rangeDb: number;
  showRaw: boolean;
  showAfter: boolean;
  showPhase: boolean;
  showTarget: boolean;
  spectrumMode: 'post' | 'pre' | 'off';
  onSelectBand: (id: string | null) => void;
  onUpdateBand: (id: string, patch: Partial<EqBand>) => void;
  onAddBandAt: (freq: number, gain: number) => void;
  onUpdateTargetPoints: (points: TargetPoint[]) => void;
  onHoverFreq?: (freq: number | null) => void;
}

const GRID_FREQS = [20, 30, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const ZONE_LABELS: Array<{ freq: number; label: string }> = [
  { freq: 38, label: 'Sub' },
  { freq: 110, label: 'Grave' },
  { freq: 310, label: 'Bas-méd.' },
  { freq: 950, label: 'Médium' },
  { freq: 2900, label: 'Présence' },
  { freq: 7200, label: 'Brillance' },
  { freq: 14500, label: 'Air' },
];

export const FrequencyCanvas: React.FC<FrequencyCanvasProps> = ({
  profile,
  target,
  phaseMode,
  bypass,
  selectedBandId,
  editMode,
  rangeDb,
  showRaw,
  showAfter,
  showPhase,
  showTarget,
  spectrumMode,
  onSelectBand,
  onUpdateBand,
  onAddBandAt,
  onUpdateTargetPoints,
  onHoverFreq,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 900, height: 390 });
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState<
    { kind: 'band'; id: string } | { kind: 'target'; index: number } | null
  >(null);
  const [hoveredNode, setHoveredNode] = useState<string | number | null>(null);

  // Measure container responsively
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 10 && height > 10) {
          setSize({ width: Math.floor(width), height: Math.floor(height) });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keep latest props in a ref for the smooth 60fps render loop
  const stateRef = useRef({
    profile,
    target,
    phaseMode,
    bypass,
    selectedBandId,
    editMode,
    rangeDb,
    showRaw,
    showAfter,
    showPhase,
    showTarget,
    spectrumMode,
    hoverPos,
    hoveredNode,
    size,
  });
  stateRef.current = {
    profile,
    target,
    phaseMode,
    bypass,
    selectedBandId,
    editMode,
    rangeDb,
    showRaw,
    showAfter,
    showPhase,
    showTarget,
    spectrumMode,
    hoverPos,
    hoveredNode,
    size,
  };

  useEffect(() => {
    const freqs = generateLogFrequencies(280);
    let rafId = 0;

    const padLeft = 46;
    const padRight = 42;
    const padTop = 26;
    const padBottom = 30;

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const st = stateRef.current;
      const dpr = window.devicePixelRatio || 1;
      const w = st.size.width;
      const h = st.size.height;

      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      const plotW = Math.max(10, w - padLeft - padRight);
      const plotH = Math.max(10, h - padTop - padBottom);

      // Clear background
      ctx.fillStyle = '#0D1016';
      ctx.fillRect(0, 0, w, h);

      // Subtle inner plot tint
      ctx.fillStyle = '#0F131A';
      ctx.fillRect(padLeft, padTop, plotW, plotH);

      // Clip plot region for curves
      const drawGrid = () => {
        ctx.save();
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';

        // Vertical frequency grid
        for (const f of GRID_FREQS) {
          const x = padLeft + freqToX(f, plotW);
          ctx.beginPath();
          ctx.moveTo(x, padTop);
          ctx.lineTo(x, padTop + plotH);
          ctx.strokeStyle =
            f === 100 || f === 1000 || f === 10000
              ? 'rgba(255,255,255,0.09)'
              : 'rgba(255,255,255,0.045)';
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = '#6E7A8D';
          const lbl = f >= 1000 ? `${f / 1000}k` : `${f}`;
          ctx.fillText(lbl, x, padTop + plotH + 8);
        }

        // Zone labels along top inside plot
        ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
        ctx.textBaseline = 'middle';
        for (const z of ZONE_LABELS) {
          const x = padLeft + freqToX(z.freq, plotW);
          ctx.fillText(z.label, x, padTop + 12);
        }

        // Horizontal dB grid
        const step = st.rangeDb <= 12 ? 3 : 6;
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let db = -st.rangeDb; db <= st.rangeDb; db += step) {
          const y = padTop + dbToY(db, plotH, st.rangeDb);
          ctx.beginPath();
          ctx.moveTo(padLeft, y);
          ctx.lineTo(padLeft + plotW, y);
          if (db === 0) {
            ctx.strokeStyle = 'rgba(255,255,255,0.22)';
            ctx.lineWidth = 1.2;
          } else {
            ctx.strokeStyle = 'rgba(255,255,255,0.045)';
            ctx.lineWidth = 1;
          }
          ctx.stroke();

          ctx.fillStyle = db === 0 ? '#CBD5E1' : '#6E7A8D';
          ctx.fillText(db > 0 ? `+${db}` : `${db}`, padLeft - 8, y);
        }

        // Right axis phase labels if enabled
        if (st.showPhase) {
          ctx.textAlign = 'left';
          ctx.fillStyle = 'rgba(167, 139, 250, 0.65)';
          const phaseTicks = [-180, -90, 0, 90, 180];
          for (const deg of phaseTicks) {
            const y = padTop + plotH * 0.5 - (deg / 360) * plotH;
            ctx.fillText(`${deg > 0 ? '+' : ''}${deg}°`, padLeft + plotW + 6, y);
          }
        } else {
          ctx.textAlign = 'left';
          ctx.fillStyle = '#536073';
          ctx.fillText('dB', padLeft + plotW + 8, padTop + 8);
        }

        // Frame border
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        ctx.strokeRect(padLeft, padTop, plotW, plotH);
        ctx.restore();
      };

      drawGrid();

      // Clip interior
      ctx.save();
      ctx.beginPath();
      ctx.rect(padLeft + 1, padTop + 1, plotW - 2, plotH - 2);
      ctx.clip();

      // 1. Live FFT Spectrum overlay
      if (st.spectrumMode !== 'off') {
        const spec = audioEngine.getSpectrumData();
        const data = st.spectrumMode === 'post' ? spec.post : spec.pre;
        if (data) {
          const sr = audioEngine.getSampleRate();
          const nyquist = sr / 2;
          const binCount = data.length;
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < freqs.length; i++) {
            const f = freqs[i];
            const bin = Math.max(1, Math.min(binCount - 1, Math.round((f / nyquist) * binCount)));
            const db = data[bin];
            // Map [-95 dBFS, -10 dBFS] to plot height
            const norm = Math.max(0, Math.min(1, (db + 96) / 86));
            const x = padLeft + freqToX(f, plotW);
            const y = padTop + plotH - norm * plotH;
            if (!started) {
              ctx.moveTo(x, padTop + plotH);
              ctx.lineTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.lineTo(padLeft + plotW, padTop + plotH);
          ctx.closePath();
          const sg = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
          if (st.spectrumMode === 'post') {
            sg.addColorStop(0, 'rgba(52, 211, 153, 0.22)');
            sg.addColorStop(1, 'rgba(52, 211, 153, 0.01)');
          } else {
            sg.addColorStop(0, 'rgba(245, 158, 11, 0.18)');
            sg.addColorStop(1, 'rgba(245, 158, 11, 0.01)');
          }
          ctx.fillStyle = sg;
          ctx.fill();
        }
      }

      const sr = audioEngine.getSampleRate();

      // 2. Raw uncalibrated response curve (Amber dashed)
      if (st.showRaw) {
        ctx.beginPath();
        freqs.forEach((f, i) => {
          const val = evaluateRawDeviation(st.profile.rawPoints, st.profile.bands, f);
          const x = padLeft + freqToX(f, plotW);
          const y = padTop + dbToY(val, plotH, st.rangeDb);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.78)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 3. Target Curve (Dotted slate/white)
      if (st.showTarget) {
        ctx.beginPath();
        freqs.forEach((f, i) => {
          const val = getTargetCurveGain(st.target, f);
          const x = padLeft + freqToX(f, plotW);
          const y = padTop + dbToY(val, plotH, st.rangeDb);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle =
          st.editMode === 'target' ? 'rgba(226, 232, 240, 0.95)' : 'rgba(203, 213, 225, 0.55)';
        ctx.lineWidth = st.editMode === 'target' ? 2.0 : 1.4;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 4. Phase Response (Right axis, flat 0° in linear phase FIR!)
      if (st.showPhase) {
        ctx.beginPath();
        freqs.forEach((f, i) => {
          const deg =
            st.bypass || st.phaseMode === 'linear_phase'
              ? 0
              : evaluateCombinedCorrection(st.profile.bands, st.target, f, sr).phaseDeg;
          const x = padLeft + freqToX(f, plotW);
          const y = padTop + plotH * 0.5 - (deg / 360) * plotH;
          if (i === 0) ctx.moveTo(x, y);
          else {
            const prevDeg =
              st.bypass || st.phaseMode === 'linear_phase'
                ? 0
                : evaluateCombinedCorrection(st.profile.bands, st.target, freqs[i - 1], sr).phaseDeg;
            if (Math.abs(deg - prevDeg) > 180) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
        });
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.72)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // 5. Resulting After Calibration curve (Emerald)
      if (st.showAfter) {
        ctx.beginPath();
        freqs.forEach((f, i) => {
          const raw = evaluateRawDeviation(st.profile.rawPoints, st.profile.bands, f);
          const corr = st.bypass
            ? 0
            : evaluateCombinedCorrection(st.profile.bands, st.target, f, sr).magDb;
          const after = raw + corr;
          const x = padLeft + freqToX(f, plotW);
          const y = padTop + dbToY(after, plotH, st.rangeDb);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = st.bypass ? 'rgba(148, 163, 184, 0.45)' : 'rgba(52, 211, 153, 0.92)';
        ctx.lineWidth = 2.0;
        ctx.stroke();
      }

      // 6. Active EQ Correction Curve (Cyan with subtle fill to 0 dB)
      const zeroY = padTop + dbToY(0, plotH, st.rangeDb);
      ctx.beginPath();
      freqs.forEach((f, i) => {
        const corr = evaluateCombinedCorrection(st.profile.bands, st.target, f, sr).magDb;
        const x = padLeft + freqToX(f, plotW);
        const y = padTop + dbToY(corr, plotH, st.rangeDb);
        if (i === 0) {
          ctx.moveTo(x, zeroY);
          ctx.lineTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.lineTo(padLeft + plotW, zeroY);
      ctx.closePath();
      const cg = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
      if (st.bypass) {
        cg.addColorStop(0, 'rgba(148, 163, 184, 0.08)');
        cg.addColorStop(0.5, 'rgba(148, 163, 184, 0.02)');
        cg.addColorStop(1, 'rgba(148, 163, 184, 0.08)');
      } else {
        cg.addColorStop(0, 'rgba(34, 211, 238, 0.22)');
        cg.addColorStop(0.5, 'rgba(34, 211, 238, 0.02)');
        cg.addColorStop(1, 'rgba(34, 211, 238, 0.22)');
      }
      ctx.fillStyle = cg;
      ctx.fill();

      ctx.beginPath();
      freqs.forEach((f, i) => {
        const corr = evaluateCombinedCorrection(st.profile.bands, st.target, f, sr).magDb;
        const x = padLeft + freqToX(f, plotW);
        const y = padTop + dbToY(corr, plotH, st.rangeDb);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = st.bypass ? 'rgba(148, 163, 184, 0.55)' : '#22D3EE';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // 7. Interactive EQ band handles
      if (st.editMode === 'eq') {
        st.profile.bands.forEach((band, idx) => {
          const x = padLeft + freqToX(band.freq, plotW);
          const isGain = band.type === 'peaking' || band.type === 'lowshelf' || band.type === 'highshelf';
          const effectiveGain = isGain ? band.gain * (st.target.dryWet / 100) : 0;
          const y = padTop + dbToY(effectiveGain, plotH, st.rangeDb);
          const isSelected = band.id === st.selectedBandId;
          const isHovered = st.hoveredNode === band.id;

          if (isSelected || isHovered) {
            ctx.beginPath();
            ctx.arc(x, y, 13, 0, Math.PI * 2);
            ctx.fillStyle = band.enabled ? 'rgba(34, 211, 238, 0.2)' : 'rgba(148, 163, 184, 0.14)';
            ctx.fill();
          }

          ctx.beginPath();
          ctx.arc(x, y, isSelected ? 7.5 : 6, 0, Math.PI * 2);
          ctx.fillStyle = band.enabled
            ? isSelected
              ? '#22D3EE'
              : '#0D1016'
            : '#1E2532';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = band.enabled
            ? isSelected
              ? '#E6EAF2'
              : '#22D3EE'
            : '#64748B';
          ctx.stroke();

          // Tiny band index number
          ctx.font = '600 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = band.enabled && isSelected ? '#0B0D11' : band.enabled ? '#E6EAF2' : '#64748B';
          ctx.fillText(String(idx + 1), x, y + 0.3);
        });
      } else {
        // Target curve custom points handles
        const pts = st.target.customPoints;
        pts.forEach((pt, idx) => {
          const x = padLeft + freqToX(pt.freq, plotW);
          const y = padTop + dbToY(pt.gain, plotH, st.rangeDb);
          const isHovered = st.hoveredNode === idx;

          ctx.beginPath();
          ctx.arc(x, y, isHovered ? 11 : 8, 0, Math.PI * 2);
          ctx.fillStyle = isHovered ? 'rgba(241, 245, 249, 0.28)' : 'rgba(241, 245, 249, 0.12)';
          ctx.fill();

          ctx.beginPath();
          ctx.rect(x - 4.5, y - 4.5, 9, 9);
          ctx.fillStyle = '#F8FAFC';
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = '#0D1016';
          ctx.stroke();
        });
      }

      // 8. Crosshair probe HUD
      if (st.hoverPos) {
        const { x, y } = st.hoverPos;
        if (x >= padLeft && x <= padLeft + plotW && y >= padTop && y <= padTop + plotH) {
          ctx.beginPath();
          ctx.moveTo(x, padTop);
          ctx.lineTo(x, padTop + plotH);
          ctx.moveTo(padLeft, y);
          ctx.lineTo(padLeft + plotW, y);
          ctx.strokeStyle = 'rgba(255,255,255,0.16)';
          ctx.lineWidth = 1;
          ctx.stroke();

          const f = xToFreq(x - padLeft, plotW);
          const eqVal = evaluateCombinedCorrection(st.profile.bands, st.target, f, sr);
          const rawVal = evaluateRawDeviation(st.profile.rawPoints, st.profile.bands, f);
          const afterVal = rawVal + (st.bypass ? 0 : eqVal.magDb);
          const cursorDb = yToDb(y - padTop, plotH, st.rangeDb);

          const text = `${formatFreq(f)} (${freqToNote(f)})  ·  Curseur ${formatDb(cursorDb)}  ·  EQ ${formatDb(eqVal.magDb)}  ·  Après ${formatDb(afterVal)}${st.showPhase ? `  ·  Phase ${st.phaseMode === 'linear_phase' ? '0°' : `${eqVal.phaseDeg.toFixed(0)}°`}` : ''}`;

          ctx.font = '500 11px "JetBrains Mono", monospace';
          const tw = ctx.measureText(text).width;
          const bx = Math.min(padLeft + plotW - tw - 16, Math.max(padLeft + 8, x + 12));
          const by = padTop + 8;

          ctx.fillStyle = 'rgba(13, 16, 22, 0.9)';
          ctx.fillRect(bx, by, tw + 14, 24);
          ctx.strokeStyle = 'rgba(255,255,255,0.12)';
          ctx.strokeRect(bx, by, tw + 14, 24);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#E6EAF2';
          ctx.fillText(text, bx + 7, by + 12);
        }
      }

      ctx.restore();
      ctx.restore();

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const padLeft = 46;
  const padRight = 42;
  const padTop = 26;
  const padBottom = 30;
  const plotW = Math.max(10, size.width - padLeft - padRight);
  const plotH = Math.max(10, size.height - padTop - padBottom);

  const getLocalPos = (e: React.PointerEvent<HTMLCanvasElement> | React.WheelEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const findHitNode = (x: number, y: number): { kind: 'band'; id: string } | { kind: 'target'; index: number } | null => {
    if (editMode === 'eq') {
      for (let i = profile.bands.length - 1; i >= 0; i--) {
        const band = profile.bands[i];
        const bx = padLeft + freqToX(band.freq, plotW);
        const isGain = band.type === 'peaking' || band.type === 'lowshelf' || band.type === 'highshelf';
        const effectiveGain = isGain ? band.gain * (target.dryWet / 100) : 0;
        const by = padTop + dbToY(effectiveGain, plotH, rangeDb);
        if (Math.hypot(x - bx, y - by) <= 14) {
          return { kind: 'band', id: band.id };
        }
      }
    } else {
      for (let i = 0; i < target.customPoints.length; i++) {
        const pt = target.customPoints[i];
        const px = padLeft + freqToX(pt.freq, plotW);
        const py = padTop + dbToY(pt.gain, plotH, rangeDb);
        if (Math.hypot(x - px, y - py) <= 14) {
          return { kind: 'target', index: i };
        }
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = getLocalPos(e);
    const hit = findHitNode(x, y);
    if (hit) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(hit);
      if (hit.kind === 'band') onSelectBand(hit.id);
    } else {
      onSelectBand(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = getLocalPos(e);
    setHoverPos({ x, y });

    if (onHoverFreq && x >= padLeft && x <= padLeft + plotW) {
      onHoverFreq(xToFreq(x - padLeft, plotW));
    }

    if (!dragging) {
      const hit = findHitNode(x, y);
      setHoveredNode(hit ? (hit.kind === 'band' ? hit.id : hit.index) : null);
      return;
    }

    const newFreq = Math.round(xToFreq(x - padLeft, plotW));
    const newDb = Math.round(yToDb(y - padTop, plotH, rangeDb) * 10) / 10;

    if (dragging.kind === 'band') {
      const band = profile.bands.find((b) => b.id === dragging.id);
      if (!band) return;
      const isGain = band.type === 'peaking' || band.type === 'lowshelf' || band.type === 'highshelf';
      const mix = Math.max(0.1, target.dryWet / 100);
      const rawGain = isGain ? Math.max(-18, Math.min(18, Math.round((newDb / mix) * 10) / 10)) : 0;
      onUpdateBand(dragging.id, {
        freq: Math.max(20, Math.min(20000, newFreq)),
        gain: rawGain,
      });
    } else {
      const next = target.customPoints.map((pt, idx) =>
        idx === dragging.index
          ? { ...pt, gain: Math.max(-12, Math.min(12, newDb)) }
          : pt
      );
      onUpdateTargetPoints(next);
    }
  };

  const handlePointerUp = () => {
    setDragging(null);
  };

  const handlePointerLeave = () => {
    setHoverPos(null);
    setHoveredNode(null);
    if (onHoverFreq) onHoverFreq(null);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (editMode !== 'eq') return;
    const { x, y } = getLocalPos(e);
    if (x < padLeft || x > padLeft + plotW || y < padTop || y > padTop + plotH) return;
    const f = Math.round(xToFreq(x - padLeft, plotW));
    const g = Math.round(yToDb(y - padTop, plotH, rangeDb) * 10) / 10;
    onAddBandAt(f, Math.max(-15, Math.min(15, g)));
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (editMode !== 'eq') return;
    const { x, y } = getLocalPos(e);
    const hit = findHitNode(x, y);
    if (hit && hit.kind === 'band') {
      e.preventDefault();
      const band = profile.bands.find((b) => b.id === hit.id);
      if (!band) return;
      const delta = e.deltaY < 0 ? 0.2 : -0.2;
      const nextQ = Math.max(0.25, Math.min(16, Math.round((band.q + delta) * 100) / 100));
      onUpdateBand(band.id, { q: nextQ });
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full min-h-[340px] select-none rounded-lg overflow-hidden border border-white/[0.08] bg-[#0D1016]"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
        className={`block w-full h-full ${
          dragging ? 'cursor-grabbing' : hoveredNode !== null ? 'cursor-grab' : 'cursor-crosshair'
        }`}
      />
    </div>
  );
};
