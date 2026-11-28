"""classifier_runtime.py of mAI Plus with a fake maix.nn: a model.json from the designer takes the hand landmark path
and answers like the IDE; a .mud model keeps the NPU path.

Run: python3 src/engine/classifiers/__tests__/test_classifier_runtime.py
"""
import json
import os
import sys
import tempfile
import types
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'boards', 'kidbright-mai-plus', 'libs'))

with open(os.path.join(HERE, 'fixtures-parity.json')) as f:
    FX = json.load(f)


class FakeHand:
    def __init__(self, points, score):
        self.score = score
        self.points = [0] * 8 + [v for p in points for v in (p[0], p[1], p[2])]


class FakeHandLandmarks:
    hands = []
    calls = []

    def __init__(self, model):
        self.model = model

    def detect(self, img, **kw):
        FakeHandLandmarks.calls.append(kw)
        return FakeHandLandmarks.hands


class FakeClassifier:
    def __init__(self, model, dual_buff):
        self.model = model

    def classify(self, img):
        return [(1, 0.75)]


maix = types.ModuleType('maix')
maix.nn = types.SimpleNamespace(HandLandmarks=FakeHandLandmarks, Classifier=FakeClassifier)
sys.modules['maix'] = maix

import classifier_runtime as cr  # noqa: E402


class LandmarkPathTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        cr.MODEL_DIR = self.tmp.name
        FakeHandLandmarks.hands = []
        FakeHandLandmarks.calls = []

    def tearDown(self):
        self.tmp.cleanup()

    def save(self, name, model):
        with open(os.path.join(self.tmp.name, name), 'w') as f:
            json.dump(model, f)

    def test_designer_model_answers_like_the_ide(self):
        for kind, model in FX['models'].items():
            self.save('abc.json', model)
            clf = cr.Classifier('abc', model['labels'])
            self.assertIsNone(clf._model)
            self.assertEqual(clf._landmarks._detector.model, '/root/models/hand_landmarks.mud')
            for i, case in enumerate(FX['features'][:6]):
                FakeHandLandmarks.hands = [FakeHand(case['points'], 0.9)]
                got = clf.classify(object())
                want = FX['cases'][i]['expected'][kind]
                self.assertEqual((got['label'], got['class_id']), (want['label'], want['class_id']), kind)
                self.assertAlmostEqual(got['probability'], want['probability'], places=12)
        self.assertEqual(FakeHandLandmarks.calls[0], {'conf_th': 0.7, 'iou_th': 0.45, 'conf_th2': 0.8})

    def test_no_hand_and_the_best_of_two_hands(self):
        model = FX['models']['knn']
        self.save('k.json', model)
        clf = cr.Classifier('k', model['labels'])
        self.assertEqual(clf.classify(object()), {'label': 'None', 'class_id': -1, 'probability': 0.0})
        best, other = FX['features'][0]['points'], FX['features'][5]['points']
        FakeHandLandmarks.hands = [FakeHand(other, 0.3), FakeHand(best, 0.95)]
        self.assertEqual(clf.classify(object())['label'], FX['cases'][0]['expected']['knn']['label'])

    def test_mud_models_keep_the_npu_path(self):
        clf = cr.Classifier('xyz', ['a', 'b'])
        self.assertIsNone(clf._landmarks)
        self.assertTrue(clf._model.model.endswith('/xyz.mud'))
        self.assertEqual(clf.classify(object()), {'label': 'b', 'class_id': 1, 'probability': 0.75})


if __name__ == '__main__':
    unittest.main(verbosity=2)
