# Models served to the browser

| File | Source | License | Used for |
|---|---|---|---|
| `yolo11n-pose.onnx` | Ultralytics `yolo11n-pose.pt` (github.com/ultralytics/assets, release v8.4.0), exported with Ultralytics 8.4.220: `YOLO('yolo11n-pose.pt').export(format='onnx', imgsz=[224, 320])`, opset 18 | AGPL-3.0 (Ultralytics) | Body keypoints in the model designer and the simulator. Same model and input size (320 × 224) as `/root/models/yolo11n_pose.mud` on mAI Plus |
| `mobilenet_v2_no_top.onnx` | torchvision `mobilenet_v2` with weights `IMAGENET1K_V1` (download.pytorch.org/models/mobilenet_v2-b0353104.pth), torchvision 0.26.0 and torch 2.11.0: `features`, then global average pooling, exported with `torch.onnx.export(..., opset_version=17, dynamo=False)` | BSD-3-Clause (torchvision); the weights were trained on ImageNet, whose terms have not been checked | Whole-image features (transfer learning) in the model designer and the simulator. Same role as `/root/models/mobilenet_v2_no_top.mud` on mAI Plus, which MaixPy's self-learning classifier uses. Whether Sipeed's file has the same weights has not been checked on a board |
| `yolo11n.onnx` | Ultralytics `yolo11n.pt` (COCO, 80 classes), exported with Ultralytics 8.4.231: `YOLO('yolo11n.pt').export(format='onnx', imgsz=[224, 320])` | AGPL-3.0 (Ultralytics) | Pretrained object detection (80 COCO classes) in the simulator. Same model and input size (320 × 224) as `/root/models/yolo11n.mud` on mAI Plus |

`yolo11n-pose.onnx`: input `images` [1, 3, 224, 320] (RGB / 255, letterboxed), output `output0` [1, 56, 1470]: cx, cy, w, h, person score, then x, y, visibility for each of the 17 COCO keypoints, in input pixels.

To export it again: `pip install ultralytics onnx onnxslim onnxruntime`, download `yolo11n-pose.pt` from the release above, then run the export with `YOLO_OFFLINE=1`. Ultralytics sends anonymous usage events (Google Analytics) on export unless it is offline or `yolo settings sync=False`, and writes its settings to `~/Library/Application Support/Ultralytics` (macOS).

`mobilenet_v2_no_top.onnx`: input `input` [1, 3, 224, 224] (RGB, centre crop, (x - mean) × scale with mean 123.675, 116.28, 103.53 and scale 0.017125, 0.017507, 0.017429, the values in MaixCDK's `maix_nn_self_learn_classifier.hpp`), output `feature` [1, 1280].

`yolo11n.onnx`: input `images` [1, 3, 224, 320] (RGB / 255, letterboxed), output `output0` [1, 84, 1470]: cx, cy, w, h, then the scores of the 80 COCO classes in Ultralytics order (person, bicycle, car, ...), in input pixels.
