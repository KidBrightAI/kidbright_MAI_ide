// แปลงผลดิบจาก model.onnx เป็นผลแบบเดียวกับ runtime บนบอร์ด
// ไม่มี DOM หรือ Worker ในไฟล์นี้ จึงทดสอบด้วย node ได้

export function softmax(values) {
  let max = -Infinity
  for (const v of values) if (v > max) max = v
  const exps = Array.from(values, v => Math.exp(v - max))
  const sum = exps.reduce((a, b) => a + b, 0)

  return exps.map(v => v / sum)
}

// ผลจำแนกภาพ: class ที่คะแนนสูงสุด
// probability 'softmax' เหมือน nn.Classifier ของ MaixCAM
// 'logit' เหมือน classifier_runtime.py ของ V831 ที่คืนค่า logit สูงสุดตรง ๆ (ไม่ทำ softmax จึงเกิน 1 หรือติดลบได้)
export function classifyResult(logits, labels, { probability = 'softmax' } = {}) {
  let best = 0
  for (let i = 1; i < logits.length; i++) if (logits[i] > logits[best]) best = i
  const p = probability === 'logit' ? logits[best] : softmax(logits)[best]

  return { class_id: best, label: labelOf(labels, best), probability: p }
}

export function labelOf(labels, id) {
  return Array.isArray(labels) && labels[id] !== undefined ? String(labels[id]) : String(id)
}

export function iou(a, b) {
  const x1 = Math.max(a.x, b.x)
  const y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.w, b.x + b.w)
  const y2 = Math.min(a.y + a.h, b.y + b.h)
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
  const union = a.w * a.h + b.w * b.h - inter

  return union > 0 ? inter / union : 0
}

// NMS แยกตาม class: กรอบต่าง class ไม่ลบกัน
export function nms(boxes, iouThreshold) {
  const sorted = [...boxes].sort((a, b) => b.score - a.score)
  const kept = []
  for (const box of sorted) {
    if (!kept.some(k => k.class_id === box.class_id && iou(k, box) > iouThreshold)) kept.push(box)
  }

  return kept
}

// พิกัดในอินพุตโมเดลกลับเป็นพิกัดในภาพที่ Python เห็น (outW × outH)
// rect คือตำแหน่งภาพต้นฉบับ (srcW × srcH) ในอินพุตโมเดล ตามที่ worker วาด
export function toImageSpace(box, rect, src, outW, outH) {
  const kx = (outW || src.w) / src.w
  const ky = (outH || src.h) / src.h
  const x = ((box.x - rect.x) / rect.sx) * kx
  const y = ((box.y - rect.y) / rect.sy) * ky
  const w = (box.w / rect.sx) * kx
  const h = (box.h / rect.sy) * ky
  const maxW = outW || src.w
  const maxH = outH || src.h
  const x0 = Math.min(Math.max(x, 0), maxW)
  const y0 = Math.min(Math.max(y, 0), maxH)
  const x1 = Math.min(Math.max(x + w, 0), maxW)
  const y1 = Math.min(Math.max(y + h, 0), maxH)

  return { ...box, x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) }
}

// YOLO11 จาก Ultralytics (ไม่มี NMS ในโมเดล): output [1, 4 + nc, N]
// สี่แถวแรกคือ cx, cy, w, h เป็นพิกเซลของอินพุต แถวที่เหลือเป็นคะแนนของแต่ละ class ผ่าน sigmoid แล้ว
// classes: เลข class ของโมเดลที่ให้เห็น เรียงตาม labels (class_id คือลำดับในรายการนี้)
// ใช้เมื่อซิมแทนโมเดลของบอร์ดด้วยโมเดลที่รู้จักมากกว่า (voc20 ใน sim-ai.js)
export function decodeYolo11(output, { conf = 0.5, iou: iouThreshold = 0.45, labels, classes } = {}) {
  const [, rows, n] = output.dims
  const data = output.data
  const pick = Array.isArray(classes) && classes.length ? classes : null
  const nc = pick ? pick.length : rows - 4
  const row = pick ? c => 4 + pick[c] : c => 4 + c
  const boxes = []
  for (let i = 0; i < n; i++) {
    let best = 0
    let score = data[row(0) * n + i]
    for (let c = 1; c < nc; c++) {
      const s = data[row(c) * n + i]
      if (s > score) {
        score = s
        best = c
      }
    }
    if (score < conf) continue

    // runtime ของ MaixCAM ข้าม class ที่ไม่มีชื่อใน labels
    if (Array.isArray(labels) && labels.length && best >= labels.length) continue
    const cx = data[i]
    const cy = data[n + i]
    const w = data[2 * n + i]
    const h = data[3 * n + i]
    boxes.push({ x: cx - w / 2, y: cy - h / 2, w, h, class_id: best, score, label: labelOf(labels, best) })
  }

  return nms(boxes, iouThreshold)
}

// anchor (กว้าง, สูง) เป็นจำนวนช่องกริด จาก workspace_server/data/config.py ชุดเดียวกับ detector_runtime.py ของ V831
export const SLIM_YOLO_V2_ANCHORS = [[1.19, 1.98], [2.79, 4.59], [4.53, 8.92], [8.06, 5.29], [10.32, 10.65]]

const sigmoid = v => 1 / (1 + Math.exp(-v))
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi)

// คะแนนของ class ที่ดีที่สุดในช่องนี้: softmax ของ class คูณ sigmoid ของ objectness
function slimBestClass(at, nc) {
  let max = -Infinity
  for (let c = 0; c < nc; c++) max = Math.max(max, at(5 + c))
  let sum = 0
  let best = 0
  let bestExp = -1
  for (let c = 0; c < nc; c++) {
    const e = Math.exp(at(5 + c) - max)
    sum += e
    if (e > bestExp) {
      bestExp = e
      best = c
    }
  }

  return { best, score: (bestExp / sum) * sigmoid(at(4)) }
}

// slim_yolo_v2 ของ V831: output [1, A * (5 + nc), H, W] แบบ NCHW แต่ละ anchor เรียง tx, ty, tw, th, objectness, คะแนน class
// ถอดแบบเดียวกับ post-processing ใน workspace_server/models/slim_yolo_v2.py แล้วคืนกรอบเป็นพิกเซลของอินพุต (224 × 224)
export function decodeSlimYoloV2(output, { conf = 0.5, iou: iouThreshold = 0.3, labels, anchors = SLIM_YOLO_V2_ANCHORS, stride = 32 } = {}) {
  const [, channels, gh, gw] = output.dims
  const step = channels / anchors.length
  const nc = step - 5
  const plane = gh * gw
  const inW = gw * stride
  const inH = gh * stride
  const boxes = []
  anchors.forEach(([aw, ah], k) => {
    for (let cell = 0; cell < plane; cell++) {
      const at = c => output.data[(k * step + c) * plane + cell]
      const { best, score } = slimBestClass(at, nc)
      if (score < conf) continue
      const cx = (sigmoid(at(0)) + (cell % gw)) * stride
      const cy = (sigmoid(at(1)) + Math.floor(cell / gw)) * stride
      const w = Math.exp(at(2)) * aw * stride
      const h = Math.exp(at(3)) * ah * stride
      const x1 = clamp(cx - w / 2, 0, inW)
      const y1 = clamp(cy - h / 2, 0, inH)
      const x2 = clamp(cx + w / 2, 0, inW)
      const y2 = clamp(cy + h / 2, 0, inH)
      boxes.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1, class_id: best, score, label: labelOf(labels, best) })
    }
  })

  return nms(boxes, iouThreshold)
}
