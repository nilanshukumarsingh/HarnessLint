"""Pluggable perception backends for HarnessLint.

Separates perception from graph reasoning:
- If `models/best.pt` exists AND `ultralytics` is installed, uses YOLO segmentation.
- Otherwise falls back seamlessly to multi-range HSV cable segmentation so the
  full skeleton -> pixel graph -> BFS/Dijkstra -> compliance pipeline always runs.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict, Tuple

import cv2
import numpy as np


DEFAULT_HSV_RANGES = {
    "cyan": ([82, 70, 60], [118, 255, 255]),
    "orange": ([4, 100, 80], [26, 255, 255]),
    "green": ([40, 70, 60], [80, 255, 255]),
}


class PerceptionEngine:
    """Unified interface returning a raw binary cable mask + backend name."""

    def __init__(self, model_path: str | None = None) -> None:
        self.model_path = model_path or os.getenv("YOLO_MODEL_PATH", "models/best.pt")
        self._yolo = None
        self.backend_name = "classical-hsv-v1"
        self._try_load_yolo()

    def _try_load_yolo(self) -> None:
        path = Path(self.model_path)
        if not path.exists():
            return
        try:
            from ultralytics import YOLO  # type: ignore

            self._yolo = YOLO(str(path))
            self.backend_name = f"yolo-seg ({path.name})"
        except Exception:
            self._yolo = None
            self.backend_name = "classical-hsv-v1"

    def segment_cable(
        self,
        image_bgr: np.ndarray,
        hsv_ranges: Dict[str, Any] | None = None,
    ) -> Tuple[np.ndarray, str, float]:
        """Return (binary_mask_uint8, backend_label, confidence)."""
        if self._yolo is not None:
            return self._segment_yolo(image_bgr)
        return self._segment_hsv(image_bgr, hsv_ranges)

    def _segment_yolo(self, image_bgr: np.ndarray) -> Tuple[np.ndarray, str, float]:
        h, w = image_bgr.shape[:2]
        results = self._yolo.predict(image_bgr, imgsz=512, conf=0.35, verbose=False)
        result = results[0]
        mask = np.zeros((h, w), dtype=np.uint8)
        best_conf = 0.0

        if result.masks is not None and result.boxes is not None:
            classes = result.boxes.cls.cpu().numpy().astype(int)
            confs = result.boxes.conf.cpu().numpy()
            masks_data = result.masks.data.cpu().numpy()
            for idx, cls_id in enumerate(classes):
                if cls_id == 0:  # class 0 == cable
                    resized = cv2.resize(masks_data[idx], (w, h), interpolation=cv2.INTER_NEAREST)
                    mask = np.maximum(mask, (resized > 0.5).astype(np.uint8) * 255)
                    best_conf = max(best_conf, float(confs[idx]))

        if np.count_nonzero(mask) < 100:
            # If trained model missed the cable completely, return empty mask honestly
            return mask, self.backend_name, best_conf
        return mask, self.backend_name, best_conf or 0.9

    def _segment_hsv(
        self,
        image_bgr: np.ndarray,
        hsv_ranges: Dict[str, Any] | None = None,
    ) -> Tuple[np.ndarray, str, float]:
        hsv = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2HSV)
        ranges = hsv_ranges or DEFAULT_HSV_RANGES

        # Score each configured cable hue and pick the dominant clean cable color
        best_mask = np.zeros(image_bgr.shape[:2], dtype=np.uint8)
        best_count = 0
        best_color = "cyan"

        for color_name, spec in ranges.items():
            if color_name == "comment":
                continue
            if isinstance(spec, dict):
                lower = np.array(spec["lower"], dtype=np.uint8)
                upper = np.array(spec["upper"], dtype=np.uint8)
            else:
                lower = np.array(spec[0], dtype=np.uint8)
                upper = np.array(spec[1], dtype=np.uint8)

            cand = cv2.inRange(hsv, lower, upper)
            count = int(np.count_nonzero(cand))
            if count > best_count:
                best_count = count
                best_mask = cand
                best_color = color_name

        h, w = image_bgr.shape[:2]
        coverage = best_count / float(max(h * w, 1))
        # Reasonable heuristic confidence for single-color high-contrast cable mask
        confidence = min(0.98, max(0.45, 0.78 + min(coverage, 0.08) * 2.4))
        return best_mask, f"classical-hsv ({best_color})", round(confidence, 3)
