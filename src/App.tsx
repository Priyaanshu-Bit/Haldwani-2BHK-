import { useEffect, useMemo, useRef, useState } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { VideoScrollCanvas } from './components/VideoScrollCanvas';
import { LuxuryHUD } from './components/LuxuryHUD';
import { getActivePropertyProfile } from './data/propertyConfig';

gsap.registerPlugin(ScrollTrigger);

export function App() {
  const profile = useMemo(() => getActivePropertyProfile(), []);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollProgressRef = useRef(0);
  const [activeProgress, setActiveProgress] = useState(0);
  const [timeModeId, setTimeModeId] = useState('18:30');
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    document.title = `${profile.brand.name} ${profile.brand.subtitle} — ${profile.brand.district}`;
  }, [profile]);

  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.25,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.45,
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
    };
  }, []);

  const handleJumpTo = (progress: number) => {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const targetY = Math.max(0, Math.min(1, progress)) * maxScroll;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(targetY, { duration: 1.35 });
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

      <div ref={scrollContainerRef} className="relative z-10 h-[460vh] md:h-[580vh] pointer-events-none" />
    </main>
  );
}

export default App;
