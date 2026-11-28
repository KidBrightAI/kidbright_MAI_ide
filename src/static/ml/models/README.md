# Models served to the browser

| File | Source | License | Used for |
|---|---|---|---|
| `yolo11n-pose.onnx` | Ultralytics `yolo11n-pose.pt` (github.com/ultralytics/assets, release v8.4.0), exported with Ultralytics 8.4.220: `YOLO('yolo11n-pose.pt').export(format='onnx', imgsz=[224, 320])`, opset 18 | AGPL-3.0 (Ultralytics) | Body keypoints in the model designer and the simulator. Same model and input size (320 × 224) as `/root/models/yolo11n_pose.mud` on mAI Plus |

`yolo11n-pose.onnx`: input `images` [1, 3, 224, 320] (RGB / 255, letterboxed), output `output0` [1, 56, 1470]: cx, cy, w, h, person score, then x, y, visibility for each of the 17 COCO keypoints, in input pixels.
