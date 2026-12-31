import React, { useEffect, useRef, useState, useCallback } from 'react';
import Lenis from 'lenis';
import { Navbar } from './components/Navbar';
import { LandingPage } from './components/LandingPage';
import { InspectorStudio } from './components/InspectorStudio';
import type { BenchmarkResponse, HealthState } from './types';

export function App() {
  const [activeView, setActiveView] = useState<'landing' | 'inspect'>('landing');
  const [initialDemo, setInitialDemo] = useState<string>('correct');
  const [health, setHealth] = useState<HealthState | null>(null);
  const [benchmarks, setBenchmarks] = useState<BenchmarkResponse | null>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const initFetchedRef = useRef(false);

  // Initialize Lenis ONLY on the landing page so Inspector Studio uses crisp native scrolling
  // with zero wheel-event hijacking or stale cached document heights.
  useEffect(() => {
    if (activeView !== 'landing') {
      lenisRef.current?.destroy();
      lenisRef.current = null;
      return;
    }

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.4,
      anchors: true,
    });
    lenisRef.current = lenis;

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [activeView]);

  useEffect(() => {
    if (initFetchedRef.current) return;
    initFetchedRef.current = true;

    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setHealth(d))
      .catch(() => setHealth(null));

    fetch('/api/benchmarks')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setBenchmarks(d))
      .catch(() => setBenchmarks(null));
  }, []);

  const handleOpenInspector = useCallback((demoId?: string) => {
    if (demoId) setInitialDemo(demoId);
    setActiveView('inspect');
    window.scrollTo(0, 0);
  }, []);

  const handleNavigate = useCallback((view: 'landing' | 'inspect') => {
    setActiveView(view);
    window.scrollTo(0, 0);
  }, []);

  const handleScrollTo = useCallback((selector: string) => {
    const el = document.querySelector(selector);
    if (!el) return;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(el as HTMLElement, { offset: -64, duration: 1.0 });
    } else {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  return (
    <div className="min-h-screen bg-[#050608] text-slate-200">
      <Navbar activeView={activeView} onNavigate={handleNavigate} health={health} />
      {activeView === 'landing' ? (
        <LandingPage
          onOpenInspector={handleOpenInspector}
          onScrollTo={handleScrollTo}
          benchmarks={benchmarks}
        />
      ) : (
        <InspectorStudio initialDemo={initialDemo} />
      )}
    </div>
  );
}

export default App;
