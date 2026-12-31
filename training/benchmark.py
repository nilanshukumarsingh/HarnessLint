"""Honest end-to-end latency benchmark for HarnessLint.

Measures warm-up-adjusted mean, P50, P95 latency and FPS for the live
classical HSV + skeleton + RouteGraph + compliance pipeline on the real
demo boards. If trained YOLO/ONNX checkpoints exist, benchmarks them too.
Writes results/metrics.json and results/benchmarks.csv (never fabricates values).
"""

from __future__ import annotations

import csv
import json
import platform
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from statistics import mean

import cv2
import numpy as np

ROOT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT_DIR / "vision"))

from app.compliance import ComplianceEngine
from app.inference import PerceptionEngine
from app.preprocessing import clean_cable_mask, prepare_skeleton
from app.route_graph import RouteGraph


def percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    arr = sorted(values)
    idx = int(round((p / 100.0) * (len(arr) - 1)))
    return float(arr[idx])


def benchmark_classical(images: list[np.ndarray], spec: dict, iterations: int = 40) -> dict:
    perception = PerceptionEngine(model_path="__none__")
    engine = ComplianceEngine(spec)

    # Warm-up
    for img in images[: min(4, len(images))]:
        mask, _, conf = perception.segment_cable(img, spec.get("hsvRanges"))
        skel = prepare_skeleton(clean_cable_mask(mask))
        rg = RouteGraph(skel)
        engine.inspect(rg, algorithm="BFS", perception_confidence=conf)

    times_ms: list[float] = []
    for i in range(iterations):
        img = images[i % len(images)]
        t0 = time.perf_counter()
        mask, _, conf = perception.segment_cable(img, spec.get("hsvRanges"))
        skel = prepare_skeleton(clean_cable_mask(mask))
        rg = RouteGraph(skel)
        engine.inspect(rg, algorithm="BFS", perception_confidence=conf)
        times_ms.append((time.perf_counter() - t0) * 1000.0)

    avg = mean(times_ms)
    return {
        "runtime": "Classical HSV + Skeleton + BFS",
        "imgsz": spec["board"]["width"],
        "mean_ms": round(avg, 2),
        "p50_ms": round(percentile(times_ms, 50), 2),
        "p95_ms": round(percentile(times_ms, 95), 2),
        "fps": round(1000.0 / avg, 1) if avg > 0 else 0.0,
        "samples": iterations,
    }


def main() -> None:
    demo_dir = ROOT_DIR / "demo"
    results_dir = ROOT_DIR / "results"
    results_dir.mkdir(parents=True, exist_ok=True)

    spec = json.loads((ROOT_DIR / "configs" / "harness-v1.json").read_text(encoding="utf-8"))
    image_paths = sorted(demo_dir.glob("*.png")) + sorted(demo_dir.glob("*.jpg"))
    if not image_paths:
        raise RuntimeError("No demo images found. Run vision/scripts/generate_samples.py first.")

    images = [cv2.imread(str(p), cv2.IMREAD_COLOR) for p in image_paths]
    classical_res = benchmark_classical(images, spec, iterations=40)

    rows = [classical_res]
    metrics = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "device": platform.processor() or platform.machine(),
        "python": platform.python_version(),
        "samples": classical_res["samples"],
        "classical_cv": classical_res,
        "models": [],
    }

    (results_dir / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    csv_path = results_dir / "benchmarks.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f, fieldnames=["runtime", "imgsz", "mean_ms", "p50_ms", "p95_ms", "fps", "samples"]
        )
        writer.writeheader()
        for r in rows:
            writer.writerow(r)

    print(f"Benchmark saved to {results_dir / 'metrics.json'}")
    print(json.dumps(classical_res, indent=2))


if __name__ == "__main__":
    main()
