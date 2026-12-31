from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field


class NodePoint(BaseModel):
    label: str
    kind: str
    x: float
    y: float
    radius: float = 24.0
    observed_distance_px: Optional[float] = None
    visited: bool = False
    order_index: Optional[int] = None


class RouteViolation(BaseModel):
    type: Literal[
        "SKIPPED_CLIP",
        "WRONG_ENDPOINT",
        "ORDER_ERROR",
        "ROUTE_DEVIATION",
        "DISCONNECTED_ROUTE",
        "MISSING_NODE",
    ]
    node: Optional[str] = None
    segment: Optional[str] = None
    deviation_px: Optional[float] = None
    confidence: float = Field(default=0.95, ge=0.0, le=1.0)
    message: str


class GraphStats(BaseModel):
    vertices: int
    edges: int
    endpoints: int
    junctions: int
    components: int
    algorithm: str = "BFS"
    path_length_px: int = 0
    time_complexity: str = "O(V + E)"


class StageTimings(BaseModel):
    decode_ms: float
    segmentation_ms: float
    skeleton_ms: float
    graph_ms: float
    compliance_ms: float
    render_ms: float
    total_ms: float


class SegmentDeviation(BaseModel):
    segment: str
    from_node: str
    to_node: str
    max_deviation_px: float
    mean_deviation_px: float
    exceeded: bool


class InspectionResponse(BaseModel):
    inspection_id: str
    product: str
    status: Literal["PASS", "FAIL"]
    backend: str
    algorithm: str
    route: list[str]
    expectedRoute: list[str]
    violations: list[RouteViolation]
    segmentDeviations: list[SegmentDeviation]
    nodes: list[NodePoint]
    graphStats: GraphStats
    timings: StageTimings
    inferenceMs: float
    imageSize: dict[str, int]
    layers: dict[str, str] = Field(
        default_factory=dict,
        description="Base64-encoded PNG data URLs for overlay visualization layers.",
    )
    pathPoints: list[list[int]] = Field(default_factory=list)
    skeletonSample: list[list[int]] = Field(default_factory=list)
    junctionPoints: list[list[int]] = Field(default_factory=list)
