import React, { useEffect, useRef, useState } from 'react';
import { PropertyProfile } from '../data/propertyConfig';

interface VideoScrollCanvasProps {
  profile: PropertyProfile;
  scrollProgressRef: React.MutableRefObject<number>;
  activeProgress: number;
  timeModeId: string;
  onInitialBufferReady?: () => void;
  bufferedProgressRef?: React.MutableRefObject<number>;
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(e0: number, e1: number, x: number) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Smooth bell visibility: fades in [in0..in1], fades out [out0..out1] */
function windowVis(x: number, in0: number, in1: number, out0: number, out1: number) {
  return smoothstep(in0, in1, x) * (1 - smoothstep(out0, out1, x));
}

function detectMobileBandwidth(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  if (
    nav.connection?.saveData ||
    nav.connection?.effectiveType === '2g' ||
    nav.connection?.effectiveType === 'slow-2g'
  ) {
    return true;
  }
  return window.innerWidth <= 768;
}

function framePath(
  framesDir: string,
  ext: 'webp' | 'jpg',
  totalFrames: number,
  index: number,
  cacheVersion?: string
) {
  const clamped = Math.max(1, Math.min(totalFrames, index));
  const base = `${framesDir}/frame_${String(clamped).padStart(4, '0')}.${ext}`;
  return cacheVersion ? `${base}?v=${cacheVersion}` : base;
}

export const VideoScrollCanvas: React.FC<VideoScrollCanvasProps> = ({
  profile,
  scrollProgressRef,
  activeProgress,
  timeModeId,
  onInitialBufferReady,
  bufferedProgressRef,
}) => {
  const totalFrames = profile.totalFrames;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ambientCanvasRef = useRef<HTMLCanvasElement>(null);
  const imagesRef = useRef<(HTMLImageElement | null)[]>(new Array(totalFrames).fill(null));
  const [loadedCount, setLoadedCount] = useState(0);
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < window.innerHeight : false
  );
  const currentFrameFloat = useRef(0);
  const lastRenderedIdxRef = useRef(0);
  const prevTargetIdxRef = useRef(0);
  const scrubDirRef = useRef<1 | -1>(1);
  const lastRenderedKey = useRef('');
  const bufferReadySent = useRef(false);
  const [isMobileClient, setIsMobileClient] = useState(() => detectMobileBandwidth());

