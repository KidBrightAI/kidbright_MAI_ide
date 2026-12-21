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

draw(img), the draw block, draws the hand, face or body points that the
last classify() found on the picture, as the IDE draws them.
"""
import os

from maix import image, nn

MODEL_DIR = "/root/model"
MAIXPY_MODELS = "/root/models"
EMPTY = {"label": "None", "class_id": -1, "probability": 0.0}

# What the draw block draws: the lines between points as the IDE draws them
# (src/engine/landmarks/skeleton.js), MediaPipe's 21 hand points and COCO's
# 17 body points; a face gets its points only. The same colours too.
SKELETON = {
    "hand": ((0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8), (5, 9), (9, 10), (10, 11),
             (11, 12), (9, 13), (13, 14), (14, 15), (15, 16), (13, 17), (0, 17), (17, 18), (18, 19), (19, 20)),
    "body": ((5, 6), (5, 7), (7, 9), (6, 8), (8, 10), (5, 11), (6, 12), (11, 12), (11, 13), (13, 15), (12, 14),
             (14, 16), (0, 1), (0, 2), (1, 3), (2, 4)),
    "face": (),
}
LINE_RGB = (0, 230, 118)
POINT_RGB = (255, 23, 68)


def _seen(p):
    # a body point the model does not see is -1
    return p[0] >= 0 and p[1] >= 0


def draw_points(img, kind, points):
    """Lines and points of one hand, face or body on img, in its pixels.
    maix.image takes int coordinates only, and thickness -1 fills a circle."""
    size = max(img.width(), img.height())
    radius = max(1, int(size / (350 if kind == "face" else 120)))
    line = image.Color.from_rgb(*LINE_RGB)
    dot = image.Color.from_rgb(*POINT_RGB)
    for a, b in SKELETON[kind]:
        pa, pb = points[a], points[b]
        if _seen(pa) and _seen(pb):
            img.draw_line(int(pa[0]), int(pa[1]), int(pb[0]), int(pb[1]), line, max(1, int(radius * 0.6)))
    for p in points:
        if _seen(p):
            img.draw_circle(int(p[0]), int(p[1]), radius, dot, -1)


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
        self._kind = self._classifier.landmark
        self._points = None

    def classify(self, img):
        points = self._find(img)

        # the points of the last picture, for draw(); a whole-image model has features, not points
        self._points = points if self._kind in SKELETON else None
        if points is None:
            return dict(EMPTY)
        return self._classifier.classify_points(points)

    def draw(self, img):
        if self._points is not None:
            draw_points(img, self._kind, self._points)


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

    def draw(self, img):
        """The draw block: the hand, face or body points that the last classify()
        found, drawn on img (the same picture, so in its pixels). Nothing when
        none were found or when the model has no points (a .mud model or a
        whole-image one)."""
        if img is not None and self._landmarks is not None:
            self._landmarks.draw(img)
        return img

    def __del__(self):
        try:
            del self._model
        except Exception:
            pass
