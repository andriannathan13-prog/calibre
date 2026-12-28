import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Upload } from 'lucide-react';
import { DeviceProfile, MonitoringSettings, TargetSettings } from '../types/audio';
import {
  exportCalibreFullPackJson,
  exportCsvFilters,
  exportEqualizerAPO,
  exportWaveletGraphicEQ,
  exportWavImpulseResponseBlob,
  triggerDownload,
} from '../utils/exporters';
import { computeSafeHeadroomDb } from '../utils/dsp';
import { WindowsInstallCard } from './WindowsInstallCard';

interface ExportViewProps {
  profile: DeviceProfile;
  allProfiles: DeviceProfile[];
  customProfiles: DeviceProfile[];
  target: TargetSettings;
  monitoring: MonitoringSettings;
  onImportFullPack: (jsonText: string) => { count: number };
}

export const ExportView: React.FC<ExportViewProps> = ({
  profile,
  allProfiles,
  customProfiles,
  target,
  monitoring,
  onImportFullPack,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewFormat, setPreviewFormat] = useState<'apo' | 'csv' | 'wavelet' | 'json'>('apo');
  const [firSampleRate, setFirSampleRate] = useState<44100 | 48000 | 96000>(48000);
  const [firTaps, setFirTaps] = useState<1025 | 2049>(1025);
  const [packMsg, setPackMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const packInputRef = useRef<HTMLInputElement>(null);

  const safeSlug = useMemo(
    () => `${profile.brand}_${profile.model}`.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''),
    [profile.brand, profile.model]
  );

  const headroomDb = useMemo(
    () => computeSafeHeadroomDb(profile.bands, target),
    [profile.bands, target]
  );

  const apoText = useMemo(() => exportEqualizerAPO(profile, target), [profile, target]);
  const waveletText = useMemo(() => exportWaveletGraphicEQ(profile, target), [profile, target]);
  const csvText = useMemo(() => exportCsvFilters(profile, target), [profile, target]);
  const jsonText = useMemo(() => JSON.stringify(profile, null, 2), [profile]);

  const previewText =
    previewFormat === 'apo'
      ? apoText
      : previewFormat === 'csv'
      ? csvText
      : previewFormat === 'wavelet'
      ? waveletText
      : jsonText;

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const handleDownloadFir = () => {
    const blob = exportWavImpulseResponseBlob(profile, target, firSampleRate, firTaps);
    triggerDownload(blob, `${safeSlug}_fir_linear_phase_${firSampleRate / 1000}k.wav`);
  };

  const handleDownloadFullPack = () => {
    const pack = exportCalibreFullPackJson({
      allProfiles,
      customProfiles,
      activeProfileId: profile.id,
      target,
      monitoring,
    });
    triggerDownload(pack, 'calibre-pack-complet-vst3.json', 'application/json');
    setPackMsg({
      type: 'ok',
      text: `Pack complet exporté (${allProfiles.length} profils + tous vos réglages). Importez-le dans Calibre.vst3.`,
    });
  };

  const handleImportPackFile = async (file: File) => {
    try {
      const txt = await file.text();
      const { count } = onImportFullPack(txt);
      setPackMsg({
        type: 'ok',
        text: `Pack importé avec succès (${count} profil(s) personnalisé(s) restaurés + réglages actifs appliqués).`,
      });
    } catch (err) {
      setPackMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Fichier pack JSON invalide.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Offline Windows Installer (PWA + .exe kit + VST3) */}
      <WindowsInstallCard />

      {/* Header Summary + Full Offline Pack Export/Import */}
      <div className="bg-[#10141B] border border-white/[0.08] rounded-lg p-5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#E6EAF2]">
              Exporter votre profil ou votre pack complet VST3
            </h2>
            <p className="text-xs text-[#7B8798] mt-1">
              Appareil actif : <span className="text-[#E6EAF2] font-medium">{profile.brand} {profile.model}</span>
              {' · '}
              <span className="font-mono-num">{allProfiles.length} profils au total</span>
              {' · '}
              Préampli sécurité :{' '}
              <span className="font-mono-num text-[#22D3EE]">{headroomDb.toFixed(1)} dB</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={packInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportPackFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => packInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#CBD5E1] bg-[#161B24] hover:bg-[#1D2430] border border-white/[0.08] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Importer pack
            </button>
            <button
              type="button"
              onClick={handleDownloadFullPack}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B0D11] bg-[#22D3EE] hover:bg-[#38E2FB] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Pack complet VST3 (.json)
            </button>
            <button
              type="button"
              onClick={() => triggerDownload(jsonText, `${safeSlug}_calibre.json`, 'application/json')}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#CBD5E1] bg-[#161B24] hover:bg-[#1D2430] border border-white/[0.08] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Profil seul
            </button>
          </div>
        </div>
        {packMsg && (
          <p
            className={`text-xs ${
              packMsg.type === 'ok' ? 'text-[#34D399]' : 'text-[#FB7185]'
            }`}
          >
            {packMsg.text}
          </p>
        )}
      </div>

      {/* Export cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* DAW Linear Phase FIR WAV */}
        <div className="bg-[#10141B] border border-[#22D3EE]/35 rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#E6EAF2]">
                Réponse impulsionnelle FIR (.wav)
              </h3>
              <span className="font-mono-num text-[11px] text-[#22D3EE]">Phase linéaire</span>
            </div>
            <p className="text-xs text-[#8490A1] leading-relaxed">
              Fichier audio stéréo 32-bit float prêt à glisser dans un plugin de convolution sur votre
              bus Master (Ableton Hybrid Reverb, FL Studio Convolver, Logic Space Designer, Reaper ReaVerb, Melda MConvolution).
            </p>
            <div className="flex items-center gap-3 pt-2">
              <label className="flex items-center gap-2 text-xs text-[#98A3B3]">
                Fréq.
                <select
                  value={firSampleRate}
                  onChange={(e) => setFirSampleRate(Number(e.target.value) as 44100 | 48000 | 96000)}
                  className="bg-[#161B24] border border-white/[0.08] rounded px-2 py-1 font-mono-num text-xs text-[#E6EAF2]"
                >
                  <option value={44100}>44.1 kHz</option>
                  <option value={48000}>48 kHz</option>
                  <option value={96000}>96 kHz</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs text-[#98A3B3]">
                Taps
                <select
                  value={firTaps}
                  onChange={(e) => setFirTaps(Number(e.target.value) as 1025 | 2049)}
                  className="bg-[#161B24] border border-white/[0.08] rounded px-2 py-1 font-mono-num text-xs text-[#E6EAF2]"
                >
                  <option value={1025}>1025 (~10 ms)</option>
                  <option value={2049}>2049 (~21 ms)</option>
                </select>
              </label>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadFir}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#0B0D11] bg-[#22D3EE] hover:bg-[#38E2FB] rounded-md transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Télécharger l’IR FIR linéaire (.wav)
          </button>
        </div>

        {/* Equalizer APO / System-wide */}
        <div className="bg-[#10141B] border border-white/[0.08] rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#E6EAF2]">Equalizer APO / Peace (.txt)</h3>
              <span className="font-mono-num text-[11px] text-[#7B8798]">Système Windows</span>
            </div>
            <p className="text-xs text-[#8490A1] leading-relaxed">
              Calibre l’intégralité du son de votre ordinateur (DAW, navigateur, Spotify, YouTube)
              avec préampli anti-écrêtage inclus. Compatible aussi avec SoundSource (macOS) et CamillaDSP.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => triggerDownload(apoText, `${safeSlug}_equalizer_apo.txt`)}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-[#E6EAF2] bg-[#161B24] hover:bg-[#1D2430] border border-white/[0.1] rounded-md transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Télécharger .txt
            </button>
            <button
              type="button"
              onClick={() => handleCopy(apoText, 'apo')}
              className="px-3.5 py-2.5 text-xs font-medium text-[#CBD5E1] bg-[#161B24] hover:bg-[#1D2430] border border-white/[0.1] rounded-md transition-colors cursor-pointer flex items-center gap-1.5"
            >
              {copiedId === 'apo' ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedId === 'apo' ? 'Copié' : 'Copier'}
            </button>
          </div>
        </div>

        {/* Wavelet / AutoEQ GraphicEQ */}
        <div className="bg-[#10141B] border border-white/[0.08] rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#E6EAF2]">Wavelet GraphicEQ (.txt)</h3>
              <span className="font-mono-num text-[11px] text-[#7B8798]">127 bandes</span>
            </div>
            <p className="text-xs text-[#8490A1] leading-relaxed">
              Format 127 bandes logarithmiques idéal pour Wavelet sur Android ou les moteurs d’égalisation graphique haute résolution.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => triggerDownload(waveletText, `${safeSlug}_wavelet.txt`)}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-[#E6EAF2] bg-[#161B24] hover:bg-[#1D2430] border border-white/[0.1] rounded-md transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Télécharger Wavelet
            </button>
            <button
              type="button"
              onClick={() => handleCopy(waveletText, 'wavelet')}
              className="px-3.5 py-2 text-xs font-medium text-[#CBD5E1] bg-[#161B24] hover:bg-[#1D2430] border border-white/[0.1] rounded-md transition-colors cursor-pointer"
            >
              {copiedId === 'wavelet' ? 'Copié' : 'Copier'}
            </button>
          </div>
        </div>

        {/* CSV Filter Table */}
        <div className="bg-[#10141B] border border-white/[0.08] rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#E6EAF2]">Tableau paramétrique (.csv)</h3>
              <span className="font-mono-num text-[11px] text-[#7B8798]">Pro-Q · ReaEQ · Logic</span>
            </div>
            <p className="text-xs text-[#8490A1] leading-relaxed">
              Liste complète des fréquences, gains et facteurs Q à reporter manuellement dans n’importe quel égaliseur de mastering sur votre piste de monitoring.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => triggerDownload(csvText, `${safeSlug}_filters.csv`, 'text/csv;charset=utf-8')}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-[#E6EAF2] bg-[#161B24] hover:bg-[#1D2430] border border-white/[0.1] rounded-md transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Télécharger CSV
            </button>
            <button
              type="button"
              onClick={() => handleCopy(csvText, 'csv')}
              className="px-3.5 py-2 text-xs font-medium text-[#CBD5E1] bg-[#161B24] hover:bg-[#1D2430] border border-white/[0.1] rounded-md transition-colors cursor-pointer"
            >
              {copiedId === 'csv' ? 'Copié' : 'Copier'}
            </button>
          </div>
        </div>
      </div>

      {/* Live Preview Code Box */}
      <div className="bg-[#10141B] border border-white/[0.08] rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-white/[0.07]">
          <div className="flex items-center gap-1 p-0.5 bg-[#0D1016] rounded-md border border-white/[0.06]">
            {(
              [
                { id: 'apo', label: 'Equalizer APO' },
                { id: 'csv', label: 'CSV' },
                { id: 'wavelet', label: 'Wavelet' },
                { id: 'json', label: 'JSON' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPreviewFormat(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  previewFormat === tab.id
                    ? 'bg-[#1D2430] text-[#E6EAF2]'
                    : 'text-[#7B8798] hover:text-[#E6EAF2]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => handleCopy(previewText, 'preview')}
            className="flex items-center gap-1.5 text-xs text-[#98A3B3] hover:text-[#E6EAF2] transition-colors cursor-pointer"
          >
            {copiedId === 'preview' ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedId === 'preview' ? 'Contenu copié' : 'Copier l’aperçu'}
          </button>
        </div>
        <pre className="p-4 text-[11px] font-mono-num text-[#CBD5E1] overflow-x-auto max-h-64 leading-relaxed">
          {previewText}
        </pre>
      </div>
    </div>
  );
};
