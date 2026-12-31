# HarnessLint — A Visual Linter for Cable Routing and Wiring-Harness Compliance

## The project I would build

After comparing recent industrial-assembly research, wiring-harness vision papers, and public GitHub implementations, I would **not** build another object detector, defect classifier, attendance system, PPE system, or “YOLO detects whether part X exists” project.

Build **HarnessLint**:

> **A camera-based system that converts a physical cable/wiring route into a graph and automatically checks whether the cable follows the required routing specification.**

Think of ESLint, but for physical wiring.

Instead of returning:

```text
cable: 0.91
connector: 0.94
clip: 0.88
```

HarnessLint returns something closer to:

```json
{
  "status": "FAIL",
  "violations": [
    {
      "type": "SKIPPED_CLIP",
      "clip": "C3",
      "confidence": 0.93
    },
    {
      "type": "ROUTE_DEVIATION",
      "segment": "C2 -> C4",
      "deviation_px": 42.7
    }
  ],
  "route": ["START", "C1", "C2", "C4", "END"],
  "expectedRoute": ["START", "C1", "C2", "C3", "C4", "END"],
  "inferenceMs": 31.8
}
```

That distinction matters in an interview. You are no longer saying:

> “I trained YOLO to detect wires.”

You can say:

> “The neural network handles perception, but the application converts the segmentation mask into a topological graph and performs route-compliance reasoning over that graph.”

That gives you four technical layers to discuss: **deep learning, classical CV, graph algorithms, and distributed/backend engineering**.

Wire-harness automation is a real computer-vision problem because wires are deformable rather than rigid objects, and recent reviews describe perception of harnesses and their branches as an unresolved practical challenge for automated assembly. citeturn502021search0turn502021search3 Researchers have separately worked on cable segmentation, connector detection, branch/profile reconstruction, synthetic data, and assembly-error recognition, so the underlying problem is industrially credible rather than a fabricated student use case. citeturn502021search2turn502021search4turn502021search5turn502021search9

The overnight MVP should inspect a **small wiring board** made from cardboard/foam board, colored electrical wire or USB cables, and 4–6 clips. You deliberately create correct and incorrect routes and let the system explain *why* a route failed.

A good demonstration looks like this:

```text
Correct wiring
START → C1 → C2 → C3 → C4 → END
PASS

Move cable around C3
START → C1 → C2 → C4 → END
FAIL: SKIPPED_CLIP C3

Plug into wrong endpoint
START → C1 → C2 → C3 → WRONG_END
FAIL: WRONG_ENDPOINT

Pull cable far away from prescribed path
FAIL: ROUTE_DEVIATION = 61 px
```

That is considerably stronger visually than another detection dashboard because the interviewer can physically move the wire and immediately challenge the system.

## Why it stands out without pretending it is globally novel

There **is** prior research on wiring-harness perception, so you should never claim “nobody has done this before.”

For example, researchers have reconstructed wire-harness branch geometry using 3-D vision, YOLO-based terminal recognition, color segmentation, and curve extraction. citeturn502021search3 The CVF-DLO project reconstructs routes of branched deformable linear objects from multiple camera fields and performs cable-route extraction and B-spline fitting. citeturn502021search7 Another public project generates cable trajectories and grasp points from image pixels using clustering. citeturn502021search6

Other work concentrates on detecting connectors or checking whether specific harness components are assembled correctly. An IEEE study compared deep-learning detectors for automotive harness connectors, while another system used YOLO to inspect relay installation. citeturn502021search5turn502021search1 Research has also demonstrated error recognition for manual cable assembly from synthetically generated training images. citeturn502021search9

That is useful rather than problematic: it gives your project a legitimate research foundation.

Your differentiation is this combination:

