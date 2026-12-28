import React, { useState } from 'react';
import { Check, Download, Monitor, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const WindowsInstallCard: React.FC = () => {
  const { isInstallable, isInstalled, isOnline, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide((prev) => !prev);
    }
  };

  return (
    <div className="bg-[#10141B] border border-white/[0.08] rounded-lg p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Monitor className="w-4 h-4 text-[#22D3EE]" />
            <h3 className="text-sm font-semibold text-[#E6EAF2]">
              Application Windows hors-ligne (PWA & installateur .exe)
            </h3>
          </div>
          <p className="text-xs text-[#8490A1] leading-relaxed max-w-2xl">
            Installez Calibre hors-ligne sur Windows (PWA sans navigateur). Les kits natifs{' '}
            <span className="font-mono-num text-[#CBD5E1]">desktop/build-windows.bat</span> (installateur{' '}
            <span className="font-mono-num text-[#CBD5E1]">.exe</span>) et{' '}
            <span className="font-mono-num text-[#CBD5E1]">vst3/build-vst3-windows.bat</span> (plugin{' '}
            <span className="font-mono-num text-[#CBD5E1]">Calibre.vst3</span> JUCE 8) sont aussi inclus dans le projet.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!isOnline && (
            <span className="flex items-center gap-1.5 text-xs text-[#F59E0B]">
              <WifiOff className="w-3.5 h-3.5" />
              Hors-ligne
            </span>
          )}

          {isInstalled ? (
            <span className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#34D399] bg-[#34D399]/10 border border-[#34D399]/30 rounded-md whitespace-nowrap">
              <Check className="w-3.5 h-3.5" />
              Installée hors-ligne
            </span>
          ) : (
            <button
              type="button"
              onClick={handleInstallClick}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B0D11] bg-[#22D3EE] hover:bg-[#38E2FB] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {isInstallable ? 'Installer sur Windows' : 'Installation Windows & VST3'}
            </button>
          )}
        </div>
      </div>

      {showGuide && !isInstalled && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-white/[0.07] text-xs text-[#98A3B3]">
          <div className="space-y-1">
            <p className="font-semibold text-[#E6EAF2]">1. Hors-ligne immédiat (PWA)</p>
            <p className="leading-relaxed">
              Dans Microsoft Edge ou Google Chrome : menu{' '}
              <span className="font-mono-num text-[#E6EAF2]">⋮</span> →{' '}
              <span className="text-[#E6EAF2]">Applications → Installer ce site en tant qu’application</span>.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-[#E6EAF2]">2. Installateur Windows (.exe)</p>
            <p className="leading-relaxed">
              Exportez le projet vers GitHub, puis lancez{' '}
              <span className="font-mono-num text-[#E6EAF2]">desktop\build-windows.bat</span> (Node.js LTS requis)
              pour obtenir <span className="font-mono-num text-[#E6EAF2]">Calibre Studio-1.0.0-Setup.exe</span>.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-[#E6EAF2]">3. Plugin DAW (.vst3)</p>
            <p className="leading-relaxed">
              Lancez <span className="font-mono-num text-[#E6EAF2]">vst3\build-vst3-windows.bat</span> (CMake + Visual Studio C++)
              pour compiler <span className="font-mono-num text-[#E6EAF2]">Calibre.vst3</span>, ou glissez l’IR FIR{' '}
              <span className="font-mono-num text-[#E6EAF2]">.wav</span> ci-dessous dans un convolver VST3 gratuit.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
