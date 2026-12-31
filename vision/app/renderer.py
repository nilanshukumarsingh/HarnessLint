"""Generate clean base64 PNG visualization layers for the React Inspector."""

from __future__ import annotations

import base64
from typing import Dict, List

import cv2
import numpy as np

from .route_graph import Pixel
from .schemas import NodePoint, RouteViolation


def _to_data_url(image_bgr: np.ndarray) -> str:
    ok, buf = cv2.imencode(".png", image_bgr, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    if not ok:
        return ""
    b64 = base64.b64encode(buf.tobytes()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def render_layers(
    image_bgr: np.ndarray,
    clean_mask: np.ndarray,
    skeleton: np.ndarray,
    path_yx: List[Pixel],
    junctions_yx: List[Pixel],
    nodes: List[NodePoint],
    expected_route: List[str],
    violations: List[RouteViolation],
    status: str,
) -> Dict[str, str]:
    """Render 4 crisp visualization layers matching the HarnessLint dark theme."""
    h, w = image_bgr.shape[:2]

    # 1. Original (resized to match inspection space)
    original_url = _to_data_url(image_bgr)

    # 2. Segmentation Mask layer
    mask_canvas = (image_bgr.astype(np.float32) * 0.35).astype(np.uint8)
    cyan_tint = np.zeros_like(image_bgr)
    cyan_tint[:, :] = (238, 211, 34)  # BGR for #22d3ee
    mask_bool = clean_mask > 0
    mask_canvas[mask_bool] = (
        0.35 * image_bgr[mask_bool].astype(np.float32)
        + 0.65 * cyan_tint[mask_bool].astype(np.float32)
    ).astype(np.uint8)
    mask_url = _to_data_url(mask_canvas)

    # 3. 1-pixel Skeleton layer (dilated 1px only for visual legibility on high-DPI)
    skel_canvas = (image_bgr.astype(np.float32) * 0.25).astype(np.uint8)
    skel_u8 = (skeleton.astype(np.uint8)) * 255
    skel_vis = cv2.dilate(skel_u8, np.ones((3, 3), np.uint8), iterations=1)
    skel_canvas[skel_vis > 0] = (255, 245, 160)
    # Mark junctions in amber
    for jy, jx in junctions_yx:
        cv2.circle(skel_canvas, (jx, jy), 5, (11, 158, 245), -1, lineType=cv2.LINE_AA)
    skel_url = _to_data_url(skel_canvas)

    # 4. Full Compliance Overlay
    overlay = image_bgr.copy()
    dim = (overlay.astype(np.float32) * 0.72).astype(np.uint8)
    overlay = dim

    node_map = {n.label: n for n in nodes}
    violated_nodes = {v.node for v in violations if v.node}
    violated_segs = {v.segment for v in violations if v.segment}

    # Draw expected SOP dashed corridor
    for i in range(len(expected_route) - 1):
        a = node_map.get(expected_route[i])
        b = node_map.get(expected_route[i + 1])
        if not a or not b:
            continue
        p0 = (int(a.x), int(a.y))
        p1 = (int(b.x), int(b.y))
        _draw_dashed_line(overlay, p0, p1, (160, 175, 195), 2, 10)

    # Draw traced graph path
    if len(path_yx) >= 2:
        pts = np.array([[x, y] for (y, x) in path_yx], dtype=np.int32).reshape((-1, 1, 2))
        path_color = (129, 185, 16) if status == "PASS" else (68, 68, 239)  # emerald / crimson BGR
        cv2.polylines(overlay, [pts], False, path_color, 5, lineType=cv2.LINE_AA)
        cv2.polylines(overlay, [pts], False, (255, 255, 255), 1, lineType=cv2.LINE_AA)

    # Draw nodes with semantic rings
    for n in nodes:
        cx, cy = int(n.x), int(n.y)
        r = int(n.radius)
        if n.kind == "wrong_connector":
            color = (68, 68, 239) if n.visited else (100, 105, 120)
        elif n.label in violated_nodes:
            color = (68, 68, 239)  # crimson
        elif n.visited:
            color = (129, 185, 16)  # emerald
        else:
            color = (11, 158, 245)  # amber

        cv2.circle(overlay, (cx, cy), r + 6, color, 2, lineType=cv2.LINE_AA)
        cv2.circle(overlay, (cx, cy), 4, (255, 255, 255), -1, lineType=cv2.LINE_AA)

        label_text = n.label
        (tw, th), _ = cv2.getTextSize(label_text, cv2.FONT_HERSHEY_SIMPLEX, 0.48, 1)
        lx = max(6, min(w - tw - 12, cx - tw // 2))
        ly = cy - r - 14 if cy > 50 else cy + r + 24
        cv2.rectangle(overlay, (lx - 5, ly - th - 4), (lx + tw + 5, ly + 4), (12, 16, 23), -1)
        cv2.rectangle(overlay, (lx - 5, ly - th - 4), (lx + tw + 5, ly + 4), color, 1)
        cv2.putText(
            overlay,
            label_text,
            (lx, ly),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.48,
            (240, 244, 248),
            1,
            cv2.LINE_AA,
        )

    # Highlight violated deviation banner text subtly
    if violated_segs:
        badge_text = "DEVIATION: " + ", ".join(sorted(violated_segs))
        cv2.putText(
            overlay,
            badge_text,
            (18, h - 18),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.52,
            (11, 158, 245),
            1,
            cv2.LINE_AA,
        )

    overlay_url = _to_data_url(overlay)

    return {
        "original": original_url,
        "mask": mask_url,
        "skeleton": skel_url,
        "overlay": overlay_url,
    }


def _draw_dashed_line(
    img: np.ndarray,
    pt1: tuple[int, int],
    pt2: tuple[int, int],
    color: tuple[int, int, int],
    thickness: int = 1,
    gap: int = 10,
) -> None:
    dist = float(np.hypot(pt2[0] - pt1[0], pt2[1] - pt1[1]))
    if dist < 1:
        return
    steps = max(1, int(dist // gap))
    for i in range(0, steps, 2):
        t0 = i / steps
        t1 = min(1.0, (i + 1) / steps)
        p0 = (int(pt1[0] + (pt2[0] - pt1[0]) * t0), int(pt1[1] + (pt2[1] - pt1[1]) * t0))
        p1 = (int(pt1[0] + (pt2[0] - pt1[0]) * t1), int(pt1[1] + (pt2[1] - pt1[1]) * t1))
        cv2.line(img, p0, p1, color, thickness, lineType=cv2.LINE_AA)
