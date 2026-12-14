import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PropertyProfile } from '../data/propertyConfig';
import { downloadPackedFrames } from '../utils/framePackLoader';
import { LoadPhase } from './PreloaderCurtain';

type FrameSource = CanvasImageSource;

interface VideoScrollCanvasProps {
  profile: PropertyProfile;
  scrollProgressRef: React.MutableRefObject<number>;
  activeProgress: number;
  timeModeId: string;
  loadAttempt?: number;
  onLoadProgress?: (progress: number, phase: LoadPhase) => void;
  onLoadError?: (message: string) => void;
  onTourReady?: () => void;
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(e0: number, e1: number, x: number) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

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
  return cacheVersion ? `${base}?v=${encodeURIComponent(cacheVersion)}` : base;
}

function getSourceDimensions(src: FrameSource): { width: number; height: number } {
  if (src instanceof HTMLImageElement) {
    return { width: src.naturalWidth, height: src.naturalHeight };
  }
  if (src instanceof ImageBitmap) {
    return { width: src.width, height: src.height };
  }
  return { width: 1280, height: 720 };
}

function releaseFrameSource(src: FrameSource | undefined) {
  if (src && typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) {
    src.close();
  }
}

async function decodeBlobToSource(blob: Blob): Promise<FrameSource> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(blob);
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = objectUrl;
    if (typeof img.decode === 'function') {
      await img.decode();
    } else {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image load failed'));
      });
    }
    return img;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const VideoScrollCanvas: React.FC<VideoScrollCanvasProps> = ({
  profile,
  scrollProgressRef,
  activeProgress,
  timeModeId,
  loadAttempt = 0,
  onLoadProgress,
  onLoadError,
  onTourReady,
}) => {
  const totalFrames = profile.totalFrames;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ambientCanvasRef = useRef<HTMLCanvasElement>(null);

  const blobsRef = useRef<(Blob | null)[]>(new Array(totalFrames).fill(null));
  const decodedCacheRef = useRef<Map<number, FrameSource>>(new Map());
  const inFlightDecodesRef = useRef<Set<number>>(new Set());
  const activeDecodeCountRef = useRef(0);
  const lastDrawnIdxRef = useRef(0);
  const currentFrameFloat = useRef(0);
  const lastRenderedIdxRef = useRef(0);
  const prevTargetIdxRef = useRef(0);
  const scrubDirRef = useRef<1 | -1>(1);
  const lastRenderedKey = useRef('');
  const scheduleWindowRef = useRef<(centerIdx: number, dir: 1 | -1) => void>(() => {});

  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < window.innerHeight : false
  );
  const [isMobileClient, setIsMobileClient] = useState(() => detectMobileBandwidth());

  const pinnedAnchorIndices = useMemo(() => {
    const set = new Set<number>([0]);
    for (const f of profile.anchorFrames || []) {
      if (f >= 1 && f <= totalFrames) set.add(f - 1);
    }
    return set;
  }, [profile.anchorFrames, totalFrames]);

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

  const activePackDir =
    isMobileClient && profile.mobilePackDir ? profile.mobilePackDir : profile.packDir;
  const activeFramesDir =
    isMobileClient && profile.mobileFramesDir ? profile.mobileFramesDir : profile.framesDir;

  const timeFilter =
    profile.timeModes.find((m) => m.id === timeModeId)?.filter ??
    profile.timeModes[1]?.filter ??
    profile.timeModes[0]?.filter ??
    'none';

  useEffect(() => {
    let mounted = true;
    const abortCtrl = new AbortController();

    const clearCaches = () => {
      for (const src of decodedCacheRef.current.values()) {
        releaseFrameSource(src);
      }
      decodedCacheRef.current.clear();
      inFlightDecodesRef.current.clear();
      activeDecodeCountRef.current = 0;
      blobsRef.current = new Array(totalFrames).fill(null);
      lastRenderedKey.current = '';
      lastRenderedIdxRef.current = 0;
      lastDrawnIdxRef.current = 0;
      prevTargetIdxRef.current = 0;
      scrubDirRef.current = 1;
    };

    clearCaches();
    onLoadProgress?.(0, 'downloading');

    const evictIfOverBudget = (centerIdx: number, dir: 1 | -1) => {
      const maxBitmaps = isMobileClient ? 62 : 76;
      if (decodedCacheRef.current.size < maxBitmaps) return;

      const winMin = centerIdx - (dir === -1 ? 42 : 14);
      const winMax = centerIdx + (dir === 1 ? 44 : 14);

      let evictIdx = -1;
      let maxDist = -1;
      for (const idx of decodedCacheRef.current.keys()) {
        if (idx === lastDrawnIdxRef.current || pinnedAnchorIndices.has(idx)) continue;
        if (idx >= winMin && idx <= winMax) continue;
        const dist = Math.abs(idx - centerIdx);
        if (dist > maxDist) {
          maxDist = dist;
          evictIdx = idx;
        }
      }

      if (evictIdx >= 0) {
        const old = decodedCacheRef.current.get(evictIdx);
        decodedCacheRef.current.delete(evictIdx);
        releaseFrameSource(old);
      }
    };

    const scheduleDecodeWindow = (centerIdx: number, dir: 1 | -1) => {
      if (!mounted || blobsRef.current.length === 0) return;

      const ahead = dir === 1 ? (isMobileClient ? 38 : 44) : 10;
      const behind = dir === -1 ? (isMobileClient ? 36 : 42) : 8;
      const desired: number[] = [];

      // Prioritize direction of motion first from center outward
      if (dir === 1) {
        for (let d = 0; d <= ahead; d++) {
          const i = centerIdx + d;
          if (i < totalFrames) desired.push(i);
        }
        for (let d = 1; d <= behind; d++) {
          const i = centerIdx - d;
          if (i >= 0) desired.push(i);
        }
      } else {
        for (let d = 0; d <= behind; d++) {
          const i = centerIdx - d;
          if (i >= 0) desired.push(i);
        }
        for (let d = 1; d <= ahead; d++) {
          const i = centerIdx + d;
          if (i < totalFrames) desired.push(i);
        }
      }

      const maxDecodeConcurrency = 6;
      for (const idx of desired) {
        if (activeDecodeCountRef.current >= maxDecodeConcurrency) break;
        if (decodedCacheRef.current.has(idx) || inFlightDecodesRef.current.has(idx)) continue;
        const blob = blobsRef.current[idx];
        if (!blob) continue;

        inFlightDecodesRef.current.add(idx);
        activeDecodeCountRef.current += 1;

        decodeBlobToSource(blob)
          .then((src) => {
            if (!mounted) {
              releaseFrameSource(src);
              return;
            }
            evictIfOverBudget(
              Math.round(clamp01(scrollProgressRef.current) * (totalFrames - 1)),
              scrubDirRef.current
            );
            decodedCacheRef.current.set(idx, src);
            lastRenderedKey.current = '';
          })
          .catch(() => {
            // Skip failed frame gracefully; fallback finds nearest neighbor
          })
          .finally(() => {
            inFlightDecodesRef.current.delete(idx);
            activeDecodeCountRef.current = Math.max(0, activeDecodeCountRef.current - 1);
            if (mounted) {
              const curCenter = Math.round(clamp01(scrollProgressRef.current) * (totalFrames - 1));
              scheduleDecodeWindow(curCenter, scrubDirRef.current);
            }
          });
      }
    };

    scheduleWindowRef.current = scheduleDecodeWindow;

    const loadPackFlow = async (packDir: string) => {
      try {
        const blobs = await downloadPackedFrames({
          packDir,
          cacheVersion: profile.cacheVersion,
          expectedFrames: totalFrames,
          signal: abortCtrl.signal,
          onProgress: (frac) => {
            if (mounted) onLoadProgress?.(frac * 0.88, 'downloading');
          },
        });
        if (!mounted) return;
        blobsRef.current = blobs;

        onLoadProgress?.(0.88, 'decoding');

        // Pre-decode opening 45 frames (~2s) + all pinned chapter anchors before lifting the curtain
        const warmSet = new Set<number>();
        const warmLimit = Math.min(totalFrames, 45);
        for (let i = 0; i < warmLimit; i++) warmSet.add(i);
        for (const a of pinnedAnchorIndices) warmSet.add(a);

        const warmList = Array.from(warmSet);
        let decodedWarm = 0;
        const workerCount = 6;
        let cursor = 0;

        const runWarmWorker = async () => {
          while (mounted) {
            const pos = cursor++;
            if (pos >= warmList.length) break;
            const idx = warmList[pos];
            const blob = blobs[idx];
            if (!blob) {
              decodedWarm += 1;
              continue;
            }
            try {
              const src = await decodeBlobToSource(blob);
              if (!mounted) {
                releaseFrameSource(src);
                return;
              }
              decodedCacheRef.current.set(idx, src);
            } catch {
              // Non-fatal decode error
            }
            decodedWarm += 1;
            if (mounted) {
              const decFrac = decodedWarm / Math.max(1, warmList.length);
              onLoadProgress?.(0.88 + decFrac * 0.12, 'decoding');
            }
          }
        };

        await Promise.all(Array.from({ length: workerCount }, runWarmWorker));
        if (!mounted) return;

        lastRenderedKey.current = '';
        onLoadProgress?.(1, 'ready');
        onTourReady?.();
      } catch (err) {
        if (!mounted || (err instanceof DOMException && err.name === 'AbortError')) return;
        onLoadError?.('Unable to buffer walkthrough frames. Please check your connection and retry.');
      }
    };

    const loadIndividualFlow = () => {
      scheduleWindowRef.current = () => {};
      let completed = 0;
      const queue = Array.from({ length: totalFrames }, (_, idx) => idx);
      const concurrency = isMobileClient ? 8 : 12;

      const pump = () => {
        if (!mounted) return;
        const idx = queue.shift();
        if (idx === undefined) return;

        const img = new Image();
        img.decoding = 'async';
        img.src = framePath(
          activeFramesDir,
          profile.frameExt,
          totalFrames,
          idx + 1,
          profile.cacheVersion
        );
        const finalize = () => {
          if (!mounted) return;
          completed += 1;
          onLoadProgress?.(completed / totalFrames, completed >= totalFrames ? 'ready' : 'downloading');
          if (completed >= totalFrames) {
            onTourReady?.();
          } else {
            pump();
          }
        };

        img.onload = () => {
          if (!mounted) return;
          decodedCacheRef.current.set(idx, img);
          lastRenderedKey.current = '';
          if (typeof img.decode === 'function') {
            img.decode().catch(() => {}).finally(finalize);
          } else {
            finalize();
          }
        };
        img.onerror = finalize;
      };

      for (let i = 0; i < concurrency; i++) pump();
    };

    if (activePackDir) {
      void loadPackFlow(activePackDir);
    } else {
      loadIndividualFlow();
    }

    return () => {
      mounted = false;
      abortCtrl.abort();
      scheduleWindowRef.current = () => {};
      clearCaches();
    };
  }, [
    activePackDir,
    activeFramesDir,
    profile.frameExt,
    profile.cacheVersion,
    totalFrames,
    isMobileClient,
    loadAttempt,
    pinnedAnchorIndices,
    scrollProgressRef,
    onLoadProgress,
    onLoadError,
    onTourReady,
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
        scheduleWindowRef.current(exactIdx, scrubDirRef.current);

        let chosenIdx = exactIdx;
        let src = decodedCacheRef.current.get(exactIdx);

        if (isMobileClient && scrubDirRef.current === 1 && decodedCacheRef.current.has(lastRenderedIdxRef.current)) {
          if (!src || chosenIdx < lastRenderedIdxRef.current) {
            src = undefined;
            for (let k = exactIdx; k >= lastRenderedIdxRef.current; k--) {
              const cand = decodedCacheRef.current.get(k);
              if (cand) {
                chosenIdx = k;
                src = cand;
                break;
              }
            }
            if (!src) {
              chosenIdx = lastRenderedIdxRef.current;
              src = decodedCacheRef.current.get(chosenIdx);
            }
          }
        } else if (isMobileClient && scrubDirRef.current === -1 && decodedCacheRef.current.has(lastRenderedIdxRef.current)) {
          if (!src || chosenIdx > lastRenderedIdxRef.current) {
            src = undefined;
            for (let k = exactIdx; k <= lastRenderedIdxRef.current; k++) {
              const cand = decodedCacheRef.current.get(k);
              if (cand) {
                chosenIdx = k;
                src = cand;
                break;
              }
            }
            if (!src) {
              chosenIdx = lastRenderedIdxRef.current;
              src = decodedCacheRef.current.get(chosenIdx);
            }
          }
        } else if (!src) {
          for (let offset = 1; offset < totalFrames; offset++) {
            const back = exactIdx - offset;
            if (back >= 0) {
              const cand = decodedCacheRef.current.get(back);
              if (cand) {
                chosenIdx = back;
                src = cand;
                break;
              }
            }
            const fwd = exactIdx + offset;
            if (fwd < totalFrames) {
              const cand = decodedCacheRef.current.get(fwd);
              if (cand) {
                chosenIdx = fwd;
                src = cand;
                break;
              }
            }
          }
        }

        if (src) {
          lastRenderedIdxRef.current = chosenIdx;
          lastDrawnIdxRef.current = chosenIdx;
        }

        const p = clamp01(currentFrameFloat.current / Math.max(1, totalFrames - 1));
        const renderKey = `${chosenIdx}:${Math.round(p * 600)}:${portraitMode ? 1 : 0}:${w}x${h}`;

        if (src && renderKey !== lastRenderedKey.current) {
          lastRenderedKey.current = renderKey;

          const ambient = ambientCanvasRef.current;
          if (portraitMode && ambient) {
            const actx = ambient.getContext('2d', { alpha: false });
            if (actx) {
              actx.drawImage(src, 0, 0, ambient.width, ambient.height);
            }
          }

          const ctx = canvas.getContext('2d');
          if (ctx) {
            const { width: srcW, height: srcH } = getSourceDimensions(src);
            const imgAspect = srcW / Math.max(1, srcH);

            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            if (portraitMode) {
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

              ctx.drawImage(src, dx, dy, dw, dh);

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
              ctx.drawImage(src, dx, dy, dw, dh);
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
    </div>
  );
};
