import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { VideoScrollCanvas } from './components/VideoScrollCanvas';
import { LuxuryHUD, MobileTourState } from './components/LuxuryHUD';
import { getActivePropertyProfile } from './data/propertyConfig';

gsap.registerPlugin(ScrollTrigger);

const AUTO_TOUR_DURATION_SEC = 20.5;
const AUTO_START_HOLD_MS = 650;
const REVERSE_MAX_SPEED_PER_SEC = 0.068; // Smooth reverse flythrough capped safely inside 24fps density
const FORWARD_MAX_SPEED_PER_SEC = 0.105;

export function App() {
  const profile = useMemo(() => getActivePropertyProfile(), []);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollProgressRef = useRef(0);
  const [activeProgress, setActiveProgress] = useState(0);
  const [timeModeId, setTimeModeId] = useState('18:30');
  const lenisRef = useRef<Lenis | null>(null);

  const [isMobileView, setIsMobileView] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [mobileTourState, setMobileTourState] = useState<MobileTourState>('playing');
  const mobileTourStateRef = useRef<MobileTourState>('playing');

  const renderedProgressRef = useRef(0);
  const targetProgressRef = useRef(0);
  const bufferedProgressRef = useRef(1);
  const introBufferReadyRef = useRef(false);
  const readyAtTsRef = useRef(0);
  const ignoreScrollUntilRef = useRef(0);
  const lastProgrammaticYRef = useRef(0);
  const mountedAtZeroResetRef = useRef(false);

  useEffect(() => {
    document.title = `${profile.brand.name} ${profile.brand.subtitle} — ${profile.brand.district}`;
  }, [profile]);

  useEffect(() => {
    const onResize = () => {
      setIsMobileView(window.innerWidth < 768);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    mobileTourStateRef.current = mobileTourState;
  }, [mobileTourState]);

  const handleInitialBufferReady = useCallback(() => {
    if (!introBufferReadyRef.current) {
      introBufferReadyRef.current = true;
      readyAtTsRef.current = performance.now();
    }
  }, []);

  useEffect(() => {
    if (!isMobileView) {
      const lenis = new Lenis({
        duration: 1.05,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
      });
      lenisRef.current = lenis;

      lenis.on('scroll', ScrollTrigger.update);

      const tickerFn = (time: number) => {
        lenis.raf(time * 1000);
      };
      gsap.ticker.add(tickerFn);
      gsap.ticker.lagSmoothing(0);

      const st = ScrollTrigger.create({
        trigger: scrollContainerRef.current,
        start: 'top top',
        end: 'bottom bottom',
        scrub: true,
        onUpdate: (self) => {
          scrollProgressRef.current = self.progress;
          setActiveProgress(self.progress);
        },
      });

      return () => {
        st.kill();
        gsap.ticker.remove(tickerFn);
        lenis.destroy();
        lenisRef.current = null;
      };
    }

    // Prevent browser scroll restoration from landing mid-page and fighting mobile autoplay
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }
    if (!mountedAtZeroResetRef.current) {
      mountedAtZeroResetRef.current = true;
      if (window.scrollY > 0) {
        ignoreScrollUntilRef.current = performance.now() + 360;
        lastProgrammaticYRef.current = 0;
        window.scrollTo(0, 0);
      }
    }

    // Mobile smooth 60fps autoplay + continuous reverse-glide engine (zero scrollTo thrash mid-playback!)
    const mountNow = performance.now();
    if (!introBufferReadyRef.current) {
      readyAtTsRef.current = mountNow + 1200; // Fallback gate if network is slow
    }

    let rafId = 0;
    let lastTs = mountNow;
    let lastReactProgress = scrollProgressRef.current;

    const getMaxScroll = () =>
      Math.max(1, document.documentElement.scrollHeight - window.innerHeight);

    const parkWindowScroll = (p: number) => {
      const targetY = Math.round(Math.max(0, Math.min(1, p)) * getMaxScroll());
      lastProgrammaticYRef.current = targetY;
      ignoreScrollUntilRef.current = performance.now() + 360;
      window.scrollTo(0, targetY);
    };

    const onUserTouchStart = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, select, textarea')) return;

      if (mobileTourStateRef.current === 'playing') {
        // Park browser scrollY cleanly at current frame before touch drag begins
        const curP = renderedProgressRef.current;
        targetProgressRef.current = curP;
        parkWindowScroll(curP);
        mobileTourStateRef.current = 'paused';
        setMobileTourState('paused');
      }
    };

    const onManualScroll = () => {
      const maxS = getMaxScroll();
      const currentY = window.scrollY;
      const p = Math.max(0, Math.min(1, currentY / maxS));

      const isExpectedPark =
        performance.now() < ignoreScrollUntilRef.current &&
        Math.abs(currentY - lastProgrammaticYRef.current) <= 90;

      // Also ignore stale scrollY=0 composer bounce right after parking mid-tour from Y=0
      const isStaleZeroBounce =
        performance.now() < ignoreScrollUntilRef.current &&
        currentY < 48 &&
        lastProgrammaticYRef.current > 180;

      if (isExpectedPark || isStaleZeroBounce) return;

      if (mobileTourStateRef.current === 'playing') {
        mobileTourStateRef.current = 'paused';
        setMobileTourState('paused');
      }

      targetProgressRef.current = p;
      // Keep completed end-state sticky unless user genuinely scrolls back above 94%
      if (mobileTourStateRef.current === 'completed' && p < 0.94) {
        mobileTourStateRef.current = 'paused';
        setMobileTourState('paused');
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      let p = renderedProgressRef.current;
      const state = mobileTourStateRef.current;

      if (state === 'playing') {
        const readyElapsed = now - readyAtTsRef.current;
        if (readyElapsed >= AUTO_START_HOLD_MS) {
          // Wait cleanly inside loaded buffer if cellular/4G network is slower than 20.5s tour
          const bufferLimit = bufferedProgressRef.current;
          const canAdvance = bufferLimit >= 0.995 || p < Math.max(0.03, bufferLimit - 0.015);

          if (canAdvance) {
            // Soft sinusoidal ease-in for first 5% and ease-out near 100% finale
            const edgeEase =
              p < 0.05
                ? 0.45 + 0.55 * (p / 0.05)
                : p > 0.90
                  ? Math.max(0.38, 1 - (p - 0.90) * 6.2)
                  : 1;

            const nextP = Math.min(1, p + (dt / AUTO_TOUR_DURATION_SEC) * edgeEase);
            p = bufferLimit >= 0.995 ? nextP : Math.min(nextP, bufferLimit);
            renderedProgressRef.current = p;
            targetProgressRef.current = p;

            if (p >= 1) {
              mobileTourStateRef.current = 'completed';
              setMobileTourState('completed');
              parkWindowScroll(1);
            }
          }
        }
      } else {
        // Critically-damped smooth manual forward & slow reverse video glide
        const target = targetProgressRef.current;
        const diff = target - p;
        if (Math.abs(diff) < 0.0002) {
          p = target;
        } else if (diff < 0) {
          const maxStep = REVERSE_MAX_SPEED_PER_SEC * dt;
          const eased = diff * Math.min(1, dt * 3.8);
          p = Math.max(target, p + Math.max(-maxStep, eased));
        } else {
          const maxStep = FORWARD_MAX_SPEED_PER_SEC * dt;
          const eased = diff * Math.min(1, dt * 5.2);
          p = Math.min(target, p + Math.min(maxStep, eased));
        }
        renderedProgressRef.current = p;
      }

      scrollProgressRef.current = p;
      // Full 60fps HUD font opacity & coordinate updates
      if (Math.abs(p - lastReactProgress) >= 0.0003 || p === 0 || p === 1) {
        lastReactProgress = p;
        setActiveProgress(p);
      }

      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('touchstart', onUserTouchStart, { passive: true });
    window.addEventListener('wheel', onUserTouchStart, { passive: true });
    window.addEventListener('scroll', onManualScroll, { passive: true });

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('touchstart', onUserTouchStart);
      window.removeEventListener('wheel', onUserTouchStart);
      window.removeEventListener('scroll', onManualScroll);
    };
  }, [isMobileView]);

  const handleToggleMobileTour = useCallback(() => {
    const maxS = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (mobileTourStateRef.current === 'playing') {
      const curP = renderedProgressRef.current;
      targetProgressRef.current = curP;
      lastProgrammaticYRef.current = Math.round(curP * maxS);
      ignoreScrollUntilRef.current = performance.now() + 360;
      window.scrollTo(0, lastProgrammaticYRef.current);
      mobileTourStateRef.current = 'paused';
      setMobileTourState('paused');
      return;
    }

    if (renderedProgressRef.current >= 0.98 || mobileTourStateRef.current === 'completed') {
      renderedProgressRef.current = 0;
      targetProgressRef.current = 0;
      scrollProgressRef.current = 0;
      setActiveProgress(0);
      lastProgrammaticYRef.current = 0;
      ignoreScrollUntilRef.current = performance.now() + 360;
      window.scrollTo(0, 0);
    }
    readyAtTsRef.current = performance.now() - AUTO_START_HOLD_MS;
    mobileTourStateRef.current = 'playing';
    setMobileTourState('playing');
  }, []);

  const handleJumpTo = (progress: number) => {
    const clamped = Math.max(0, Math.min(1, progress));
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const targetY = clamped * maxScroll;

    if (isMobileView) {
      mobileTourStateRef.current = clamped >= 0.99 ? 'completed' : 'paused';
      setMobileTourState(mobileTourStateRef.current);
      targetProgressRef.current = clamped;
      ignoreScrollUntilRef.current = performance.now() + 250;
      lastProgrammaticYRef.current = Math.round(targetY);
      window.scrollTo({ top: targetY, behavior: 'smooth' });
      return;
    }

    if (lenisRef.current) {
      lenisRef.current.scrollTo(targetY, { duration: 1.15 });
    } else {
      window.scrollTo({ top: targetY, behavior: 'smooth' });
    }
  };

  return (
    <main className="relative bg-[#0C0B0A]">
      <VideoScrollCanvas
        profile={profile}
        scrollProgressRef={scrollProgressRef}
        activeProgress={activeProgress}
        timeModeId={timeModeId}
        onInitialBufferReady={handleInitialBufferReady}
        bufferedProgressRef={bufferedProgressRef}
      />

      <LuxuryHUD
        profile={profile}
        activeProgress={activeProgress}
        onJumpTo={handleJumpTo}
        timeModeId={timeModeId}
        onChangeTimeMode={setTimeModeId}
        mobileTourState={isMobileView ? mobileTourState : undefined}
        onToggleMobileTour={isMobileView ? handleToggleMobileTour : undefined}
      />

      <div ref={scrollContainerRef} className="relative z-10 h-[440vh] md:h-[580vh] pointer-events-none" />
    </main>
  );
}

export default App;
