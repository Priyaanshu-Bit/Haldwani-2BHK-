import React from 'react';
import { RotateCcw } from 'lucide-react';
import { PropertyProfile } from '../data/propertyConfig';

export type LoadPhase = 'downloading' | 'decoding' | 'ready';

interface PreloaderCurtainProps {
  profile: PropertyProfile;
  progress: number;
  phase: LoadPhase;
  visible: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export const PreloaderCurtain: React.FC<PreloaderCurtainProps> = ({
  profile,
  progress,
  phase,
  visible,
  error,
  onRetry,
}) => {
  const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;
  const baseBackdrop =
    isMobile && profile.mobileFramesDir ? profile.mobileFramesDir : profile.framesDir;
  const backdropUrl = profile.cacheVersion
    ? `${baseBackdrop}/frame_0001.${profile.frameExt}?v=${profile.cacheVersion}`
    : `${baseBackdrop}/frame_0001.${profile.frameExt}`;

  const statusText =
    phase === 'ready' || pct >= 100
      ? 'Walkthrough Ready'
      : phase === 'decoding'
        ? 'Preparing 24 fps Cinema Frames'
        : 'Buffering Complete Residence Tour';

  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-0 z-50 bg-[#0C0B0A] flex flex-col items-center justify-center px-6 transition-opacity duration-500 ${
        visible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      <img
        src={backdropUrl}
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-20 blur-md scale-105 pointer-events-none select-none"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at center, rgba(12,11,10,0.52) 0%, rgba(12,11,10,0.94) 75%, #0C0B0A 100%)',
        }}
      />

      <div className="relative z-10 w-full max-w-xs text-center space-y-6">
        <div className="space-y-1.5">
          <div className="font-mono-spec text-[9px] tracking-[0.32em] uppercase text-[#C8A87A]">
            {profile.brand.district}
          </div>
          <div className="font-editorial font-normal text-4xl sm:text-5xl tracking-[0.26em] text-[#F5EFE6]">
            {profile.brand.name}
          </div>
          <div className="font-mono-spec text-[9px] tracking-[0.28em] uppercase text-[#B8B0A4]">
            {profile.brand.subtitle}
          </div>
        </div>

        {error ? (
          <div className="glass-panel p-4 rounded-sm space-y-3 border border-[#DFC7A7]/25">
            <p className="text-xs text-[#DFC7A7] leading-relaxed">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="btn-bronze font-semibold text-[10px] tracking-[0.2em] uppercase px-5 py-2.5 inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>RETRY LOADING</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5 pt-2">
            <div className="flex items-center justify-between font-mono-spec text-[10px] tracking-[0.2em] uppercase">
              <span className="text-[#B8B0A4]">{statusText}</span>
              <span className="text-[#DFC7A7] tabular-nums">{pct}%</span>
            </div>
            <div className="w-full h-[2px] bg-[#DFC7A7]/15 overflow-hidden rounded-full">
              <div
                className="h-full bg-gradient-to-r from-[#9E7B4F] via-[#DFC7A7] to-[#F3E9D8] origin-left transition-transform duration-150 ease-out"
                style={{ transform: `scaleX(${Math.max(0.02, progress)})` }}
              />
            </div>
            <div className="font-mono-spec text-[8.5px] tracking-[0.18em] uppercase text-[#B8B0A4]/65">
              Zero-Lag 24 fps Preload · Auto-Starts When Ready
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
