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


class FakeBox:
    def __init__(self, score, points=None):
        self.x, self.y, self.w, self.h = 10, 20, 100, 120
        self.score = score
        self.points = points or []


class FakeYOLOv8:
    """the face detector (yolov8n_face.mud)"""
    faces = []
    calls = []

    def __init__(self, model, dual_buff=True):
        self.model = model

    def detect(self, img, **kw):
        FakeYOLOv8.calls.append(kw)
        return FakeYOLOv8.faces


class FakeFaceResult:
    def __init__(self, points):
        self.valid = True
        self.points = [v for p in points for v in (p[0], p[1])]
        self.points_z = [0] * len(points)


class FakeFaceLandmarks:
    face = None
    calls = []

    def __init__(self, model):
        self.model = model

    def crop_image(self, img, x, y, w, h, points):
        return 'std' if FakeFaceLandmarks.face else None

    def detect(self, img_std, conf, absolute, relative):
        FakeFaceLandmarks.calls.append((img_std, conf, absolute, relative))
        return FakeFaceResult(FakeFaceLandmarks.face)


class FakeYOLO11:
    """the pose model (yolo11n_pose.mud): points are 34 ints, -1 where hidden"""
    people = []
    calls = []

    def __init__(self, model, dual_buff=True):
        self.model = model

    def detect(self, img, **kw):
        FakeYOLO11.calls.append(kw)
        return FakeYOLO11.people


class FakeTensor:
    def __init__(self, values):
        self.values = values

    def to_float_list(self):
        return list(self.values)


class FakeTensors:
    def __init__(self, values):
        self._t = {'feature': FakeTensor(values)}

    def keys(self):
        return list(self._t)

    def __getitem__(self, key):
        return self._t[key]


class FakeNN:
    """maix.nn.NN: forward_image returns the features set in FakeNN.features"""
    features = []
    calls = []

    def __init__(self, model, dual_buff=False):
        self.model = model

    def forward_image(self, img, mean=None, scale=None, fit=None, *args):
        FakeNN.calls.append((mean, scale, fit))
        return FakeTensors(FakeNN.features)


maix = types.ModuleType('maix')
maix.nn = types.SimpleNamespace(HandLandmarks=FakeHandLandmarks, Classifier=FakeClassifier, YOLOv8=FakeYOLOv8, FaceLandmarks=FakeFaceLandmarks, YOLO11=FakeYOLO11, NN=FakeNN)
maix.image = types.SimpleNamespace(
    Fit=types.SimpleNamespace(FIT_COVER='cover', FIT_CONTAIN='contain', FIT_FILL='fill'),
    Color=types.SimpleNamespace(from_rgb=lambda r, g, b: ('rgb', r, g, b)),
)
sys.modules['maix.image'] = maix.image
sys.modules['maix'] = maix

import classifier_runtime as cr  # noqa: E402


class FakeImage:
    """maix.image.Image: records what is drawn; maix takes int coordinates only"""

    def __init__(self, w=640, h=480):
        self.w, self.h = w, h
        self.lines, self.circles = [], []

    def width(self):
        return self.w

    def height(self):
        return self.h

    def draw_line(self, x1, y1, x2, y2, color, thickness=1):
        assert all(type(v) is int for v in (x1, y1, x2, y2, thickness)), 'maix wants ints'
        self.lines.append((x1, y1, x2, y2, color, thickness))
        return self

    def draw_circle(self, x, y, radius, color, thickness=1):
        assert all(type(v) is int for v in (x, y, radius, thickness)), 'maix wants ints'
        self.circles.append((x, y, radius, color, thickness))
        return self


class LandmarkPathTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        cr.MODEL_DIR = self.tmp.name
        # MaixPy's own models in /root/models, as on a board with recent firmware
        self._exists = os.path.exists
        self.firmware = {'hand_landmarks.mud', 'yolov8n_face.mud', 'face_landmarks.mud', 'yolo11n_pose.mud', 'mobilenet_v2_no_top.mud'}
        cr.os.path.exists = lambda p: (p.startswith('/root/models/') and p.rsplit('/', 1)[1] in self.firmware) or self._exists(p)
        FakeHandLandmarks.hands = []
        FakeHandLandmarks.calls = []

    def tearDown(self):
        cr.os.path.exists = self._exists
        self.tmp.cleanup()

    def test_old_firmware_says_which_models_are_missing(self):
        import landmark_classifier as lc
        faces = [case['points'] for case in FX['face'][:2]]
        self.save('f.json', self.knn('face97', 'face', [lc.face97_features(p) for p in faces], ['a', 'b']))
        self.firmware = {'hand_landmarks.mud', 'yolo11n_pose.mud'}
        with self.assertRaises(RuntimeError) as ctx:
            cr.Classifier('f', ['a', 'b'])
        self.assertIn('yolov8n_face.mud, face_landmarks.mud', str(ctx.exception))
        self.assertIn('MaixPy 4.10.0 or later', str(ctx.exception))

    def save(self, name, model):
        with open(os.path.join(self.tmp.name, name), 'w') as f:
            json.dump(model, f)

    def test_designer_model_answers_like_the_ide(self):
        for kind, model in FX['models'].items():
            self.save('abc.json', model)
            clf = cr.Classifier('abc', model['labels'])
            self.assertIsNone(clf._model)
            self.assertEqual(clf._landmarks._find._detector.model, '/root/models/hand_landmarks.mud')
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

    def knn(self, kind, landmark, features, labels):
        return {'format': 'kbmai-feature-classifier', 'version': 1, 'kind': 'knn', 'labels': labels,
                'feature': {'type': kind, 'landmark': landmark}, 'scaler': None,
                'params': {'k': 1, 'metric': 'euclidean', 'X': features, 'y': list(range(len(features)))}}

    def test_face_models_use_the_face_detector_then_face_landmarks(self):
        import landmark_classifier as lc
        faces = [case['points'] for case in FX['face'][:2]]
        self.save('f.json', self.knn('face97', 'face', [lc.face97_features(p) for p in faces], ['smile', 'calm']))
        clf = cr.Classifier('f', ['smile', 'calm'])
        self.assertEqual(clf._landmarks._find._faces.model, '/root/models/yolov8n_face.mud')
        self.assertEqual(clf._landmarks._find._landmarks.model, '/root/models/face_landmarks.mud')
        FakeYOLOv8.faces = []
        self.assertEqual(clf.classify(object())['label'], 'None')
        FakeYOLOv8.faces = [FakeBox(0.9)]
        FakeFaceLandmarks.face = [(p[0], p[1]) for p in faces[1]]
        self.assertEqual(clf.classify(object())['label'], 'calm')
        self.assertEqual(FakeYOLOv8.calls[-1], {'conf_th': 0.5, 'iou_th': 0.45, 'sort': 1})
        self.assertEqual(FakeFaceLandmarks.calls[-1], ('std', 0.5, True, False))
        FakeFaceLandmarks.face = None
        self.assertEqual(clf.classify(object())['label'], 'None', 'crop failed: no face')

    def test_body_models_use_yolo11_pose_with_hidden_points(self):
        import landmark_classifier as lc
        bodies = [case['points'] for case in FX['pose'][:2]]
        self.save('b.json', self.knn('pose17', 'body', [lc.pose17_features(p) for p in bodies], ['stand', 'wave']))
        clf = cr.Classifier('b', ['stand', 'wave'])
        self.assertEqual(clf._landmarks._find._detector.model, '/root/models/yolo11n_pose.mud')
        flat = [int(v) for p in bodies[1] for v in (p[0], p[1])]
        FakeYOLO11.people = [FakeBox(0.4, [0] * 34), FakeBox(0.8, flat)]
        r = clf.classify(object())
        self.assertEqual(r['label'], 'wave', 'the higher-scoring person')
        self.assertEqual(FakeYOLO11.calls[-1], {'conf_th': 0.5, 'iou_th': 0.45, 'keypoint_th': 0.5})
        FakeYOLO11.people = []
        self.assertEqual(clf.classify(object())['label'], 'None')

    def test_whole_image_models_use_mobilenet_v2_features(self):
        img = FX['image']
        self.save('img.json', img['model'])
        clf = cr.Classifier('img', ['even', 'odd'])
        self.assertEqual(clf._landmarks._find._net.model, '/root/models/mobilenet_v2_no_top.mud')
        for case in img['cases']:
            FakeNN.features = case['values']
            got = clf.classify('frame')
            self.assertEqual(got['label'], case['expected']['label'])
            self.assertEqual(got['class_id'], case['expected']['class_id'])
            self.assertAlmostEqual(got['probability'], case['expected']['probability'], places=12)
        # the same input as nn.SelfLearnClassifier: ImageNet mean and scale, centre crop
        mean, scale, fit = FakeNN.calls[-1]
        self.assertEqual(mean, [123.675, 116.28, 103.53])
        self.assertEqual(fit, 'cover')
        self.firmware.discard('mobilenet_v2_no_top.mud')
        with self.assertRaises(RuntimeError) as ctx:
            cr.Classifier('img', ['even', 'odd'])
        self.assertIn('mobilenet_v2_no_top.mud', str(ctx.exception))

    def test_draw_block_draws_the_hand_found_by_classify(self):
        model = FX['models']['knn']
        self.save('k.json', model)
        clf = cr.Classifier('k', model['labels'])
        img = FakeImage()
        self.assertIs(clf.draw(img), img)
        self.assertEqual((img.lines, img.circles), ([], []), 'nothing classified yet')

        points = FX['features'][0]['points']
        FakeHandLandmarks.hands = [FakeHand(points, 0.9)]
        clf.classify(img)
        clf.draw(img)
        self.assertEqual(len(img.lines), len(cr.SKELETON['hand']))
        self.assertEqual(len(img.circles), 21)
        x, y, radius, color, thickness = img.circles[0]
        self.assertEqual((x, y), (int(points[0][0]), int(points[0][1])), 'in the pixels of the picture')
        self.assertEqual((radius, thickness), (640 // 120, -1), 'a filled dot sized to the picture')
        self.assertEqual(color, ('rgb',) + cr.POINT_RGB)
        self.assertEqual(img.lines[0][4], ('rgb',) + cr.LINE_RGB)

        FakeHandLandmarks.hands = []
        clf.classify(img)
        after = FakeImage()
        clf.draw(after)
        self.assertEqual((after.lines, after.circles), ([], []), 'no hand in the last picture: nothing')
        self.assertIsNone(clf.draw(None), 'an empty input draws nothing')

    def test_draw_block_leaves_out_hidden_body_points_and_draws_face_points_only(self):
        import landmark_classifier as lc
        bodies = [case['points'] for case in FX['pose'][:2]]
        self.save('b.json', self.knn('pose17', 'body', [lc.pose17_features(p) for p in bodies], ['stand', 'wave']))
        clf = cr.Classifier('b', ['stand', 'wave'])
        flat = [int(v) for p in bodies[1] for v in (p[0], p[1])]
        flat[18:20] = [-1, -1]  # point 9, the left wrist, not seen
        FakeYOLO11.people = [FakeBox(0.8, flat)]
        clf.classify(object())
        img = FakeImage()
        clf.draw(img)
        pts = [(flat[i * 2], flat[i * 2 + 1]) for i in range(17)]
        seen = [p[0] >= 0 and p[1] >= 0 for p in pts]
        self.assertEqual(len(img.circles), sum(seen))
        self.assertEqual(len(img.lines), sum(1 for a, b in cr.SKELETON['body'] if seen[a] and seen[b]))
        wrist = (pts[7][0], pts[7][1])
        self.assertFalse(any(line[:2] == wrist and line[2:4] == (-1, -1) for line in img.lines), 'no line to the hidden wrist')
        self.assertFalse(any(-1 in line[:4] for line in img.lines))

        faces = [case['points'] for case in FX['face'][:2]]
        self.save('f.json', self.knn('face97', 'face', [lc.face97_features(p) for p in faces], ['smile', 'calm']))
        clf = cr.Classifier('f', ['smile', 'calm'])
        FakeYOLOv8.faces = [FakeBox(0.9)]
        FakeFaceLandmarks.face = [(p[0], p[1]) for p in faces[1]]
        clf.classify(object())
        img = FakeImage()
        clf.draw(img)
        self.assertEqual((len(img.lines), len(img.circles)), (0, 478))
        self.assertEqual(img.circles[0][2], 1, 'face points are small')

    def test_draw_block_draws_nothing_for_models_without_points(self):
        img = FX['image']
        self.save('img.json', img['model'])
        clf = cr.Classifier('img', ['even', 'odd'])
        FakeNN.features = img['cases'][0]['values']
        clf.classify('frame')
        pic = FakeImage()
        clf.draw(pic)
        self.assertEqual((pic.lines, pic.circles), ([], []), 'whole-image features are not points')
        mud = cr.Classifier('xyz', ['a', 'b'])
        mud.classify(object())
        mud.draw(pic)
        self.assertEqual((pic.lines, pic.circles), ([], []))

    def test_lines_match_the_ide(self):
        import re
        with open(os.path.join(ROOT, 'src', 'engine', 'landmarks', 'skeleton.js')) as f:
            js = f.read()
        for kind in ('hand', 'body'):
            text = re.search(kind + r": pairs\('([^']+)'\)", js).group(1)
            pairs = tuple(tuple(int(v) for v in pair.split('-')) for pair in text.split(' '))
            self.assertEqual(cr.SKELETON[kind], pairs, kind)
        self.assertEqual(cr.SKELETON['face'], ())

    def test_mud_models_keep_the_npu_path(self):
        clf = cr.Classifier('xyz', ['a', 'b'])
        self.assertIsNone(clf._landmarks)
        self.assertTrue(clf._model.model.endswith('/xyz.mud'))
        self.assertEqual(clf.classify(object()), {'label': 'b', 'class_id': 1, 'probability': 0.75})


if __name__ == '__main__':
    unittest.main(verbosity=2)
