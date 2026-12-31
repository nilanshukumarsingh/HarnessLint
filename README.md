# HarnessLint — Graph-Based Visual Cable Routing Compliance

> **ESLint for physical wiring.**  
> HarnessLint converts a flexible cable mask from a single RGB image into an explicit pixel graph and validates its physical routing topology against a versioned JSON SOP specification—explaining *why* a route failed rather than returning only a binary classification.

## Architecture

```text
React UI (Landing + Verlet Physics Lab + Live Inspector)
        │  /api/*
        ▼
NestJS API Gateway (:3000)
        │  HTTP multipart
        ▼
Python Vision Service — FastAPI (:8001)
   ├── Perception (pluggable YOLO11n-seg or classical multi-range HSV)
   ├── Morphological cleanup & 1-px skeletonization (OpenCV + scikit-image)
   ├── Explicit 8-connected pixel graph (adjacency list, BFS / Dijkstra)
   └── Deterministic SOP Compliance Engine (configs/harness-v1.json)
```

## Quick Start (Local Development)

### 1. Generate realistic sample wiring-harness boards
```bash
python vision/scripts/generate_samples.py
```

### 2. Evaluate compliance & run honest latency benchmarks
```bash
python training/evaluate.py
python training/benchmark.py
```

### 3. Start the 3 services
```bash
# Terminal 1 — Python Vision Service
python -m uvicorn app.main:app --app-dir vision --host 0.0.0.0 --port 8001 --reload

# Terminal 2 — NestJS API Gateway
cd backend && npm run start:dev

# Terminal 3 — React Frontend
cd frontend && npm run dev
```

Open `http://localhost:5173`.

## Docker Compose

```bash
docker compose up --build
```

## Failure Taxonomy

| Violation | Meaning |
|---|---|
| `SKIPPED_CLIP` | Required retaining clip was not traversed by the cable skeleton |
| `WRONG_ENDPOINT` | Cable terminated at an alternate/wrong connector |
| `ORDER_ERROR` | Retaining clips were traversed out of expected SOP sequence |
| `ROUTE_DEVIATION` | Segment perpendicular deviation exceeded `maxDeviationPx` |
| `DISCONNECTED_ROUTE` | Broken skeleton / no continuous path between START and END |
| `MISSING_NODE` | Required connector endpoint was not reached within tolerance |

## Training & ONNX Export

```bash
python training/train.py --data dataset/harness.yaml --epochs 40 --imgsz 512
python training/export_onnx.py --model vision/models/best.pt --imgsz 512 416 320
```

## Benchmarks

Benchmarks are measured dynamically by `python training/benchmark.py` and written to `results/metrics.json` and `results/benchmarks.csv` (zero fabricated values). Run the script on your target machine to populate the live Benchmarks card in the web app.

## Licensing Note

Ultralytics YOLO is distributed under AGPL-3.0 (with separate Enterprise licensing for proprietary commercial software). HarnessLint cleanly decouples perception behind `PerceptionEngine` and ships with a classical HSV backend so the full graph compliance pipeline runs without requiring Ultralytics weights.