  useEffect(() => {
    const onResize = () => {
      const mobile = detectMobileBandwidth();
      setIsMobileClient((prev) => (prev !== mobile ? mobile : prev));
      setIsPortrait(window.innerWidth < window.innerHeight);
      lastRenderedKey.current = '';
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const activeFramesDir =
    isMobileClient && profile.mobileFramesDir ? profile.mobileFramesDir : profile.framesDir;

  const timeFilter =
    profile.timeModes.find((m) => m.id === timeModeId)?.filter ??
    profile.timeModes[1]?.filter ??
    profile.timeModes[0]?.filter ??
    'none';

  useEffect(() => {
    let mounted = true;
    imagesRef.current = new Array(totalFrames).fill(null);
    lastRenderedKey.current = '';
    lastRenderedIdxRef.current = 0;
    prevTargetIdxRef.current = 0;
    scrubDirRef.current = 1;
    bufferReadySent.current = false;
    if (bufferedProgressRef) {
      bufferedProgressRef.current = isMobileClient ? 0 : 1;
    }
    setLoadedCount(0);

    const seen = new Set<number>();
    const wave1: number[] = [];
    const wave2: number[] = [];

    if (isMobileClient) {
      // Mobile Auto-Tour: NEVER load far-future anchors ahead of intermediate frames.
      // Wave 1: Consecutive first ~1s (1..24) for instant butter-smooth launch
      const introStart = Math.min(totalFrames, 24);
      for (let i = 1; i <= introStart; i++) {
        seen.add(i);
        wave1.push(i);
      }
      // Wave 2: Clean 12fps backbone strictly forward across the entire tour (~300 frames -> ~4.4MB)
      for (let i = introStart + 2; i <= totalFrames; i += 2) {
        if (!seen.has(i)) {
          seen.add(i);
          wave2.push(i);
        }
      }
      if (!seen.has(totalFrames)) {
        seen.add(totalFrames);
        wave2.push(totalFrames);
      }
    } else {
      // Desktop: Keyframe anchors + dense stride-2 backbone for instant manual nav jumps
      const anchors = new Set<number>([1, ...(profile.anchorFrames || [])]);
      for (const f of anchors) {
        if (f >= 1 && f <= totalFrames && !seen.has(f)) {
          seen.add(f);
          wave1.push(f);
        }
      }
      const introLimit = Math.min(totalFrames, 120);
      for (let i = 2; i <= introLimit; i++) {
        if (!seen.has(i)) {
          seen.add(i);
          wave2.push(i);
        }
      }
      for (let i = introLimit + 1; i <= totalFrames; i += 2) {
        if (!seen.has(i)) {
          seen.add(i);
          wave2.push(i);
        }
      }
    }

    const priorityQueue: number[] = [...wave1, ...wave2];
    const remainingPool: number[] = [];
    for (let i = 1; i <= totalFrames; i++) {
      if (!seen.has(i)) remainingPool.push(i);
    }

    const consecutiveStartCount = Math.min(isMobileClient ? 20 : 28, totalFrames);

    const updateBufferedFrontier = () => {
      if (!bufferedProgressRef) return;
      if (priorityQueue.length === 0 && remainingPool.length === 0) {
        bufferedProgressRef.current = 1;
        return;
      }
      const startIdx = Math.max(
        0,
        Math.min(totalFrames - 1, Math.floor(clamp01(scrollProgressRef.current) * (totalFrames - 1)))
      );
      // Advance frontier continuously across 6-frame windows (handles 12fps stride-2 + single transient error safely)
      let frontier = startIdx;
      while (frontier < totalFrames - 1) {
        const winEnd = Math.min(totalFrames - 1, frontier + 6);
        let hasFrameInWin = false;
        for (let k = frontier + 1; k <= winEnd; k++) {
          if (imagesRef.current[k]) {
            hasFrameInWin = true;
            frontier = k;
            break;
          }
        }
        if (!hasFrameInWin) break;
      }
      bufferedProgressRef.current = Math.max(
        bufferedProgressRef.current,
        frontier / Math.max(1, totalFrames - 1)
      );
    };

    const checkIntroBuffer = () => {
      updateBufferedFrontier();
      if (bufferReadySent.current || !onInitialBufferReady) return;
      for (let i = 0; i < consecutiveStartCount; i++) {
        if (!imagesRef.current[i]) return;
      }
      bufferReadySent.current = true;
      onInitialBufferReady();
    };

    const pickNextFrame = (): number | null => {
      const curFrame = Math.round(clamp01(scrollProgressRef.current) * (totalFrames - 1)) + 1;

      if (priorityQueue.length > 0) {
        if (isMobileClient) {
          // On mobile: first finish consecutive start frames (1..24), then always pull earliest missing frame
          // at or ahead of curFrame within [curFrame .. curFrame + 96] so playback NEVER outruns network
          const first = priorityQueue[0];
          if (first <= 24) {
            return priorityQueue.shift() ?? null;
          }
          const windowStart = Math.max(1, curFrame - 2);
          const windowEnd = Math.min(totalFrames, curFrame + 96);
          let bestIdx = -1;
          let bestFrame = 999999;
          for (let i = 0; i < priorityQueue.length; i++) {
            const f = priorityQueue[i];
            if (f >= windowStart && f <= windowEnd && f < bestFrame) {
              bestFrame = f;
              bestIdx = i;
            }
          }
          if (bestIdx >= 0) {
            return priorityQueue.splice(bestIdx, 1)[0];
          }
          return priorityQueue.shift() ?? null;
        }

        // Desktop: jump-to-playhead priority across the whole queue
        const aheadTarget = Math.min(totalFrames, curFrame + 8);
        let qBestIdx = -1;
        let qBestDist = 999999;
        for (let i = 0; i < priorityQueue.length; i++) {
          const d = Math.abs(priorityQueue[i] - aheadTarget);
          if (d < qBestDist) {
            qBestDist = d;
            qBestIdx = i;
          }
        }
        if (qBestIdx >= 0 && qBestDist <= 32) {
          return priorityQueue.splice(qBestIdx, 1)[0];
        }
        return priorityQueue.shift() ?? null;
      }

      if (remainingPool.length === 0) return null;

      // Upgrade 12fps -> full 24fps starting immediately ahead of playhead
      const aheadFrame = Math.min(totalFrames, curFrame + 4);
      let bestIdx = 0;
      let bestDist = Math.abs(remainingPool[0] - aheadFrame);
      for (let i = 1; i < remainingPool.length; i++) {
        const f = remainingPool[i];
        const rawDist = f - curFrame;
        const score = rawDist >= 0 ? rawDist : 10000 + Math.abs(rawDist);
        const curBestF = remainingPool[bestIdx];
        const curRawDist = curBestF - curFrame;
        const bestScore = curRawDist >= 0 ? curRawDist : 10000 + Math.abs(curRawDist);
        if (score < bestScore) {
          bestDist = Math.abs(f - aheadFrame);
          bestIdx = i;
          if (bestDist <= 1 && rawDist >= 0) break;
        }
      }
      return remainingPool.splice(bestIdx, 1)[0];
    };

    const concurrency = isMobileClient ? 8 : 12;

    const loadNext = () => {
      if (!mounted) return;
      const frameIdx = pickNextFrame();
      if (frameIdx === null) return;

      const img = new Image();
      img.decoding = 'async';
      if (frameIdx <= 6 && 'fetchPriority' in img) {
        (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
      }
      img.src = framePath(
        activeFramesDir,
        profile.frameExt,
        totalFrames,
        frameIdx,
        profile.cacheVersion
      );
      img.onload = () => {
        if (!mounted) return;
        imagesRef.current[frameIdx - 1] = img;
        lastRenderedKey.current = '';
        setLoadedCount((c) => c + 1);
        checkIntroBuffer();
        loadNext();
      };
      img.onerror = () => {
        if (mounted) {
          updateBufferedFrontier();
          loadNext();
        }
      };
    };

    for (let k = 0; k < concurrency; k++) loadNext();

    return () => {
      mounted = false;
    };
  }, [
    activeFramesDir,
    profile.frameExt,
    profile.cacheVersion,
    totalFrames,
    profile.anchorFrames,
    isMobileClient,
    scrollProgressRef,
    onInitialBufferReady,
    bufferedProgressRef,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia('(pointer: fine)').matches) {
      return;
    }
    const onMove = (e: MouseEvent) => {
      setMouse({
        x: (e.clientX / window.innerWidth - 0.5) * 2,
        y: (e.clientY / window.innerHeight - 0.5) * 2,
      });
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  useEffect(() => {
    let rafId = 0;

    const renderLoop = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const portraitMode = window.innerWidth < window.innerHeight;
        const mobileDprCap = portraitMode ? 1.75 : window.innerWidth <= 768 ? 1.5 : 2;
        const dpr = Math.min(window.devicePixelRatio || 1, mobileDprCap);
        const w = Math.floor(window.innerWidth * dpr);
        const h = Math.floor(window.innerHeight * dpr);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          lastRenderedKey.current = '';
        }

        const targetIdx = clamp01(scrollProgressRef.current) * (totalFrames - 1);
        const deltaTarget = targetIdx - prevTargetIdxRef.current;
        if (Math.abs(deltaTarget) > 45) {
          // Instant reset/jump (e.g. REPLAY or nav shortcut): realign frame & monotonic state immediately
          currentFrameFloat.current = targetIdx;
          lastRenderedIdxRef.current = Math.round(targetIdx);
          scrubDirRef.current = 1;
        } else {
          if (deltaTarget > 0.12) scrubDirRef.current = 1;
          else if (deltaTarget < -0.12) scrubDirRef.current = -1;

          const followRate = portraitMode ? 0.96 : 0.36;
          currentFrameFloat.current += (targetIdx - currentFrameFloat.current) * followRate;
          if (Math.abs(targetIdx - currentFrameFloat.current) < 0.04) {
            currentFrameFloat.current = targetIdx;
          }
        }
        prevTargetIdxRef.current = targetIdx;

        const exactIdx = Math.round(currentFrameFloat.current);
        let chosenIdx = exactIdx;
        let img = imagesRef.current[exactIdx];

        if (isMobileClient && scrubDirRef.current === 1 && imagesRef.current[lastRenderedIdxRef.current]) {
          // Strict monotonic forward clamp on mobile: never jump backward while progressing forward
          if (!img || chosenIdx < lastRenderedIdxRef.current) {
            img = null;
            for (let k = exactIdx; k >= lastRenderedIdxRef.current; k--) {
              if (imagesRef.current[k]) {
                chosenIdx = k;
                img = imagesRef.current[k];
                break;
              }
            }
            if (!img) {
              chosenIdx = lastRenderedIdxRef.current;
              img = imagesRef.current[chosenIdx];
            }
          }
        } else if (isMobileClient && scrubDirRef.current === -1 && imagesRef.current[lastRenderedIdxRef.current]) {
          // Strict monotonic reverse clamp on mobile: never jump forward past lastRenderedIdx while reversing
          if (!img || chosenIdx > lastRenderedIdxRef.current) {
            img = null;
            for (let k = exactIdx; k <= lastRenderedIdxRef.current; k++) {
              if (imagesRef.current[k]) {
                chosenIdx = k;
                img = imagesRef.current[k];
                break;
              }
            }
            if (!img) {
              chosenIdx = lastRenderedIdxRef.current;
              img = imagesRef.current[chosenIdx];
            }
          }
        } else if (!img) {
          for (let offset = 1; offset < totalFrames; offset++) {
            if (exactIdx - offset >= 0 && imagesRef.current[exactIdx - offset]) {
              chosenIdx = exactIdx - offset;
              img = imagesRef.current[chosenIdx];
              break;
            }
            if (exactIdx + offset < totalFrames && imagesRef.current[exactIdx + offset]) {
              chosenIdx = exactIdx + offset;
              img = imagesRef.current[chosenIdx];
              break;
            }
          }
        }

        if (img) {
          lastRenderedIdxRef.current = chosenIdx;
        }

        const p = clamp01(currentFrameFloat.current / Math.max(1, totalFrames - 1));
        const renderKey = `${chosenIdx}:${Math.round(p * 600)}:${portraitMode ? 1 : 0}:${w}x${h}`;

        if (img && renderKey !== lastRenderedKey.current) {
          lastRenderedKey.current = renderKey;

          const ambient = ambientCanvasRef.current;
          if (portraitMode && ambient) {
            const actx = ambient.getContext('2d', { alpha: false });
            if (actx) {
              actx.drawImage(img, 0, 0, ambient.width, ambient.height);
            }
          }

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            if (portraitMode) {
              const imgAspect = img.naturalWidth / img.naturalHeight;
              const hW = 1 - smoothstep(0.015, 0.14, p);
              const fW = smoothstep(profile.finaleRange[0], profile.finaleRange[1], p);

              const targetHFrac = 0.66 - fW * 0.10;
              const dh = canvas.height * targetHFrac;
              const dw = dh * imgAspect;

              let panX = 0.5;
              if (profile.id === 'sitara') {
                const stops = [
                  { p: 0.0, x: 0.72 },
                  { p: 0.2, x: 0.50 },
                  { p: 0.4, x: 0.39 },
                  { p: 0.6, x: 0.53 },
                  { p: 0.71, x: 0.64 },
                  { p: 0.80, x: 0.48 },
                  { p: 0.91, x: 0.36 },
                  { p: 1.0, x: 0.72 },
                ];
                for (let i = 0; i < stops.length - 1; i++) {
                  if (p >= stops[i].p && p <= stops[i + 1].p) {
                    const t = smoothstep(stops[i].p, stops[i + 1].p, p);
                    panX = stops[i].x + (stops[i + 1].x - stops[i].x) * t;
                    break;
                  }
                }
              }

              const rawDx = canvas.width * 0.5 - dw * panX;
              const dx = Math.round(Math.max(canvas.width - dw, Math.min(0, rawDx)));
              const topFrac = 0.16 - hW * 0.06 - fW * 0.09;
              const dy = Math.round(canvas.height * topFrac);

              ctx.drawImage(img, dx, dy, dw, dh);

              const feather = Math.round(dh * 0.16);
              const topGrad = ctx.createLinearGradient(0, dy, 0, dy + feather);
              topGrad.addColorStop(0, 'rgba(12, 11, 10, 0.92)');
              topGrad.addColorStop(1, 'rgba(12, 11, 10, 0)');
              ctx.fillStyle = topGrad;
              ctx.fillRect(0, dy, canvas.width, feather);

              const botGrad = ctx.createLinearGradient(0, dy + dh - feather, 0, dy + dh);
              botGrad.addColorStop(0, 'rgba(12, 11, 10, 0)');
              botGrad.addColorStop(1, 'rgba(12, 11, 10, 0.94)');
              ctx.fillStyle = botGrad;
              ctx.fillRect(0, dy + dh - feather, canvas.width, feather);
            } else {
              const imgAspect = img.naturalWidth / img.naturalHeight;
              const canvasAspect = canvas.width / canvas.height;
              let dw = canvas.width;
              let dh = canvas.height;
              let dx = 0;
              let dy = 0;
              if (canvasAspect > imgAspect) {
                dw = canvas.width;
                dh = dw / imgAspect;
                dy = (canvas.height - dh) / 2;
              } else {
                dh = canvas.height;
                dw = dh * imgAspect;
                dx = (canvas.width - dw) / 2;
              }
              ctx.drawImage(img, dx, dy, dw, dh);
            }
          }
        }
      }
      rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafId);
  }, [scrollProgressRef, totalFrames, profile.finaleRange, profile.id, isMobileClient]);

  const px = isPortrait ? 0 : mouse.x * -7;
  const py = isPortrait ? 0 : mouse.y * -4;

  const initialThreshold = Math.min(20, totalFrames);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-[#0C0B0A] select-none pointer-events-none">
      <canvas
        ref={ambientCanvasRef}
        width={64}
        height={36}
        className={`absolute inset-0 w-full h-full object-cover scale-110 opacity-40 ${
          isPortrait ? 'block' : 'hidden'
        }`}
        style={{ filter: `blur(22px) ${timeFilter}` }}
      />

      <canvas
        ref={canvasRef}
        className="relative w-full h-full will-change-transform"
        style={{
          transform: isPortrait ? 'none' : `translate3d(${px}px, ${py}px, 0) scale(1.025)`,
          filter: timeFilter,
        }}
      />

      <div
        className="hidden md:block absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(12,11,10,0.72) 0%, rgba(12,11,10,0.18) 48%, rgba(12,11,10,0.32) 100%)',
        }}
      />
      <div
        className="md:hidden absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(12,11,10,0.68) 0%, rgba(12,11,10,0.06) 22%, rgba(12,11,10,0.06) 56%, rgba(12,11,10,0.82) 100%)',
        }}
      />

      {/* Dynamic scroll-synced architectural hotspots */}
      {profile.hotspots.map((hs) => {
        const vis = windowVis(
          activeProgress,
          hs.inRange[0],
          hs.inRange[1],
          hs.outRange[0],
          hs.outRange[1]
        );
        return (
          <div
            key={hs.id}
            className={`absolute ${hs.positionClass} will-change-transform`}
            style={{ opacity: vis }}
          >
            <div
              className="flex flex-col-reverse sm:flex-col items-center"
              style={{ transform: `translate3d(0, ${(1 - vis) * 10}px, 0)` }}
            >
              <div
                className={`glass-panel px-3.5 sm:px-4 py-1.5 rounded-sm text-center ${
                  hs.goldBorder ? 'border-[#DFC7A7]/45' : 'border-[#DFC7A7]/25'
                }`}
              >
                <div
                  className={`font-mono-spec text-[9px] sm:text-[10px] tracking-[0.2em] uppercase whitespace-nowrap ${
                    hs.goldBorder ? 'text-[#DFC7A7] font-medium' : 'text-[#F5EFE6] font-medium'
                  }`}
                >
                  {hs.title}
                </div>
                {hs.subtitle && (
                  <div className="text-[9px] text-[#BFB6AA] tracking-[0.14em] uppercase mt-0.5 whitespace-nowrap">
                    {hs.subtitle}
                  </div>
                )}
              </div>
              <div className="w-px h-6 sm:h-10 bg-gradient-to-t sm:bg-gradient-to-b from-[#DFC7A7]/80 to-transparent" />
              <div className="relative flex items-center justify-center">
                {hs.pulsePin && (
                  <span className="absolute w-5 h-5 rounded-full bg-[#C8A87A]/35 animate-ping" />
                )}
                <div
                  className={`rounded-full bg-[#F3E9D8] shadow-[0_0_12px_#C8A87A] ${
                    hs.pulsePin ? 'w-2.5 h-2.5 ring-2 ring-[#DFC7A7]/65' : 'w-2 h-2'
                  }`}
                />
              </div>
            </div>
          </div>
        );
      })}

      {loadedCount < initialThreshold && (
        <div className="fixed bottom-14 left-1/2 -translate-x-1/2 glass-panel px-4 py-1.5 rounded-full font-mono-spec text-[10px] tracking-[0.2em] uppercase text-[#DFC7A7]">
          PREPARING 24FPS TOUR · {Math.round((loadedCount / initialThreshold) * 100)}%
        </div>
      )}
    </div>
  );
};
