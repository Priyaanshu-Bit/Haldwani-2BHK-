import { useEffect, useMemo, useRef, useState } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { VideoScrollCanvas } from './components/VideoScrollCanvas';
import { LuxuryHUD } from './components/LuxuryHUD';
import { MobileLookbook } from './components/MobileLookbook';
import { getActivePropertyProfile } from './data/propertyConfig';

gsap.registerPlugin(ScrollTrigger);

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

  useEffect(() => {
    document.title = `${profile.brand.name} ${profile.brand.subtitle} — ${profile.brand.district}`;
  }, [profile]);

  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobileView((prev) => (prev !== mobile ? mobile : prev));
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const useMobileLookbook = isMobileView && Boolean(profile.mobileLookbook);

  useEffect(() => {
    if (useMobileLookbook) return;

    const isCoarseTouch =
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: coarse)').matches;

    if (isCoarseTouch) {
      let rafPending = false;
      const syncScroll = () => {
        rafPending = false;
        const maxScroll = Math.max(
          1,
          document.documentElement.scrollHeight - window.innerHeight
        );
        const p = Math.max(0, Math.min(1, window.scrollY / maxScroll));
        scrollProgressRef.current = p;
        setActiveProgress(p);
      };

      const onScroll = () => {
        const maxScroll = Math.max(
          1,
          document.documentElement.scrollHeight - window.innerHeight
        );
        const p = Math.max(0, Math.min(1, window.scrollY / maxScroll));
        scrollProgressRef.current = p;
        if (!rafPending) {
          rafPending = true;
          requestAnimationFrame(syncScroll);
        }
      };

      syncScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', syncScroll, { passive: true });
      return () => {
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', syncScroll);
      };
    }

    // Desktop fine-pointer smooth wheel scrolling (untouched experience)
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
  }, [useMobileLookbook]);

  if (useMobileLookbook) {
    return <MobileLookbook profile={profile} />;
  }

  const handleJumpTo = (progress: number) => {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const targetY = Math.max(0, Math.min(1, progress)) * maxScroll;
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
      />

      <div ref={scrollContainerRef} className="relative z-10 h-[440vh] md:h-[580vh] pointer-events-none" />
    </main>
  );
}

export default App;
