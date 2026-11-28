"""mock ของ runtime AI บนบอร์ดสำหรับซิม KMV

classifier_runtime, detector_runtime, voice_runtime (MaixCAM) และ voice_cpu_infer (V831)
ยังคืนค่าคงที่เหมือน simulator.js เดิม จนกว่าขั้น 6 ของแผน (รันโมเดลจริงในเบราว์เซอร์) จะเสร็จ
"""
import sys
from types import ModuleType

_state = {'installed': False}


class Classifier:
    def __init__(self, hash='', labels=None, *args, **kwargs):
        self.labels = list(labels) if labels else ['Simulated_Object']

    def classify(self, img=None, *args, **kwargs):
        return {'class_id': 0, 'label': self.labels[0], 'probability': 0.98}


class DetectorBox:
    def __init__(self, label, class_id=0):
        self.x = 20
        self.y = 20
        self.w = 60
        self.h = 60
        self.class_id = class_id
        self.label = label
        self.score = 0.95


class Detector:
    def __init__(self, hash='', labels=None, *args, **kwargs):
        self.labels = list(labels) if labels else ['Simulated_Object']

    def detect(self, img=None, conf=0.5, iou=0.45, *args, **kwargs):
        return [DetectorBox(self.labels[0])]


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
