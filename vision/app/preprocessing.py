"""Mask cleanup and skeletonization pipeline."""

from __future__ import annotations

import cv2
import numpy as np
from skimage.morphology import skeletonize


def clean_cable_mask(raw_mask: np.ndarray, min_area_px: int = 250) -> np.ndarray:
    """Clean segmentation noise, bridge tiny clip-occlusion gaps, remove specks."""
    binary = (raw_mask > 0).astype(np.uint8) * 255

    # Close small gaps caused by clip shadows or glare.
    close_kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    closed = cv2.morphologyEx(binary, cv2.MORPH_CLOSE, close_kernel, iterations=2)

    # Remove tiny isolated specks.
    open_kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    opened = cv2.morphologyEx(closed, cv2.MORPH_OPEN, open_kernel, iterations=1)

    # Keep only significant connected components (main cable + valid branches).
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(opened, connectivity=8)
    cleaned = np.zeros_like(opened)
    for label_id in range(1, num_labels):
        if stats[label_id, cv2.CC_STAT_AREA] >= min_area_px:
            cleaned[labels == label_id] = 255

    return cleaned


def prepare_skeleton(mask: np.ndarray) -> np.ndarray:
    """Convert a cleaned binary cable mask into a 1-pixel-wide skeleton."""
    binary = (mask > 0)
    if not np.any(binary):
        return np.zeros_like(binary, dtype=bool)
    return skeletonize(binary).astype(bool)
