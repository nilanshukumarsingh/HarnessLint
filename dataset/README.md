# HarnessLint Dataset Layout

Place self-collected annotated wiring-harness images here to fine-tune `yolo11n-seg.pt`.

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

Extract frames from short handheld videos:

```bash
ffmpeg -i correct_route.mp4 -vf fps=2 dataset/raw/correct_%04d.jpg
ffmpeg -i skip_clip.mp4 -vf fps=2 dataset/raw/skip_%04d.jpg
ffmpeg -i wrong_route.mp4 -vf fps=2 dataset/raw/wrong_%04d.jpg
```

Keep test scenes from a different camera angle or lighting condition than training.