| Existing direction | HarnessLint MVP |
|---|---|
| Detect connectors | Detect connectors **and reason about route** |
| Segment cable | Convert mask into a **graph** |
| Reconstruct cable | Compare graph with **expected SOP topology** |
| Detect component presence | Detect **skipped clips / wrong endpoint / route deviation** |
| Robotics-oriented 3-D setup | **Single RGB webcam** |
| Research pipeline | Python vision service + **NestJS API + React UI + Docker** |
| Report accuracy only | Report **accuracy + end-to-end latency** |
| Hard-coded result | Return structured explainable violations |

That makes the defensible claim:

> “The project is not claiming a new computer-vision research algorithm. My contribution is an end-to-end graph-based cable-routing compliance system combining learned perception, topology reconstruction and deployment engineering.”

That is the wording I would use in the interview.

There is also a useful contrast with general assembly-monitoring repositories. Existing systems already combine YOLO with temporal assembly-state reasoning, hand tracking, Transformers or procedure verification. citeturn699589search0turn699589search2turn699589search3 Therefore, simply building “YOLO + assembly monitoring” would not distinguish you much. HarnessLint focuses instead on the topology of a **deformable linear object**, which is a substantially less common student project.

## Technical architecture

Use this architecture:

```text
                    ┌─────────────────────────────┐
                    │        React Client         │
                    │                             │
Camera/image ──────►│ Upload / webcam / overlay   │
                    └──────────────┬──────────────┘
                                   │
                                   ▼
                    ┌─────────────────────────────┐
                    │        NestJS API           │
                    │                             │
                    │ POST /inspections           │
                    │ GET  /inspections/:id       │
                    │ stores results / timing     │
                    └──────────────┬──────────────┘
                                   │ HTTP
                                   ▼
                    ┌─────────────────────────────┐
                    │ Python Vision Service       │
                    │ FastAPI                     │
                    │                             │
                    │ YOLO segmentation           │
                    │        ↓                    │
                    │ mask cleanup                │
                    │        ↓                    │
                    │ skeletonization             │
                    │        ↓                    │
                    │ pixel graph                 │
                    │        ↓                    │
                    │ route reconstruction        │
                    │        ↓                    │
                    │ compliance engine           │
                    └──────────────┬──────────────┘
                                   │
                                   ▼
                            Structured JSON
```

FastAPI directly supports multipart file uploads with `UploadFile`, which makes it appropriate for the small Python inference service. citeturn907493search16turn907493search18 NestJS is designed around modular, testable TypeScript backend architecture and has first-party support for both standard HTTP applications and microservice patterns. citeturn907493search22turn907493search24

For tonight, **do not add Kafka**. Kafka adds no useful signal when you have one inference worker and a handful of requests. If they ask about scaling, explain that inference requests could later become asynchronous jobs using Kafka/RabbitMQ when multiple cameras and workers exist. NestJS already supports event-based microservice transports, so that extension is technically reasonable without pretending you built it. citeturn907493search24

### Vision pipeline

Your neural network has one primary responsibility:

```text
RGB image
      ↓
YOLO segmentation
      ↓
cable mask + clip/connector locations
```

Then computer vision takes over:

```text
binary cable mask

        ↓ morphological cleanup

clean cable mask

        ↓ skeletonization

1-pixel-wide centerline

        ↓ graph creation

pixel/node graph

        ↓ nearest clip association

START → C1 → C2 → C4 → END

        ↓ compare with SOP

expected:
START → C1 → C2 → C3 → C4 → END

        ↓

SKIPPED_CLIP: C3
```

This graph step is your strongest DSA talking point.

Represent the skeleton as:

```python
Graph = dict[Pixel, list[Pixel]]
Pixel = tuple[int, int]
```

A skeleton pixel becomes a vertex.

For each pixel, inspect its eight neighbors:

```text
↖ ↑ ↗
← X →
↙ ↓ ↘
```

Any neighboring skeleton pixel gets an edge.

Degree approximately means:

```text
degree 1     → endpoint
degree 2     → normal cable section
degree >= 3  → branch/junction candidate
```

