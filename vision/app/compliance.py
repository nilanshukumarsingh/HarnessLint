"""Deterministic graph-to-SOP compliance engine."""

from __future__ import annotations

import math
from typing import Any, Dict, List, Tuple

from .route_graph import Pixel, RouteGraph, max_perpendicular_deviation
from .schemas import NodePoint, RouteViolation, SegmentDeviation


class ComplianceEngine:
    """Evaluates an observed skeleton RouteGraph against an expected SOP spec."""

    def __init__(self, spec: Dict[str, Any]) -> None:
        self.spec = spec
        self.product: str = spec.get("product", "demo-harness-v1")
        self.expected_route: List[str] = list(spec["route"])
        self.nodes_cfg: Dict[str, Dict[str, Any]] = spec["nodes"]
        self.alternate_endpoints: List[str] = list(spec.get("alternateEndpoints", []))
        self.max_deviation_px: float = float(spec.get("maxDeviationPx", 35.0))
        self.clip_tolerance_px: float = float(spec.get("clipTolerancePx", 34.0))
        self.endpoint_tolerance_px: float = float(spec.get("endpointTolerancePx", 48.0))

    def inspect(
        self,
        route_graph: RouteGraph,
        algorithm: str = "BFS",
        perception_confidence: float = 0.93,
    ) -> Tuple[
        str,
        List[str],
        List[RouteViolation],
        List[SegmentDeviation],
        List[NodePoint],
        List[Pixel],
    ]:
        violations: List[RouteViolation] = []
        segment_devs: List[SegmentDeviation] = []

        if not route_graph.graph:
            violations.append(
                RouteViolation(
                    type="DISCONNECTED_ROUTE",
                    confidence=0.99,
                    message="No cable skeleton detected in the inspection frame.",
                )
            )
            node_points = [
                NodePoint(
                    label=name,
                    kind=cfg.get("kind", "clip"),
                    x=float(cfg["x"]),
                    y=float(cfg["y"]),
                    radius=float(cfg.get("radius", 24)),
                    visited=False,
                )
                for name, cfg in self.nodes_cfg.items()
            ]
            return "FAIL", [], violations, segment_devs, node_points, []

        start_name = self.expected_route[0]
        expected_end_name = self.expected_route[-1]
        start_cfg = self.nodes_cfg[start_name]
        end_cfg = self.nodes_cfg[expected_end_name]

        start_px, start_dist = route_graph.nearest_node((start_cfg["x"], start_cfg["y"]))
        end_px, end_dist = route_graph.nearest_node((end_cfg["x"], end_cfg["y"]))

        # Check alternate / wrong endpoints
        actual_end_name = expected_end_name
        actual_end_px = end_px
        actual_end_dist = end_dist

        for alt_name in self.alternate_endpoints:
            alt_cfg = self.nodes_cfg.get(alt_name)
            if not alt_cfg:
                continue
            alt_px, alt_dist = route_graph.nearest_node((alt_cfg["x"], alt_cfg["y"]))
            if alt_dist <= self.endpoint_tolerance_px and alt_dist < actual_end_dist:
                actual_end_name = alt_name
                actual_end_px = alt_px
                actual_end_dist = alt_dist

        wrong_endpoint_detected = actual_end_name != expected_end_name

        # Build candidate clips (exclude start and endpoints)
        clip_candidates: Dict[str, Tuple[float, float]] = {}
        for name in self.expected_route[1:-1]:
            cfg = self.nodes_cfg[name]
            clip_candidates[name] = (float(cfg["x"]), float(cfg["y"]))

        path: List[Pixel] = []
        clip_hits: Dict[str, Tuple[int, float]] = {}

        if start_px is not None and actual_end_px is not None:
            path, clip_hits = route_graph.path_order_along_cable(
                start_px,
                actual_end_px,
                clip_candidates,
                clip_tolerance_px=self.clip_tolerance_px,
                algorithm=algorithm,
            )

        if not path:
            violations.append(
                RouteViolation(
                    type="DISCONNECTED_ROUTE",
                    segment=f"{start_name} -> {actual_end_name}",
                    confidence=0.96,
                    message=f"Cable skeleton is disconnected between {start_name} and {actual_end_name}.",
                )
            )

        # Build observed route in path traversal order
        observed_route: List[str] = []
        if start_dist <= self.endpoint_tolerance_px and path:
            observed_route.append(start_name)

        ordered_clips = sorted(clip_hits.items(), key=lambda kv: kv[1][0])
        for clip_name, _ in ordered_clips:
            observed_route.append(clip_name)

        if path and actual_end_dist <= self.endpoint_tolerance_px:
            observed_route.append(actual_end_name)

        # Detect missing START
        if start_dist > self.endpoint_tolerance_px:
            violations.append(
                RouteViolation(
                    type="MISSING_NODE",
                    node=start_name,
                    confidence=round(perception_confidence, 2),
                    message=f"Cable does not terminate at {start_name} (gap {start_dist:.1f} px).",
                )
            )

        # Detect skipped clips
        for expected_clip in self.expected_route[1:-1]:
            if expected_clip not in clip_hits:
                cfg = self.nodes_cfg[expected_clip]
                _, dist_to_clip = route_graph.nearest_node((cfg["x"], cfg["y"]))
                violations.append(
                    RouteViolation(
                        type="SKIPPED_CLIP",
                        node=expected_clip,
                        deviation_px=round(dist_to_clip, 1),
                        confidence=round(min(0.98, max(0.75, perception_confidence)), 2),
                        message=f"Cable skipped required clip {expected_clip} (nearest trace {dist_to_clip:.1f} px away).",
                    )
                )

        # Detect wrong endpoint
        if wrong_endpoint_detected:
            violations.append(
                RouteViolation(
                    type="WRONG_ENDPOINT",
                    node=actual_end_name,
                    confidence=0.97,
                    message=f"Cable terminated at {actual_end_name} instead of {expected_end_name}.",
                )
            )
        elif actual_end_dist > self.endpoint_tolerance_px:
            violations.append(
                RouteViolation(
                    type="MISSING_NODE",
                    node=expected_end_name,
                    confidence=round(perception_confidence, 2),
                    message=f"Cable does not reach {expected_end_name} (gap {actual_end_dist:.1f} px).",
                )
            )

        # Detect ordering violations among visited expected clips
        observed_clips_in_expected = [
            n for n in observed_route if n in self.expected_route[1:-1]
        ]
        expected_clips_present = [
            n for n in self.expected_route[1:-1] if n in observed_clips_in_expected
        ]
        if observed_clips_in_expected != expected_clips_present:
            violations.append(
                RouteViolation(
                    type="ORDER_ERROR",
                    confidence=0.94,
                    message=(
                        f"Clips traversed out of SOP order: "
                        f"{' -> '.join(observed_clips_in_expected)} "
                        f"(expected {' -> '.join(expected_clips_present)})."
                    ),
                )
            )

        # Measure per-segment geometric deviation against expected SOP polyline
        if path:
            node_idx: Dict[str, int] = {}
            if start_name in observed_route:
                node_idx[start_name] = 0
            for clip_name, (idx, _) in clip_hits.items():
                node_idx[clip_name] = idx
            if actual_end_name in observed_route:
                node_idx[actual_end_name] = len(path) - 1

            for i in range(len(observed_route) - 1):
                a_name = observed_route[i]
                b_name = observed_route[i + 1]
                if a_name not in node_idx or b_name not in node_idx:
                    continue
                i0, i1 = sorted((node_idx[a_name], node_idx[b_name]))
                seg_path = path[i0 : i1 + 1]
                a_cfg = self.nodes_cfg[a_name]
                b_cfg = self.nodes_cfg[b_name]
                max_dev, mean_dev = max_perpendicular_deviation(
                    seg_path,
                    (float(a_cfg["x"]), float(a_cfg["y"])),
                    (float(b_cfg["x"]), float(b_cfg["y"])),
                )
                exceeded = max_dev > self.max_deviation_px
                seg_label = f"{a_name} -> {b_name}"
                segment_devs.append(
                    SegmentDeviation(
                        segment=seg_label,
                        from_node=a_name,
                        to_node=b_name,
                        max_deviation_px=round(max_dev, 1),
                        mean_deviation_px=round(mean_dev, 1),
                        exceeded=exceeded,
                    )
                )
                if exceeded:
                    violations.append(
                        RouteViolation(
                            type="ROUTE_DEVIATION",
                            segment=seg_label,
                            deviation_px=round(max_dev, 1),
                            confidence=0.95,
                            message=(
                                f"Segment {seg_label} deviates {max_dev:.1f} px from "
                                f"prescribed path (limit {self.max_deviation_px:.0f} px)."
                            ),
                        )
                    )

        # Build node telemetry list
        node_points: List[NodePoint] = []
        for name, cfg in self.nodes_cfg.items():
            _, dist = route_graph.nearest_node((float(cfg["x"]), float(cfg["y"])))
            visited = name in observed_route
            order_idx = observed_route.index(name) if visited else None
            node_points.append(
                NodePoint(
                    label=name,
                    kind=cfg.get("kind", "clip"),
                    x=float(cfg["x"]),
                    y=float(cfg["y"]),
                    radius=float(cfg.get("radius", 24)),
                    observed_distance_px=round(dist, 1) if math.isfinite(dist) else None,
                    visited=visited,
                    order_index=order_idx,
                )
            )

        status = "PASS" if len(violations) == 0 else "FAIL"
        return status, observed_route, violations, segment_devs, node_points, path
