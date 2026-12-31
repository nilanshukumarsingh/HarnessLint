"""Evaluate HarnessLint end-to-end compliance accuracy on demo scenarios."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2

ROOT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT_DIR / "vision"))

from app.compliance import ComplianceEngine
from app.inference import PerceptionEngine
from app.preprocessing import clean_cable_mask, prepare_skeleton
from app.route_graph import RouteGraph


EXPECTED = {
    "correct": ("PASS", None),
    "skipped_clip": ("FAIL", "SKIPPED_CLIP"),
    "wrong_endpoint": ("FAIL", "WRONG_ENDPOINT"),
    "route_deviation": ("FAIL", "ROUTE_DEVIATION"),
}


def main() -> None:
    spec = json.loads((ROOT_DIR / "configs" / "harness-v1.json").read_text(encoding="utf-8"))
    perception = PerceptionEngine(model_path=str(ROOT_DIR / "vision" / "models" / "best.pt"))
    engine = ComplianceEngine(spec)

    passed = 0
    total = 0

    print("\n=== HarnessLint Compliance Evaluation ===")
    for name, (exp_status, exp_violation) in EXPECTED.items():
        path = ROOT_DIR / "demo" / f"{name}.png"
        if not path.exists():
            print(f"[SKIP] {name}: missing {path}")
            continue
        total += 1
        img = cv2.imread(str(path), cv2.IMREAD_COLOR)
        mask, backend, conf = perception.segment_cable(img, spec.get("hsvRanges"))
        skel = prepare_skeleton(clean_cable_mask(mask))
        rg = RouteGraph(skel)
        status, route, violations, _, _, _ = engine.inspect(rg, algorithm="BFS", perception_confidence=conf)
        v_types = [v.type for v in violations]
        ok = status == exp_status and (exp_violation is None or exp_violation in v_types)
        if ok:
            passed += 1
        tag = "OK" if ok else "MISMATCH"
        print(f"[{tag}] {name:16s} | status={status} | route={' -> '.join(route)} | violations={v_types} | backend={backend}")

    print(f"\nScore: {passed}/{total} scenarios matched expected topology verdict.\n")
    if passed != total:
        sys.exit(1)


if __name__ == "__main__":
    main()
