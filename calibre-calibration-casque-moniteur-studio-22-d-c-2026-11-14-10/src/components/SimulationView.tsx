import React, { useMemo } from 'react';
import { MonitorChannelMode, MonitoringSettings, SimulationProfile } from '../types/audio';
import { SIMULATION_PROFILES } from '../data/profiles';
import { dbToY, evaluateBiquad, freqToX, generateLogFrequencies } from '../utils/dsp';

interface SimulationViewProps {
  monitoring: MonitoringSettings;
  onUpdateMonitoring: (patch: Partial<MonitoringSettings>) => void;
}

const CHANNEL_MODES: Array<{ id: MonitorChannelMode; label: string; desc: string }> = [
  { id: 'stereo', label: 'Stéréo L/R', desc: 'Restitution stéréo normale' },
  { id: 'mono', label: 'Mono (L+R)', desc: 'Vérifie la phase et l’équilibre vocal' },
  { id: 'mid', label: 'Mid (Centre)', desc: 'Somme centrale uniquement' },
  { id: 'side', label: 'Side (Côtés)', desc: 'Composantes latérales (L−R)' },
  { id: 'left', label: 'Gauche (L)', desc: 'Canal gauche isolé sur les deux oreilles' },
  { id: 'right', label: 'Droite (R)', desc: 'Canal droit isolé sur les deux oreilles' },
];

