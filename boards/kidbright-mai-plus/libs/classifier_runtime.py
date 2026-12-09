"""Image classifier runtime for MaixCAM (CV181x).

Wraps `maix.nn.Classifier` behind a uniform API that matches the V831
runtime, so the Blockly generators (and the compiled Python) don't
branch per board. Board-side `.mud` already carries mean/scale/labels,
so this constructor is trivial.

A model trained in the IDE's model designer as landmarks + a classifier
is /root/model/<hash>.json instead of a .mud. The landmarks then come
from MaixPy's own models in /root/models, called as in the MaixPy
examples, and landmark_classifier.py does the rest with the same
features and arithmetic as the IDE:
- hand: hand_landmarks.mud (MaixPy firmware 4.9.3 or later)
- face: yolov8n_face.mud + face_landmarks.mud (MaixPy 4.10.0 or later)
- body: yolo11n_pose.mud
- image (whole image, transfer learning): mobilenet_v2_no_top.mud, the
  ImageNet MobileNetV2 without its last layer that MaixPy's
  nn.SelfLearnClassifier uses; its 1280 features feed the classifier
"""
import os

from maix import nn

MODEL_DIR = "/root/model"
MAIXPY_MODELS = "/root/models"
EMPTY = {"label": "None", "class_id": -1, "probability": 0.0}


class _Hand:
    def __init__(self):
        self._detector = nn.HandLandmarks(model=f"{MAIXPY_MODELS}/hand_landmarks.mud")

    def __call__(self, img):
        objs = self._detector.detect(img, conf_th=0.7, iou_th=0.45, conf_th2=0.8)
        if not objs:
            return None
        pts = max(objs, key=lambda o: o.score).points
        # 8 values for the box corners, then x, y, z of 21 points
        return [(pts[8 + i * 3], pts[9 + i * 3], pts[10 + i * 3]) for i in range(21)]


class _Face:
    def __init__(self):
        self._faces = nn.YOLOv8(model=f"{MAIXPY_MODELS}/yolov8n_face.mud", dual_buff=False)
        self._landmarks = nn.FaceLandmarks(model=f"{MAIXPY_MODELS}/face_landmarks.mud")

    def __call__(self, img):
        for obj in self._faces.detect(img, conf_th=0.5, iou_th=0.45, sort=1):
            img_std = self._landmarks.crop_image(img, obj.x, obj.y, obj.w, obj.h, obj.points)
            if not img_std:
                continue
            # landmarks_conf_th 0.5, points in the original image, nothing appended
            res = self._landmarks.detect(img_std, 0.5, True, False)
            if res and res.valid:
                pts = res.points
                return [(pts[i * 2], pts[i * 2 + 1]) for i in range(478)]
        return None


class _Body:
    def __init__(self):
        self._detector = nn.YOLO11(model=f"{MAIXPY_MODELS}/yolo11n_pose.mud", dual_buff=False)

    def __call__(self, img):
        objs = self._detector.detect(img, conf_th=0.5, iou_th=0.45, keypoint_th=0.5)
        if not objs:
            return None
        pts = max(objs, key=lambda o: o.score).points
        # x, y of the 17 COCO keypoints; -1 where a keypoint is not visible
        return [(pts[i * 2], pts[i * 2 + 1]) for i in range(17)]


class _Image:
    # Same input as nn.SelfLearnClassifier in MaixCDK
    # (maix_nn_self_learn_classifier.hpp): ImageNet mean and scale, FIT_COVER.
    MEAN = [123.675, 116.28, 103.53]
    SCALE = [0.017124753831663668, 0.01750700280112045, 0.017429193899782137]

    def __init__(self):
        from maix import image
        self._fit = image.Fit.FIT_COVER
        self._net = nn.NN(model=f"{MAIXPY_MODELS}/mobilenet_v2_no_top.mud")

    def __call__(self, img):
        outs = self._net.forward_image(img, self.MEAN, self.SCALE, self._fit)
        # one output: the 1280 features of the whole picture
        return list(outs[outs.keys()[0]].to_float_list())


FINDERS = {"hand": _Hand, "face": _Face, "body": _Body, "image": _Image}

# The MaixPy models each kind needs, and the firmware that first has them
# where the MaixPy docs say (hand_landmarks.md, face_landmarks.md).
NEEDED = {
    "hand": (("hand_landmarks.mud",), "4.9.3"),
    "face": (("yolov8n_face.mud", "face_landmarks.mud"), "4.10.0"),
    "body": (("yolo11n_pose.mud",), None),
    "image": (("mobilenet_v2_no_top.mud",), None),
}


def _check_maixpy_models(kind):
    names, version = NEEDED[kind]
    missing = [n for n in names if not os.path.exists(f"{MAIXPY_MODELS}/{n}")]
    if missing:
        need = f"MaixPy {version} or later" if version else "a newer MaixPy"
        raise RuntimeError(
            f"{', '.join(missing)} not found in {MAIXPY_MODELS}: this {kind} model needs {need} on the board. Update the board's firmware."
        )


class _Landmarks:
    def __init__(self, path, labels):
        from landmark_classifier import LandmarkClassifier
        self._classifier = LandmarkClassifier(path, labels=labels)
        _check_maixpy_models(self._classifier.landmark)
        self._find = FINDERS[self._classifier.landmark]()

    def classify(self, img):
        points = self._find(img)
        if points is None:
            return dict(EMPTY)
        return self._classifier.classify_points(points)


class Classifier:
    def __init__(self, hash, labels, **_unused):
        self.labels = list(labels)
        self._model = None
        self._landmarks = None
        landmark_model = f"{MODEL_DIR}/{hash}.json"
        if os.path.exists(landmark_model):
            self._landmarks = _Landmarks(landmark_model, self.labels)
            return
        self._model = nn.Classifier(
            model=f"{MODEL_DIR}/{hash}.mud",
            # dual_buff pipelines the NPU, so classify() answers about the
            # *previous* image and the first call comes back empty. A student
            # who snaps one photo and asks for a label gets the last photo's
            # answer. Measured on the board with alternating images: with it on,
            # the reply always described the previous frame; off, it tracked the
            # input every time — and ran faster (11.1 ms vs 13.0 ms per forward),
            # since nothing else happens while we wait for the result anyway.
            dual_buff=False,
        )

    def classify(self, img):
        if self._landmarks is not None:
            return self._landmarks.classify(img)
        result = self._model.classify(img)
        if not result:
            return dict(EMPTY)
        idx = int(result[0][0])
        return {
            "label":       self.labels[idx] if idx < len(self.labels) else str(idx),
            "class_id":    idx,
            "probability": float(result[0][1]),
        }

    def __del__(self):
        try:
            del self._model
        except Exception:
            pass
