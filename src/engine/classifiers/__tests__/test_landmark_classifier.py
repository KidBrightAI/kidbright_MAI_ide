"""The Python side of the JS/Python parity check: landmark_classifier.py (MaixCAM runtime) against fixtures-parity.json.

Run: python3 src/engine/classifiers/__tests__/test_landmark_classifier.py
"""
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
        self.assertEqual(lc.FEATURE_DIMS, {'hand21': 40, 'face97': 194, 'pose17': 51})

    def test_predictions_match_javascript(self):
        for case in FX['cases']:
            for kind, model in FX['models'].items():
                got = lc.predict(model, case['features'])
                want = case['expected'][kind]
                self.assertEqual(got['class_id'], want['class_id'], kind)
                self.assertEqual(got['label'], want['label'], kind)
                # exp() of the platform may differ from V8's in the last bit
                self.assertAlmostEqual(got['probability'], want['probability'], places=12, msg=kind)

    def test_model_file_and_labels_from_the_generated_code(self):
        model = FX['models']['svc']
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, 'abc.json')
            with open(path, 'w') as f:
                json.dump(model, f)
            clf = lc.LandmarkClassifier(path, labels=['FIST', 'OPEN', 'POINT'])
            points = FX['features'][0]['points']
            r = clf.classify_points(points)
            self.assertIn(r['label'], ('FIST', 'OPEN', 'POINT'))
            self.assertEqual(set(r), {'label', 'class_id', 'probability'})
            bad = os.path.join(tmp, 'bad.json')
            with open(bad, 'w') as f:
                json.dump({'format': 'other'}, f)
            with self.assertRaises(ValueError):
                lc.load(bad)


if __name__ == '__main__':
    unittest.main(verbosity=2)
