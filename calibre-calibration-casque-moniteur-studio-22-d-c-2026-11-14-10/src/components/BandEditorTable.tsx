import React from 'react';
import { Plus, Power, RotateCcw, Trash2 } from 'lucide-react';
import { EqBand, FilterType, TargetPoint } from '../types/audio';
import { formatDb, formatFreq } from '../utils/dsp';

interface BandEditorTableProps {
  bands: EqBand[];
  selectedBandId: string | null;
  editMode: 'eq' | 'target';
  customPoints: TargetPoint[];
  onSelectBand: (id: string | null) => void;
  onUpdateBand: (id: string, patch: Partial<EqBand>) => void;
  onRemoveBand: (id: string) => void;
  onAddBand: () => void;
  onResetBands: () => void;
  onUpdateTargetPoints: (pts: TargetPoint[]) => void;
  onResetTargetPoints: () => void;
}

const FILTER_OPTIONS: Array<{ value: FilterType; label: string }> = [
  { value: 'peaking', label: 'Cloche (PK)' },
  { value: 'lowshelf', label: 'Plateau grave (LS)' },
  { value: 'highshelf', label: 'Plateau aigu (HS)' },
  { value: 'highpass', label: 'Passe-haut (HP)' },
  { value: 'lowpass', label: 'Passe-bas (LP)' },
  { value: 'notch', label: 'Coupe-bande (NO)' },
];

