import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Eye, GitBranch, RotateCcw, AlertTriangle, CheckCircle2, Hand } from 'lucide-react';

interface Vec2 {
  x: number;
  y: number;
}

interface VerletNode {
  x: number;
  y: number;
  ox: number;
  oy: number;
}

interface ClipDef {
  id: string;
  x: number;
  y: number;
  kind: 'start' | 'clip' | 'end' | 'wrong';
}

const BOARD_W = 860;
const BOARD_H = 440;
const NUM_POINTS = 48;
const MAX_DEVIATION_PX = 38;
const CLIP_TOL_PX = 34;

const CLIPS: ClipDef[] = [
  { id: 'START', x: 86, y: 245, kind: 'start' },
  { id: 'C1', x: 235, y: 145, kind: 'clip' },
  { id: 'C2', x: 405, y: 280, kind: 'clip' },
  { id: 'C3', x: 565, y: 138, kind: 'clip' },
  { id: 'C4', x: 690, y: 252, kind: 'clip' },
  { id: 'END', x: 780, y: 185, kind: 'end' },
  { id: 'WRONG_END', x: 778, y: 355, kind: 'wrong' },
];

const EXPECTED_ROUTE = ['START', 'C1', 'C2', 'C3', 'C4', 'END'];

type PresetName = 'correct' | 'skip_c3' | 'wrong_end' | 'deviation' | 'custom';

interface LiveReport {
  status: 'PASS' | 'FAIL';
  route: string[];
  violations: Array<{ type: string; node?: string; segment?: string; deviation_px?: number }>;
  maxDev: number;
  vertices: number;
}

function pointToSegDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-5) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function sampleCatmull(waypoints: Vec2[], total: number): Vec2[] {
  const out: Vec2[] = [];
  const segs = waypoints.length - 1;
  for (let i = 0; i < total; i++) {
    const u = (i / (total - 1)) * segs;
    const idx = Math.min(segs - 1, Math.floor(u));
    const t = u - idx;
    const p0 = waypoints[Math.max(0, idx - 1)];
    const p1 = waypoints[idx];
    const p2 = waypoints[Math.min(waypoints.length - 1, idx + 1)];
    const p3 = waypoints[Math.min(waypoints.length - 1, idx + 2)];
    const t2 = t * t;
    const t3 = t2 * t;
    out.push({
      x:
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
      y:
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    });
  }
  return out;
}

function getPresetWaypoints(preset: PresetName): Vec2[] {
  const byId = (id: string) => CLIPS.find((c) => c.id === id)!;
  if (preset === 'skip_c3') {
    return [
      byId('START'),
      byId('C1'),
      byId('C2'),
      { x: 575, y: 278 },
      byId('C4'),
      byId('END'),
    ];
  }
  if (preset === 'wrong_end') {
    return [
      byId('START'),
      byId('C1'),
      byId('C2'),
      byId('C3'),
      byId('C4'),
      byId('WRONG_END'),
    ];
  }
  if (preset === 'deviation') {
    return [
      byId('START'),
      byId('C1'),
      byId('C2'),
      { x: 430, y: 82 },
      byId('C3'),
      byId('C4'),
      byId('END'),
    ];
  }
  return [byId('START'), byId('C1'), byId('C2'), byId('C3'), byId('C4'), byId('END')];
}

