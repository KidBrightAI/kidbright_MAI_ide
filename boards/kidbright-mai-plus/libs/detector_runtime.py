"""Object detector runtime for MaixCAM (CV181x) using `nn.YOLO11`.

Wraps the native detector into a uniform `Detector.detect(img, conf, iou)
-> list[Detection]` that's attribute-compatible with the V831 runtime
— blocks reading `.x`, `.y`, `.w`, `.h`, `.class_id`, `.score`, `.label`
work unchanged across boards.
"""
import os

from maix import nn

# Detectors that need no training, by the name the blocks use instead of a
# project model hash. yolo11n.mud ships with MaixPy: YOLO11n on the 80 COCO
# classes at 320 x 224, the model the IDE's simulator runs as yolo11n.onnx.
PRETRAINED = {"coco80": "/root/models/yolo11n.mud"}


class Detection:
    __slots__ = ("x", "y", "w", "h", "class_id", "score", "label")
    def __init__(self, x, y, w, h, class_id, score, label):
        self.x = x; self.y = y; self.w = w; self.h = h
        self.class_id = class_id
        self.score = score
        self.label = label


class Detector:
    def __init__(self, hash, labels, **_unused):
        self.labels = list(labels)
        model = PRETRAINED.get(hash, f"/root/model/{hash}.mud")
        if hash in PRETRAINED and not os.path.exists(model):
            raise RuntimeError(f"{model} not found: this board's MaixPy is too old for the everyday-object detector. Update the board's firmware.")
        self._model = nn.YOLO11(
            model=model,
            # Same staleness as the classifier: with dual_buff on, the first
            # detect() on a real photo returned nothing at all and every later
            # call described the previous frame. Off, objects are found from the
            # first call onward. See classifier_runtime for the measurements.
            dual_buff=False,
        )

    def detect(self, img, conf=0.5, iou=0.45):
        objects = self._model.detect(img, conf_th=conf, iou_th=iou)
        detections = []
        for obj in objects:
            cid = int(obj.class_id)
            # The server's convert pipeline pads YOLO11 sigmoid to C=5
            # when num_classes == 4 to dodge a MaixCAM wrapper bug. That
            # means the on-board model may surface a class id past the
            # caller's real label list — drop those silently so the
            # placeholder never reaches user blocks.
            if cid >= len(self.labels):
                continue
            detections.append(Detection(
                x=float(obj.x), y=float(obj.y),
                w=float(obj.w), h=float(obj.h),
                class_id=cid,
                score=float(obj.score),
                label=self.labels[cid],
            ))
        return detections

    def __del__(self):
        try:
            del self._model
        except Exception:
            pass
