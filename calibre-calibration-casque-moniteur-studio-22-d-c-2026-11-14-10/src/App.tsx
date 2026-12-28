import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  FolderOpen,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ActiveTab,
  AudioSourceType,
  DeviceProfile,
  EqBand,
  MonitoringSettings,
  TargetPoint,
  TargetPresetId,
  TargetSettings,
} from './types/audio';
import { BUILTIN_PROFILES, SIMULATION_PROFILES } from './data/profiles';
import {
  computeFlatnessRms,
  computeSafeHeadroomDb,
  formatDb,
  formatFreq,
  TARGET_PRESET_POINTS,
} from './utils/dsp';
import { audioEngine } from './audio/engine';
import { FrequencyCanvas } from './components/FrequencyCanvas';
import { BandEditorTable } from './components/BandEditorTable';
import { LevelMeters } from './components/LevelMeters';
import { DevicesView } from './components/DevicesView';
import { SimulationView } from './components/SimulationView';
import { ExportView } from './components/ExportView';
import { usePWAInstall } from './hooks/usePWAInstall';

const STORAGE_KEYS = {
  customProfiles: 'calibre_custom_profiles_v1',
  editedBands: 'calibre_edited_bands_v1',
  activeProfileId: 'calibre_active_profile_v1',
  target: 'calibre_target_v1',
  monitoring: 'calibre_monitoring_v1',
};

const DEFAULT_TARGET: TargetSettings = {
  presetId: 'linear',
  tiltDbPerOct: 0,
  bassTrimDb: 0,
  trebleTrimDb: 0,
  dryWet: 100,
  customPoints: TARGET_PRESET_POINTS.linear.map((p) => ({ ...p })),
};