Then use BFS or Dijkstra to find the cable path between connector locations.

This is much better than adding DSA artificially just because the JD says DSA.

### Compliance rules

Store the expected harness specification as JSON:

```json
{
  "product": "demo-harness-v1",
  "route": [
    "START",
    "CLIP_1",
    "CLIP_2",
    "CLIP_3",
    "CLIP_4",
    "END"
  ],
  "maxDeviationPx": 35,
  "clipTolerancePx": 25
}
```

Your compliance engine evaluates:

```text
missing required node
wrong endpoint
incorrect node order
large geometric deviation
broken/disconnected route
```

Later you could add:

```text
minimum bend radius
crossed-wire detection
multiple cable branches
connector orientation
clip engagement
```

Do **not** claim those optional features in tomorrow's form unless you actually implement them.

## Building the MVP tonight

### Physical dataset

For an overnight project, self-collect the dataset.

Use:

```text
1 cardboard / foam board
1 bright cable
4–6 clips, tape loops or cable holders
2 visibly different connectors
phone camera
desk lamp
```

Because the images are yours, you control their usage rights rather than depending on an external dataset license.

Create approximately:

```text
80–150 training images
20 validation images
20 test images
```

Do not photograph 150 individual configurations manually.

Record several short videos while moving the phone and altering illumination, then extract frames:

```bash
ffmpeg -i correct_route.mp4 -vf fps=2 dataset/raw/correct_%04d.jpg
ffmpeg -i skip_clip.mp4 -vf fps=2 dataset/raw/skip_%04d.jpg
ffmpeg -i wrong_route.mp4 -vf fps=2 dataset/raw/wrong_%04d.jpg
```

Make the test set contain different camera angles or lighting than training so your demo metric is not completely meaningless.

Annotate approximately these classes:

```yaml
names:
  0: cable
  1: clip
  2: start_connector
  3: end_connector
```

For the fastest version, annotate **segmentation polygons** around the cable and clips. YOLO supports segmentation models as well as detection, classification, pose and other vision tasks. citeturn907493search12turn907493search14

Your folder:

```text
dataset/
├── images/
│   ├── train/
│   ├── val/
│   └── test/
├── labels/
│   ├── train/
│   ├── val/
│   └── test/
└── harness.yaml
```

`harness.yaml`:

```yaml
path: ./dataset

train: images/train
val: images/val
test: images/test

names:
  0: cable
  1: clip
  2: start_connector
  3: end_connector
```

### Python environment

```bash
python -m venv .venv

# Linux
source .venv/bin/activate

pip install ultralytics fastapi uvicorn python-multipart \
            opencv-python numpy scikit-image \
            onnx onnxruntime
```

Ultralytics documents custom-model training, prediction and export through its Python package and CLI, while FastAPI requires `python-multipart` for form/file uploads. citeturn907493search14turn907493search16

Use a small segmentation checkpoint so you can train quickly:

```bash
yolo segment train \
  model=yolo11n-seg.pt \
  data=dataset/harness.yaml \
  epochs=40 \
  imgsz=512 \
  batch=8 \
  device=0
```

CPU fallback:

```bash
yolo segment train \
  model=yolo11n-seg.pt \
  data=dataset/harness.yaml \
  epochs=20 \
  imgsz=384 \
  batch=2 \
  device=cpu
```

If CPU training is painfully slow, train on whatever free GPU notebook/resource you already have access to and keep all scripts in the repository. Do not spend the night trying to get five extra mAP points.

Validate:

```bash
yolo segment val \
  model=runs/segment/train/weights/best.pt \
  data=dataset/harness.yaml
```

Ultralytics' supported workflow includes fine-tuning a pretrained model on a custom dataset and validating/exporting the result. citeturn907493search14turn907493search3

### Core graph code

Create:

```text
vision/app/route_graph.py
```

with a small real graph implementation:

