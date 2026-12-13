import React, { useEffect, useRef, useState } from 'react';
import { PropertyProfile } from '../data/propertyConfig';

interface VideoScrollCanvasProps {
  profile: PropertyProfile;
  scrollProgressRef: React.MutableRefObject<number>;
  activeProgress: number;
  timeModeId: string;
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

function framePath(framesDir: string, ext: 'webp' | 'jpg', totalFrames: number, index: number) {
  const clamped = Math.max(1, Math.min(totalFrames, index));
  return `${framesDir}/frame_${String(clamped).padStart(4, '0')}.${ext}`;
}

export const VideoScrollCanvas: React.FC<VideoScrollCanvasProps> = ({
  profile,
  scrollProgressRef,
  activeProgress,
  timeModeId,
}) => {
  const totalFrames = profile.totalFrames;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imagesRef = useRef<(HTMLImageElement | null)[]>(new Array(totalFrames).fill(null));
  const [loadedCount, setLoadedCount] = useState(0);
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const currentFrameFloat = useRef(0);
  const [isMobileClient, setIsMobileClient] = useState(() => detectMobileBandwidth());

  useEffect(() => {
    const onResize = () => {
      const mobile = detectMobileBandwidth();
      setIsMobileClient((prev) => (prev !== mobile ? mobile : prev));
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
    setLoadedCount(0);

    // Wave 1: Hero + Chapter Anchor frames first (< 80KB on mobile -> immediate paint & instant nav)
    const anchors = new Set<number>([1, ...(profile.anchorFrames || [])]);
    const wave1 = Array.from(anchors).filter((f) => f >= 1 && f <= totalFrames);

    // Wave 2: Coarse stride-8 scaffold across entire walkthrough
    const seen = new Set<number>(wave1);
    const wave2: number[] = [];
    for (let i = 1; i <= totalFrames; i += 8) {
      if (!seen.has(i)) {
        seen.add(i);
        wave2.push(i);
      }
    }

    const priorityQueue: number[] = [...wave1, ...wave2];
    const remainingPool: number[] = [];
    for (let i = 1; i <= totalFrames; i++) {
      if (!seen.has(i)) remainingPool.push(i);
    }

    const pickNextFrame = (): number | null => {
      if (priorityQueue.length > 0) {
        return priorityQueue.shift() ?? null;
      }
      if (remainingPool.length === 0) return null;

      // Dynamically prioritize frames closest to current user scroll position
      const focusFrame = Math.round(clamp01(scrollProgressRef.current) * (totalFrames - 1)) + 1;
      let bestIdx = 0;
      let bestDist = Math.abs(remainingPool[0] - focusFrame);
      for (let i = 1; i < remainingPool.length; i++) {
        const d = Math.abs(remainingPool[i] - focusFrame);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
          if (d <= 1) break;
        }
      }
      return remainingPool.splice(bestIdx, 1)[0];
    };

    const concurrency = isMobileClient ? 6 : 12;

    const loadNext = () => {
      if (!mounted) return;
      const frameIdx = pickNextFrame();
      if (frameIdx === null) return;

      const img = new Image();
      img.decoding = 'async';
      if (frameIdx === 1 && 'fetchPriority' in img) {
        (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
      }
      img.src = framePath(activeFramesDir, profile.frameExt, totalFrames, frameIdx);
      img.onload = () => {
        if (!mounted) return;
        imagesRef.current[frameIdx - 1] = img;
        setLoadedCount((c) => c + 1);
        loadNext();
      };
      img.onerror = () => {
        if (mounted) loadNext();
      };
    };

    for (let k = 0; k < concurrency; k++) loadNext();

    return () => {
      mounted = false;
    };
  }, [activeFramesDir, profile.frameExt, totalFrames, profile.anchorFrames, isMobileClient, scrollProgressRef]);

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
        const mobileDprCap = window.innerWidth <= 768 ? 1.35 : 2;
        const dpr = Math.min(window.devicePixelRatio || 1, mobileDprCap);
        const w = Math.floor(window.innerWidth * dpr);
        const h = Math.floor(window.innerHeight * dpr);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }

        const targetIdx = clamp01(scrollProgressRef.current) * (totalFrames - 1);
        currentFrameFloat.current += (targetIdx - currentFrameFloat.current) * 0.18;

        const idxA = Math.floor(currentFrameFloat.current);
        const idxB = Math.min(totalFrames - 1, idxA + 1);
        const blend = currentFrameFloat.current - idxA;

        let imgA = imagesRef.current[idxA];
        if (!imgA) {
          for (let offset = 1; offset < totalFrames; offset++) {
            if (idxA - offset >= 0 && imagesRef.current[idxA - offset]) {
              imgA = imagesRef.current[idxA - offset];
              break;
            }
            if (idxA + offset < totalFrames && imagesRef.current[idxA + offset]) {
              imgA = imagesRef.current[idxA + offset];
              break;
            }
          }
        }
        const imgB = imagesRef.current[idxB];

        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx && imgA) {
          const drawCover = (img: HTMLImageElement, alpha: number) => {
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
            ctx.globalAlpha = alpha;
            ctx.drawImage(img, dx, dy, dw, dh);
          };

          ctx.fillStyle = '#0C0B0A';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          drawCover(imgA, 1);
          if (imgB && imgB !== imgA && blend > 0.03) {
            drawCover(imgB, blend);
          }
          ctx.globalAlpha = 1;
        }
      }
      rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafId);
  }, [scrollProgressRef, totalFrames]);

  const px = mouse.x * -7;
  const py = mouse.y * -4;

  // Show minimal warm indicator only during initial ~70KB first-anchor load
  const initialThreshold = Math.min(6, totalFrames);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-[#0C0B0A] select-none pointer-events-none">
      <canvas
        ref={canvasRef}
        className="w-full h-full will-change-transform"
        style={{
          transform: `translate3d(${px}px, ${py}px, 0) scale(1.025)`,
          filter: timeFilter,
        }}
      />

      {/* Quiet-luxury warm obsidian gradient scrim for crisp limestone-bone legibility */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(12,11,10,0.74) 0%, rgba(12,11,10,0.22) 48%, rgba(12,11,10,0.34) 100%)',
        }}
      />
      <div
        className="absolute inset-0 md:hidden"
        style={{
          background:
            'linear-gradient(180deg, rgba(12,11,10,0.52) 0%, rgba(12,11,10,0.10) 42%, rgba(12,11,10,0.76) 100%)',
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
              className="flex flex-col items-center"
              style={{ transform: `translate3d(0, ${(1 - vis) * 12}px, 0)` }}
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
              <div className="w-px h-8 sm:h-10 bg-gradient-to-b from-[#DFC7A7]/80 to-transparent" />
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
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 glass-panel px-4 py-1.5 rounded-full font-mono-spec text-[10px] tracking-[0.2em] uppercase text-[#DFC7A7]">
          LOADING TOUR · {Math.round((loadedCount / initialThreshold) * 100)}%
        </div>
      )}
    </div>
  );
};
