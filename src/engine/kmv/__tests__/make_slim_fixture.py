"""Parity fixture for decodeSlimYoloV2: run origin/main's SlimYOLOv2 post-processing on a fixed raw prediction."""
import importlib.util
import json
import sys

import numpy as np
import torch
import torch.nn as nn

server, here, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
sys.path.insert(0, server)
spec = importlib.util.spec_from_file_location('slim_origin', f'{here}/slim_origin.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

ANCHORS = [[1.19, 1.98], [2.79, 4.59], [4.53, 8.92], [8.06, 5.29], [10.32, 10.65]]
NC = 3
CONF, IOU = 0.3, 0.45
torch.manual_seed(7)

net = mod.SlimYOLOv2.__new__(mod.SlimYOLOv2)
nn.Module.__init__(net)
net.device = 'cpu'
net.input_size = [224, 224]
net.num_classes = NC
net.trainable = False
net.conf_thresh = CONF
net.nms_thresh = IOU
net.anchor_size = torch.tensor(ANCHORS)
net.anchor_number = len(ANCHORS)
net.stride = 32
net.grid_cell, net.all_anchor_wh = net.create_grid(net.input_size)
net.scale = np.array([[[224, 224, 224, 224]]])
net.scale_torch = torch.tensor(net.scale.copy()).float()
net.no_post_process = False

step = 5 + NC
pred = torch.randn(1, len(ANCHORS) * step, 7, 7) * 0.8
pred[:, [a * step + 4 for a in range(len(ANCHORS))]] -= 4.0  # mostly background
# a few confident objects, two of them overlapping with the same class (NMS) and one near the edge (clamp)
for (a, gy, gx, cls, obj) in [(1, 3, 3, 0, 4.0), (1, 3, 4, 0, 3.0), (2, 1, 5, 1, 3.5), (4, 6, 6, 2, 3.0), (0, 0, 0, 2, 2.5)]:
    pred[0, a * step + 4, gy, gx] = obj
    pred[0, a * step + 5 + cls, gy, gx] = 4.0
net.backbone = lambda x: (None, None, None)
net.convsets_1 = lambda f: f
net.convsets_3 = lambda f: f
net.pred = lambda f: pred

bboxes, scores, cls_inds = net.forward(None)
boxes = [
    {'x': float(b[0] * 224), 'y': float(b[1] * 224), 'w': float((b[2] - b[0]) * 224), 'h': float((b[3] - b[1]) * 224),
     'class_id': int(c), 'score': float(s)}
    for b, s, c in zip(bboxes, scores, cls_inds)
]
fixture = {
    'note': 'origin/main models/slim_yolo_v2.py post-processing on this raw output; boxes in 224x224 pixels',
    'conf': CONF, 'iou': IOU, 'anchors': ANCHORS, 'num_classes': NC,
    'dims': list(pred.shape), 'data': [round(float(v), 6) for v in pred.flatten()],
    'boxes': boxes,
}
json.dump(fixture, open(out_path, 'w'))
print(len(boxes), 'boxes', [(round(b['x'], 1), round(b['y'], 1), round(b['w'], 1), round(b['h'], 1), b['class_id'], round(b['score'], 3)) for b in boxes])