```python
from collections import deque

class RouteGraph:
    OFFSETS = (
        (-1, -1), (-1, 0), (-1, 1),
        (0, -1),           (0, 1),
        (1, -1),  (1, 0),  (1, 1),
    )

    def __init__(self, skeleton):
        self.skeleton = skeleton
        self.h, self.w = skeleton.shape
        self.graph = self._build_graph()

    def _build_graph(self):
        graph = {}

        ys, xs = self.skeleton.nonzero()

        for y, x in zip(ys, xs):
            node = (y, x)
            graph[node] = []

            for dy, dx in self.OFFSETS:
                ny = y + dy
                nx = x + dx

                if (
                    0 <= ny < self.h
                    and 0 <= nx < self.w
                    and self.skeleton[ny, nx]
                ):
                    graph[node].append((ny, nx))

        return graph

    def nearest_node(self, point):
        px, py = point

        return min(
            self.graph.keys(),
            key=lambda node:
                (node[1] - px) ** 2 +
                (node[0] - py) ** 2
        )

    def shortest_path(self, start, end):
        queue = deque([start])
        parent = {start: None}

        while queue:
            current = queue.popleft()

            if current == end:
                break

            for nxt in self.graph[current]:
                if nxt not in parent:
                    parent[nxt] = current
                    queue.append(nxt)

        if end not in parent:
            return []

        path = []
        cur = end

        while cur is not None:
            path.append(cur)
            cur = parent[cur]

        return path[::-1]
```

Now you can tell the interviewer:

> “I deliberately did not use NetworkX for the main traversal because I wanted the route reconstruction to explicitly demonstrate adjacency-list construction and BFS.”

That directly addresses Python DSA.

### Mask processing

```python
import cv2
import numpy as np

from skimage.morphology import skeletonize


def prepare_skeleton(mask: np.ndarray):
    binary = (mask > 0).astype(np.uint8)

    kernel = np.ones((3, 3), np.uint8)

    binary = cv2.morphologyEx(
        binary,
        cv2.MORPH_CLOSE,
        kernel,
        iterations=2
    )

    skeleton = skeletonize(binary > 0)

    return skeleton
```

The important concept is:

```text
segmentation = semantic perception

skeletonization = geometric simplification

graph = topology

rule engine = semantic compliance
```

If the interviewer asks why not make YOLO classify “correct route” versus “wrong route,” answer:

> “Because a binary classifier would require examples of every possible failure and would not explain the fault. By separating perception from graph reasoning, a previously unseen skipped clip can still be detected from the expected topology.”

That is one of the best interview answers this project gives you.

### Compliance engine

```python
from dataclasses import dataclass


@dataclass
class RouteViolation:
    type: str
    node: str | None
    message: str


class ComplianceEngine:
    def __init__(self, expected_route):
        self.expected_route = expected_route

    def inspect(self, observed_route):
        violations = []

        for expected in self.expected_route:
            if expected not in observed_route:
                violations.append(
                    RouteViolation(
                        type="MISSING_NODE",
                        node=expected,
                        message=f"{expected} was not traversed"
                    )
                )

        observed_filtered = [
            n for n in observed_route
            if n in self.expected_route
        ]

        expected_filtered = [
            n for n in self.expected_route
            if n in observed_filtered
        ]

        if observed_filtered != expected_filtered:
            violations.append(
                RouteViolation(
                    type="ORDER_ERROR",
                    node=None,
                    message="Cable nodes occur in incorrect order"
                )
            )

        return violations
```

This is deliberately simple enough to finish tonight.

### Python inference API

Create:

```text
vision/app/main.py
```

