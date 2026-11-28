"""ตัวจำแนก landmark ที่เทรนใน IDE (KNN, SVC, MLP) สำหรับ MaixCAM

ไฟล์โมเดลคือ /root/model/<hash>.json ที่ IDE ส่งลงบอร์ด (เขียนโดย src/engine/classifiers ของ IDE)
feature และการทำนายคำนวณลำดับเดียวกับ IDE ทุกขั้น ผลบนบอร์ดจึงตรงกับในซิมและตอนเทรน
เขียนด้วย Python ล้วน ไม่ต้องมี numpy
"""
import json
import math

FORMAT = 'kbmai-feature-classifier'
FEATURE_DIMS = {'hand21': 40}


# ------------------------------------------------------------------ feature

def hand21_features(points):
    """มือ 21 จุด [(x, y[, z]), ...] เป็น 40 ค่า เหมือน hand21Features ใน src/engine/landmarks/features.js

    ลบตำแหน่งข้อมือ หารด้วยระยะที่ไกลที่สุดจากข้อมือ และกลับแกน x ให้มือซ้ายกับขวาหันทางเดียวกัน
    """
    x0 = points[0][0]
    y0 = points[0][1]
    rel = [(points[i][0] - x0, points[i][1] - y0) for i in range(1, 21)]
    s = 0.0
    for rx, ry in rel:
        dist = math.sqrt(rx * rx + ry * ry)
        if dist > s:
            s = dist
    if s == 0:
        s = 1.0
    ix = points[5][0] - x0
    iy = points[5][1] - y0
    px = points[17][0] - x0
    py = points[17][1] - y0
    flip = -1 if ix * py - iy * px < 0 else 1
    out = []
    for rx, ry in rel:
        out.append(flip * rx / s)
        out.append(ry / s)
    return out


def compute_features(kind, points):
    if kind == 'hand21':
        return hand21_features(points)
    raise ValueError('unknown feature type %r' % kind)


# ------------------------------------------------------------------ classifiers

def _argmax(values):
    best = 0
    for i in range(1, len(values)):
        if values[i] > values[best]:
            best = i
    return best


def _softmax(values):
    m = -math.inf
    for v in values:
        if v > m:
            m = v
    exps = [math.exp(v - m) for v in values]
    total = 0.0
    for e in exps:
        total += e
    return [e / total for e in exps]


def _scale(scaler, x):
    if not scaler:
        return list(x)
    mean = scaler['mean']
    scale = scaler['scale']
    return [(v - mean[j]) / scale[j] for j, v in enumerate(x)]


def _euclidean(a, b):
    s = 0.0
    for i in range(len(a)):
        diff = a[i] - b[i]
        s += diff * diff
    return math.sqrt(s)


def _cosine(a, b):
    ab = 0.0
    aa = 0.0
    bb = 0.0
    for i in range(len(a)):
        ab += a[i] * b[i]
        aa += a[i] * a[i]
        bb += b[i] * b[i]
    if aa == 0 or bb == 0:
        return 1.0
    return 1 - ab / (math.sqrt(aa) * math.sqrt(bb))


def _knn(params, x, n):
    distance = _cosine if params['metric'] == 'cosine' else _euclidean
    near = sorted(((distance(row, x), i, c) for i, (row, c) in enumerate(zip(params['X'], params['y']))))
    k = min(params['k'], len(near))
    votes = [0] * n
    sums = [0.0] * n
    for d, _, c in near[:k]:
        votes[c] += 1
        sums[c] += d
    best = 0
    for c in range(1, n):
        more = votes[c] > votes[best]
        tie_closer = votes[c] == votes[best] and votes[c] > 0 and sums[c] < sums[best]
        if more or tie_closer:
            best = c
    return best, [v / k for v in votes]


def _svc(params, x):
    scores = []
    for c, w in enumerate(params['W']):
        s = params['b'][c]
        for j in range(len(w)):
            s += w[j] * x[j]
        scores.append(s)
    return _argmax(scores), _softmax(scores)


def _mlp(params, x):
    act = list(x)
    for layer in params['layers']:
        nxt = []
        for r, row in enumerate(layer['W']):
            s = layer['b'][r]
            for j in range(len(row)):
                s += row[j] * act[j]
            nxt.append(s)
        act = [0 if v < 0 else v for v in nxt] if layer['activation'] == 'relu' else nxt
    probs = _softmax(act)
    return _argmax(probs), probs


def predict(model, features):
    """feature ดิบ → {'label', 'class_id', 'probability'} แบบ classifier_runtime.py"""
    x = _scale(model.get('scaler'), features)
    n = len(model['labels'])
    kind = model['kind']
    if kind == 'knn':
        cid, probs = _knn(model['params'], x, n)
    elif kind == 'svc':
        cid, probs = _svc(model['params'], x)
    elif kind == 'mlp':
        cid, probs = _mlp(model['params'], x)
    else:
        raise ValueError('unknown classifier %r' % kind)
    return {'label': model['labels'][cid], 'class_id': cid, 'probability': probs[cid]}


def load(path):
    with open(path) as f:
        model = json.load(f)
    if model.get('format') != FORMAT:
        raise ValueError('not a landmark classifier model: %s' % path)
    return model


class LandmarkClassifier:
    """โมเดลจาก IDE: classify_points(จุดของมือ) คืนผลแบบ classifier_runtime.py"""

    def __init__(self, model, labels=None):
        self.model = load(model) if isinstance(model, str) else model
        # ลำดับ label ของโค้ดที่ generator สร้างเรียงแบบเดียวกับตอนเทรน ใช้ชื่อจากโค้ดถ้ามี
        if labels and len(labels) == len(self.model['labels']):
            self.model = dict(self.model, labels=list(labels))
        self.feature = (self.model.get('feature') or {}).get('type', 'hand21')

    def classify_points(self, points):
        return predict(self.model, compute_features(self.feature, points))
