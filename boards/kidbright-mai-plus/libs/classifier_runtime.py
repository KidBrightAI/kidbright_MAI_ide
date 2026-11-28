"""Image classifier runtime for MaixCAM (CV181x).

Wraps `maix.nn.Classifier` behind a uniform API that matches the V831
runtime, so the Blockly generators (and the compiled Python) don't
branch per board. Board-side `.mud` already carries mean/scale/labels,
so this constructor is trivial.

A model trained in the IDE's model designer as landmarks + a classifier
is /root/model/<hash>.json instead of a .mud. Then the landmarks come
from MaixPy's own model (hand_landmarks.mud, MaixPy firmware 4.9.3 or
later) and landmark_classifier.py does the rest, with the same features
and arithmetic as the IDE.
"""
import os

from maix import nn

MODEL_DIR = "/root/model"
HAND_LANDMARKS = "/root/models/hand_landmarks.mud"
EMPTY = {"label": "None", "class_id": -1, "probability": 0.0}


class _HandGesture:
    def __init__(self, path, labels):
        from landmark_classifier import LandmarkClassifier
        self._classifier = LandmarkClassifier(path, labels=labels)
        self._detector = nn.HandLandmarks(model=HAND_LANDMARKS)

    def classify(self, img):
        # thresholds of the MaixPy hand landmarks example
        objs = self._detector.detect(img, conf_th=0.7, iou_th=0.45, conf_th2=0.8)
        if not objs:
            return EMPTY
        hand = max(objs, key=lambda o: o.score)
        # points: 8 values for the box corners, then x, y, z of 21 points
        pts = hand.points
        points = [(pts[8 + i * 3], pts[9 + i * 3], pts[10 + i * 3]) for i in range(21)]
        return self._classifier.classify_points(points)


class Classifier:
    def __init__(self, hash, labels, **_unused):
        self.labels = list(labels)
        self._model = None
        self._landmarks = None
        landmark_model = f"{MODEL_DIR}/{hash}.json"
        if os.path.exists(landmark_model):
            self._landmarks = _HandGesture(landmark_model, self.labels)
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
