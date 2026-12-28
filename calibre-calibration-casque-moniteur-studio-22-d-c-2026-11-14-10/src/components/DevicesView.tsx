import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Headphones,
  Mic,
  Plus,
  Search,
  Speaker,
  Trash2,
  Upload,
} from 'lucide-react';
import { DeviceCategory, DeviceProfile } from '../types/audio';
import { fitInverseEqBands, parseCalibrationFile } from '../utils/parsers';
import { audioEngine } from '../audio/engine';
import { formatFreq } from '../utils/dsp';

interface DevicesViewProps {
  profiles: DeviceProfile[];
  activeProfileId: string;
  onSelectProfile: (id: string) => void;
  onAddProfile: (profile: DeviceProfile) => void;
  onDeleteProfile: (id: string) => void;
}

const ISO_BANDS = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const DevicesView: React.FC<DevicesViewProps> = ({
  profiles,
  activeProfileId,
  onSelectProfile,
  onAddProfile,
  onDeleteProfile,
}) => {
  const [filterCat, setFilterCat] = useState<'all' | DeviceCategory>('all');
  const [search, setSearch] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [showCreator, setShowCreator] = useState(false);

  // Custom model creation form
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [category, setCategory] = useState<'headphone' | 'monitor'>('headphone');
  const [subtype, setSubtype] = useState('');

  // Mic room measurement assistant state
  const [measuring, setMeasuring] = useState(false);
  const [measureProgress, setMeasureProgress] = useState(0);
  const [measureError, setMeasureError] = useState<string | null>(null);
  const [measureName, setMeasureName] = useState('Ma pièce (Mesure micro)');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (filterCat === 'custom' && !p.isCustom && p.category !== 'custom') return false;
      if (filterCat !== 'all' && filterCat !== 'custom' && p.category !== filterCat) return false;
      if (!q) return true;
      return `${p.brand} ${p.model} ${p.subtype} ${p.notes}`.toLowerCase().includes(q);
    });
  }, [profiles, filterCat, search]);

  const handleImportFile = async (file: File) => {
    setImportError(null);
    setImportSuccess(null);
    try {
      const text = await file.text();
      const parsed = parseCalibrationFile(text, file.name);
      const id = `custom_${Date.now()}`;
      const newProfile: DeviceProfile = {
        id,
        brand: 'Importé',
        model: parsed.name,
        category: 'custom',
        subtype:
          parsed.formatDetected === 'equalizer_apo'
            ? 'Equalizer APO / AutoEQ'
            : parsed.formatDetected === 'json'
            ? 'Sauvegarde JSON'
            : 'Mesure CSV / REW',
        sourceLabel: 'Fichier importé',
        notes:
          parsed.warnings[0] ||
          `Profil importé depuis ${file.name} (${parsed.bands.length} filtres actifs).`,
        isCustom: true,
        rawPoints: parsed.rawPoints,
        bands: parsed.bands,
        createdAt: Date.now(),
      };
      onAddProfile(newProfile);
      onSelectProfile(id);
      setImportSuccess(
        `« ${parsed.name} » importé et activé (${parsed.bands.length} bandes).`
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Erreur de lecture du fichier.');
    }
  };

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!model.trim()) return;
    const id = `custom_${Date.now()}`;
    const newProfile: DeviceProfile = {
      id,
      brand: brand.trim() || 'Personnalisé',
      model: model.trim(),
      category,
      subtype:
        subtype.trim() || (category === 'headphone' ? 'Casque sur mesure' : 'Moniteur sur mesure'),
      sourceLabel: 'Personnalisé',
      notes:
        'Profil personnalisé initialisé à 0 dB. Ajustez les bandes à l’oreille, via un fichier REW ou par mesure micro.',
      isCustom: true,
      bands: [63, 160, 400, 1000, 2800, 6300, 12000].map((freq, idx) => ({
        id: `${id}_b${idx}`,
        enabled: true,
        type: idx === 0 ? 'lowshelf' : idx === 6 ? 'highshelf' : 'peaking',
        freq,
        gain: 0,
        q: idx === 0 || idx === 6 ? 0.71 : 1.4,
      })),
      createdAt: Date.now(),
    };
    onAddProfile(newProfile);
    onSelectProfile(id);
    setBrand('');
    setModel('');
    setSubtype('');
    setShowCreator(false);
  };

  const handleRunMicMeasure = async () => {
    setMeasureError(null);
    setMeasuring(true);
    setMeasureProgress(0);
    try {
      await audioEngine.ensureMicForMeasurement();
      await audioEngine.startSource('pink_noise');

      const sr = audioEngine.getSampleRate();
      const samplesCount = 24;
      const bandSums = new Array(ISO_BANDS.length).fill(0);

      for (let s = 0; s < samplesCount; s++) {
        await new Promise((r) => setTimeout(r, 150));
        const spec = audioEngine.readMicSpectrum();
        if (spec) {
          const nyquist = sr / 2;
          ISO_BANDS.forEach((center, idx) => {
            // Average 1/3 octave around center freq
            const fLow = center / 1.122;
            const fHigh = center * 1.122;
            const binStart = Math.max(1, Math.floor((fLow / nyquist) * spec.length));
            const binEnd = Math.min(spec.length - 1, Math.ceil((fHigh / nyquist) * spec.length));
            let sum = 0;
            let count = 0;
            for (let b = binStart; b <= binEnd; b++) {
              if (Number.isFinite(spec[b]) && spec[b] > -120) {
                sum += spec[b];
                count++;
              }
            }
            bandSums[idx] += count > 0 ? sum / count : -60;
          });
        }
        setMeasureProgress(Math.round(((s + 1) / samplesCount) * 100));
      }

      audioEngine.stopSource();
      audioEngine.stopMic();

      const averaged = bandSums.map((sum) => sum / samplesCount);
      // Normalize around 1 kHz (index 5)
      const ref = averaged[5] || -40;
      const rawPoints: Array<[number, number]> = ISO_BANDS.map((f, i) => [
        f,
        Math.max(-14, Math.min(14, Math.round((averaged[i] - ref) * 10) / 10)),
      ]);
      const fittedBands = fitInverseEqBands(rawPoints, 9);
      const id = `mic_${Date.now()}`;
      const profile: DeviceProfile = {
        id,
        brand: 'Mesure micro',
        model: measureName.trim() || 'Calibration de pièce',
        category: 'monitor',
        subtype: 'Bruit rose · 10 bandes ISO',
        sourceLabel: 'Mesuré en direct',
        notes: 'Profil calculé automatiquement à partir de la réponse captée par votre microphone de mesure.',
        isCustom: true,
        rawPoints,
        bands: fittedBands,
        createdAt: Date.now(),
      };
      onAddProfile(profile);
      onSelectProfile(id);
      setImportSuccess(`Mesure terminée : « ${profile.model} » créé avec ${fittedBands.length} corrections.`);
    } catch (err) {
      audioEngine.stopSource();
      audioEngine.stopMic();
      setMeasureError(
        err instanceof Error
          ? err.message
          : 'Impossible d’accéder au microphone. Vérifiez les permissions du navigateur.'
      );
    } finally {
      setMeasuring(false);
      setMeasureProgress(0);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Strip: Import ANY model + Create custom + Mic Measurement */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Import REW / AutoEQ / APO */}
        <div className="bg-[#10141B] border border-white/[0.08] rounded-lg p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-[#E6EAF2]">
              Importer n’importe quel profil
            </h3>
            <p className="text-xs text-[#7B8798] mt-1 leading-relaxed">
              Compatible AutoEQ, Equalizer APO (<span className="font-mono-num">.txt</span>),
              REW / Squiglink (<span className="font-mono-num">.csv/.txt</span>) ou sauvegarde JSON.
              Les courbes brutes sont automatiquement inversées en filtres linéaires.
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.csv,.json,.tsv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImportFile(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-[#0B0D11] bg-[#22D3EE] hover:bg-[#38E2FB] rounded-md transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Importer un fichier de mesure
            </button>
          </div>
        </div>

        {/* Live Microphone Calibration */}
        <div className="bg-[#10141B] border border-white/[0.08] rounded-lg p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-[#E6EAF2]">
              Calibration par microphone (Moniteurs)
            </h3>
            <p className="text-xs text-[#7B8798] mt-1 leading-relaxed">
              Diffuse un bruit rose pendant 3,6 s, capte la réponse réelle via votre micro
              (ex. UMIK-1, ECM8000) et génère la correction linéaire de votre pièce.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <input
              type="text"
              value={measureName}
              onChange={(e) => setMeasureName(e.target.value)}
              placeholder="Nom de la pièce / position"
              className="w-full bg-[#161B24] border border-white/[0.08] rounded-md px-3 py-1.5 text-xs text-[#E6EAF2] placeholder:text-[#536073] focus:outline-none focus:border-[#22D3EE]"
            />
            <button
              type="button"
              disabled={measuring}
              onClick={handleRunMicMeasure}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-[#E6EAF2] bg-[#161B24] hover:bg-[#1D2430] border border-white/[0.1] rounded-md transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5 text-[#34D399]" />
              {measuring ? `Capture en cours… ${measureProgress}%` : 'Lancer la mesure micro'}
            </button>
            {measureError && <p className="text-[11px] text-[#FB7185]">{measureError}</p>}
          </div>
        </div>

        {/* Add Custom Blank Device */}
        <div className="bg-[#10141B] border border-white/[0.08] rounded-lg p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-[#E6EAF2]">
              Ajouter un modèle inconnu
            </h3>
            <p className="text-xs text-[#7B8798] mt-1 leading-relaxed">
              Votre casque ou vos enceintes ne sont pas listés ? Créez un profil dédié vierge
              pour sculpter votre propre courbe de correction à l’oreille.
            </p>
          </div>
          {!showCreator ? (
            <button
              type="button"
              onClick={() => setShowCreator(true)}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-[#E6EAF2] bg-[#161B24] hover:bg-[#1D2430] border border-white/[0.1] rounded-md transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Créer un profil personnalisé
            </button>
          ) : (
            <form onSubmit={handleCreateCustom} className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="Marque"
                  className="bg-[#161B24] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-[#E6EAF2] focus:outline-none focus:border-[#22D3EE]"
                />
                <input
                  type="text"
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="Modèle *"
                  className="bg-[#161B24] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-[#E6EAF2] focus:outline-none focus:border-[#22D3EE]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as 'headphone' | 'monitor')}
                  className="bg-[#161B24] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-[#E6EAF2] focus:outline-none focus:border-[#22D3EE]"
                >
                  <option value="headphone">Casque</option>
                  <option value="monitor">Moniteur</option>
                </select>
                <input
                  type="text"
                  value={subtype}
                  onChange={(e) => setSubtype(e.target.value)}
                  placeholder="Ex. Fermé · 32 Ω"
                  className="bg-[#161B24] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-[#E6EAF2] focus:outline-none focus:border-[#22D3EE]"
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  className="flex-1 py-1.5 text-xs font-medium text-[#0B0D11] bg-[#22D3EE] hover:bg-[#38E2FB] rounded transition-colors cursor-pointer"
                >
                  Créer & activer
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreator(false)}
                  className="px-3 py-1.5 text-xs text-[#98A3B3] hover:text-[#E6EAF2] cursor-pointer"
                >
                  Annuler
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {importError && (
        <div className="px-4 py-3 text-xs text-[#FB7185] bg-[#FB7185]/10 border border-[#FB7185]/25 rounded-lg">
          {importError}
        </div>
      )}
      {importSuccess && (
        <div className="px-4 py-3 text-xs text-[#34D399] bg-[#34D399]/10 border border-[#34D399]/25 rounded-lg">
          {importSuccess}
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#10141B] border border-white/[0.08] rounded-lg w-fit">
          {(
            [
              { id: 'all', label: `Tous (${profiles.length})` },
              {
                id: 'headphone',
                label: `Casques (${profiles.filter((p) => p.category === 'headphone').length})`,
              },
              {
                id: 'monitor',
                label: `Moniteurs & Hi-Fi (${profiles.filter((p) => p.category === 'monitor').length})`,
              },
              {
                id: 'custom',
                label: `Personnalisés (${profiles.filter((p) => p.isCustom || p.category === 'custom').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterCat(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterCat === tab.id
                  ? 'bg-[#1D2430] text-[#E6EAF2]'
                  : 'text-[#8490A1] hover:text-[#E6EAF2]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#667385] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher (Prodipe, Edifier, DT 770…)"
            className="w-full bg-[#10141B] border border-white/[0.08] rounded-lg pl-9 pr-3 py-2 text-xs text-[#E6EAF2] placeholder:text-[#667385] focus:outline-none focus:border-[#22D3EE]"
          />
        </div>
      </div>

      {/* Profiles Grid */}
      {filtered.length === 0 ? (
        <div className="bg-[#10141B] border border-white/[0.08] rounded-lg py-12 text-center">
          <p className="text-sm text-[#98A3B3]">Aucun appareil trouvé pour « {search} ».</p>
          <p className="text-xs text-[#667385] mt-1">
            Importez son fichier AutoEQ/REW ou créez un profil sur mesure ci-dessus.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((p) => {
            const isActive = p.id === activeProfileId;
            return (
              <div
                key={p.id}
                onClick={() => onSelectProfile(p.id)}
                className={`group rounded-lg p-4 border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                  isActive
                    ? 'bg-[#131A24] border-[#22D3EE]/60'
                    : 'bg-[#10141B] border-white/[0.08] hover:border-white/[0.18]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-[#7B8798] flex items-center gap-1.5">
                        {p.category === 'monitor' ? (
                          <Speaker className="w-3.5 h-3.5 text-[#98A3B3]" />
                        ) : (
                          <Headphones className="w-3.5 h-3.5 text-[#98A3B3]" />
                        )}
                        <span>{p.brand}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{p.subtype}</span>
                      </p>
                      <h4 className="text-sm font-semibold text-[#E6EAF2] mt-1 truncate">
                        {p.model}
                      </h4>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {p.isCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteProfile(p.id);
                          }}
                          title="Supprimer ce profil personnalisé"
                          className="p-1 text-[#667385] hover:text-[#FB7185] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isActive && (
                        <span className="text-[#22D3EE] p-1" title="Profil actif">
                          <Check className="w-4 h-4" />
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-[#8490A1] mt-2 leading-relaxed line-clamp-2">
                    {p.notes}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-[11px] font-mono-num text-[#7B8798]">
                  <span>
                    {p.bands.length} filtres · {p.sourceLabel || 'Indicatif'}
                  </span>
                  <span>
                    {p.bands.length > 0
                      ? `${formatFreq(p.bands[0].freq)} – ${formatFreq(p.bands[p.bands.length - 1].freq)}`
                      : 'Plat'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="text-xs text-[#667385] leading-relaxed">
        Les profils intégrés constituent des bases de correction indicatives pour les casques et moniteurs de studio courants. Pour une fidélité mastering absolue dans votre pièce, importez votre propre mesure REW / AutoEQ ou lancez une capture micro.
      </p>
    </div>
  );
};