export const BandEditorTable: React.FC<BandEditorTableProps> = ({
  bands,
  selectedBandId,
  editMode,
  customPoints,
  onSelectBand,
  onUpdateBand,
  onRemoveBand,
  onAddBand,
  onResetBands,
  onUpdateTargetPoints,
  onResetTargetPoints,
}) => {
  if (editMode === 'target') {
    return (
      <div className="bg-[#10141B] border border-white/[0.08] rounded-lg p-4">
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-white/[0.07]">
          <div>
            <h3 className="text-sm font-semibold text-[#E6EAF2]">Points de la courbe cible personnalisée</h3>
            <p className="text-xs text-[#7B8798] mt-0.5">
              Déplacez les carrés blancs directement sur le graphique ou ajustez les gains ci-dessous.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetTargetPoints}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#CBD5E1] bg-[#161B24] hover:bg-[#1D2430] border border-white/[0.08] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Remettre à 0 dB
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 pt-4">
          {customPoints.map((pt, idx) => (
            <div key={pt.freq} className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-xs text-[#98A3B3]">{formatFreq(pt.freq)}</span>
                <span className="font-mono-num text-xs font-medium text-[#E6EAF2]">
                  {formatDb(pt.gain)}
                </span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.1}
                value={pt.gain}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  onUpdateTargetPoints(
                    customPoints.map((p, i) => (i === idx ? { ...p, gain: val } : p))
                  );
                }}
                className="studio-slider"
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#10141B] border border-white/[0.08] rounded-lg overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-4 py-3 border-b border-white/[0.07]">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold text-[#E6EAF2]">Bandes paramétriques</h3>
          <span className="font-mono-num text-xs text-[#7B8798]">
            {bands.filter((b) => b.enabled).length} actives · {bands.length}/16
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onResetBands}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#98A3B3] hover:text-[#E6EAF2] bg-transparent hover:bg-white/[0.05] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Réinitialiser
          </button>
          <button
            type="button"
            disabled={bands.length >= 16}
            onClick={onAddBand}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B0D11] bg-[#22D3EE] hover:bg-[#38E2FB] disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Ajouter une bande
          </button>
        </div>
      </div>

      {bands.length === 0 ? (
        <div className="px-4 py-8 text-center">
          <p className="text-sm text-[#98A3B3]">Aucune bande de correction.</p>
          <p className="text-xs text-[#667385] mt-1">
            Double-cliquez sur le graphique ou cliquez sur « Ajouter une bande ».
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.06] text-[11px] font-medium text-[#7B8798]">
                <th className="py-2 pl-4 pr-2 w-10">#</th>
                <th className="py-2 px-2 w-10">On</th>
                <th className="py-2 px-2 w-40">Type de filtre</th>
                <th className="py-2 px-2 min-w-[160px]">Fréquence (Hz)</th>
                <th className="py-2 px-2 min-w-[160px]">Gain (dB)</th>
                <th className="py-2 px-2 min-w-[130px]">Facteur Q</th>
                <th className="py-2 pl-2 pr-4 w-10 text-right">Suppr.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {bands.map((band, index) => {
                const isSelected = band.id === selectedBandId;
                const isGain =
                  band.type === 'peaking' || band.type === 'lowshelf' || band.type === 'highshelf';
                return (
                  <tr
                    key={band.id}
                    onClick={() => onSelectBand(band.id)}
                    className={`h-10 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#22D3EE]/[0.07]' : 'hover:bg-white/[0.025]'
                    } ${band.enabled ? '' : 'opacity-45'}`}
                  >
                    <td className="pl-4 pr-2 font-mono-num text-xs text-[#7B8798]">
                      {index + 1}
                    </td>
                    <td className="px-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateBand(band.id, { enabled: !band.enabled });
                        }}
                        title={band.enabled ? 'Désactiver la bande' : 'Activer la bande'}
                        className={`p-1 rounded transition-colors cursor-pointer ${
                          band.enabled
                            ? 'text-[#22D3EE] hover:bg-[#22D3EE]/15'
                            : 'text-[#667385] hover:bg-white/[0.08]'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                    </td>
                    <td className="px-2">
                      <select
                        value={band.type}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onUpdateBand(band.id, { type: e.target.value as FilterType })
                        }
                        className="w-full bg-[#161B24] border border-white/[0.08] rounded px-2 py-1 text-xs text-[#E6EAF2] focus:outline-none focus:border-[#22D3EE]"
                      >
                        {FILTER_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2">
                      <div className="flex items-center gap-2.5">
                        <input
                          type="range"
                          min={Math.log10(20)}
                          max={Math.log10(20000)}
                          step={0.005}
                          value={Math.log10(Math.max(20, Math.min(20000, band.freq)))}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            onUpdateBand(band.id, {
                              freq: Math.round(Math.pow(10, parseFloat(e.target.value))),
                            })
                          }
                          className="studio-slider flex-1"
                        />
                        <input
                          type="number"
                          min={20}
                          max={20000}
                          step={1}
                          value={Math.round(band.freq)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v)) {
                              onUpdateBand(band.id, {
                                freq: Math.max(20, Math.min(20000, v)),
                              });
                            }
                          }}
                          className="w-16 bg-[#161B24] border border-white/[0.08] rounded px-1.5 py-0.5 text-right font-mono-num text-xs text-[#E6EAF2] focus:outline-none focus:border-[#22D3EE]"
                        />
                      </div>
                    </td>
                    <td className="px-2">
                      <div className="flex items-center gap-2.5">
                        <input
                          type="range"
                          min={-18}
                          max={18}
                          step={0.1}
                          disabled={!isGain}
                          value={isGain ? band.gain : 0}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            onUpdateBand(band.id, { gain: parseFloat(e.target.value) })
                          }
                          className="studio-slider flex-1 disabled:opacity-30"
                        />
                        <input
                          type="number"
                          min={-18}
                          max={18}
                          step={0.1}
                          disabled={!isGain}
                          value={isGain ? Number(band.gain.toFixed(1)) : 0}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v)) {
                              onUpdateBand(band.id, {
                                gain: Math.max(-18, Math.min(18, v)),
                              });
                            }
                          }}
                          className="w-14 bg-[#161B24] border border-white/[0.08] rounded px-1.5 py-0.5 text-right font-mono-num text-xs text-[#E6EAF2] disabled:opacity-30 focus:outline-none focus:border-[#22D3EE]"
                        />
                      </div>
                    </td>
                    <td className="px-2">
                      <div className="flex items-center gap-2.5">
                        <input
                          type="range"
                          min={0.25}
                          max={14}
                          step={0.05}
                          value={band.q}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            onUpdateBand(band.id, { q: parseFloat(e.target.value) })
                          }
                          className="studio-slider flex-1"
                        />
                        <input
                          type="number"
                          min={0.2}
                          max={18}
                          step={0.05}
                          value={Number(band.q.toFixed(2))}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v)) {
                              onUpdateBand(band.id, { q: Math.max(0.2, Math.min(18, v)) });
                            }
                          }}
                          className="w-13 bg-[#161B24] border border-white/[0.08] rounded px-1.5 py-0.5 text-right font-mono-num text-xs text-[#E6EAF2] focus:outline-none focus:border-[#22D3EE]"
                        />
                      </div>
                    </td>
                    <td className="pl-2 pr-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveBand(band.id);
                        }}
                        title="Supprimer cette bande"
                        className="p-1 text-[#667385] hover:text-[#FB7185] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
