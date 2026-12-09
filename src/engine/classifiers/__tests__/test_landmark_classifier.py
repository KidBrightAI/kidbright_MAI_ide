"""The Python side of the JS/Python parity check: landmark_classifier.py (MaixCAM runtime) against fixtures-parity.json.

Run: python3 src/engine/classifiers/__tests__/test_landmark_classifier.py
"""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'boards', 'kidbright-mai-plus', 'libs'))

import landmark_classifier as lc  # noqa: E402

with open(os.path.join(HERE, 'fixtures-parity.json')) as f:
    FX = json.load(f)


class ParityTest(unittest.TestCase):
    def test_hand_features_are_bit_identical(self):
        for case in FX['features']:
            self.assertEqual(lc.hand21_features(case['points']), case['expected'])

    def test_face_and_body_features_are_bit_identical(self):
        for case in FX['face']:
            self.assertEqual(lc.face97_features(case['points']), case['expected'])
        for case in FX['pose']:
            self.assertEqual(lc.pose17_features(case['points']), case['expected'])
        self.assertEqual(lc.FEATURE_DIMS, {'hand21': 40, 'face97': 194, 'pose17': 51, 'mbv2_1280': 1280})

    def test_whole_image_features_and_predictions_match_javascript(self):
        for case in FX['image']['features']:
            self.assertEqual(lc.mbv2_features(case['values']), case['expected'])
        for case in FX['image']['cases']:
            got = lc.predict(FX['image']['model'], lc.compute_features('mbv2_1280', case['values']))
            self.assertEqual(got['class_id'], case['expected']['class_id'])
            self.assertEqual(got['label'], case['expected']['label'])
            self.assertAlmostEqual(got['probability'], case['expected']['probability'], places=12)

    def test_predictions_match_javascript(self):
        for case in FX['cases']:
            for kind, model in FX['models'].items():
                got = lc.predict(model, case['features'])
                want = case['expected'][kind]
                self.assertEqual(got['class_id'], want['class_id'], kind)
                self.assertEqual(got['label'], want['label'], kind)
                # exp() of the platform may differ from V8's in the last bit
                self.assertAlmostEqual(got['probability'], want['probability'], places=12, msg=kind)

    def test_model_file_and_the_models_own_labels(self):
        model = FX['models']['svc']
        want = FX['cases'][0]['expected']['svc']
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, 'abc.json')
            with open(path, 'w') as f:
                json.dump(model, f)
            points = FX['features'][0]['points']
            # labels changed after training: one added, so the code's list is longer and sorts differently
            for code_labels in (model['labels'], ['FIST', 'OPEN', 'POINT'], ['fist', 'ok', 'open', 'point']):
                out = io.StringIO()
                with contextlib.redirect_stdout(out):
                    clf = lc.LandmarkClassifier(path, labels=code_labels)
                self.assertEqual('train it again' in out.getvalue(), code_labels != model['labels'])
                r = clf.classify_points(points)
                self.assertEqual((r['label'], r['class_id']), (want['label'], want['class_id']), code_labels)
                self.assertEqual(set(r), {'label', 'class_id', 'probability'})
            bad = os.path.join(tmp, 'bad.json')
            with open(bad, 'w') as f:
                json.dump({'format': 'other'}, f)
            with self.assertRaises(ValueError):
                lc.load(bad)


if __name__ == '__main__':
    unittest.main(verbosity=2)
