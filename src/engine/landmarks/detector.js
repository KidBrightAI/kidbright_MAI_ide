/* eslint-disable import/extensions -- Node ESM needs the extension */
// เรียก src/static/ml/landmark-worker.js (MediaPipe) จากหน้าเว็บ ใช้ตอนเทรนใน IDE และในซิม
import { computeFeatures } from './features.js'

export const LANDMARK_WORKER_URL = '/src/static/ml/landmark-worker.js'

// รับส่งข้อความแบบ request/response กับ worker ใช้ร่วมกันระหว่าง LandmarkDetector กับ PoseDetector
export class WorkerClient {
  constructor(createWorker) {
    this.createWorker = createWorker
    this.worker = null
    this.requests = new Map()
    this.nextId = 0
    this.ready = null
  }

  dispose() {
    if (this.worker) this.worker.terminate()
    this.worker = null
    this.ready = null
    for (const { reject } of this.requests.values()) reject(new Error('detector closed'))
    this.requests.clear()
  }

  _ensureWorker() {
    if (this.worker) return
    this.worker = this.createWorker()
    this.worker.onmessage = ev => this._onMessage(ev.data)
    this.worker.onerror = ev => {
      const err = new Error((ev && ev.message) || 'detector worker error')
      for (const { reject } of this.requests.values()) reject(err)
      this.requests.clear()
      this.ready = null
    }
  }

  _request(msg, transfer = []) {
    this._ensureWorker()
    const id = ++this.nextId

    return new Promise((resolve, reject) => {
      this.requests.set(id, { resolve, reject })
      this.worker.postMessage({ ...msg, id }, transfer)
    })
  }

  _onMessage(msg) {
    const req = msg && this.requests.get(msg.id)
    if (!req) return
    this.requests.delete(msg.id)
    if (msg.type === 'error') req.reject(new Error(msg.error))
    else req.resolve(msg)
  }
}

export const transferOf = image => (image && typeof image.close === 'function' ? [image] : [])

// มือและหน้าด้วย MediaPipe (landmark-worker.js)
export class LandmarkDetector extends WorkerClient {
  constructor({ createWorker } = {}) {
    super(createWorker || (() => new Worker(LANDMARK_WORKER_URL, { type: 'module' })))
    this.task = null
  }

  // โหลด MediaPipe และโมเดลครั้งแรกใช้เวลาหลายวินาที เรียกซ้ำได้ไม่โหลดใหม่
  init(task = 'hand') {
    if (this.ready && this.task === task) return this.ready
    this.task = task
    this.ready = this._request({ type: 'init', task }).catch(e => {
      this.ready = null
      throw e
    })

    return this.ready
  }

  async detect(image) {
    await this.init(this.task || 'hand')

    return this._request({ type: 'detect', image }, transferOf(image))
  }
}

// สิ่งที่เจอ (มือ หน้า หรือคน) ที่คะแนนสูงสุด หรือ null ถ้าไม่เจอ บนบอร์ดก็ใช้ตัวที่คะแนนสูงสุดเช่นกัน
export function bestObject(result) {
  const objects = (result && result.objects) || []
  let best = null
  for (const obj of objects) if (!best || obj.score > best.score) best = obj

  return best
}

export const featureCacheKey = (featureType, id) => `${featureType}:${id}`

async function featureOf(item, { detector, featureType, getImage, cache }) {
  const key = featureCacheKey(featureType, item.id)
  if (cache && cache.has(key)) return cache.get(key)
  const found = bestObject(await detector.detect(await getImage(item)))
  const feat = found ? computeFeatures(featureType, found.points) : null
  if (cache) cache.set(key, feat)

  return feat
}

/**
 * feature ของภาพทั้งชุดสำหรับเทรน ภาพที่หาไม่เจอถูกข้ามและรายงานใน skipped
 *   detector: LandmarkDetector (มือ หน้า) หรือ PoseDetector (ร่างกาย) ที่ init แล้ว
 *   items: รายการในชุดข้อมูล, getImage(item) → Blob, labelOf(item) → ชื่อ label
 *   cache: Map ไว้ใช้ซ้ำเมื่อเทรนใหม่ด้วยตัวจำแนกอื่น (key = ชนิด feature + id ของภาพ)
 */
export async function extractFeatures({ detector, items, featureType, getImage, labelOf, labels, cache, onProgress }) {
  const X = []
  const y = []
  const skipped = []
  for (let i = 0; i < items.length; i++) {
    const feat = await featureOf(items[i], { detector, featureType, getImage, cache })
    const cls = labels.indexOf(labelOf(items[i]))
    if (feat && cls >= 0) {
      X.push(feat)
      y.push(cls)
    } else {
      skipped.push(items[i].id)
    }
    if (onProgress) onProgress({ done: i + 1, total: items.length })
  }

  return { X, y, skipped }
}