```python
import time
import cv2
import numpy as np

from fastapi import FastAPI, UploadFile, File
from ultralytics import YOLO

app = FastAPI(title="HarnessLint Vision Service")

model = YOLO("models/best.pt")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/inspect")
async def inspect(file: UploadFile = File(...)):
    started = time.perf_counter()

    raw = await file.read()

    image = cv2.imdecode(
        np.frombuffer(raw, np.uint8),
        cv2.IMREAD_COLOR
    )

    results = model.predict(
        image,
        imgsz=512,
        conf=0.35,
        verbose=False
    )

    result = results[0]

    inference_ms = (
        time.perf_counter() - started
    ) * 1000

    return {
        "detections": len(result.boxes)
        if result.boxes is not None else 0,
        "inferenceMs": round(inference_ms, 2),
        "status": "processed"
    }
```

FastAPI's `UploadFile` abstraction exposes uploaded files conveniently without requiring you to manually implement multipart parsing. citeturn907493search16turn907493search21

Run:

```bash
uvicorn app.main:app \
  --host 0.0.0.0 \
  --port 8001 \
  --reload
```

Test:

```bash
curl \
  -F "file=@sample.jpg" \
  http://localhost:8001/inspect
```

### NestJS gateway

Create the backend:

```bash
npm i -g @nestjs/cli
nest new backend

cd backend

npm install axios form-data
```

NestJS provides the modular controller/service architecture you want here without forcing you into a complicated transport. citeturn907493search22

Service:

```typescript
// src/inspection/inspection.service.ts

import { Injectable } from '@nestjs/common';
import axios from 'axios';
import FormData from 'form-data';

@Injectable()
export class InspectionService {

  async inspect(
    file: Express.Multer.File
  ) {
    const form = new FormData();

    form.append(
      'file',
      file.buffer,
      {
        filename: file.originalname,
        contentType: file.mimetype
      }
    );

    const response = await axios.post(
      'http://vision:8001/inspect',
      form,
      {
        headers: form.getHeaders()
      }
    );

    return response.data;
  }
}
```

Controller:

```typescript
// src/inspection/inspection.controller.ts

import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors
} from '@nestjs/common';

import { FileInterceptor } from
  '@nestjs/platform-express';

import { InspectionService }
  from './inspection.service';

@Controller('inspections')
export class InspectionController {

  constructor(
    private readonly service: InspectionService
  ) {}

  @Post()
  @UseInterceptors(FileInterceptor('file'))
  inspect(
    @UploadedFile() file: Express.Multer.File
  ) {
    return this.service.inspect(file);
  }
}
```

Your interviewer story is now:

```text
React does presentation.
NestJS owns application API/business records.
Python owns ML/CV.
```

That is a reasonable service boundary rather than splitting services merely to say “microservices.”

### React UI

Keep it extremely basic.

Display:

```text
HarnessLint

[ Upload Image ]

STATUS: PASS / FAIL

Expected route:
START → C1 → C2 → C3 → C4 → END

Observed route:
START → C1 → C2 → C4 → END

Violation:
Skipped Clip C3

Model latency: 28.4 ms
Total API latency: 46.2 ms
```

The most important UI feature is an image overlay showing:

```text
green = correct path
red = incorrect/missing area
circles = clips
```

Do not burn three hours styling cards.

## Inference optimization and evaluation

The job description explicitly mentions inference optimization, so this should not be a sentence in the README. Produce an actual table.

Start with your PyTorch checkpoint:

```bash
models/best.pt
```

Then export:

```bash
yolo export \
  model=models/best.pt \
  format=onnx \
  imgsz=512 \
  simplify=True
```

Ultralytics officially supports ONNX export and recommends benchmarking exported models on the target device rather than assuming an export is faster. citeturn907493search0turn907493search2 ONNX Runtime performs graph optimizations and can use hardware-specific execution providers, which is why ONNX is a meaningful deployment comparison rather than merely converting the file extension. citeturn907493search23

Then compare:

```text
PyTorch 512
ONNX 512
ONNX 416
ONNX 320
```

Benchmark at least 50 images after several warm-up iterations:

