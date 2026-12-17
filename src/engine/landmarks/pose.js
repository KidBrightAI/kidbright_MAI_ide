/* eslint-disable import/extensions -- Node ESM needs the extension */
// ร่างกาย 17 จุดด้วย YOLO11n-pose แบบ ONNX ตัวเดียวกับ /root/models/yolo11n_pose.mud บน mAI Plus
// รันใน worker ของซิม (src/static/KMV/kmv-vision-worker.js, onnxruntime-web) เตรียมภาพแบบ letterbox 320 × 224
// ขอบดำ (FIT_CONTAIN ของ MaixPy) ที่มาของไฟล์โมเดลอยู่ใน src/static/ml/models/README.md
import { transferOf, WorkerClient } from './detector.js'

export const POSE_MODEL_URL = '/src/static/ml/models/yolo11n-pose.onnx'
export const POSE_WORKER_URL = '/src/static/KMV/kmv-vision-worker.js'
export const POSE_PRE = Object.freeze({ w: 320, h: 224, mean: [0, 0, 0], scale: [1 / 255, 1 / 255, 1 / 255], fit: 'letterbox', pad: 0 })

// ค่าของตัวอย่าง body keypoints ใน MaixPy: detect(img, conf_th=0.5, iou_th=0.45, keypoint_th=0.5)
export const POSE_THRESHOLDS = Object.freeze({ conf: 0.5, keypointTh: 0.5 })

function bestCandidate(data, n, conf) {
  let best = -1
  for (let i = 0; i < n; i++) {
    const s = data[4 * n + i]
    if (s >= conf && (best < 0 || s > data[4 * n + best])) best = i
  }

  return best
}

/**
 * output [1, 5 + 3 × 17, N]: cx, cy, w, h, คะแนนคน แล้ว x, y, ค่ามองเห็น ของ 17 จุด เป็นพิกเซลของอินพุต
 * คืนคนที่คะแนนสูงสุด (ถ้าผ่าน conf) จุดแปลงกลับเป็นพิกเซลของภาพตาม rect ที่ worker วาด
 * จุดที่ค่ามองเห็นต่ำกว่า keypointTh เป็น [-1, -1] เหมือน points ของ nn.YOLO11 บนบอร์ด
 */
export function decodePose(output, rect, { conf = POSE_THRESHOLDS.conf, keypointTh = POSE_THRESHOLDS.keypointTh } = {}) {
  const [, rows, n] = output.dims
  const data = output.data
  const best = bestCandidate(data, n, conf)
  if (best < 0) return []
  const unmapX = v => (v - rect.x) / rect.sx
  const unmapY = v => (v - rect.y) / rect.sy
  const points = []
  for (let k = 0; k < (rows - 5) / 3; k++) {
    const base = 5 + k * 3
    const visible = data[(base + 2) * n + best] >= keypointTh
    points.push(visible ? [unmapX(data[base * n + best]), unmapY(data[(base + 1) * n + best])] : [-1, -1])
  }
  const cx = data[best]
  const cy = data[n + best]
  const w = data[2 * n + best]
  const h = data[3 * n + best]

  return [{
    points,
    score: data[4 * n + best],
    label: 'person',
    box: [unmapX(cx - w / 2), unmapY(cy - h / 2), w / rect.sx, h / rect.sy],
  }]
}

export class PoseDetector extends WorkerClient {
  constructor({ createWorker, loadModel } = {}) {
    super(createWorker || (() => new Worker(POSE_WORKER_URL)))
    this.loadModel = loadModel || (async () => (await fetch(POSE_MODEL_URL)).arrayBuffer())
  }

  // ไฟล์โมเดลราว 12 MB โหลดครั้งเดียว
  init() {
    if (this.ready) return this.ready
    const ready = this.loadModel()
      .then(bytes => this._request({ type: 'load', model: bytes }, [bytes]))
      .catch(e => {
        if (this.ready === ready) this.ready = null
        throw e
      })
    this.ready = ready

    return ready
  }

  async detect(image) {
    await this.init()
    const res = await this._request({ type: 'run', image, pre: POSE_PRE }, transferOf(image))
    const output = res.outputs[Object.keys(res.outputs)[0]]

    return { w: res.src.w, h: res.src.h, objects: decodePose(output, res.rect) }
  }
}
