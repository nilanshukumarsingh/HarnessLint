import React, { useEffect, useState } from 'react';
import { ArrowUpRight, ScanLine } from 'lucide-react';
import type { HealthState } from '../types';

interface NavbarProps {
  activeView: 'landing' | 'inspect';
  onNavigate: (view: 'landing' | 'inspect') => void;
  health: HealthState | null;
}

export const Navbar: React.FC<NavbarProps> = ({ activeView, onNavigate, health }) => {
  const [scrolled, setScrolled] = useState(false);
  const visionOk = health?.vision?.status === 'ok';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled || activeView === 'inspect'
          ? 'bg-[#050608]/80 backdrop-blur-xl border-b border-white/[0.08]'
          : 'bg-transparent border-b border-transparent'
      }`}
    >
      <div className="mx-auto max-w-[1360px] px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
        {/* Minimal Brand Wordmark */}
        <button
          onClick={() => onNavigate('landing')}
          className="flex items-center gap-2.5 group shrink-0"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-white/[0.06] border border-white/[0.12] group-hover:border-cyan-300/60 transition-colors">
            <ScanLine className="h-3.5 w-3.5 text-cyan-300" />
          </span>
          <span className="font-display text-[15px] font-semibold tracking-tight text-white whitespace-nowrap">
            HarnessLint
          </span>
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              visionOk ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
            title={visionOk ? 'Vision engine connected' : 'Local simulator mode'}
          />
        </button>

        {/* Clean Minimal Action */}
        <div className="flex items-center gap-3 shrink-0">
          {activeView === 'inspect' ? (
            <button
              onClick={() => onNavigate('landing')}
              className="px-4 py-2 rounded-full text-xs font-medium text-slate-200 hover:text-white border border-white/[0.14] hover:border-white/30 transition-colors whitespace-nowrap"
            >
              Back to Site
            </button>
          ) : (
            <button
              onClick={() => onNavigate('inspect')}
              className="group inline-flex items-center gap-1.5 px-4 sm:px-5 py-2 rounded-full bg-white text-black hover:bg-cyan-300 text-xs sm:text-[13px] font-semibold transition-all whitespace-nowrap"
            >
              <span>Inspect</span>
              <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