```python
import time
from statistics import mean

from ultralytics import YOLO


def benchmark(model_path, images, imgsz):
    model = YOLO(model_path)

    for image in images[:5]:
        model.predict(
            image,
            imgsz=imgsz,
            verbose=False
        )

    times = []

    for image in images:
        start = time.perf_counter()

        model.predict(
            image,
            imgsz=imgsz,
            verbose=False
        )

        times.append(
            (time.perf_counter() - start) * 1000
        )

    return {
        "mean_ms": mean(times),
        "fps": 1000 / mean(times)
    }
```

Your README table should contain **your measurements**, for example:

| Runtime | Image size | Mean latency | FPS | Validation mAP |
|---|---:|---:|---:|---:|
| PyTorch FP32 | 512 | *measure* | *measure* | *measure* |
| ONNX FP32 | 512 | *measure* | *measure* | *measure* |
| ONNX FP32 | 416 | *measure* | *measure* | *measure* |
| ONNX FP32 | 320 | *measure* | *measure* | *measure* |

Do **not** invent values.

The sentence interviewers want to hear is:

> “I optimized against a target metric rather than assuming ONNX was better. I measured accuracy versus latency at different input resolutions and selected the fastest configuration that preserved acceptable route reconstruction.”

That demonstrates engineering judgment.

If you have time after ONNX, investigate INT8. ONNX Runtime provides static quantization based on calibration data and documents S8S8/QDQ as its default CPU-oriented configuration; the actual speedup depends on the processor, so again you need to measure rather than promise improvement. citeturn907493search8turn907493search20

Ultralytics also supports export-time quantization for supported ONNX workflows. citeturn907493search1

For your own evaluation, report separate metrics:

```text
Perception:
mAP50
precision
recall

System:
route-pass accuracy
skipped-clip accuracy
wrong-endpoint accuracy

Deployment:
mean inference latency
P95 latency
FPS
model size
```

A tiny but honest test such as:

```text
20 unseen scenes

5 correct
5 skipped clip
5 wrong route
5 wrong endpoint
```

is better than claiming “99% accuracy” from your training set.

### Docker

`vision/Dockerfile`:

```dockerfile
FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .

RUN pip install \
    --no-cache-dir \
    -r requirements.txt

COPY . .

CMD [
  "uvicorn",
  "app.main:app",
  "--host",
  "0.0.0.0",
  "--port",
  "8001"
]
```

`backend/Dockerfile`:

```dockerfile
FROM node:20-alpine

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

RUN npm run build

CMD ["npm", "run", "start:prod"]
```

`docker-compose.yml`:

```yaml
services:

  vision:
    build: ./vision
    ports:
      - "8001:8001"

  backend:
    build: ./backend
    ports:
      - "3000:3000"
    depends_on:
      - vision
```

That gives you an actual Linux/Docker discussion during the interview instead of merely listing Docker under skills.

One licensing point matters if the repository becomes public or commercial. Ultralytics currently distributes its open-source software under AGPL-3.0 and separately offers an Enterprise license for proprietary commercial deployment. citeturn788243search0turn788243search2turn788243search3 For this placement portfolio, keep the repository public and include appropriate attribution/license information if you use Ultralytics components. Do not tell Rudra Dynamics that the prototype can simply be incorporated into closed commercial software without reviewing the applicable license. citeturn788243search5

## GitHub, submission, demo and interview preparation

Use this repository structure:

```text
harnesslint/
│
├── README.md
├── LICENSE
├── docker-compose.yml
├── .gitignore
│
├── dataset/
│   ├── README.md
│   ├── harness.yaml
│   └── samples/
│
├── training/
│   ├── train.py
│   ├── evaluate.py
│   └── benchmark.py
│
├── vision/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── models/
│   └── app/
│       ├── main.py
│       ├── inference.py
│       ├── preprocessing.py
│       ├── route_graph.py
│       ├── compliance.py
│       └── schemas.py
│
├── backend/
│   ├── Dockerfile
│   └── src/
│       └── inspection/
│
├── frontend/
│   └── src/
│
├── configs/
│   └── harness-v1.json
│
├── results/
│   ├── metrics.json
│   ├── benchmarks.csv
│   └── confusion_matrix.png
│
└── demo/
    ├── correct.jpg
    ├── skipped_clip.jpg
    └── wrong_route.jpg
```

