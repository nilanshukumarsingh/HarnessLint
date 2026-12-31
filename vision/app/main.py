"""HarnessLint FastAPI Vision Microservice.

Endpoints:
  GET  /health      Service status & active perception backend
  GET  /configs     Available SOP harness configurations
  GET  /demos       Available sample wiring-board images
  POST /inspect     Run full perception -> skeleton -> graph -> compliance pipeline
"""

from __future__ import annotations

import json
import time
import uuid
from pathlib import Path
from typing import Any, Dict, Optional

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .compliance import ComplianceEngine
from .inference import PerceptionEngine
from .preprocessing import clean_cable_mask, prepare_skeleton
from .renderer import render_layers
from .route_graph import RouteGraph
from .schemas import GraphStats, InspectionResponse, StageTimings

ROOT_DIR = Path(__file__).resolve().parents[2]
CONFIGS_DIR = ROOT_DIR / "configs"
DEMO_DIR = ROOT_DIR / "demo"

app = FastAPI(
    title="HarnessLint Vision Service",
    version="1.0.0",
    description="Cable segmentation -> skeletonization -> pixel graph -> SOP compliance engine.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

perception = PerceptionEngine(model_path=str(Path(__file__).resolve().parents[1] / "models" / "best.pt"))


def load_config(config_id: str = "harness-v1") -> Dict[str, Any]:
    path = CONFIGS_DIR / f"{config_id}.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"Config '{config_id}' not found.")
    return json.loads(path.read_text(encoding="utf-8"))


@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "harnesslint-vision",
        "backend": perception.backend_name,
        "configs": sorted(p.stem for p in CONFIGS_DIR.glob("*.json")),
    }


@app.get("/configs")
def list_configs() -> list[Dict[str, Any]]:
    configs = []
    for path in sorted(CONFIGS_DIR.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        data["id"] = path.stem
        configs.append(data)
    return configs


@app.get("/demos")
def list_demos() -> list[Dict[str, str]]:
    if not DEMO_DIR.exists():
        return []
    demos = []
    for p in sorted(DEMO_DIR.glob("*.png")) + sorted(DEMO_DIR.glob("*.jpg")):
        demos.append({"id": p.stem, "filename": p.name, "path": str(p)})
    return demos


@app.post("/inspect", response_model=InspectionResponse)
async def inspect(
    file: Optional[UploadFile] = File(default=None),
    demo_id: Optional[str] = Form(default=None),
    config_id: str = Form(default="harness-v1"),
    algorithm: str = Form(default="BFS"),
) -> InspectionResponse:
    t_start = time.perf_counter()

    # 1. Load & decode image
    if file is not None:
        raw = await file.read()
        image = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    elif demo_id:
        demo_path = DEMO_DIR / f"{demo_id}.png"
        if not demo_path.exists():
            demo_path = DEMO_DIR / f"{demo_id}.jpg"
        if not demo_path.exists():
            raise HTTPException(status_code=404, detail=f"Demo scenario '{demo_id}' not found.")
        image = cv2.imread(str(demo_path), cv2.IMREAD_COLOR)
    else:
        raise HTTPException(status_code=400, detail="Provide either an image file or demo_id.")

    if image is None:
        raise HTTPException(status_code=400, detail="Could not decode input image.")

    spec = load_config(config_id)
    target_w = int(spec.get("board", {}).get("width", 960))
    target_h = int(spec.get("board", {}).get("height", 540))
    if image.shape[1] != target_w or image.shape[0] != target_h:
        image = cv2.resize(image, (target_w, target_h), interpolation=cv2.INTER_AREA)
    t_decode = time.perf_counter()

    # 2. Perception (YOLO-seg if present, otherwise multi-range HSV)
    raw_mask, backend_label, confidence = perception.segment_cable(
        image, hsv_ranges=spec.get("hsvRanges")
    )
    clean_mask = clean_cable_mask(raw_mask)
    t_seg = time.perf_counter()

    # 3. Skeletonization (1-pixel centerline)
    skeleton = prepare_skeleton(clean_mask)
    t_skel = time.perf_counter()

    # 4. Pixel graph construction & traversal
    route_graph = RouteGraph(skeleton)
    components = route_graph.connected_components()
    endpoints = route_graph.endpoints()
    junctions = route_graph.junctions()
    t_graph = time.perf_counter()

    # 5. Deterministic SOP compliance check
    algo = algorithm.upper() if algorithm.upper() in ("BFS", "DIJKSTRA") else "BFS"
    engine = ComplianceEngine(spec)
    status, observed_route, violations, seg_devs, node_points, path_yx = engine.inspect(
        route_graph,
        algorithm=algo,
        perception_confidence=confidence,
    )
    t_comp = time.perf_counter()

    # 6. Render base64 visualization layers
    layers = render_layers(
        image_bgr=image,
        clean_mask=clean_mask,
        skeleton=skeleton,
        path_yx=path_yx,
        junctions_yx=junctions,
        nodes=node_points,
        expected_route=engine.expected_route,
        violations=violations,
        status=status,
    )
    t_render = time.perf_counter()

    timings = StageTimings(
        decode_ms=round((t_decode - t_start) * 1000, 2),
        segmentation_ms=round((t_seg - t_decode) * 1000, 2),
        skeleton_ms=round((t_skel - t_seg) * 1000, 2),
        graph_ms=round((t_graph - t_skel) * 1000, 2),
        compliance_ms=round((t_comp - t_graph) * 1000, 2),
        render_ms=round((t_render - t_comp) * 1000, 2),
        total_ms=round((t_render - t_start) * 1000, 2),
    )

    # Subsample skeleton & path for lightweight interactive SVG/Canvas inspection
    step_p = max(1, len(path_yx) // 180)
    path_xy = [[int(x), int(y)] for (y, x) in path_yx[::step_p]]
    if path_yx and path_xy[-1] != [int(path_yx[-1][1]), int(path_yx[-1][0])]:
        path_xy.append([int(path_yx[-1][1]), int(path_yx[-1][0])])

    skel_ys, skel_xs = np.nonzero(skeleton)
    step_s = max(1, len(skel_xs) // 420)
    skel_xy = [[int(x), int(y)] for x, y in zip(skel_xs[::step_s], skel_ys[::step_s])]
    junc_xy = [[int(x), int(y)] for (y, x) in junctions[:80]]

    return InspectionResponse(
        inspection_id=str(uuid.uuid4())[:8],
        product=engine.product,
        status=status,  # type: ignore[arg-type]
        backend=backend_label,
        algorithm=algo,
        route=observed_route,
        expectedRoute=engine.expected_route,
        violations=violations,
        segmentDeviations=seg_devs,
        nodes=node_points,
        graphStats=GraphStats(
            vertices=len(route_graph.graph),
            edges=route_graph.edge_count,
            endpoints=len(endpoints),
            junctions=len(junctions),
            components=len(components),
            algorithm=algo,
            path_length_px=len(path_yx),
            time_complexity="O(V + E)" if algo == "BFS" else "O((V + E) log V)",
        ),
        timings=timings,
        inferenceMs=round((t_comp - t_decode) * 1000, 2),
        imageSize={"width": target_w, "height": target_h},
        layers=layers,
        pathPoints=path_xy,
        skeletonSample=skel_xy,
        junctionPoints=junc_xy,
    )
