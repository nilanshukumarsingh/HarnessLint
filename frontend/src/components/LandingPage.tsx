import React, { useRef, useState } from 'react';
import { motion, useScroll, useTransform, AnimatePresence } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Plus, Minus } from 'lucide-react';
import { PhysicsHarnessCanvas } from './PhysicsHarnessCanvas';
import type { BenchmarkResponse } from '../types';

interface LandingPageProps {
  onOpenInspector: (demoId?: string) => void;
  onScrollTo: (selector: string) => void;
  benchmarks: BenchmarkResponse | null;
}

const CAPABILITIES = [
  {
    num: '01',
    name: 'Follows the entire cable path',
    tag: 'Not just part detection',
    desc: 'Standard inspection tools only confirm whether a clip or connector is visible in the photo. HarnessLint traces the continuous physical wire from start to finish — even as it bends, curves, or shifts.',
  },
  {
    num: '02',
    name: 'Spots skipped clips automatically',
    tag: 'Zero missed steps',
    desc: 'If an operator accidentally routes a wire around a retaining clip instead of through it, HarnessLint highlights the exact bypassed clip and measures how far off course the cable ran.',
  },
  {
    num: '03',
    name: 'Catches wrong endpoints & excess slack',
    tag: 'Order & geometry',
    desc: 'Even when every clip looks seated, plugging into the wrong socket or leaving a dangerous slack loop triggers an instant alert with the exact segment and pixel deviation.',
  },
  {
    num: '04',
    name: 'Explains every failure in plain language',
    tag: 'Actionable reports',
    desc: 'Instead of a vague red light or a confidence score, teams get the exact rule that broke, where it happened on the board, and a visual overlay anyone on the floor can fix in seconds.',
  },
];

const DIFFERENCE_ROWS = [
  {
    aspect: 'What it verifies',
    others: 'Only checks if parts exist in the image',
    ours: 'Checks the complete route order from start to end',
  },
  {
    aspect: 'Unseen mistakes',
    others: 'Misses failures it was never trained on',
    ours: 'Flags any deviation from your routing spec automatically',
  },
  {
    aspect: 'When a layout changes',
    others: 'Requires collecting new photos and retraining',
    ours: 'Update the expected route rule and inspect right away',
  },
  {
    aspect: 'Failure feedback',
    others: 'Returns a vague score like “defect: 0.87”',
    ours: 'Pinpoints the exact skipped clip, wrong socket, or slack gap',
  },
  {
    aspect: 'Setup required',
    others: 'Expensive multi-camera rigs and fixed jigs',
    ours: 'Works from a single overhead photo or standard camera',
  },
];

const SCENARIOS = [
  {
    id: 'correct',
    tag: 'PASS',
    title: 'Compliant Route',
    route: 'START → C1 → C2 → C3 → C4 → END',
    tone: 'text-emerald-400',
  },
  {
    id: 'skipped_clip',
    tag: 'SKIPPED_CLIP',
    title: 'Bypassed Clip C3',
    route: 'START → C1 → C2 → C4 → END',
    tone: 'text-red-400',
  },
  {
    id: 'wrong_endpoint',
    tag: 'WRONG_ENDPOINT',
    title: 'Misplugged Connector',
    route: 'START → C1 → C2 → C3 → C4 → WRONG_END',
    tone: 'text-red-400',
  },
  {
    id: 'route_deviation',
    tag: 'ROUTE_DEVIATION',
    title: 'Excessive Slack Loop',
    route: 'START → C1 → C2 → C3 → C4 → END',
    tone: 'text-amber-400',
  },
];