### README opening

Use something like:

> **HarnessLint — Graph-Based Visual Cable Routing Compliance**
>
> HarnessLint is a computer-vision prototype that verifies whether a flexible cable follows a prescribed physical routing specification. A custom-trained segmentation model identifies cable and harness components, after which the cable mask is skeletonized and converted into a graph. A compliance engine compares the observed topology with an expected route and reports skipped clips, incorrect ordering and wrong endpoints.
>
> The project separates learned perception from deterministic graph reasoning so that failures can be explained rather than returned only as a binary classification.

Then include:

```text
Problem
Architecture
Dataset
Training
Graph reconstruction
API
Benchmarks
Results
Demo
Limitations
Future work
Setup
License
```

### Truthful placement-form description

If you have the full pipeline running, submit:

> **HarnessLint — Visual Cable Routing Compliance Engine**
>
> Developed an industrial computer-vision prototype for validating cable/wiring-harness routing from RGB images. Fine-tuned a YOLO segmentation model on a self-collected and annotated dataset, converted predicted cable masks into skeleton graphs, and implemented graph traversal and rule-based topology validation in Python to identify skipped routing points and incorrect paths. Built a Python inference microservice, NestJS backend and basic React interface, containerized services with Docker, and benchmarked PyTorch/ONNX inference configurations for latency versus accuracy.

If ONNX benchmarking is **not finished**, remove:

> “and benchmarked PyTorch/ONNX inference configurations…”

If React is not finished, remove:

> “and basic React interface.”

Never submit future work as completed work.

### Your demonstration

The best two-minute demo is physical.

Start with the correct cable:

```text
PASS
START → C1 → C2 → C3 → C4 → END
```

Then, while the interviewer is watching, pull the wire out of C3.

Run inspection again:

```text
FAIL

SKIPPED_CLIP
C3

Expected:
START → C1 → C2 → C3 → C4 → END

Observed:
START → C1 → C2 → C4 → END
```

Then show the visualized skeleton.

Then show:

```text
PyTorch latency
ONNX latency
```

Then briefly open:

```text
route_graph.py
```

and show your BFS.

That progression communicates:

```text
ML
→ computer vision
→ DSA
→ backend
→ optimization
→ deployment
```

in about two minutes.

### Questions I would expect in the interview

**Why YOLO?**

Say:

> “I needed a lightweight trainable perception layer capable of real-time segmentation. The important architectural choice was that I did not ask the neural network to learn the entire compliance rule. The model extracts visual evidence, and deterministic graph logic handles routing requirements.”

Ultralytics supports segmentation and export to deployment formats including ONNX, so that training/deployment path is practical for this prototype. citeturn907493search12turn907493search0

**Why not classify correct versus incorrect?**

Say:

> “A binary classifier would learn known failure appearances. Harness rules are naturally structured. A graph lets the same perception model validate different expected routes by changing configuration instead of retraining for every SOP.”

**Where is DSA used?**

Say:

> “The skeleton becomes an adjacency-list graph. Pixels are vertices, eight-connected neighbours form edges, connector and clip positions are mapped to graph nodes, and BFS reconstructs connectivity and route order.”

**Why BFS and not Dijkstra?**

Say:

> “If every neighboring skeleton transition has equal cost, BFS gives the shortest path. If I add geometric penalties such as curvature or uncertain pixels, I would switch to weighted Dijkstra or A*.”

**What is the time complexity?**

Say:

