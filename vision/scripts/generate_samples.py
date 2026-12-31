"""Generate realistic industrial workbench wiring-harness sample images.

These images are real raster inputs designed to run through the full CV pipeline
(HSV/YOLO segmentation -> morphological cleanup -> skeletonize -> RouteGraph ->
BFS/Dijkstra -> ComplianceEngine).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import List, Tuple

import cv2
import numpy as np

ROOT_DIR = Path(__file__).resolve().parents[2]
CONFIG_PATH = ROOT_DIR / "configs" / "harness-v1.json"
DEMO_DIR = ROOT_DIR / "demo"


def catmull_rom_spline(
    points: List[Tuple[float, float]], samples_per_seg: int = 36
) -> np.ndarray:
    if len(points) < 2:
        return np.array(points, dtype=np.int32)
    pts = [points[0]] + points + [points[-1]]
    out: List[Tuple[float, float]] = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[i + 1], pts[i + 2]
        for s in range(samples_per_seg):
            t = s / samples_per_seg
            t2, t3 = t * t, t * t * t
            x = 0.5 * (
                (2 * p1[0])
                + (-p0[0] + p2[0]) * t
                + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
                + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
            )
            y = 0.5 * (
                (2 * p1[1])
                + (-p0[1] + p2[1]) * t
                + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
            )
            out.append((x, y))
    out.append(points[-1])
    return np.array(out, dtype=np.int32)


def make_board_background(w: int, h: int, seed: int = 42) -> np.ndarray:
    rng = np.random.default_rng(seed)
    # Dark matte anodized engineering board
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    radial = np.hypot((xx - w * 0.42) / (w * 0.68), (yy - h * 0.35) / (h * 0.72))
    vignette = np.clip(1.0 - 0.45 * radial, 0.45, 1.0)

    base = np.zeros((h, w, 3), dtype=np.float32)
    base[:, :, 0] = 28 * vignette + 6
    base[:, :, 1] = 24 * vignette + 5
    base[:, :, 2] = 20 * vignette + 4

    # Fine surface grain (realistic foam/anodized texture)
    noise = rng.normal(0, 2.2, (h, w, 1)).astype(np.float32)
    base = np.clip(base + noise, 0, 255).astype(np.uint8)

    # Subtle engraved precision grid
    step = 48
    for x in range(step, w, step):
        cv2.line(base, (x, 0), (x, h), (38, 34, 30), 1)
    for y in range(step, h, step):
        cv2.line(base, (0, y), (w, y), (38, 34, 30), 1)

    # Mounting holes at corners
    for cx, cy in ((32, 32), (w - 32, 32), (32, h - 32), (w - 32, h - 32)):
        cv2.circle(base, (cx, cy), 10, (55, 52, 48), -1, lineType=cv2.LINE_AA)
        cv2.circle(base, (cx, cy), 5, (14, 13, 12), -1, lineType=cv2.LINE_AA)

    return base


def draw_cable(
    img: np.ndarray,
    curve_pts: np.ndarray,
    color_bgr: Tuple[int, int, int] = (225, 200, 30),  # crisp cyan-teal
    thickness: int = 12,
) -> np.ndarray:
    out = img.copy()
    pts = curve_pts.reshape((-1, 1, 2))

    # Drop shadow
    shadow_pts = (curve_pts + np.array([5, 7])).reshape((-1, 1, 2))
    shadow_layer = out.copy()
    cv2.polylines(shadow_layer, [shadow_pts], False, (6, 6, 8), thickness + 5, lineType=cv2.LINE_AA)
    out = cv2.addWeighted(shadow_layer, 0.55, out, 0.45, 0)

    # Dark jacket edge for contrast
    edge_col = tuple(max(0, int(c * 0.52)) for c in color_bgr)
    cv2.polylines(out, [pts], False, edge_col, thickness + 3, lineType=cv2.LINE_AA)

    # Core saturated cable insulation (clearly segmented by HSV or YOLO)
    cv2.polylines(out, [pts], False, color_bgr, thickness, lineType=cv2.LINE_AA)

    # Specular highlight along cable top
    hi_col = tuple(min(255, int(c * 1.18 + 30)) for c in color_bgr)
    hi_pts = (curve_pts + np.array([-1, -2])).reshape((-1, 1, 2))
    cv2.polylines(out, [hi_pts], False, hi_col, 3, lineType=cv2.LINE_AA)
    return out


def draw_fixture_nodes(img: np.ndarray, nodes_cfg: dict) -> np.ndarray:
    out = img.copy()
    for name, cfg in nodes_cfg.items():
        cx, cy = int(cfg["x"]), int(cfg["y"])
        kind = cfg["kind"]

        if kind in ("start_connector", "end_connector", "wrong_connector"):
            bw, bh = 42, 34
            body_col = (72, 68, 62) if kind != "wrong_connector" else (58, 52, 66)
            border_col = (140, 145, 155) if kind != "wrong_connector" else (95, 85, 125)
            # Shadow
            cv2.rectangle(out, (cx - bw // 2 + 4, cy - bh // 2 + 5), (cx + bw // 2 + 4, cy + bh // 2 + 5), (8, 8, 10), -1)
            # Connector housing
            cv2.rectangle(out, (cx - bw // 2, cy - bh // 2), (cx + bw // 2, cy + bh // 2), body_col, -1)
            cv2.rectangle(out, (cx - bw // 2, cy - bh // 2), (cx + bw // 2, cy + bh // 2), border_col, 2)
            # Brass pins
            for dx in (-10, 0, 10):
                cv2.circle(out, (cx + dx, cy), 3, (110, 195, 225), -1, lineType=cv2.LINE_AA)
            # Small silk-screen label below
            cv2.putText(out, name, (cx - bw // 2 - 2, cy + bh // 2 + 18), cv2.FONT_HERSHEY_SIMPLEX, 0.44, (175, 182, 192), 1, cv2.LINE_AA)
        else:
            # Machined metallic cable clip (drawn subtly underneath/around cable edges)
            cv2.circle(out, (cx, cy), 19, (12, 12, 14), -1, lineType=cv2.LINE_AA)
            cv2.circle(out, (cx, cy), 17, (78, 80, 86), 2, lineType=cv2.LINE_AA)
            cv2.circle(out, (cx, cy), 11, (48, 50, 56), -1, lineType=cv2.LINE_AA)
            # Two mounting screws
            cv2.circle(out, (cx - 14, cy - 10), 2, (165, 170, 178), -1, lineType=cv2.LINE_AA)
            cv2.circle(out, (cx + 14, cy + 10), 2, (165, 170, 178), -1, lineType=cv2.LINE_AA)
            cv2.putText(out, name, (cx - 11, cy - 24), cv2.FONT_HERSHEY_SIMPLEX, 0.46, (175, 182, 192), 1, cv2.LINE_AA)
    return out


def generate_all() -> None:
    DEMO_DIR.mkdir(parents=True, exist_ok=True)
    spec = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    w = spec["board"]["width"]
    h = spec["board"]["height"]
    nodes = spec["nodes"]

    def pt(name: str) -> Tuple[float, float]:
        return (float(nodes[name]["x"]), float(nodes[name]["y"]))

    scenarios = {
        "correct": {
            "seed": 11,
            "color": (228, 204, 28),  # cyan-teal
            "waypoints": [pt("START"), pt("C1"), pt("C2"), pt("C3"), pt("C4"), pt("END")],
        },
        "skipped_clip": {
            "seed": 22,
            "color": (228, 204, 28),  # cyan-teal
            "waypoints": [
                pt("START"),
                pt("C1"),
                pt("C2"),
                (635.0, 315.0),  # deliberately bypasses C3 downward
                pt("C4"),
                pt("END"),
            ],
        },
        "wrong_endpoint": {
            "seed": 33,
            "color": (40, 140, 248),  # bright industrial orange
            "waypoints": [
                pt("START"),
                pt("C1"),
                pt("C2"),
                pt("C3"),
                pt("C4"),
                pt("WRONG_END"),
            ],
        },
        "route_deviation": {
            "seed": 44,
            "color": (228, 204, 28),  # cyan-teal
            "waypoints": [
                pt("START"),
                pt("C1"),
                pt("C2"),
                (475.0, 125.0),  # large slack loop between C2 and C3 (> maxDeviationPx)
                pt("C3"),
                pt("C4"),
                pt("END"),
            ],
        },
    }

    for name, cfg in scenarios.items():
        bg = make_board_background(w, h, seed=cfg["seed"])
        board = draw_fixture_nodes(bg, nodes)
        curve = catmull_rom_spline(cfg["waypoints"], samples_per_seg=40)
        final = draw_cable(board, curve, color_bgr=cfg["color"], thickness=13)
        out_path = DEMO_DIR / f"{name}.png"
        cv2.imwrite(str(out_path), final)
        print(f"Generated {out_path}")


if __name__ == "__main__":
    generate_all()