const MiniCurveSvg: React.FC<{ sim: SimulationProfile; active: boolean }> = ({ sim, active }) => {
  const path = useMemo(() => {
    const w = 220;
    const h = 56;
    const freqs = generateLogFrequencies(64, 30, 18000);
    const pts = freqs.map((f, i) => {
      let db = 0;
      for (const b of sim.bands) {
        db += evaluateBiquad(b.type, b.freq, b.gain, b.q, f).magDb;
      }
      const x = freqToX(f, w, 30, 18000);
      const y = dbToY(db, h, 14);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return pts.join(' ');
  }, [sim]);

  return (
    <svg viewBox="0 0 220 56" className="w-full h-14 block overflow-visible">
      <line x1="0" y1="28" x2="220" y2="28" stroke="rgba(255,255,255,0.12)" strokeDasharray="2 3" />
      <path
        d={path}
        fill="none"
        stroke={active ? '#22D3EE' : 'rgba(148,163,184,0.5)'}
        strokeWidth={active ? 2 : 1.5}
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const SimulationView: React.FC<SimulationViewProps> = ({
  monitoring,
  onUpdateMonitoring,
}) => {
  return (
    <div className="space-y-6">
      {/* Translation Speaker Simulations */}
      <div className="bg-[#10141B] border border-white/[0.08] rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-white/[0.07]">
          <div>
            <h2 className="text-base font-semibold text-[#E6EAF2]">
              Simulation d’environnements d’écoute
            </h2>
            <p className="text-xs text-[#7B8798] mt-0.5">
              Vérifiez la traduction de votre mixage calibré sur des systèmes réels sans quitter votre casque ou vos moniteurs.
            </p>
          </div>
          {monitoring.simulationId !== 'reference' && (
            <button
              type="button"
              onClick={() => onUpdateMonitoring({ simulationId: 'reference' })}
              className="px-3 py-1.5 text-xs font-medium text-[#22D3EE] bg-[#22D3EE]/10 hover:bg-[#22D3EE]/20 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Revenir en référence linéaire
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pt-5">
          {SIMULATION_PROFILES.map((sim) => {
            const active = monitoring.simulationId === sim.id;
            return (
              <button
                key={sim.id}
                type="button"
                onClick={() => onUpdateMonitoring({ simulationId: sim.id })}
                className={`text-left rounded-lg p-4 border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                  active
                    ? 'bg-[#131A24] border-[#22D3EE]/60'
                    : 'bg-[#0D1016] border-white/[0.08] hover:border-white/[0.18]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#E6EAF2]">{sim.shortName}</span>
                    <span className="text-[11px] font-mono-num text-[#7B8798]">
                      {sim.mono ? 'Mono' : 'Stéréo'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8490A1] mt-1 leading-relaxed">
                    {sim.description}
                  </p>
                </div>
                <div className="pt-2 border-t border-white/[0.06]">
                  <MiniCurveSvg sim={sim} active={active} />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom 2-column Console: Crossfeed + Routing Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Binaural Crossfeed & Room Balance */}
        <div className="bg-[#10141B] border border-white/[0.08] rounded-lg p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-[#E6EAF2]">
              Crossfeed binaural (casque vers moniteurs)
            </h3>
            <p className="text-xs text-[#7B8798] mt-1 leading-relaxed">
              Mélange subtilement les canaux gauche et droit avec un léger retard acoustique (0,28 ms)
              et filtrage passe-bas (720 Hz) pour reproduire la scène stéréo naturelle de moniteurs placés à ±30°.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#98A3B3]">Intensité du Crossfeed</span>
              <span className="font-mono-num font-medium text-[#22D3EE]">
                {monitoring.crossfeed === 0 ? 'Désactivé' : `${monitoring.crossfeed} %`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={monitoring.crossfeed}
              onChange={(e) => onUpdateMonitoring({ crossfeed: parseInt(e.target.value, 10) })}
              className="studio-slider"
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              {[0, 25, 50, 75].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onUpdateMonitoring({ crossfeed: preset })}
                  className={`flex-1 py-1 text-[11px] font-mono-num rounded border transition-colors cursor-pointer ${
                    monitoring.crossfeed === preset
                      ? 'bg-[#22D3EE]/15 border-[#22D3EE]/40 text-[#22D3EE]'
                      : 'bg-[#161B24] border-white/[0.06] text-[#8490A1] hover:text-[#E6EAF2]'
                  }`}
                >
                  {preset === 0 ? 'Off' : preset === 25 ? 'Léger' : preset === 50 ? 'Studio' : 'Large'}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-white/[0.07] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#98A3B3]">Balance Gauche / Droite</span>
              <div className="flex items-center gap-2">
                <span className="font-mono-num font-medium text-[#E6EAF2]">
                  {monitoring.balanceLR === 0
                    ? 'Centrée'
                    : monitoring.balanceLR < 0
                    ? `L ${Math.round(Math.abs(monitoring.balanceLR) * 100)}%`
                    : `R ${Math.round(monitoring.balanceLR * 100)}%`}
                </span>
                {monitoring.balanceLR !== 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdateMonitoring({ balanceLR: 0 })}
                    className="text-[11px] text-[#22D3EE] hover:underline cursor-pointer"
                  >
                    Centrer
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.01}
              value={monitoring.balanceLR}
              onChange={(e) => onUpdateMonitoring({ balanceLR: parseFloat(e.target.value) })}
              className="studio-slider"
            />
            <p className="text-[11px] text-[#667385]">
              Compense une asymétrie acoustique de pièce ou de sensibilité entre l’oreille gauche et droite.
            </p>
          </div>
        </div>

        {/* Monitoring Routing Matrix */}
        <div className="bg-[#10141B] border border-white/[0.08] rounded-lg p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-[#E6EAF2]">Matrice de contrôle de monitoring</h3>
            <p className="text-xs text-[#7B8798] mt-1">
              Outils de vérification de phase, largeur stéréo et compatibilité mono.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {CHANNEL_MODES.map((m) => {
              const active = monitoring.channelMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateMonitoring({ channelMode: m.id })}
                  className={`p-3 rounded-md border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#22D3EE]/12 border-[#22D3EE]/50 text-[#E6EAF2]'
                      : 'bg-[#0D1016] border-white/[0.08] text-[#98A3B3] hover:text-[#E6EAF2] hover:border-white/[0.16]'
                  }`}
                >
                  <div className="text-xs font-semibold">{m.label}</div>
                  <div className="text-[11px] text-[#7B8798] mt-0.5 leading-snug">{m.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={() => onUpdateMonitoring({ swapLR: !monitoring.swapLR })}
              className={`px-3.5 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                monitoring.swapLR
                  ? 'bg-[#F59E0B]/15 border-[#F59E0B]/50 text-[#F59E0B]'
                  : 'bg-[#161B24] border-white/[0.08] text-[#98A3B3] hover:text-[#E6EAF2]'
              }`}
            >
              Inverser L / R {monitoring.swapLR ? '· Actif' : ''}
            </button>
            <button
              type="button"
              onClick={() => onUpdateMonitoring({ polarityInvert: !monitoring.polarityInvert })}
              className={`px-3.5 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                monitoring.polarityInvert
                  ? 'bg-[#F59E0B]/15 border-[#F59E0B]/50 text-[#F59E0B]'
                  : 'bg-[#161B24] border-white/[0.08] text-[#98A3B3] hover:text-[#E6EAF2]'
              }`}
            >
              Inverser Polarité Ø {monitoring.polarityInvert ? '· Actif' : ''}
            </button>
            <button
              type="button"
              onClick={() => onUpdateMonitoring({ dim: !monitoring.dim })}
              className={`px-3.5 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                monitoring.dim
                  ? 'bg-[#22D3EE]/15 border-[#22D3EE]/50 text-[#22D3EE]'
                  : 'bg-[#161B24] border-white/[0.08] text-[#98A3B3] hover:text-[#E6EAF2]'
              }`}
            >
              Dim (-18 dB) {monitoring.dim ? '· Actif' : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