const DEFAULT_MONITORING: MonitoringSettings = {
  bypass: false,
  phaseMode: 'zero_latency',
  autoHeadroom: true,
  manualPreampDb: -4,
  outputGainDb: -2,
  balanceLR: 0,
  channelMode: 'stereo',
  polarityInvert: false,
  swapLR: false,
  dim: false,
  mute: false,
  crossfeed: 0,
  simulationId: 'reference',
};

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const { isInstallable, isInstalled, isOnline, install } = usePWAInstall();
  const [activeTab, setActiveTab] = useState<ActiveTab>('calibration');

  // Persisted profiles & edits
  const [customProfiles, setCustomProfiles] = useState<DeviceProfile[]>(() =>
    readJsonStorage<DeviceProfile[]>(STORAGE_KEYS.customProfiles, [])
  );
  const [editedBandsMap, setEditedBandsMap] = useState<Record<string, EqBand[]>>(() =>
    readJsonStorage<Record<string, EqBand[]>>(STORAGE_KEYS.editedBands, {})
  );
  const [activeProfileId, setActiveProfileId] = useState<string>(() =>
    readJsonStorage<string>(STORAGE_KEYS.activeProfileId, 'beyer-dt770-250')
  );
  const [target, setTarget] = useState<TargetSettings>(() => ({
    ...DEFAULT_TARGET,
    ...readJsonStorage<Partial<TargetSettings>>(STORAGE_KEYS.target, {}),
  }));
  const [monitoring, setMonitoring] = useState<MonitoringSettings>(() => ({
    ...DEFAULT_MONITORING,
    ...readJsonStorage<Partial<MonitoringSettings>>(STORAGE_KEYS.monitoring, {}),
  }));

  // UI state
  const [selectedBandId, setSelectedBandId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState<'eq' | 'target'>('eq');
  const [rangeDb, setRangeDb] = useState<12 | 18 | 24>(18);
  const [showRaw, setShowRaw] = useState(true);
  const [showAfter, setShowAfter] = useState(true);
  const [showPhase, setShowPhase] = useState(false);
  const [showTarget, setShowTarget] = useState(true);
  const [spectrumMode, setSpectrumMode] = useState<'post' | 'pre' | 'off'>('post');

  // Audio playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [sourceType, setSourceType] = useState<AudioSourceType>('music_loop');
  const [sineFreq, setSineFreq] = useState(1000);
  const [loadedFileName, setLoadedFileName] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement>(null);

  // Merge built-in + custom profiles
  const allProfiles = useMemo(() => {
    return [...customProfiles, ...BUILTIN_PROFILES];
  }, [customProfiles]);

  // Active profile with any user-edited EQ bands applied
  const activeProfile = useMemo<DeviceProfile>(() => {
    const base =
      allProfiles.find((p) => p.id === activeProfileId) ??
      BUILTIN_PROFILES[0];
    const overrideBands = editedBandsMap[base.id];
    return overrideBands ? { ...base, bands: overrideBands } : base;
  }, [allProfiles, activeProfileId, editedBandsMap]);

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.customProfiles, JSON.stringify(customProfiles));
    } catch {
      // ignore quota
    }
  }, [customProfiles]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.editedBands, JSON.stringify(editedBandsMap));
    } catch {
      // ignore quota
    }
  }, [editedBandsMap]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.activeProfileId, JSON.stringify(activeProfileId));
    } catch {
      // ignore
    }
  }, [activeProfileId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.target, JSON.stringify(target));
    } catch {
      // ignore
    }
  }, [target]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.monitoring, JSON.stringify(monitoring));
    } catch {
      // ignore
    }
  }, [monitoring]);

  // Sync DSP audio engine whenever calibration or monitoring changes
  useEffect(() => {
    audioEngine.updateCalibration(activeProfile.bands, target);
  }, [activeProfile.bands, target]);

  useEffect(() => {
    audioEngine.updateMonitoring(monitoring);
  }, [monitoring]);

  useEffect(() => {
    audioEngine.setSineProbeFreq(sineFreq);
  }, [sineFreq]);

  // Cleanup engine on unmount
  useEffect(() => {
    return () => {
      audioEngine.dispose();
    };
  }, []);

  // Calculated metrics
  const headroomDb = useMemo(
    () => computeSafeHeadroomDb(activeProfile.bands, target),
    [activeProfile.bands, target]
  );

  const flatness = useMemo(
    () => computeFlatnessRms(activeProfile.rawPoints, activeProfile.bands, target.dryWet),
    [activeProfile.rawPoints, activeProfile.bands, target.dryWet]
  );

  const activeSim = useMemo(
    () => SIMULATION_PROFILES.find((s) => s.id === monitoring.simulationId) ?? SIMULATION_PROFILES[0],
    [monitoring.simulationId]
  );

  // Handlers
  const updateMonitoring = useCallback((patch: Partial<MonitoringSettings>) => {
    setMonitoring((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateTarget = useCallback((patch: Partial<TargetSettings>) => {
    setTarget((prev) => ({ ...prev, ...patch }));
  }, []);

  const setActiveBands = useCallback(
    (updater: (prev: EqBand[]) => EqBand[]) => {
      setEditedBandsMap((prev) => {
        const base =
          prev[activeProfile.id] ??
          allProfiles.find((p) => p.id === activeProfile.id)?.bands ??
          [];
        return { ...prev, [activeProfile.id]: updater(base) };
      });
    },
    [activeProfile.id, allProfiles]
  );

  const handleUpdateBand = useCallback(
    (id: string, patch: Partial<EqBand>) => {
      setActiveBands((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    },
    [setActiveBands]
  );

  const handleRemoveBand = useCallback(
    (id: string) => {
      setActiveBands((prev) => prev.filter((b) => b.id !== id));
      setSelectedBandId((cur) => (cur === id ? null : cur));
    },
    [setActiveBands]
  );

  const handleAddBandAt = useCallback(
    (freq: number, gain: number) => {
      if (activeProfile.bands.length >= 16) return;
      const id = `band_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const next: EqBand = {
        id,
        enabled: true,
        type: 'peaking',
        freq: Math.max(20, Math.min(20000, Math.round(freq))),
        gain: Math.max(-18, Math.min(18, Math.round(gain * 10) / 10)),
        q: 1.8,
      };
      setActiveBands((prev) => [...prev, next].sort((a, b) => a.freq - b.freq));
      setSelectedBandId(id);
    },
    [activeProfile.bands.length, setActiveBands]
  );

  const handleResetBands = useCallback(() => {
    setEditedBandsMap((prev) => {
      const next = { ...prev };
      delete next[activeProfile.id];
      return next;
    });
    setSelectedBandId(null);
  }, [activeProfile.id]);

  const handleUpdateTargetPoints = useCallback((points: TargetPoint[]) => {
    setTarget((prev) => ({ ...prev, presetId: 'custom', customPoints: points }));
  }, []);

  const handleResetTargetPoints = useCallback(() => {
    setTarget((prev) => ({
      ...prev,
      customPoints: TARGET_PRESET_POINTS.linear.map((p) => ({ ...p })),
      tiltDbPerOct: 0,
      bassTrimDb: 0,
      trebleTrimDb: 0,
    }));
  }, []);

  const handleTogglePlay = useCallback(async () => {
    setAudioError(null);
    if (isPlaying) {
      audioEngine.stopSource();
      setIsPlaying(false);
    } else {
      try {
        await audioEngine.startSource(sourceType);
        setIsPlaying(true);
      } catch (err) {
        setAudioError(
          err instanceof Error ? err.message : 'Impossible de démarrer le moteur audio.'
        );
      }
    }
  }, [isPlaying, sourceType]);

  const handleChangeSource = useCallback(
    async (next: AudioSourceType) => {
      setAudioError(null);
      setSourceType(next);
      if (next === 'file' && !loadedFileName) {
        audioFileInputRef.current?.click();
        return;
      }
      if (isPlaying) {
        try {
          await audioEngine.startSource(next);
        } catch (err) {
          setAudioError(err instanceof Error ? err.message : 'Erreur de lecture audio.');
          setIsPlaying(false);
        }
      }
    },
    [isPlaying, loadedFileName]
  );

  const handleUploadAudioFile = async (file: File) => {
    setAudioError(null);
    try {
      const info = await audioEngine.loadAudioFile(file);
      setLoadedFileName(info.name);
      setSourceType('file');
      await audioEngine.startSource('file');
      setIsPlaying(true);
    } catch {
      setAudioError('Fichier audio illisible. Essayez WAV, MP3, FLAC, OGG ou M4A.');
    }
  };

  // Keyboard shortcuts: Space = Play/Pause, B = Bypass A/B
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        setMonitoring((prev) => ({ ...prev, bypass: !prev.bypass }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay]);

  const handleAddCustomProfile = useCallback((p: DeviceProfile) => {
    setCustomProfiles((prev) => [p, ...prev]);
  }, []);

  const handleDeleteCustomProfile = useCallback(
    (id: string) => {
      setCustomProfiles((prev) => prev.filter((p) => p.id !== id));
      if (activeProfileId === id) {
        setActiveProfileId(BUILTIN_PROFILES[0].id);
      }
    },
    [activeProfileId]
  );

  const handleSelectProfile = useCallback((id: string) => {
    setActiveProfileId(id);
    setSelectedBandId(null);
    setActiveTab('calibration');
  }, []);

  const isModified = Boolean(editedBandsMap[activeProfile.id]);

  return (
    <div className="min-h-screen bg-[#0B0D11] text-[#E6EAF2] flex flex-col">
      {/* STRICT 3-ZONE TOP BAR CONTRACT */}
      <header className="sticky top-0 z-30 bg-[#0B0D11]/95 backdrop-blur border-b border-white/[0.08]">
        <div className="max-w-[1440px] mx-auto px-5 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('calibration')}
            className="text-lg font-bold tracking-tight text-[#E6EAF2] whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2"
          >
            <AudioLines className="w-4 h-4 text-[#22D3EE]" />
            Calibre
          </button>

          {/* Zone 2: 4 concise single-line navigation links */}
          <nav className="flex items-center gap-6 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'calibration', label: 'Calibration' },
                { id: 'devices', label: 'Appareils' },
                { id: 'simulation', label: 'Simulation' },
                { id: 'export', label: 'Export' },
              ] as const
            ).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-[#E6EAF2]' : 'text-[#8490A1] hover:text-[#CBD5E1]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#22D3EE]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action (Real-time Calibration Bypass A/B) */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => updateMonitoring({ bypass: !monitoring.bypass })}
              title="Raccourci clavier : B"
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                monitoring.bypass
                  ? 'bg-[#1D2430] text-[#F59E0B] border border-[#F59E0B]/40 hover:bg-[#242D3C]'
                  : 'bg-[#22D3EE] text-[#0B0D11] hover:bg-[#38E2FB]'
              }`}
            >
              {monitoring.bypass ? 'Bypass (Brut)' : 'Correction active'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-5 py-5 space-y-5">
        {activeTab === 'calibration' && (
          <>
            {/* Workspace Instrument Ribbon */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-white/[0.07]">
              <div className="flex flex-wrap items-center gap-4 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <label htmlFor="profile-select" className="text-xs text-[#7B8798] whitespace-nowrap">
                    Appareil
                  </label>
                  <select
                    id="profile-select"
                    value={activeProfile.id}
                    onChange={(e) => {
                      setActiveProfileId(e.target.value);
                      setSelectedBandId(null);
                    }}
                    className="bg-[#10141B] border border-white/[0.1] rounded-md px-3 py-1.5 text-sm font-medium text-[#E6EAF2] focus:outline-none focus:border-[#22D3EE] max-w-[290px] truncate"
                  >
                    {customProfiles.length > 0 && (
                      <optgroup label="Mes profils personnalisés">
                        {customProfiles.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.brand} — {p.model}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Casques (studio & rares)">
                      {BUILTIN_PROFILES.filter((p) => p.category === 'headphone').map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.brand} — {p.model}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Moniteurs de studio & Hi-Fi">
                      {BUILTIN_PROFILES.filter((p) => p.category === 'monitor').map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.brand} — {p.model}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Universel">
                      {BUILTIN_PROFILES.filter((p) => p.category === 'custom').map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.brand} — {p.model}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <span className="hidden sm:inline text-xs text-[#667385] whitespace-nowrap">
                    {activeProfile.subtype}
                    {isModified ? ' · Modifié' : ''}
                  </span>
                </div>

                {/* Edit Mode Segmented Control */}
                <div className="flex items-center gap-0.5 p-0.5 bg-[#10141B] border border-white/[0.08] rounded-md">
                  <button
                    type="button"
                    onClick={() => setEditMode('eq')}
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      editMode === 'eq'
                        ? 'bg-[#1D2430] text-[#E6EAF2]'
                        : 'text-[#8490A1] hover:text-[#E6EAF2]'
                    }`}
                  >
                    Bandes EQ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (target.presetId !== 'custom') {
                        setTarget((prev) => ({
                          ...prev,
                          presetId: 'custom',
                          customPoints: TARGET_PRESET_POINTS[prev.presetId as Exclude<TargetPresetId, 'custom'>].map(
                            (p) => ({ ...p })
                          ),
                        }));
                      }
                      setEditMode('target');
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      editMode === 'target'
                        ? 'bg-[#1D2430] text-[#E6EAF2]'
                        : 'text-[#8490A1] hover:text-[#E6EAF2]'
                    }`}
                  >
                    Courbe cible
                  </button>
                </div>

                {/* Phase Mode Selector */}
                <div className="flex items-center gap-0.5 p-0.5 bg-[#10141B] border border-white/[0.08] rounded-md">
                  <button
                    type="button"
                    onClick={() => updateMonitoring({ phaseMode: 'zero_latency' })}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      monitoring.phaseMode === 'zero_latency'
                        ? 'bg-[#1D2430] text-[#E6EAF2]'
                        : 'text-[#8490A1] hover:text-[#E6EAF2]'
                    }`}
                  >
                    Zéro latence (IIR)
                  </button>
                  <button
                    type="button"
                    onClick={() => updateMonitoring({ phaseMode: 'linear_phase' })}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      monitoring.phaseMode === 'linear_phase'
                        ? 'bg-[#1D2430] text-[#22D3EE]'
                        : 'text-[#8490A1] hover:text-[#E6EAF2]'
                    }`}
                  >
                    Phase linéaire (FIR)
                  </button>
                </div>
              </div>

              {/* Quiet Inline Quantitative Readouts (zero pills) */}
              <div className="flex items-center gap-4 text-xs font-mono-num text-[#8490A1] shrink-0">
                <span>
                  Écart{' '}
                  <span className="text-[#F59E0B]">±{flatness.beforeRms.toFixed(1)}</span>
                  {' → '}
                  <span className="text-[#34D399]">±{flatness.afterRms.toFixed(1)} dB</span>
                </span>
                <span aria-hidden="true" className="text-white/15">|</span>
                <span>
                  Préampli{' '}
                  <span className="text-[#E6EAF2]">
                    {formatDb(monitoring.autoHeadroom ? headroomDb : monitoring.manualPreampDb)}
                  </span>
                </span>
              </div>
            </div>

            {/* Asymmetric Console Split: Main Graph + Right Parameter Column */}
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_308px] gap-5 items-stretch">
              {/* Main Viewport Stage */}
              <div className="flex flex-col gap-3 min-w-0">
                {/* Layer visibility & zoom toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <button
                      type="button"
                      onClick={() => setShowRaw((v) => !v)}
                      className={`flex items-center gap-1.5 transition-opacity cursor-pointer ${
                        showRaw ? 'opacity-100 text-[#CBD5E1]' : 'opacity-40 text-[#7B8798]'
                      }`}
                    >
                      <span className="w-3 border-t-2 border-dashed border-[#F59E0B]" />
                      Avant
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTarget((v) => !v)}
                      className={`flex items-center gap-1.5 transition-opacity cursor-pointer ${
                        showTarget ? 'opacity-100 text-[#CBD5E1]' : 'opacity-40 text-[#7B8798]'
                      }`}
                    >
                      <span className="w-3 border-t-2 border-dotted border-[#CBD5E1]" />
                      Cible
                    </button>
                    <span className="flex items-center gap-1.5 text-[#CBD5E1]">
                      <span className="w-3 h-[2px] bg-[#22D3EE]" />
                      Correction EQ
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAfter((v) => !v)}
                      className={`flex items-center gap-1.5 transition-opacity cursor-pointer ${
                        showAfter ? 'opacity-100 text-[#CBD5E1]' : 'opacity-40 text-[#7B8798]'
                      }`}
                    >
                      <span className="w-3 h-[2px] bg-[#34D399]" />
                      Après
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPhase((v) => !v)}
                      className={`flex items-center gap-1.5 transition-opacity cursor-pointer ${
                        showPhase ? 'opacity-100 text-[#C4B5FD]' : 'opacity-45 text-[#7B8798]'
                      }`}
                    >
                      <span className="w-3 h-[1.5px] bg-[#A78BFA]" />
                      Phase
                    </button>
                  </div>

                  <div className="flex items-center gap-3 text-xs">
                    <select
                      aria-label="Affichage du spectre"
                      value={spectrumMode}
                      onChange={(e) => setSpectrumMode(e.target.value as 'post' | 'pre' | 'off')}
                      className="bg-[#10141B] border border-white/[0.08] rounded px-2 py-1 text-xs text-[#CBD5E1] focus:outline-none focus:border-[#22D3EE]"
                    >
                      <option value="post">Spectre après EQ</option>
                      <option value="pre">Spectre brut</option>
                      <option value="off">Spectre masqué</option>
                    </select>
                    <select
                      aria-label="Échelle verticale dB"
                      value={rangeDb}
                      onChange={(e) => setRangeDb(Number(e.target.value) as 12 | 18 | 24)}
                      className="bg-[#10141B] border border-white/[0.08] rounded px-2 py-1 font-mono-num text-xs text-[#CBD5E1] focus:outline-none focus:border-[#22D3EE]"
                    >
                      <option value={12}>±12 dB</option>
                      <option value={18}>±18 dB</option>
                      <option value={24}>±24 dB</option>
                    </select>
                  </div>
                </div>

                {/* High-DPI Interactive Frequency Response Canvas */}
                <div className="h-[395px] w-full">
                  <FrequencyCanvas
                    profile={activeProfile}
                    target={target}
                    phaseMode={monitoring.phaseMode}
                    bypass={monitoring.bypass}
                    selectedBandId={selectedBandId}
                    editMode={editMode}
                    rangeDb={rangeDb}
                    showRaw={showRaw}
                    showAfter={showAfter}
                    showPhase={showPhase}
                    showTarget={showTarget}
                    spectrumMode={spectrumMode}
                    onSelectBand={setSelectedBandId}
                    onUpdateBand={handleUpdateBand}
                    onAddBandAt={handleAddBandAt}
                    onUpdateTargetPoints={handleUpdateTargetPoints}
                  />
                </div>

                {/* Audition / Signal Source Deck */}
                <div className="bg-[#10141B] border border-white/[0.08] rounded-lg px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      title="Lecture / Arrêt (Espace)"
                      className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        isPlaying
                          ? 'bg-[#34D399]/18 text-[#34D399] border border-[#34D399]/40'
                          : 'bg-[#1D2430] text-[#E6EAF2] border border-white/[0.1] hover:bg-[#252E3E]'
                      }`}
                    >
                      {isPlaying ? (
                        <Square className="w-3 h-3 fill-current" />
                      ) : (
                        <Play className="w-3 h-3 fill-current" />
                      )}
                      {isPlaying ? 'Stop' : 'Écouter'}
                    </button>

                    <select
                      aria-label="Source audio de test"
                      value={sourceType}
                      onChange={(e) => handleChangeSource(e.target.value as AudioSourceType)}
                      className="bg-[#161B24] border border-white/[0.08] rounded-md px-2.5 py-1.5 text-xs text-[#E6EAF2] focus:outline-none focus:border-[#22D3EE]"
                    >
                      <option value="music_loop">Boucle MAO (complète)</option>
                      <option value="pink_noise">Bruit rose (-18 dBFS)</option>
                      <option value="white_noise">Bruit blanc</option>
                      <option value="sweep">Balayage 20 Hz – 20 kHz</option>
                      <option value="sine_probe">Onde sinus fixe</option>
                      <option value="file">
                        {loadedFileName ? `Fichier : ${loadedFileName}` : 'Fichier audio local...'}
                      </option>
                    </select>

                    <input
                      ref={audioFileInputRef}
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadAudioFile(f);
                        e.target.value = '';
                      }}
                    />

                    <button
                      type="button"
                      onClick={() => audioFileInputRef.current?.click()}
                      title="Charger un mixage ou master (WAV, FLAC, MP3)"
                      className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#98A3B3] hover:text-[#E6EAF2] bg-[#161B24] border border-white/[0.08] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Charger un audio
                    </button>

                    {sourceType === 'sine_probe' && (
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={Math.log10(25)}
                          max={Math.log10(16000)}
                          step={0.01}
                          value={Math.log10(sineFreq)}
                          onChange={(e) => setSineFreq(Math.round(Math.pow(10, parseFloat(e.target.value))))}
                          className="studio-slider w-24"
                        />
                        <span className="font-mono-num text-xs text-[#22D3EE] w-16">
                          {formatFreq(sineFreq)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Quick Monitoring & Level Meters */}
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateMonitoring({
                            channelMode: monitoring.channelMode === 'mono' ? 'stereo' : 'mono',
                          })
                        }
                        className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                          monitoring.channelMode === 'mono'
                            ? 'bg-[#22D3EE]/15 border-[#22D3EE]/45 text-[#22D3EE]'
                            : 'bg-[#161B24] border-white/[0.08] text-[#8490A1] hover:text-[#E6EAF2]'
                        }`}
                      >
                        Mono
                      </button>
                      <button
                        type="button"
                        onClick={() => updateMonitoring({ dim: !monitoring.dim })}
                        className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                          monitoring.dim
                            ? 'bg-[#F59E0B]/15 border-[#F59E0B]/45 text-[#F59E0B]'
                            : 'bg-[#161B24] border-white/[0.08] text-[#8490A1] hover:text-[#E6EAF2]'
                        }`}
                      >
                        Dim
                      </button>
                      <button
                        type="button"
                        onClick={() => updateMonitoring({ mute: !monitoring.mute })}
                        title={monitoring.mute ? 'Rétablir le son' : 'Couper le son'}
                        className={`p-1.5 rounded border transition-colors cursor-pointer ${
                          monitoring.mute
                            ? 'bg-[#FB7185]/15 border-[#FB7185]/45 text-[#FB7185]'
                            : 'bg-[#161B24] border-white/[0.08] text-[#8490A1] hover:text-[#E6EAF2]'
                        }`}
                      >
                        {monitoring.mute ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="flex items-center gap-2 w-28">
                      <input
                        type="range"
                        aria-label="Volume de sortie"
                        min={-24}
                        max={6}
                        step={0.5}
                        value={monitoring.outputGainDb}
                        onChange={(e) =>
                          updateMonitoring({ outputGainDb: parseFloat(e.target.value) })
                        }
                        className="studio-slider"
                      />
                      <span className="font-mono-num text-[11px] text-[#98A3B3] w-10 text-right">
                        {formatDb(monitoring.outputGainDb, true).replace(' dB', '')}
                      </span>
                    </div>

                    <LevelMeters compact />
                  </div>
                </div>

                {audioError && (
                  <p className="text-xs text-[#FB7185] px-1">{audioError}</p>
                )}
              </div>

              {/* Right Control Column: Target Curve & Macro Calibration */}
              <aside className="bg-[#10141B] border border-white/[0.08] rounded-lg p-4 flex flex-col justify-between gap-5">
                <div className="space-y-5">
                  {/* Target Curve Selector */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-[#E6EAF2]">Courbe cible</h3>
                      <button
                        type="button"
                        onClick={() =>
                          updateTarget({
                            presetId: 'linear',
                            tiltDbPerOct: 0,
                            bassTrimDb: 0,
                            trebleTrimDb: 0,
                          })
                        }
                        title="Revenir au profil linéaire pur"
                        className="text-[11px] text-[#7B8798] hover:text-[#22D3EE] flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Linéaire
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'linear', label: 'Linéaire (0 dB)' },
                          { id: 'harman', label: 'Harman Studio' },
                          { id: 'bk_room', label: 'B&K Pièce' },
                          { id: 'mastering_soft', label: 'Mastering doux' },
                        ] as const
                      ).map((preset) => {
                        const active = target.presetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              updateTarget({ presetId: preset.id });
                              if (editMode === 'target') setEditMode('eq');
                            }}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded border text-left transition-colors cursor-pointer whitespace-nowrap truncate ${
                              active
                                ? 'bg-[#22D3EE]/12 border-[#22D3EE]/50 text-[#22D3EE]'
                                : 'bg-[#0D1016] border-white/[0.07] text-[#98A3B3] hover:text-[#E6EAF2]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (target.presetId !== 'custom') {
                          setTarget((prev) => ({
                            ...prev,
                            presetId: 'custom',
                            customPoints: TARGET_PRESET_POINTS[
                              prev.presetId as Exclude<TargetPresetId, 'custom'>
                            ].map((p) => ({ ...p })),
                          }));
                        }
                        setEditMode('target');
                      }}
                      className={`w-full px-2.5 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                        target.presetId === 'custom'
                          ? 'bg-[#E6EAF2]/12 border-[#E6EAF2]/45 text-[#E6EAF2]'
                          : 'bg-[#0D1016] border-white/[0.07] text-[#98A3B3] hover:text-[#E6EAF2]'
                      }`}
                    >
                      Personnalisée (éditer sur le graphe)
                    </button>
                  </div>

                  {/* Calibration Dry/Wet */}
                  <div className="space-y-2 pt-4 border-t border-white/[0.07]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#98A3B3]">Intensité correction</span>
                      <span className="font-mono-num font-medium text-[#22D3EE]">
                        {target.dryWet} %
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={target.dryWet}
                      onChange={(e) => updateTarget({ dryWet: parseInt(e.target.value, 10) })}
                      className="studio-slider"
                    />
                  </div>

                  {/* Tilt & Macro Shelving */}
                  <div className="space-y-3.5 pt-4 border-t border-white/[0.07]">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#98A3B3]">Pente (Tilt)</span>
                        <span className="font-mono-num text-[#E6EAF2]">
                          {target.tiltDbPerOct >= 0 ? '+' : ''}
                          {target.tiltDbPerOct.toFixed(1)} dB/oct
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-3}
                        max={3}
                        step={0.1}
                        value={target.tiltDbPerOct}
                        onChange={(e) =>
                          updateTarget({ tiltDbPerOct: parseFloat(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#98A3B3]">Trim Grave (110 Hz)</span>
                        <span className="font-mono-num text-[#E6EAF2]">
                          {formatDb(target.bassTrimDb)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-6}
                        max={6}
                        step={0.2}
                        value={target.bassTrimDb}
                        onChange={(e) => updateTarget({ bassTrimDb: parseFloat(e.target.value) })}
                        className="studio-slider amber-thumb"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#98A3B3]">Trim Aigu (6.5 kHz)</span>
                        <span className="font-mono-num text-[#E6EAF2]">
                          {formatDb(target.trebleTrimDb)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-6}
                        max={6}
                        step={0.2}
                        value={target.trebleTrimDb}
                        onChange={(e) =>
                          updateTarget({ trebleTrimDb: parseFloat(e.target.value) })
                        }
                        className="studio-slider emerald-thumb"
                      />
                    </div>
                  </div>

                  {/* Safe Headroom Preamp */}
                  <div className="space-y-2 pt-4 border-t border-white/[0.07]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#98A3B3]">Préampli anti-clip</span>
                      <label className="flex items-center gap-1.5 text-[11px] text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={monitoring.autoHeadroom}
                          onChange={(e) => updateMonitoring({ autoHeadroom: e.target.checked })}
                          className="accent-[#22D3EE]"
                        />
                        Auto
                      </label>
                    </div>
                    {monitoring.autoHeadroom ? (
                      <p className="font-mono-num text-xs text-[#34D399]">
                        {formatDb(headroomDb)} (marge de sécurité +0,3 dB)
                      </p>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={-20}
                          max={6}
                          step={0.2}
                          value={monitoring.manualPreampDb}
                          onChange={(e) =>
                            updateMonitoring({ manualPreampDb: parseFloat(e.target.value) })
                          }
                          className="studio-slider flex-1"
                        />
                        <span className="font-mono-num text-xs text-[#E6EAF2] w-14 text-right">
                          {formatDb(monitoring.manualPreampDb)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Crossfeed & Active Simulation Summary */}
                <div className="space-y-2 pt-4 border-t border-white/[0.07]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#98A3B3]">Crossfeed casque</span>
                    <span className="font-mono-num text-[#E6EAF2]">
                      {monitoring.crossfeed === 0 ? 'Off' : `${monitoring.crossfeed} %`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={monitoring.crossfeed}
                    onChange={(e) =>
                      updateMonitoring({ crossfeed: parseInt(e.target.value, 10) })
                    }
                    className="studio-slider"
                  />
                  <div className="flex items-center justify-between pt-2 text-[11px] text-[#7B8798]">
                    <span>Écoute : {activeSim.shortName}</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('simulation')}
                      className="text-[#22D3EE] hover:underline cursor-pointer"
                    >
                      Changer
                    </button>
                  </div>
                </div>
              </aside>
            </div>

            {/* Bottom Full-Width Parametric Band / Custom Target Table */}
            <BandEditorTable
              bands={activeProfile.bands}
              selectedBandId={selectedBandId}
              editMode={editMode}
              customPoints={target.customPoints}
              onSelectBand={setSelectedBandId}
              onUpdateBand={handleUpdateBand}
              onRemoveBand={handleRemoveBand}
              onAddBand={() => handleAddBandAt(1000, 0)}
              onResetBands={handleResetBands}
              onUpdateTargetPoints={handleUpdateTargetPoints}
              onResetTargetPoints={handleResetTargetPoints}
            />
          </>
        )}

        {activeTab === 'devices' && (
          <DevicesView
            profiles={allProfiles}
            activeProfileId={activeProfile.id}
            onSelectProfile={handleSelectProfile}
            onAddProfile={handleAddCustomProfile}
            onDeleteProfile={handleDeleteCustomProfile}
          />
        )}

        {activeTab === 'simulation' && (
          <SimulationView monitoring={monitoring} onUpdateMonitoring={updateMonitoring} />
        )}

        {activeTab === 'export' && (
          <ExportView
            profile={activeProfile}
            allProfiles={allProfiles}
            customProfiles={customProfiles}
            target={target}
            monitoring={monitoring}
            onImportFullPack={(jsonText) => {
              const parsed = JSON.parse(jsonText) as {
                format?: string;
                customProfiles?: DeviceProfile[];
                activeProfileId?: string;
                target?: Partial<TargetSettings>;
                monitoring?: Partial<MonitoringSettings>;
              };
              if (!parsed || typeof parsed !== 'object') {
                throw new Error('Structure JSON non reconnue.');
              }
              const incoming = Array.isArray(parsed.customProfiles) ? parsed.customProfiles : [];
              if (incoming.length > 0) {
                setCustomProfiles((prev) => {
                  const map = new Map<string, DeviceProfile>();
                  for (const p of prev) map.set(p.id, p);
                  for (const p of incoming) {
                    if (p && p.id && Array.isArray(p.bands)) {
                      map.set(p.id, { ...p, isCustom: true });
                    }
                  }
                  return Array.from(map.values());
                });
              }
              if (parsed.target) {
                setTarget((prev) => ({ ...prev, ...parsed.target }));
              }
              if (parsed.monitoring) {
                setMonitoring((prev) => ({ ...prev, ...parsed.monitoring }));
              }
              if (parsed.activeProfileId) {
                setActiveProfileId(parsed.activeProfileId);
              }
              return { count: incoming.length };
            }}
          />
        )}
      </main>

      {/* Quiet minimal footer */}
      <footer className="border-t border-white/[0.06] py-3 px-5 mt-4">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#667385]">
          <span>
            Double-clic sur le graphique : ajouter une bande · Molette sur un point : facteur Q · Espace : Lecture · B : Bypass A/B
          </span>
          <div className="flex items-center gap-4">
            {!isOnline && (
              <span className="text-[#F59E0B] font-medium">Mode hors-ligne actif</span>
            )}
            {isInstallable && !isInstalled && (
              <button
                type="button"
                onClick={() => install()}
                className="text-[#22D3EE] hover:underline cursor-pointer whitespace-nowrap"
              >
                Installer sur Windows
              </button>
            )}
            <span>Traitement audio local &amp; hors-ligne</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
