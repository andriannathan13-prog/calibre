import React, { useEffect, useState } from 'react';
import { audioEngine, MeterSnapshot } from '../audio/engine';

interface LevelMetersProps {
  compact?: boolean;
}

function dbToPct(db: number): number {
  const min = -60;
  const max = 3;
  return Math.max(0, Math.min(100, ((db - min) / (max - min)) * 100));
}

export const LevelMeters: React.FC<LevelMetersProps> = ({ compact = false }) => {
  const [m, setM] = useState<MeterSnapshot>({
    peakL: -90,
    peakR: -90,
    rmsL: -90,
    rmsR: -90,
    lufsMomentary: -90,
    clipped: false,
    playing: false,
    currentTime: 0,
    duration: 0,
    fileName: null,
  });

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      if (now - last > 50) {
        setM(audioEngine.getMeters());
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const renderBar = (label: string, peak: number, rms: number) => {
    const peakPct = dbToPct(peak);
    const rmsPct = dbToPct(rms);
    const isHot = peak > -1;
    const isWarn = peak > -6 && peak <= -1;
    return (
      <div className="flex items-center gap-2">
        <span className="font-mono-num text-[10px] text-[#7B8798] w-3">{label}</span>
        <div className="relative flex-1 h-2 bg-white/[0.06] rounded-[2px] overflow-hidden">
          <div
            className="absolute inset-y-0 left-0 bg-[#22D3EE]/35 transition-[width] duration-75"
            style={{ width: `${rmsPct}%` }}
          />
          <div
            className={`absolute inset-y-0 left-0 transition-[width] duration-75 ${
              isHot ? 'bg-[#FB7185]' : isWarn ? 'bg-[#F59E0B]' : 'bg-[#34D399]'
            }`}
            style={{ width: `${peakPct}%` }}
          />
          {/* 0 dBFS hairline marker */}
          <div
            className="absolute inset-y-0 w-[1px] bg-white/30"
            style={{ left: `${dbToPct(0)}%` }}
          />
        </div>
        {!compact && (
          <span className="font-mono-num text-[10px] text-[#98A3B3] w-11 text-right">
            {peak <= -80 ? '-∞' : `${peak.toFixed(1)}`}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="flex items-center gap-4 min-w-[200px]">
      <div className="flex flex-col gap-1.5 flex-1">
        {renderBar('L', m.peakL, m.rmsL)}
        {renderBar('R', m.peakR, m.rmsR)}
      </div>
      <div className="flex flex-col items-end shrink-0 border-l border-white/[0.08] pl-3">
        <span className="font-mono-num text-[12px] font-medium text-[#E6EAF2] leading-tight">
          {m.lufsMomentary <= -80 ? '-∞' : m.lufsMomentary.toFixed(1)}
          <span className="text-[10px] text-[#7B8798] ml-1">LUFS</span>
        </span>
        <button
          type="button"
          onClick={() => audioEngine.resetClip()}
          title="Réinitialiser l'indicateur de crête"
          className={`font-mono-num text-[10px] tracking-wide mt-0.5 transition-colors cursor-pointer ${
            m.clipped
              ? 'text-[#FB7185] font-semibold'
              : 'text-[#667385] hover:text-[#98A3B3]'
          }`}
        >
          {m.clipped ? 'SATURATION' : 'Crête OK'}
        </button>
      </div>
    </div>
  );
};
