"""ตัวจำแนก landmark ที่เทรนใน IDE (KNN, SVC, MLP) สำหรับ MaixCAM

ไฟล์โมเดลคือ /root/model/<hash>.json ที่ IDE ส่งลงบอร์ด (เขียนโดย src/engine/classifiers ของ IDE)
feature และการทำนายคำนวณลำดับเดียวกับ IDE ทุกขั้น ผลบนบอร์ดจึงตรงกับในซิมและตอนเทรน
เขียนด้วย Python ล้วน ไม่ต้องมี numpy
"""
import json
import math

FORMAT = 'kbmai-feature-classifier'

# 97 จุดจาก 478 จุดของหน้า ลำดับเดียวกับ FACE_POINTS ใน src/engine/landmarks/features.js
FACE_POINTS = (
    61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 185, 40, 39, 37, 0, 267, 269, 270, 409,
    78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 191, 80, 81, 82, 13, 312, 311, 310, 415,
    33, 7, 163, 144, 145, 153, 154, 155, 133, 246, 161, 160, 159, 158, 157, 173,
    263, 249, 390, 373, 374, 380, 381, 382, 362, 466, 388, 387, 386, 385, 384, 398,
    46, 53, 52, 65, 55, 70, 63, 105, 66, 107,
    276, 283, 282, 295, 285, 300, 293, 334, 296, 336,
    1, 10, 152, 234, 454,
)
FEATURE_DIMS = {'hand21': 40, 'face97': len(FACE_POINTS) * 2, 'pose17': 51, 'mbv2_1280': 1280}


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


def face97_features(points):
    """หน้า 478 จุด [(x, y[, z]), ...] เป็น 194 ค่า เหมือน face97Features ใน IDE

    จุดกึ่งกลางหางตา (33, 263) เป็นศูนย์กลาง หมุนให้เส้นหางตาอยู่แนวนอน หารด้วยความยาวยกกำลังสอง
    """
    ax = points[33][0]
    ay = points[33][1]
    bx = points[263][0]
    by = points[263][1]
    cx = (ax + bx) / 2
    cy = (ay + by) / 2
    ex = bx - ax
    ey = by - ay
    s = ex * ex + ey * ey
    if s == 0:
        s = 1
    out = []
    for i in FACE_POINTS:
        dx = points[i][0] - cx
        dy = points[i][1] - cy
        out.append((dx * ex + dy * ey) / s)
        out.append((dy * ex - dx * ey) / s)
    return out


def _pose_seen(points, i):
    return points[i][0] >= 0 and points[i][1] >= 0


def _pose_mid(points, a, b):
    if _pose_seen(points, a) and _pose_seen(points, b):
        return ((points[a][0] + points[b][0]) / 2, (points[a][1] + points[b][1]) / 2)
    return None


def _pose_mean(points):
    sx = 0.0
    sy = 0.0
    n = 0
    for i in range(17):
        if not _pose_seen(points, i):
            continue
        sx += points[i][0]
        sy += points[i][1]
        n += 1
    return (sx / n, sy / n) if n else (0, 0)


def _pose_spread(points, centre):
    s = 0.0
    for i in range(17):
        if not _pose_seen(points, i):
            continue
        dx = points[i][0] - centre[0]
        dy = points[i][1] - centre[1]
        dist = math.sqrt(dx * dx + dy * dy)
        if dist > s:
            s = dist
    return s


def _pose_frame(points):
    """จุดศูนย์กลาง (กึ่งกลางสะโพก หรือไหล่ หรือค่าเฉลี่ย) และขนาด (ความยาวลำตัว หรือระยะไกลสุด) เหมือน IDE"""
    hips = _pose_mid(points, 11, 12)
    shoulders = _pose_mid(points, 5, 6)
    centre = hips or shoulders or _pose_mean(points)
    if hips and shoulders:
        dx = shoulders[0] - hips[0]
        dy = shoulders[1] - hips[1]
        s = math.sqrt(dx * dx + dy * dy)
    else:
        s = _pose_spread(points, centre)
    return centre[0], centre[1], (s if s > 0 else 1)


def pose17_features(points):
    """ร่างกาย 17 จุด (COCO, มองไม่เห็นเป็น -1) เป็น 51 ค่า เหมือน pose17Features ใน IDE"""
    cx, cy, s = _pose_frame(points)
    out = []
    for i in range(17):
        if _pose_seen(points, i):
            out.extend(((points[i][0] - cx) / s, (points[i][1] - cy) / s, 1))
        else:
            out.extend((0, 0, 0))
    return out


def mbv2_features(values):
    """ทั้งภาพ: feature 1280 ค่าของ MobileNetV2 หารด้วยความยาวเวกเตอร์ (L2) เหมือน mbv2Features ใน IDE"""
    total = 0.0
    for v in values:
        total += v * v
    norm = math.sqrt(total)
    return [(v / norm) if norm > 0 else 0.0 for v in values]


def compute_features(kind, points):
    if kind == 'hand21':
        return hand21_features(points)
    if kind == 'face97':
        return face97_features(points)
    if kind == 'pose17':
        return pose17_features(points)
    if kind == 'mbv2_1280':
        return mbv2_features(points)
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
    """โมเดลจาก IDE: classify_points(จุดของมือ หน้า หรือคน) คืนผลแบบ classifier_runtime.py"""

    def __init__(self, model, labels=None):
        self.model = load(model) if isinstance(model, str) else model
        # ชื่อ class มาจาก label ในโมเดลเสมอ เหมือนในซิมและหน้าต่างลองโมเดลของ IDE
        # label ในโค้ด (labels) คือ label ของโปรเจคตอนนี้ ซึ่งต่างจากในโมเดลถ้าเพิ่ม ลบ หรือเปลี่ยนชื่อหลังเทรน
        # ถ้าใช้ชื่อจากโค้ด เลข class จะชี้ผิดชื่อเมื่อลำดับเปลี่ยน จึงแค่เตือนให้เทรนใหม่
        if labels and list(labels) != list(self.model['labels']):
            print('[landmark] the labels changed since this model was trained: train it again (model: %s, code: %s)'
                  % (', '.join(self.model['labels']), ', '.join(str(x) for x in labels)))
        feature = self.model.get('feature') or {}
        self.feature = feature.get('type', 'hand21')
        self.landmark = feature.get('landmark', 'hand')

    def classify_points(self, points):
        return predict(self.model, compute_features(self.feature, points))