export const PhysicsHarnessCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const nodesRef = useRef<VerletNode[]>([]);
  const restLenRef = useRef<number>(17);
  const dragIdxRef = useRef<number | null>(null);
  const hoverIdxRef = useRef<number | null>(null);
  const pointerRef = useRef<Vec2>({ x: 0, y: 0 });
  const endTargetRef = useRef<'END' | 'WRONG_END'>('END');
  const pinClipsRef = useRef<boolean>(true);
  const clipReleasedRef = useRef<Set<string>>(new Set());
  const reportTimerRef = useRef<number>(0);

  const restPtsRef = useRef<Vec2[]>([]);
  const [preset, setPreset] = useState<PresetName>('correct');
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [showCorridor, setShowCorridor] = useState(true);
  const [report, setReport] = useState<LiveReport>({
    status: 'PASS',
    route: EXPECTED_ROUTE,
    violations: [],
    maxDev: 0,
    vertices: NUM_POINTS * 14,
  });

  const applyPreset = useCallback((name: PresetName) => {
    setPreset(name);
    if (name === 'custom') return;
    const pts = sampleCatmull(getPresetWaypoints(name), NUM_POINTS);
    restPtsRef.current = pts;
    nodesRef.current = pts.map((p) => ({ x: p.x, y: p.y, ox: p.x, oy: p.y }));
    endTargetRef.current = name === 'wrong_end' ? 'WRONG_END' : 'END';
    clipReleasedRef.current = new Set(name === 'skip_c3' ? ['C3'] : []);
    pinClipsRef.current = true;
    // Calculate exact segment length so cable stays in stable equilibrium
    let totalLen = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      totalLen += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    }
    restLenRef.current = Math.max(11, Math.min(19, (totalLen / (NUM_POINTS - 1)) * 0.995));
  }, []);

  useEffect(() => {
    applyPreset('correct');
  }, [applyPreset]);

  const toBoardCoords = (e: React.PointerEvent<HTMLCanvasElement>): Vec2 => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * BOARD_W,
      y: ((e.clientY - rect.top) / rect.height) * BOARD_H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toBoardCoords(e);
    pointerRef.current = pt;
    const nodes = nodesRef.current;
    let bestIdx = -1;
    let bestDist = 42;
    for (let i = 1; i < nodes.length; i++) {
      const d = Math.hypot(nodes[i].x - pt.x, nodes[i].y - pt.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      dragIdxRef.current = bestIdx;
      setPreset('custom');
      e.currentTarget.setPointerCapture(e.pointerId);
      // If user drags near a clip, detach it so it physically pulls out!
      for (const clip of CLIPS) {
        if (clip.kind === 'clip' && Math.hypot(clip.x - pt.x, clip.y - pt.y) < 70) {
          clipReleasedRef.current.add(clip.id);
        }
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toBoardCoords(e);
    pointerRef.current = pt;

    if (dragIdxRef.current !== null) {
      const idx = dragIdxRef.current;
      const node = nodesRef.current[idx];
      if (node) {
        node.x = Math.max(24, Math.min(BOARD_W - 24, pt.x));
        node.y = Math.max(24, Math.min(BOARD_H - 24, pt.y));
        node.ox = node.x;
        node.oy = node.y;
      }
      // Releasing drag near any clip that is pulled away
      for (const clip of CLIPS) {
        if (clip.kind === 'clip' && Math.hypot(clip.x - pt.x, clip.y - pt.y) < 55) {
          clipReleasedRef.current.add(clip.id);
        }
      }
      // Magnetic snap for right endpoint between END and WRONG_END
      if (idx >= nodesRef.current.length - 3) {
        const endC = CLIPS.find((c) => c.id === 'END')!;
        const wrongC = CLIPS.find((c) => c.id === 'WRONG_END')!;
        if (Math.hypot(pt.x - wrongC.x, pt.y - wrongC.y) < 55) {
          endTargetRef.current = 'WRONG_END';
        } else if (Math.hypot(pt.x - endC.x, pt.y - endC.y) < 55) {
          endTargetRef.current = 'END';
        }
      }
      return;
    }

    // Hover hint
    let hIdx: number | null = null;
    let best = 28;
    nodesRef.current.forEach((n, i) => {
      if (i === 0) return;
      const d = Math.hypot(n.x - pt.x, n.y - pt.y);
      if (d < best) {
        best = d;
        hIdx = i;
      }
    });
    hoverIdxRef.current = hIdx;
  };

  const handlePointerUp = () => {
    dragIdxRef.current = null;
  };

  useEffect(() => {
    let rafId = 0;

    const tick = (now: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const nodes = nodesRef.current;
      if (!canvas || !ctx || nodes.length < 2) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      // 1. Verlet integration step (stable damping, ZERO spontaneous idle drift)
      const damping = 0.86;
      const isIdle = dragIdxRef.current === null;
      for (let i = 1; i < nodes.length - 1; i++) {
        if (dragIdxRef.current === i) continue;
        const n = nodes[i];
        const vx = (n.x - n.ox) * damping;
        const vy = (n.y - n.oy) * damping;
        n.ox = n.x;
        n.oy = n.y;
        n.x += vx;
        n.y += vy;
        // Very soft spring back toward rest shape ONLY when no clips were manually detached
        if (isIdle && clipReleasedRef.current.size === 0 && restPtsRef.current[i]) {
          n.x += (restPtsRef.current[i].x - n.x) * 0.08;
          n.y += (restPtsRef.current[i].y - n.y) * 0.08;
        }
      }

      // 2. Pin constraints + distance constraints
      const startClip = CLIPS[0];
      const endClip = CLIPS.find((c) => c.id === endTargetRef.current)!;

      for (let iter = 0; iter < 12; iter++) {
        nodes[0].x = startClip.x;
        nodes[0].y = startClip.y;

        if (dragIdxRef.current !== nodes.length - 1) {
          nodes[nodes.length - 1].x += (endClip.x - nodes[nodes.length - 1].x) * 0.35;
          nodes[nodes.length - 1].y += (endClip.y - nodes[nodes.length - 1].y) * 0.35;
        }

        // Light magnetic seat for clips that haven't been detached
        if (pinClipsRef.current) {
          const clipList = CLIPS.filter((c) => c.kind === 'clip');
          for (const clip of clipList) {
            if (clipReleasedRef.current.has(clip.id)) continue;
            // Find closest node near clip
            let bestI = -1;
            let bestD = 36;
            for (let i = 2; i < nodes.length - 2; i++) {
              const d = Math.hypot(nodes[i].x - clip.x, nodes[i].y - clip.y);
              if (d < bestD) {
                bestD = d;
                bestI = i;
              }
            }
            if (bestI > 0 && dragIdxRef.current !== bestI) {
              nodes[bestI].x += (clip.x - nodes[bestI].x) * 0.35;
              nodes[bestI].y += (clip.y - nodes[bestI].y) * 0.35;
            }
          }
        }

        // Keep drag handle tightly under pointer
        if (dragIdxRef.current !== null) {
          const dn = nodes[dragIdxRef.current];
          dn.x = Math.max(24, Math.min(BOARD_W - 24, pointerRef.current.x));
          dn.y = Math.max(24, Math.min(BOARD_H - 24, pointerRef.current.y));
        }

        // Distance constraints
        for (let i = 0; i < nodes.length - 1; i++) {
          const a = nodes[i];
          const b = nodes[i + 1];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          const diff = (dist - restLenRef.current) / dist;
          const wA = i === 0 || dragIdxRef.current === i ? 0 : 0.5;
          const wB = i === nodes.length - 2 || dragIdxRef.current === i + 1 ? 0 : 0.5;
          const sumW = wA + wB || 1;
          a.x += dx * diff * (wA / sumW);
          a.y += dy * diff * (wA / sumW);
          b.x -= dx * diff * (wB / sumW);
          b.y -= dy * diff * (wB / sumW);
        }
      }

      // 3. Live Graph Compliance Evaluation
      const clipHits: Array<{ id: string; idx: number; dist: number }> = [];
      for (const clip of CLIPS.filter((c) => c.kind === 'clip')) {
        let minD = Infinity;
        let minI = -1;
        for (let i = 0; i < nodes.length; i++) {
          const d = Math.hypot(nodes[i].x - clip.x, nodes[i].y - clip.y);
          if (d < minD) {
            minD = d;
            minI = i;
          }
        }
        if (minD <= CLIP_TOL_PX) {
          clipHits.push({ id: clip.id, idx: minI, dist: minD });
        }
      }
      clipHits.sort((a, b) => a.idx - b.idx);

      const observedRoute = ['START', ...clipHits.map((h) => h.id), endTargetRef.current];
      const violations: LiveReport['violations'] = [];

      const hitSet = new Set(clipHits.map((h) => h.id));
      for (const c of EXPECTED_ROUTE.slice(1, -1)) {
        if (!hitSet.has(c)) {
          violations.push({ type: 'SKIPPED_CLIP', node: c });
        }
      }

      if (endTargetRef.current !== 'END') {
        violations.push({ type: 'WRONG_ENDPOINT', node: endTargetRef.current });
      }

      // Segment deviation check
      let maxDevOverall = 0;
      const nodeIdxMap: Record<string, number> = { START: 0, [endTargetRef.current]: nodes.length - 1 };
      for (const h of clipHits) nodeIdxMap[h.id] = h.idx;

      for (let i = 0; i < observedRoute.length - 1; i++) {
        const aId = observedRoute[i];
        const bId = observedRoute[i + 1];
        const aClip = CLIPS.find((c) => c.id === aId)!;
        const bClip = CLIPS.find((c) => c.id === bId)!;
        const i0 = Math.min(nodeIdxMap[aId] ?? 0, nodeIdxMap[bId] ?? 0);
        const i1 = Math.max(nodeIdxMap[aId] ?? 0, nodeIdxMap[bId] ?? 0);
        let segMax = 0;
        for (let k = i0; k <= i1; k++) {
          const d = pointToSegDist(nodes[k].x, nodes[k].y, aClip.x, aClip.y, bClip.x, bClip.y);
          if (d > segMax) segMax = d;
        }
        if (segMax > maxDevOverall) maxDevOverall = segMax;
        if (segMax > MAX_DEVIATION_PX) {
          violations.push({
            type: 'ROUTE_DEVIATION',
            segment: `${aId} -> ${bId}`,
            deviation_px: Math.round(segMax * 10) / 10,
          });
        }
      }

      const isPass = violations.length === 0;

      // Throttle React state updates to ~12fps while canvas runs silky 60fps
      if (now - reportTimerRef.current > 85) {
        reportTimerRef.current = now;
        setReport({
          status: isPass ? 'PASS' : 'FAIL',
          route: observedRoute,
          violations,
          maxDev: Math.round(maxDevOverall * 10) / 10,
          vertices: nodes.length * 14,
        });
      }

      // 4. Render canvas
      ctx.clearRect(0, 0, BOARD_W, BOARD_H);

      // Subtle dark jig gradient
      const bg = ctx.createRadialGradient(360, 160, 40, 430, 220, 520);
      bg.addColorStop(0, '#111826');
      bg.addColorStop(1, '#080b12');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, BOARD_W, BOARD_H);

      // Engraved grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
      ctx.lineWidth = 1;
      for (let x = 40; x < BOARD_W; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, BOARD_H);
        ctx.stroke();
      }
      for (let y = 40; y < BOARD_H; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(BOARD_W, y);
        ctx.stroke();
      }

      // Expected SOP dashed corridor
      if (showCorridor) {
        ctx.save();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 7]);
        ctx.beginPath();
        EXPECTED_ROUTE.forEach((id, idx) => {
          const c = CLIPS.find((x) => x.id === id)!;
          if (idx === 0) ctx.moveTo(c.x, c.y);
          else ctx.lineTo(c.x, c.y);
        });
        ctx.stroke();
        ctx.restore();
      }

      // Draw cable drop shadow
      if (!showSkeleton) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.lineWidth = 18;
        ctx.beginPath();
        nodes.forEach((n, i) => (i === 0 ? ctx.moveTo(n.x + 3, n.y + 8) : ctx.lineTo(n.x + 3, n.y + 8)));
        ctx.stroke();
        ctx.restore();
      }

      // Draw cable body or skeleton trace
      const cableGlow = isPass ? '#10b981' : '#ef4444';
      const cableCore = isPass ? '#22d3ee' : '#fb7185';

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (showSkeleton) {
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.25)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        nodes.forEach((n, i) => (i === 0 ? ctx.moveTo(n.x, n.y) : ctx.lineTo(n.x, n.y)));
        ctx.stroke();

        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        nodes.forEach((n, i) => (i === 0 ? ctx.moveTo(n.x, n.y) : ctx.lineTo(n.x, n.y)));
        ctx.stroke();

        // Skeleton graph vertices
        for (let i = 0; i < nodes.length; i += 2) {
          ctx.fillStyle = i === 0 || i === nodes.length - 1 ? '#f59e0b' : '#e0f2fe';
          ctx.beginPath();
          ctx.arc(nodes[i].x, nodes[i].y, i === 0 || i === nodes.length - 1 ? 4.5 : 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Outer luminous aura
        ctx.strokeStyle = isPass ? 'rgba(34, 211, 238, 0.18)' : 'rgba(239, 68, 68, 0.22)';
        ctx.lineWidth = 22;
        ctx.beginPath();
        nodes.forEach((n, i) => (i === 0 ? ctx.moveTo(n.x, n.y) : ctx.lineTo(n.x, n.y)));
        ctx.stroke();

        // Cable insulation body
        ctx.strokeStyle = cableCore;
        ctx.lineWidth = 11;
        ctx.beginPath();
        nodes.forEach((n, i) => (i === 0 ? ctx.moveTo(n.x, n.y) : ctx.lineTo(n.x, n.y)));
        ctx.stroke();

        // Crisp specular highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        nodes.forEach((n, i) => (i === 0 ? ctx.moveTo(n.x - 1, n.y - 2) : ctx.lineTo(n.x - 1, n.y - 2)));
        ctx.stroke();
      }
      ctx.restore();

      // Draw hover drag affordance ring
      const hi = dragIdxRef.current ?? hoverIdxRef.current;
      if (hi !== null && nodes[hi]) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(nodes[hi].x, nodes[hi].y, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Draw clips and connectors
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.007);
      for (const clip of CLIPS) {
        const isHit =
          clip.kind === 'start' ||
          clip.id === endTargetRef.current ||
          hitSet.has(clip.id);
        const isViolated =
          (clip.kind === 'clip' && !hitSet.has(clip.id)) ||
          (clip.kind === 'wrong' && endTargetRef.current === 'WRONG_END');

        const ringCol =
          clip.kind === 'wrong'
            ? isViolated
              ? '#ef4444'
              : 'rgba(148,163,184,0.35)'
            : isViolated
              ? '#ef4444'
              : isHit
                ? '#10b981'
                : '#f59e0b';

        // Outer status ring
        ctx.save();
        if (isViolated) {
          ctx.strokeStyle = `rgba(239, 68, 68, ${0.35 + pulse * 0.55})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(clip.x, clip.y, 26 + pulse * 5, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.strokeStyle = ringCol;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(clip.x, clip.y, clip.kind === 'clip' ? 21 : 25, 0, Math.PI * 2);
        ctx.stroke();

        // Housing fill
        ctx.fillStyle = '#0f1622';
        ctx.beginPath();
        ctx.arc(clip.x, clip.y, clip.kind === 'clip' ? 14 : 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Inner dot
        ctx.fillStyle = ringCol;
        ctx.beginPath();
        ctx.arc(clip.x, clip.y, 4, 0, Math.PI * 2);
        ctx.fill();

        // Label badge
        const ly = clip.y < 160 ? clip.y - 34 : clip.y + 38;
        ctx.font = '600 11px "JetBrains Mono", monospace';
        const tw = ctx.measureText(clip.id).width;
        ctx.fillStyle = 'rgba(8, 11, 18, 0.88)';
        ctx.fillRect(clip.x - tw / 2 - 6, ly - 10, tw + 12, 17);
        ctx.strokeStyle = isViolated ? 'rgba(239,68,68,0.5)' : 'rgba(148,163,184,0.22)';
        ctx.lineWidth = 1;
        ctx.strokeRect(clip.x - tw / 2 - 6, ly - 10, tw + 12, 17);
        ctx.fillStyle = isViolated ? '#fca5a5' : '#e2e8f0';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(clip.id, clip.x, ly - 1.5);
        ctx.restore();
      }

      // Corner optical reticle marks
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
      ctx.lineWidth = 1.5;
      const m = 16;
      const l = 18;
      // TL, TR, BL, BR
      const corners = [
        [m, m, 1, 1],
        [BOARD_W - m, m, -1, 1],
        [m, BOARD_H - m, 1, -1],
        [BOARD_W - m, BOARD_H - m, -1, -1],
      ];
      corners.forEach(([x, y, sx, sy]) => {
        ctx.beginPath();
        ctx.moveTo(x, y + sy * l);
        ctx.lineTo(x, y);
        ctx.lineTo(x + sx * l, y);
        ctx.stroke();
      });

      // Suppress unused warning
      void cableGlow;

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [showCorridor, showSkeleton]);

  const jsonPreview = {
    status: report.status,
    route: report.route,
    expectedRoute: EXPECTED_ROUTE,
    violations: report.violations,
    maxDeviationPx: report.maxDev,
  };

  return (
    <div className="border border-white/[0.09] rounded-2xl overflow-hidden bg-[#05070c]">
      {/* Top telemetry bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-white/[0.07]">
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-mono font-semibold border ${
              report.status === 'PASS'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                : 'bg-red-500/15 text-red-300 border-red-400/35'
            }`}
          >
            {report.status === 'PASS' ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            {report.status}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-400">
            <Hand className="h-3.5 w-3.5 text-cyan-300" />
            Drag the cable out of <code className="text-slate-200 font-mono">C3</code> or into{' '}
            <code className="text-slate-200 font-mono">WRONG_END</code>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowSkeleton((s) => !s)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors flex items-center gap-1.5 ${
              showSkeleton
                ? 'bg-cyan-400/15 text-cyan-200 border-cyan-400/35'
                : 'bg-white/[0.04] text-slate-400 border-white/[0.08] hover:text-white'
            }`}
          >
            <GitBranch className="h-3 w-3" />
            Skeleton
          </button>
          <button
            onClick={() => setShowCorridor((c) => !c)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors flex items-center gap-1.5 ${
              showCorridor
                ? 'bg-white/10 text-white border-white/20'
                : 'bg-white/[0.04] text-slate-400 border-white/[0.08] hover:text-white'
            }`}
          >
            <Eye className="h-3 w-3" />
            SOP Path
          </button>
          <button
            onClick={() => applyPreset('correct')}
            className="p-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-slate-400 hover:text-white transition-colors"
            title="Reset cable"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main split: interactive Verlet board + live linter JSON */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-8 relative">
          <canvas
            ref={canvasRef}
            width={BOARD_W}
            height={BOARD_H}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-full h-auto block cursor-grab active:cursor-grabbing touch-none"
          />

          {/* Preset selector bar floating over bottom */}
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-white/[0.06] bg-[#070a10]/85 backdrop-blur-md">
            {(
              [
                ['correct', 'Pass Route'],
                ['skip_c3', 'Skip C3'],
                ['wrong_end', 'Wrong Endpoint'],
                ['deviation', 'Slack Deviation'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => applyPreset(key)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-all border ${
                  preset === key
                    ? 'bg-cyan-400/15 text-cyan-200 border-cyan-400/35'
                    : 'bg-white/[0.03] text-slate-400 border-white/[0.08] hover:text-slate-200 hover:bg-white/[0.06]'
                }`}
              >
                {label}
              </button>
            ))}
            <span className="ml-auto text-[11px] font-mono text-slate-500">
              MAX DEV: <span className={report.maxDev > MAX_DEVIATION_PX ? 'text-amber-300' : 'text-emerald-300'}>{report.maxDev} px</span>
            </span>
          </div>
        </div>

      {/* Live JSON output sidecar */}
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-white/[0.07] bg-[#04060a] flex flex-col">
          <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Live Linter Output
            </span>
            <span className="text-[10px] font-mono text-cyan-300">REAL-TIME CHECK</span>
          </div>
          <pre className="p-4 text-[11.5px] leading-relaxed font-mono overflow-x-auto text-slate-300 flex-1">
            {JSON.stringify(jsonPreview, null, 2)}
          </pre>
          <div className="px-4 py-3 border-t border-white/[0.06] bg-white/[0.02] flex items-center justify-between text-[11px] font-mono">
            <span className="text-slate-500">Graph ~{report.vertices} vertices</span>
            <span className={report.violations.length === 0 ? 'text-emerald-300' : 'text-red-300'}>
              {report.violations.length} violation{report.violations.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
