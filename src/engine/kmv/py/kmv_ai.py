"""runtime AI บนบอร์ดสำหรับซิม KMV

classifier_runtime และ detector_runtime รันโมเดลจริงของโปรเจค (model.onnx) ผ่าน js.kmv.ai_*
(src/engine/kmv/ai/vision.js) ผลมีรูปแบบเดียวกับ boards/*/libs/*_runtime.py ของแต่ละบอร์ด

- ซิมไม่รอผลของภาพนั้นเหมือนบอร์ด classify และ detect คืนผลล่าสุดทันที ผลช้ากว่าภาพราวหนึ่งรอบการรันโมเดล
- ระหว่างโหลดโมเดลหรือยังไม่มีภาพ: จำแนกคืน None (V831) หรือผลว่างของ MaixCAM ตรวจจับคืนรายการว่าง
- โปรเจคที่ยังไม่มี model.onnx (แปลงก่อนมีฟีเจอร์นี้) หรือโหลดไม่ได้ ใช้ค่าคงที่แบบซิมเดิม
voice_runtime (MaixCAM) และ voice_cpu_infer (V831) ยังคืนค่าคงที่ เพราะ Unity WebGL ไม่มีไมค์ (ตัวเลือก A)
"""
import json
import sys
from types import ModuleType

_state = {'installed': False}

V831 = 1
LIVE = ('loading', 'ready')

# โมเดลที่ไม่ต้องเทรน เรียกด้วยชื่อแทน hash ของโปรเจค (detector_runtime.py บนบอร์ดใช้ชื่อเดียวกัน, PRETRAINED ใน sim-ai.js)
PRETRAINED = ('coco80', 'voc20')


def _call(name, *args, default=None):
    mod = sys.modules.get('js')
    kmv = getattr(mod, 'kmv', None) if mod is not None else None
    if kmv is None:
        return default
    try:
        result = getattr(kmv, name)(*args)
    except Exception:
        return default
    return default if result is None else result


def _live(which=''):
    return _call('ai_status', which, default='missing') in LIVE


def _board():
    try:
        return int(_call('board', default=V831))
    except Exception:
        return V831


def _size(img):
    """ขนาดภาพที่โค้ดใช้ กรอบที่ตรวจจับได้จะอยู่ในพิกัดนี้"""
    size = getattr(img, 'size', None)  # mock ภาพของ simulator.js เก็บขนาดเป็น tuple
    if isinstance(size, (tuple, list)) and len(size) >= 2:
        try:
            return int(size[0]), int(size[1])
        except Exception:
            pass
    for w_name, h_name in (('width', 'height'), ('w', 'h')):
        w = getattr(img, w_name, None)
        h = getattr(img, h_name, None)
        try:
            w = w() if callable(w) else w
            h = h() if callable(h) else h
            if w and h:
                return int(w), int(h)
        except Exception:
            pass
    return 0, 0


def _load(labels, which=''):
    return _call('ai_load', json.dumps([str(x) for x in labels]), which, default='missing')


class Classifier:
    def __init__(self, hash='', labels=None, *args, **kwargs):
        self.labels = list(labels) if labels else []
        _load(self.labels)

    def classify(self, img=None, *args, **kwargs):
        if not _live():
            label = self.labels[0] if self.labels else 'Simulated_Object'
            return {'class_id': 0, 'label': label, 'probability': 0.98}
        raw = _call('ai_classify', default='')
        if raw:
            r = json.loads(raw)
            return {'label': r['label'], 'class_id': int(r['class_id']), 'probability': float(r['probability'])}
        # classifier_runtime.py ของ MaixCAM คืนค่านี้เมื่อโมเดลไม่ตอบ ส่วน V831 ไม่มีกรณีนี้
        if _board() == V831:
            return None
        return {'label': 'None', 'class_id': -1, 'probability': 0.0}

    def draw(self, img=None, *args, **kwargs):
        """บล็อกวาดจุด: บนบอร์ดจริง classifier_runtime.py วาดจุดลงภาพ ส่วนในซิมภาพเป็น mock ที่วาดเส้นไม่ได้
        จึงบอกหน้า IDE ให้วาดจุดที่โมเดลเจอทับภาพกล้องบนจอบอร์ดแทน (drawOnScreen ใน sim-ai.js)"""
        _call('ai_draw')
        return img


class DetectorBox:
    def __init__(self, label, class_id=0, x=20, y=20, w=60, h=60, score=0.95):
        self.x = x
        self.y = y
        self.w = w
        self.h = h
        self.class_id = class_id
        self.label = label
        self.score = score

    def __repr__(self):
        return f'Detection({self.label!r}, x={self.x}, y={self.y}, w={self.w}, h={self.h}, score={self.score:.2f})'


class Detector:
    def __init__(self, hash='', labels=None, *args, **kwargs):
        self.labels = list(labels) if labels else []
        self._which = hash if hash in PRETRAINED else ''
        _load(self.labels, self._which)

    def detect(self, img=None, conf=0.5, iou=0.45, *args, **kwargs):
        if not _live(self._which):
            return [DetectorBox(self.labels[0] if self.labels else 'Simulated_Object')]
        w, h = _size(img)
        raw = _call('ai_detect', float(conf), float(iou), w, h, self._which, default='[]')
        return [
            DetectorBox(b['label'], int(b['class_id']), float(b['x']), float(b['y']), float(b['w']), float(b['h']), float(b['score']))
            for b in json.loads(raw)
        ]


class VoiceModel:
    """ผลมีคีย์ของทั้งสองบอร์ด: V831 อ่าน label, index, prob ส่วน MaixCAM อ่าน label, class_id, probability"""

    def __init__(self, path='', *args, **kwargs):
        self.labels = ['Sound_1', 'Background']

    def classify(self, duration=1, *args, **kwargs):
        label = self.labels[0]
        return {'label': label, 'index': 0, 'prob': 0.96, 'class_id': 0, 'probability': 0.96}

    def get_rms(self, *args, **kwargs):
        return 512


def _module(name, **attrs):
    m = ModuleType(name)
    for k, v in attrs.items():
        setattr(m, k, v)
    return m


def install():
    if _state['installed']:
        return
    voice = _module('voice_runtime', Model=VoiceModel)
    sys.modules.update({
        'classifier_runtime': _module('classifier_runtime', Classifier=Classifier),
        'detector_runtime': _module('detector_runtime', Detector=Detector),
        'voice_runtime': voice,
        'voice_cpu_infer': voice,
    })
    _state['installed'] = True