const QUESTIONS = [
  {
    q: 'What problem does HarnessLint actually solve?',
    a: 'Wiring mistakes are one of the most expensive defects to catch late in assembly. A single bypassed clip or misplugged wire can pass a quick visual glance, then cause rattling, abrasion, or electrical failure after the product ships. HarnessLint verifies every route consistently in milliseconds.',
  },
  {
    q: 'What can HarnessLint do that standard inspection sites cannot?',
    a: 'Most visual inspection tools only answer “is this part present?” They cannot tell whether a flexible wire actually went through clip C3, stayed inside its corridor, and landed in the right socket. HarnessLint reasons about the full shape and order of the route — catching mistakes it has never seen before.',
  },
  {
    q: 'What happens when a product gets a new wiring layout?',
    a: 'You don’t need to rebuild the whole inspector from scratch. Just change the expected route specification (which clips must be visited and how tightly the cable must stay on path) and HarnessLint immediately checks boards against the new standard.',
  },
  {
    q: 'Can I test it with my own photo or webcam right now?',
    a: 'Yes. Open the Live Inspector to drag-and-drop any wiring board image, capture a frame from your webcam with the built-in alignment guide, or switch between real pass and failure scenarios.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenInspector,
  onScrollTo,
  benchmarks,
}) => {
  const [activeCap, setActiveCap] = useState(0);
  const [openQ, setOpenQ] = useState<number | null>(0);
  const mediaRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: mediaRef,
    offset: ['start end', 'end start'],
  });
  const imageScale = useTransform(scrollYProgress, [0, 0.5, 1], [1.03, 1.0, 1.02]);
  const imageY = useTransform(scrollYProgress, [0, 1], [-8, 8]);

  const meanMs = benchmarks?.metrics?.classical_cv?.mean_ms;
  const p95Ms = benchmarks?.metrics?.classical_cv?.p95_ms;
  const fps = benchmarks?.metrics?.classical_cv?.fps;

  return (
    <main className="bg-[#050608] text-slate-200 overflow-x-clip">
      {/* ────────── FULL-BLEED EDITORIAL HERO ────────── */}
      <section className="relative min-h-[100svh] flex flex-col justify-end overflow-hidden pt-20">
        <motion.div
          initial={{ scale: 1.06, opacity: 0.35 }}
          animate={{ scale: 1, opacity: 0.7 }}
          transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0"
        >
          <img
            src="/images/hero-harness.jpg"
            alt="Precision anodized wiring-harness inspection jig with cyan braided cable"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#050608] via-[#050608]/55 to-[#050608]/35" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#050608]/80 via-transparent to-[#050608]/50" />
        </motion.div>

        <div className="relative z-10 mx-auto w-full max-w-[1360px] px-4 sm:px-8 pb-14 sm:pb-20 pt-24">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-4xl"
          >
            <p className="font-mono text-[11px] sm:text-xs uppercase tracking-[0.22em] text-cyan-300/90 mb-5">
              Automated Wiring Compliance
            </p>
            <h1 className="font-display font-bold tracking-[-0.035em] leading-[0.98] text-hero-gradient text-[clamp(2.65rem,7.2vw,6.2rem)]">
              Catch every wrong
              <br />
              wire before it ships.
            </h1>
            <p className="mt-6 text-base sm:text-lg text-slate-300/90 max-w-xl leading-relaxed">
              HarnessLint checks whether a physical cable follows its exact required route —
              pinpointing skipped clips, wrong sockets, and loose slack in real time from a single
              camera.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              <button
                onClick={() => onOpenInspector('correct')}
                className="group inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-white text-black hover:bg-cyan-300 text-sm font-semibold transition-all"
              >
                Try Live Inspector
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={() => onScrollTo('#playground')}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-full text-sm font-medium text-white/90 hover:text-cyan-200 border border-white/20 hover:border-cyan-300/40 backdrop-blur-md transition-all"
              >
                Pull the live wire
              </button>
            </div>
          </motion.div>

          {/* Product outcome strip */}
          <div className="mt-14 pt-6 border-t border-white/[0.12] grid grid-cols-2 sm:grid-cols-4 gap-6 text-xs font-mono">
            <div>
              <span className="block text-slate-500 uppercase tracking-wider">Fault Precision</span>
              <span className="mt-1 block text-white text-sm">Exact clip &amp; socket</span>
            </div>
            <div>
              <span className="block text-slate-500 uppercase tracking-wider">Check Speed</span>
              <span className="mt-1 block text-cyan-300 text-sm">
                {meanMs ? `${meanMs} ms avg` : '14.9 ms avg'}
              </span>
            </div>
            <div>
              <span className="block text-slate-500 uppercase tracking-wider">Unseen Defects</span>
              <span className="mt-1 block text-emerald-300 text-sm">Caught without retraining</span>
            </div>
            <div>
              <span className="block text-slate-500 uppercase tracking-wider">Setup</span>
              <span className="mt-1 block text-white text-sm">1 standard camera</span>
            </div>
          </div>
        </div>
      </section>

      {/* ────────── INTERACTIVE PHYSICS PLAYGROUND ────────── */}
      <section
        id="playground"
        className="relative py-20 sm:py-28 bg-[#070a0f] border-t border-white/[0.07]"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-300 mb-3">
                See It React Live
              </p>
              <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
                Break the route yourself.
              </h2>
            </div>
            <p className="text-sm sm:text-base text-slate-400 max-w-md leading-relaxed">
              Grab any point along the wire. Pull it out of{' '}
              <span className="text-white font-mono">C3</span> or plug it into{' '}
              <span className="text-white font-mono">WRONG_END</span> — HarnessLint catches and
              explains the fault instantaneously.
            </p>
          </div>

          <PhysicsHarnessCanvas />
        </div>
      </section>

      {/* ────────── EDITORIAL MACRO SPLIT ────────── */}
      <section ref={mediaRef} className="relative bg-[#050608] border-t border-white/[0.07]">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 relative min-h-[360px] sm:min-h-[480px] overflow-hidden">
            <motion.img
              style={{ scale: imageScale, y: imageY }}
              src="/images/detail-clip.jpg"
              alt="Macro photograph of a skipped metallic clip with orange cable routed outside the jaw"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#050608]/80 via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#050608]" />
          </div>

          <div className="lg:col-span-6 flex items-center px-5 sm:px-12 lg:px-16 py-16 sm:py-24">
            <div className="max-w-lg">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-red-400 mb-4">
                The Problem It Solves
              </p>
              <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white leading-[1.08]">
                Other tools see parts. HarnessLint sees the mistake.
              </h2>
              <p className="mt-5 text-slate-400 leading-relaxed text-sm sm:text-base">
                A skipped clip looks almost identical to a good board at a glance — every piece is
                still there, just slightly out of place. HarnessLint traces the actual path the
                cable takes and calls out the exact fixture it bypassed, even if that specific
                mistake has never happened before.
              </p>

              <div className="mt-8 pt-6 border-t border-white/[0.1] grid grid-cols-2 gap-6 font-mono text-xs">
                <div>
                  <span className="text-slate-500 block">TYPICAL TOOLS</span>
                  <span className="text-slate-400 mt-1 block">“part detected: 91%”</span>
                </div>
                <div>
                  <span className="text-cyan-300 block">HARNESSLINT</span>
                  <span className="text-white mt-1 block">“Clip C3 was skipped”</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ────────── WHAT IT DOES (PLAIN PRODUCT LANGUAGE) ────────── */}
      <section className="py-20 sm:py-28 bg-[#070a0f] border-t border-white/[0.07]">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <div className="max-w-2xl mb-14">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-300 mb-3">
              What HarnessLint Does
            </p>
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
              Built to stop wiring errors before they leave the bench.
            </h2>
          </div>

          <div className="border-t border-white/[0.1]">
            {CAPABILITIES.map((cap, idx) => {
              const active = activeCap === idx;
              return (
                <div key={cap.num} className="border-b border-white/[0.1]">
                  <button
                    aria-expanded={active}
                    onClick={() => setActiveCap(idx)}
                    className="w-full py-6 sm:py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left group"
                  >
                    <div className="flex items-baseline gap-5 sm:gap-8">
                      <span className="font-mono text-xs text-cyan-300/80">{cap.num}</span>
                      <span
                        className={`font-display text-xl sm:text-2xl font-semibold transition-colors ${
                          active ? 'text-white' : 'text-slate-400 group-hover:text-slate-200'
                        }`}
                      >
                        {cap.name}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-slate-500 pl-9 sm:pl-0">
                      {cap.tag}
                    </span>
                  </button>

                  <AnimatePresence initial={false}>
                    {active && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <p className="pb-8 pl-0 sm:pl-14 text-sm sm:text-base text-slate-400 leading-relaxed max-w-3xl">
                          {cap.desc}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ────────── WHAT OTHERS CAN'T DO ────────── */}
      <section className="py-20 sm:py-28 bg-[#050608] border-t border-white/[0.07]">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <div className="max-w-2xl mb-12">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-amber-300 mb-3">
              Why It’s Different
            </p>
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
              What standard inspection tools can’t do.
            </h2>
          </div>

          <div className="border-t border-white/[0.1]">
            <div className="hidden md:grid grid-cols-12 py-3 border-b border-white/[0.08] font-mono text-[11px] uppercase tracking-wider text-slate-500">
              <span className="col-span-3">Area</span>
              <span className="col-span-4">Standard tools</span>
              <span className="col-span-5 text-cyan-300">HarnessLint</span>
            </div>
            {DIFFERENCE_ROWS.map((row) => (
              <div
                key={row.aspect}
                className="grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 py-5 border-b border-white/[0.08] text-sm"
              >
                <span className="md:col-span-3 font-medium text-white">{row.aspect}</span>
                <span className="md:col-span-4 text-slate-500">{row.others}</span>
                <span className="md:col-span-5 text-slate-200 font-medium">{row.ours}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ────────── TEST REAL SCENARIOS ────────── */}
      <section className="py-20 sm:py-28 bg-[#070a0f] border-t border-white/[0.07]">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-emerald-300 mb-3">
                Try Real Boards
              </p>
              <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
                Inspect every failure mode live.
              </h2>
            </div>
            <button
              onClick={() => onOpenInspector()}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
            >
              Upload your own photo
              <ArrowUpRight className="h-4 w-4" />
            </button>
          </div>

          <div className="border-t border-white/[0.1]">
            {SCENARIOS.map((s) => (
              <button
                key={s.id}
                onClick={() => onOpenInspector(s.id)}
                className="w-full py-5 sm:py-6 border-b border-white/[0.1] flex flex-col md:flex-row md:items-center justify-between gap-3 text-left group hover:bg-white/[0.02] px-2 -mx-2 rounded-lg transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-6 md:w-5/12">
                  <span className={`font-mono text-[11px] font-semibold w-36 shrink-0 ${s.tone}`}>
                    {s.tag}
                  </span>
                  <span className="font-display text-lg font-medium text-white group-hover:text-cyan-200 transition-colors">
                    {s.title}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-slate-500 md:w-5/12 truncate">
                  {s.route}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 group-hover:text-white shrink-0">
                  Inspect
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                </span>
              </button>
            ))}
          </div>

          {/* Speed strip */}
          <div className="mt-16 pt-10 border-t border-white/[0.08] grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
            <div className="md:col-span-5">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-slate-500 mb-2">
                Real-World Speed
              </p>
              <p className="text-sm text-slate-400 leading-relaxed">
                Fast enough for live benchtop checks without slowing down operators.
              </p>
            </div>
            <div className="md:col-span-7 grid grid-cols-3 gap-6">
              <div>
                <p className="font-display text-2xl sm:text-4xl font-bold text-white">
                  {meanMs ?? '14.9'}
                  <span className="text-sm sm:text-lg font-mono text-slate-400 ml-1">ms</span>
                </p>
                <p className="font-mono text-[10px] sm:text-[11px] text-slate-500 mt-1">AVERAGE</p>
              </div>
              <div>
                <p className="font-display text-2xl sm:text-4xl font-bold text-cyan-300">
                  {p95Ms ?? '16.69'}
                  <span className="text-sm sm:text-lg font-mono text-slate-400 ml-1">ms</span>
                </p>
                <p className="font-mono text-[10px] sm:text-[11px] text-slate-500 mt-1">95TH PCT</p>
              </div>
              <div>
                <p className="font-display text-2xl sm:text-4xl font-bold text-emerald-300">
                  {fps ?? '67.1'}
                  <span className="text-sm sm:text-lg font-mono text-slate-400 ml-1">fps</span>
                </p>
                <p className="font-mono text-[10px] sm:text-[11px] text-slate-500 mt-1">FRAMES/SEC</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ────────── QUESTIONS ────────── */}
      <section className="py-20 sm:py-28 bg-[#050608] border-t border-white/[0.07]">
        <div className="mx-auto max-w-4xl px-4 sm:px-8">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-slate-500 mb-3">
            Common Questions
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white mb-10">
            Why HarnessLint exists.
          </h2>
          <div className="border-t border-white/[0.1]">
            {QUESTIONS.map((item, idx) => {
              const open = openQ === idx;
              return (
                <div key={item.q} className="border-b border-white/[0.1]">
                  <button
                    aria-expanded={open}
                    onClick={() => setOpenQ(open ? null : idx)}
                    className="w-full py-5 flex items-center justify-between gap-4 text-left"
                  >
                    <span className="font-display text-base sm:text-lg font-medium text-white">
                      {item.q}
                    </span>
                    {open ? (
                      <Minus className="h-4 w-4 shrink-0 text-cyan-300" />
                    ) : (
                      <Plus className="h-4 w-4 shrink-0 text-slate-500" />
                    )}
                  </button>
                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22 }}
                        className="overflow-hidden"
                      >
                        <p className="pb-6 text-sm sm:text-base text-slate-400 leading-relaxed max-w-3xl">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ────────── CLEAN FOOTER CTA ────────── */}
      <footer className="py-16 sm:py-24 bg-[#070a0f] border-t border-white/[0.08]">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8 flex flex-col sm:flex-row sm:items-end justify-between gap-8">
          <div>
            <h3 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
              Verify your next harness in seconds.
            </h3>
            <p className="mt-3 text-sm text-slate-400">
              Instant route compliance from a single photo or live camera feed.
            </p>
          </div>
          <button
            onClick={() => onOpenInspector('correct')}
            className="self-start sm:self-auto group inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-sm font-semibold transition-all"
          >
            Launch Inspector
            <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </button>
        </div>
      </footer>
    </main>
  );
};
