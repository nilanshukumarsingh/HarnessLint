import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { HistoryItem, InspectionResult } from '../types';

interface InspectorStudioProps {
  initialDemo?: string;
}

const DEMO_SCENARIOS = [
  { id: 'correct', label: 'Pass Route' },
  { id: 'skipped_clip', label: 'Skipped C3' },
  { id: 'wrong_endpoint', label: 'Wrong Endpoint' },
  { id: 'route_deviation', label: 'Route Deviation' },
];

type LayerKey = 'overlay' | 'original' | 'mask' | 'skeleton';

export const InspectorStudio: React.FC<InspectorStudioProps> = ({ initialDemo }) => {
  const [algorithm, setAlgorithm] = useState<'BFS' | 'DIJKSTRA'>('BFS');
  const [activeLayer, setActiveLayer] = useState<LayerKey>('overlay');
  const [result, setResult] = useState<InspectionResult | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [selectedDemo, setSelectedDemo] = useState<string>(initialDemo || 'correct');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const initRunRef = useRef(false);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const fetchHistory = async () => {
    try {
      const res = await fetch('/api/inspections');
      if (res.ok) setHistory(await res.json());
    } catch {
      // ignore
    }
  };

  const runDemo = async (demoId: string, algo = algorithm) => {
    setSelectedDemo(demoId);
    setLoading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('demo_id', demoId);
      form.append('config_id', 'harness-v1');
      form.append('algorithm', algo);
      const res = await fetch('/api/inspections', { method: 'POST', body: form });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || errBody.message || `HTTP ${res.status}`);
      }
      setResult(await res.json());
      fetchHistory();
    } catch (err) {
      setError((err as Error).message || 'Could not reach HarnessLint API.');
    } finally {
      setLoading(false);
    }
  };

  const runFileUpload = async (file: File, algo = algorithm) => {
    if (!file.type.startsWith('image/')) {
      setError('Please upload an image file (PNG, JPG, or WebP).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('Image is larger than 15 MB. Please upload a smaller image.');
      return;
    }
    setSelectedDemo('');
    setLoading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('config_id', 'harness-v1');
      form.append('algorithm', algo);
      const res = await fetch('/api/inspections', { method: 'POST', body: form });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || errBody.message || `HTTP ${res.status}`);
      }
      setResult(await res.json());
      fetchHistory();
    } catch (err) {
      setError((err as Error).message || 'Upload inspection failed.');
    } finally {
      setLoading(false);
    }
  };

  const loadHistoryItem = async (id: string) => {
    try {
      const res = await fetch(`/api/inspections/${id}`);
      if (res.ok) {
        const data: InspectionResult = await res.json();
        setResult(data);
        if (data.source?.startsWith('demo:')) {
          setSelectedDemo(data.source.replace('demo:', ''));
        } else {
          setSelectedDemo('');
        }
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (initRunRef.current) return;
    initRunRef.current = true;
    runDemo(initialDemo || 'correct', algorithm);
    fetchHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleCamera = async () => {
    if (cameraOpen) {
      stopCamera();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Your browser does not support live camera capture on this origin.');
      return;
    }
    try {
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 960 }, height: { ideal: 540 } },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 60);
    } catch {
      setError('Camera permission denied or no webcam detected.');
    }
  };

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      setError('Camera stream is still warming up—try again in a moment.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (blob) {
        runFileUpload(new File([blob], 'webcam-capture.png', { type: 'image/png' }));
        stopCamera();
      }
    }, 'image/png');
  };

  const copyJson = () => {
    if (!result) return;
    const slim = {
      status: result.status,
      product: result.product,
      backend: result.backend,
      algorithm: result.algorithm,
      route: result.route,
      expectedRoute: result.expectedRoute,
      violations: result.violations,
      graphStats: result.graphStats,
      inferenceMs: result.inferenceMs,
      apiLatencyMs: result.apiLatencyMs,
    };
    navigator.clipboard.writeText(JSON.stringify(slim, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) runFileUpload(file);
  };

  const activeImage = result?.layers?.[activeLayer] || result?.layers?.overlay;

  const timingBars = result
    ? [
        { label: 'Decode', ms: result.timings.decode_ms, color: 'bg-slate-400' },
        { label: 'Segment', ms: result.timings.segmentation_ms, color: 'bg-cyan-400' },
        { label: 'Skeleton', ms: result.timings.skeleton_ms, color: 'bg-sky-400' },
        { label: 'Graph', ms: result.timings.graph_ms, color: 'bg-indigo-400' },
        { label: 'Rules', ms: result.timings.compliance_ms, color: 'bg-emerald-400' },
        { label: 'Render', ms: result.timings.render_ms, color: 'bg-slate-200/70' },
      ]
    : [];
  const maxTiming = Math.max(1, ...timingBars.map((b) => b.ms));

  return (
    <div
      className="pt-20 pb-20 min-h-screen bg-[#050608]"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
    >
      {/* Drag-and-drop full viewport overlay */}
      {dragActive && (
        <div className="fixed inset-0 z-40 bg-black/70 backdrop-blur-md flex items-center justify-center p-6 pointer-events-none">
          <div className="border-2 border-dashed border-cyan-300 rounded-2xl px-10 py-12 text-center">
            <Upload className="h-8 w-8 text-cyan-300 mx-auto mb-3" />
            <p className="font-display text-xl text-white">Drop harness image to inspect</p>
          </div>
        </div>
      )}

      <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
        {/* Clean open top action row */}
        <div className="py-6 border-b border-white/[0.08] flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-300 mb-2">
              Inspector Studio
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
              Graph Compliance Workbench
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Algorithm switch */}
            <div className="inline-flex rounded-full border border-white/[0.12] p-0.5">
              {(['BFS', 'DIJKSTRA'] as const).map((algo) => (
                <button
                  key={algo}
                  onClick={() => {
                    setAlgorithm(algo);
                    if (selectedDemo) runDemo(selectedDemo, algo);
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-mono transition-colors ${
                    algorithm === algo
                      ? 'bg-white text-black font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {algo}
                </button>
              ))}
            </div>

            <button
              onClick={toggleCamera}
              className="px-4 py-2 rounded-full border border-white/[0.14] hover:border-white/30 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors"
            >
              {cameraOpen ? <X className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5 text-cyan-300" />}
              {cameraOpen ? 'Close' : 'Webcam'}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) runFileUpload(file);
                e.target.value = '';
              }}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 rounded-full bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Photo
            </button>
          </div>
        </div>

        {/* Horizontally scrollable demo tabs on mobile */}
        <div className="py-4 border-b border-white/[0.08] flex items-center gap-5 overflow-x-auto no-scrollbar">
          {DEMO_SCENARIOS.map((s) => (
            <button
              key={s.id}
              onClick={() => runDemo(s.id)}
              className={`text-xs sm:text-sm font-medium whitespace-nowrap pb-1 border-b-2 transition-colors ${
                selectedDemo === s.id
                  ? 'border-cyan-300 text-white'
                  : 'border-transparent text-slate-500 hover:text-slate-200'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Live webcam alignment drawer */}
        {cameraOpen && (
          <div className="py-6 border-b border-white/[0.08] flex flex-col items-center gap-4">
            <div className="relative w-full max-w-3xl rounded-2xl overflow-hidden bg-black border border-white/[0.12]">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-auto block" />
              {/* Subtle alignment reticle */}
              <div className="pointer-events-none absolute inset-4 border border-dashed border-cyan-300/40 rounded-lg flex items-start justify-between p-2.5 text-[10px] font-mono text-cyan-200/80">
                <span>ALIGN BOARD INSIDE FRAME</span>
                <span>BRIGHT CABLE ON DARK BG</span>
              </div>
            </div>
            <button
              onClick={captureFrame}
              className="px-6 py-2.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-sm font-semibold"
            >
              Capture &amp; Inspect
            </button>
          </div>
        )}

        {error && (
          <div className="mt-5 py-3 px-4 rounded-xl bg-red-500/10 border border-red-400/30 text-sm text-red-200 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Open 2-column workbench (no nested box soup) */}
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12">
          {/* Left: Optical Viewport */}
          <div className="lg:col-span-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
                {(['overlay', 'original', 'mask', 'skeleton'] as const).map((layer) => (
                  <button
                    key={layer}
                    onClick={() => setActiveLayer(layer)}
                    className={`text-xs font-mono uppercase tracking-wider pb-1 border-b transition-colors whitespace-nowrap ${
                      activeLayer === layer
                        ? 'text-white border-white'
                        : 'text-slate-500 border-transparent hover:text-slate-300'
                    }`}
                  >
                    {layer}
                  </button>
                ))}
              </div>
              {result && (
                <span className="text-[11px] font-mono text-slate-400">
                  {result.backend} · <span className="text-cyan-300">{result.inferenceMs} ms</span>
                </span>
              )}
            </div>

            <div className="relative bg-[#080b10] rounded-2xl overflow-hidden border border-white/[0.08] aspect-[16/9] flex items-center justify-center">
              {loading && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/55 backdrop-blur-sm">
                  <span className="inline-flex items-center gap-2 text-xs font-mono text-cyan-200">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Inspecting…
                  </span>
                </div>
              )}
              {activeImage ? (
                <img
                  src={activeImage}
                  alt={`HarnessLint ${activeLayer} layer`}
                  className="w-full h-full object-contain transition-opacity duration-150"
                />
              ) : (
                <span className="text-xs font-mono text-slate-500">No frame loaded</span>
              )}
            </div>

            {/* Stage Latency Breakdown (open rows) */}
            {result && (
              <div className="pt-4 border-t border-white/[0.08]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-xs font-mono">
                  <span className="text-slate-400 uppercase tracking-wider">Stage Timing</span>
                  <div className="flex items-center gap-4">
                    <span className="text-slate-500">
                      CV <strong className="text-cyan-300">{result.inferenceMs} ms</strong>
                    </span>
                    <span className="text-slate-500">
                      E2E{' '}
                      <strong className="text-emerald-300">
                        {result.apiLatencyMs ?? result.timings.total_ms} ms
                      </strong>
                    </span>
                  </div>
                </div>
                <div className="space-y-2.5">
                  {timingBars.map((b) => (
                    <div
                      key={b.label}
                      className="grid grid-cols-12 items-center gap-3 text-[11px] font-mono"
                    >
                      <span className="col-span-3 sm:col-span-2 text-slate-500">{b.label}</span>
                      <div className="col-span-6 sm:col-span-8 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${b.color} transition-all duration-500`}
                          style={{ width: `${Math.max(3, (b.ms / maxTiming) * 100)}%` }}
                        />
                      </div>
                      <span className="col-span-3 sm:col-span-2 text-right text-slate-300">
                        {b.ms.toFixed(1)} ms
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Clean open telemetry column */}
          <div className="lg:col-span-4 space-y-8">
            {result && (
              <>
                <div className="pb-6 border-b border-white/[0.08]">
                  <div className="flex items-center justify-between mb-4">
                    <span
                      className={`inline-flex items-center gap-1.5 text-sm font-mono font-bold ${
                        result.status === 'PASS' ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {result.status === 'PASS' ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <AlertTriangle className="h-4 w-4" />
                      )}
                      {result.status}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      #{result.inspection_id}
                    </span>
                  </div>

                  <div className="space-y-3 text-xs font-mono">
                    <div>
                      <span className="block text-[10px] text-slate-500 mb-1">EXPECTED</span>
                      <span className="text-slate-300 leading-relaxed">
                        {result.expectedRoute.join(' → ')}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-500 mb-1">OBSERVED</span>
                      <span
                        className={
                          result.status === 'PASS' ? 'text-emerald-300' : 'text-red-300'
                        }
                      >
                        {result.route.length ? result.route.join(' → ') : 'DISCONNECTED'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Violations */}
                <div className="pb-6 border-b border-white/[0.08]">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mb-3">
                    Violations ({result.violations.length})
                  </p>
                  {result.violations.length === 0 ? (
                    <p className="text-sm text-emerald-300/90">
                      All routing rules satisfied.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {result.violations.map((v, i) => (
                        <div key={i} className="border-l-2 border-red-400 pl-3.5 py-0.5 text-xs">
                          <div className="flex items-center justify-between font-mono font-semibold text-red-300">
                            <span>{v.type}</span>
                            <span className="text-[10px] text-slate-400">
                              {Math.round(v.confidence * 100)}%
                            </span>
                          </div>
                          <p className="mt-1 text-slate-300 leading-snug">{v.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Pixel Graph Stats */}
                <div className="pb-6 border-b border-white/[0.08]">
                  <div className="flex items-center justify-between mb-3 text-[10px] font-mono uppercase tracking-wider">
                    <span className="text-slate-500">Pixel Graph</span>
                    <span className="text-cyan-300">{result.graphStats.time_complexity}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-y-2.5 gap-x-6 text-xs font-mono">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Vertices</span>
                      <span className="text-white">{result.graphStats.vertices}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Edges</span>
                      <span className="text-white">{result.graphStats.edges}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Endpoints</span>
                      <span className="text-white">{result.graphStats.endpoints}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Junctions</span>
                      <span className="text-white">{result.graphStats.junctions}</span>
                    </div>
                  </div>
                </div>

                {/* Copyable JSON */}
                <div className="pb-6 border-b border-white/[0.08]">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      JSON Output
                    </span>
                    <button
                      onClick={copyJson}
                      className="text-[11px] font-mono text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1"
                    >
                      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="p-3.5 rounded-xl bg-[#040507] border border-white/[0.07] text-[11px] font-mono text-slate-300 max-h-48 overflow-auto leading-relaxed">
                    {JSON.stringify(
                      {
                        status: result.status,
                        route: result.route,
                        expectedRoute: result.expectedRoute,
                        violations: result.violations,
                        inferenceMs: result.inferenceMs,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </div>
              </>
            )}

            {/* Recent history */}
            {history.length > 0 && (
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mb-3">
                  Recent Runs
                </p>
                <div className="divide-y divide-white/[0.07] max-h-44 overflow-y-auto pr-2">
                  {history.slice(0, 8).map((item) => (
                    <button
                      key={item.id}
                      onClick={() => loadHistoryItem(item.id)}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-xs font-mono hover:text-white transition-colors"
                    >
                      <span className="truncate text-slate-400 text-left">{item.source}</span>
                      <span
                        className={`shrink-0 font-semibold ${
                          item.status === 'PASS' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {item.status}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
