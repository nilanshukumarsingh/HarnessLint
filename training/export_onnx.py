"""Export a trained PyTorch YOLO segmentation checkpoint to ONNX."""

from __future__ import annotations

import argparse
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description="Export HarnessLint checkpoint to ONNX.")
    parser.add_argument("--model", default="vision/models/best.pt")
    parser.add_argument("--imgsz", nargs="+", type=int, default=[512, 416, 320])
    parser.add_argument("--simplify", action="store_true", default=True)
    args = parser.parse_args()

    from ultralytics import YOLO  # type: ignore

    model_path = Path(args.model)
    if not model_path.exists():
        raise FileNotFoundError(f"Model checkpoint not found: {model_path}")

    model = YOLO(str(model_path))
    for sz in args.imgsz:
        out = model.export(format="onnx", imgsz=sz, simplify=args.simplify)
        print(f"Exported ONNX ({sz}x{sz}): {out}")


if __name__ == "__main__":
    main()
