export interface NodePoint {
  label: string;
  kind: string;
  x: number;
  y: number;
  radius: number;
  observed_distance_px?: number | null;
  visited: boolean;
  order_index?: number | null;
}

export interface RouteViolation {
  type:
    | 'SKIPPED_CLIP'
    | 'WRONG_ENDPOINT'
    | 'ORDER_ERROR'
    | 'ROUTE_DEVIATION'
    | 'DISCONNECTED_ROUTE'
    | 'MISSING_NODE';
  node?: string | null;
  segment?: string | null;
  deviation_px?: number | null;
  confidence: number;
  message: string;
}

export interface SegmentDeviation {
  segment: string;
  from_node: string;
  to_node: string;
  max_deviation_px: number;
  mean_deviation_px: number;
  exceeded: boolean;
}

export interface GraphStats {
  vertices: number;
  edges: number;
  endpoints: number;
  junctions: number;
  components: number;
  algorithm: string;
  path_length_px: number;
  time_complexity: string;
}

export interface StageTimings {
  decode_ms: number;
  segmentation_ms: number;
  skeleton_ms: number;
  graph_ms: number;
  compliance_ms: number;
  render_ms: number;
  total_ms: number;
}

export interface InspectionResult {
  inspection_id: string;
  product: string;
  status: 'PASS' | 'FAIL';
  backend: string;
  algorithm: string;
  route: string[];
  expectedRoute: string[];
  violations: RouteViolation[];
  segmentDeviations: SegmentDeviation[];
  nodes: NodePoint[];
  graphStats: GraphStats;
  timings: StageTimings;
  inferenceMs: number;
  apiLatencyMs?: number;
  source?: string;
  timestamp?: string;
  imageSize: { width: number; height: number };
  layers: {
    original?: string;
    mask?: string;
    skeleton?: string;
    overlay?: string;
  };
  pathPoints: number[][];
  skeletonSample: number[][];
  junctionPoints: number[][];
}

export interface HistoryItem {
  id: string;
  timestamp: string;
  source: string;
  product: string;
  status: 'PASS' | 'FAIL';
  backend: string;
  algorithm: string;
  route: string[];
  expectedRoute: string[];
  violationCount: number;
  violations: RouteViolation[];
  inferenceMs: number;
  apiLatencyMs: number;
}

export interface HealthState {
  status: string;
  vision?: {
    status: string;
    backend?: string;
  };
  storedInspections?: number;
}

export interface BenchmarkResponse {
  hasResults: boolean;
  metrics: {
    timestamp?: string;
    samples?: number;
    device?: string;
    classical_cv?: {
      mean_ms: number;
      p50_ms: number;
      p95_ms: number;
      fps: number;
    };
    models?: Array<{
      runtime: string;
      imgsz: number;
      mean_ms: number;
      p95_ms: number;
      fps: number;
      map50?: number | null;
      model_size_mb?: number | null;
    }>;
  } | null;
}