> “Graph construction and BFS are both linear in the number of skeleton vertices plus edges, O(V+E). Because each pixel has at most eight local neighbors, E is bounded by a small multiple of V.”

**Why separate Python and Node?**

Say:

> “Python has the strongest ML/CV ecosystem and owns inference. NestJS owns application APIs and orchestration. The boundary lets the vision runtime evolve independently from the web layer.”

NestJS is explicitly designed around modular, loosely coupled server applications and supports microservice architectures when needed. citeturn907493search22turn907493search24

**Why no Kafka?**

Say:

> “There is no throughput requirement in this prototype that justifies Kafka. HTTP is simpler and synchronous. At production scale, camera events could be published asynchronously and multiple inference consumers could process them.”

That is a better answer than adding Kafka for résumé keywords.

**How did you optimize inference?**

Say:

> “I exported the trained model to ONNX, benchmarked it on the target machine, reduced image resolution, and measured the latency/accuracy tradeoff. I kept optimization decisions that improved measured end-to-end performance without unacceptable route failures.”

Ultralytics explicitly recommends benchmarking exports on the target runtime, and ONNX Runtime applies graph/runtime optimizations appropriate to available hardware. citeturn907493search2turn907493search23

**What can cause failures?**

Say:

> “Occlusion, overlapping cables, visually similar background, weak segmentation around clips, severe perspective changes, and a broken skeleton can all produce incorrect topology.”

Those are especially credible limitations because research on deformable wire harnesses repeatedly identifies route/profile perception and complex geometry as challenging problems. citeturn502021search0turn502021search3

**What would version two contain?**

Say:

> “Multi-wire instance segmentation, branch-point reasoning, camera calibration so tolerances are expressed in millimetres rather than pixels, learned cable segmentation under arbitrary colors, temporal inspection from video and configurable SOP versions.”

**How does this relate to existing research?**

Say:

> “Researchers have studied wire-harness connector detection, cable segmentation, route reconstruction and assembly-error recognition. I am using those ideas as prior art; my project contribution is a compact deployable compliance pipeline that turns cable geometry into an explainable route graph.”

That statement is directly supported by the connector-detection, deformable-object inspection, route-reconstruction and error-recognition literature. citeturn502021search2turn502021search3turn502021search5turn502021search9

### What to do between now and the January 1 deadline

Assuming you start around the afternoon of **December 31**, I would allocate the remaining time roughly like this:

| Time | Deliverable |
|---|---|
| 15:00–16:00 | Build physical routing board and record data |
| 16:00–18:00 | Extract/clean images and annotate |
| 18:00–19:30 | Train first segmentation model |
| 19:30–21:30 | Mask → skeleton → graph pipeline |
| 21:30–22:30 | Compliance rules and visualization |
| 22:30–23:30 | FastAPI service |
| 23:30–00:45 | NestJS integration |
| 00:45–01:30 | Minimal React page |
| 01:30–02:30 | ONNX export and latency benchmark |
| 02:30–03:15 | Docker + clean repository |
| 03:15–04:00 | Test 15–20 scenarios |
| 04:00 onward | README, screenshots, demo video, sleep/check submission |

The priority order is important:

```text
working CV pipeline
    >
good demo
    >
measured benchmark
    >
clean GitHub
    >
NestJS
    >
React
    >
Docker
    >
Kafka
```

If time collapses, **Kafka gets deleted first**.

If the model is still training late tonight, you can even implement the entire skeleton/graph stage initially using a high-contrast cable mask from HSV thresholding, finish the system, and then swap the learned segmentation output into the same interface once training completes. That preserves the architecture rather than blocking the whole project on training.

The strongest one-line interview summary is:

> **“I built a visual linter for wiring harnesses: a custom vision model extracts the cable, I turn the predicted cable into a graph, and then I validate its physical routing against an SOP while measuring inference latency.”**

That is the project I would submit over GhostShift, attendance, traffic, PPE, generic defect inspection, or another YOLO-only detector.