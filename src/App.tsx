import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { VideoScrollCanvas } from './components/VideoScrollCanvas';
import { LuxuryHUD, MobileTourState } from './components/LuxuryHUD';
import { getActivePropertyProfile } from './data/propertyConfig';

gsap.registerPlugin(ScrollTrigger);

const AUTO_TOUR_DURATION_SEC = 18.5;
const AUTO_START_HOLD_MS = 850;
const REVERSE_MAX_SPEED_PER_SEC = 0.055; // Smooth slow backward cruise (~18s full reverse)
const FORWARD_MAX_SPEED_PER_SEC = 0.095;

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

  // Shared refs for smooth mobile autoplay & reverse scroll damping
  const renderedProgressRef = useRef(0);
  const targetProgressRef = useRef(0);
  const lastProgrammaticYRef = useRef(0);
  const ignoreScrollUntilRef = useRef(0);
  const mountTimeRef = useRef(typeof performance !== 'undefined' ? performance.now() : 0);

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

  useEffect(() => {
    if (!isMobileView) {
      // Desktop / Laptop: untouched smooth wheel Lenis + ScrollTrigger workflow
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

    // Mobile Phone Mode:
    // 1) Automatically flies smoothly forward 0% -> 100% after brief initial Hero pause
    // 2) When user touches or scrolls backward, plays backward slowly & smoothly in real time
    mountTimeRef.current = performance.now();
    let rafId = 0;
    let lastTs = performance.now();
    let lastScrollSyncTs = 0;
    let lastReactProgress = scrollProgressRef.current;

    const getMaxScroll = () =>
      Math.max(1, document.documentElement.scrollHeight - window.innerHeight);

    const syncWindowScroll = (p: number) => {
      const targetY = Math.round(p * getMaxScroll());
      lastProgrammaticYRef.current = targetY;
      ignoreScrollUntilRef.current = performance.now() + 95;
      window.scrollTo(0, targetY);
    };

    const pauseOnUserInteract = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, select, textarea')) return;
      if (mobileTourStateRef.current === 'playing') {
        targetProgressRef.current = window.scrollY / getMaxScroll();
        mobileTourStateRef.current = 'paused';
        setMobileTourState('paused');
      }
    };

    const onManualScroll = () => {
      const maxS = getMaxScroll();
      const currentY = window.scrollY;
      const p = Math.max(0, Math.min(1, currentY / maxS));

      // Ignore scroll events emitted by our own autoplay window.scrollTo sync
      const isExpectedAuto =
        performance.now() < ignoreScrollUntilRef.current &&
        Math.abs(currentY - lastProgrammaticYRef.current) <= 24;

      if (mobileTourStateRef.current === 'playing' && isExpectedAuto) {
        return;
      }

      if (mobileTourStateRef.current === 'playing' && !isExpectedAuto) {
        mobileTourStateRef.current = 'paused';
        setMobileTourState('paused');
      }

      targetProgressRef.current = p;
      // If user scrolled all the way back to top after completion, keep paused ready to play/scrub
      if (mobileTourStateRef.current === 'completed' && p < 0.98) {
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
        if (now - mountTimeRef.current >= AUTO_START_HOLD_MS) {
          // Gentle ease-out as tour approaches 100% finale card
          const speedFactor = p > 0.9 ? Math.max(0.45, 1 - (p - 0.9) * 5) : 1;
          p = Math.min(1, p + (dt / AUTO_TOUR_DURATION_SEC) * speedFactor);
          renderedProgressRef.current = p;
          targetProgressRef.current = p;

          if (now - lastScrollSyncTs >= 90 || p >= 1) {
            lastScrollSyncTs = now;
            syncWindowScroll(p);
          }

          if (p >= 1) {
            mobileTourStateRef.current = 'completed';
            setMobileTourState('completed');
            syncWindowScroll(1);
          }
        }
      } else {
        // User scrolling mode (especially smooth slow backward cruise when scrolling back up)
        const target = targetProgressRef.current;
        const diff = target - p;
        if (Math.abs(diff) < 0.0004) {
          p = target;
        } else if (diff < 0) {
          // Scrolling backward: slow, steady, crisp reverse playback through all rooms
          const maxStep = REVERSE_MAX_SPEED_PER_SEC * dt;
          const eased = diff * Math.min(1, dt * 4.2);
          p = Math.max(target, p + Math.max(-maxStep, eased));
        } else {
          // Scrolling forward manually
          const maxStep = FORWARD_MAX_SPEED_PER_SEC * dt;
          const eased = diff * Math.min(1, dt * 6.0);
          p = Math.min(target, p + Math.min(maxStep, eased));
        }
        renderedProgressRef.current = p;
      }

      scrollProgressRef.current = p;
      if (Math.abs(p - lastReactProgress) >= 0.002 || p === 0 || p === 1) {
        lastReactProgress = p;
        setActiveProgress(p);
      }

      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('touchstart', pauseOnUserInteract, { passive: true });
    window.addEventListener('wheel', pauseOnUserInteract, { passive: true });
    window.addEventListener('scroll', onManualScroll, { passive: true });

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('touchstart', pauseOnUserInteract);
      window.removeEventListener('wheel', pauseOnUserInteract);
      window.removeEventListener('scroll', onManualScroll);
    };
  }, [isMobileView]);

  const handleToggleMobileTour = useCallback(() => {
    const maxS = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (mobileTourStateRef.current === 'playing') {
      targetProgressRef.current = renderedProgressRef.current;
      mobileTourStateRef.current = 'paused';
      setMobileTourState('paused');
      return;
    }

    // Resume from current point or restart from 0% if already at the end
    if (renderedProgressRef.current >= 0.98 || mobileTourStateRef.current === 'completed') {
      renderedProgressRef.current = 0;
      targetProgressRef.current = 0;
      scrollProgressRef.current = 0;
      setActiveProgress(0);
      lastProgrammaticYRef.current = 0;
      ignoreScrollUntilRef.current = performance.now() + 120;
      window.scrollTo(0, 0);
      mountTimeRef.current = performance.now() - AUTO_START_HOLD_MS;
    } else {
      lastProgrammaticYRef.current = Math.round(renderedProgressRef.current * maxS);
      ignoreScrollUntilRef.current = performance.now() + 120;
      window.scrollTo(0, lastProgrammaticYRef.current);
      mountTimeRef.current = performance.now() - AUTO_START_HOLD_MS;
    }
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
