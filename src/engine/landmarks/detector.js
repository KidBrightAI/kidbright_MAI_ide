/* eslint-disable import/extensions -- Node ESM needs the extension */
// เรียก src/static/ml/landmark-worker.js (MediaPipe) จากหน้าเว็บ ใช้ตอนเทรนใน IDE และในซิม
import { computeFeatures } from './features.js'

export const LANDMARK_WORKER_URL = '/src/static/ml/landmark-worker.js'

export class LandmarkDetector {
  constructor({ createWorker } = {}) {
    this.createWorker = createWorker || (() => new Worker(LANDMARK_WORKER_URL, { type: 'module' }))
    this.worker = null
    this.requests = new Map()
    this.nextId = 0
    this.task = null
    this.ready = null
  }

  // โหลด MediaPipe และโมเดลครั้งแรกใช้เวลาหลายวินาที เรียกซ้ำได้ไม่โหลดใหม่
  init(task = 'hand') {
    if (this.ready && this.task === task) return this.ready
    this._ensureWorker()
    this.task = task
    this.ready = this._request({ type: 'init', task }).catch(e => {
      this.ready = null
      throw e
    })

    return this.ready
  }

  async detect(image) {
    await this.init(this.task || 'hand')
    const transfer = image && typeof image.close === 'function' ? [image] : []

    return this._request({ type: 'detect', image }, transfer)
  }

  dispose() {
    if (this.worker) this.worker.terminate()
    this.worker = null
    this.ready = null
    for (const { reject } of this.requests.values()) reject(new Error('landmark detector closed'))
    this.requests.clear()
  }

  _ensureWorker() {
    if (this.worker) return
    this.worker = this.createWorker()
    this.worker.onmessage = ev => this._onMessage(ev.data)
    this.worker.onerror = ev => {
      const err = new Error((ev && ev.message) || 'landmark worker error')
      for (const { reject } of this.requests.values()) reject(err)
      this.requests.clear()
      this.ready = null
    }
  }

  _request(msg, transfer = []) {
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

// มือที่คะแนนสูงสุด หรือ null ถ้าไม่เจอ บนบอร์ดก็ใช้มือที่คะแนนสูงสุดเช่นกัน
export function bestHand(result) {
  const hands = (result && result.hands) || []
  let best = null
  for (const hand of hands) if (!best || hand.score > best.score) best = hand

  return best
}

async function featureOf(item, { detector, featureType, getImage, cache }) {
  const key = `${featureType}:${item.id}`
  if (cache && cache.has(key)) return cache.get(key)
  const hand = bestHand(await detector.detect(await getImage(item)))
  const feat = hand ? computeFeatures(featureType, hand.points) : null
  if (cache) cache.set(key, feat)

  return feat
}

/**
 * feature ของภาพทั้งชุดสำหรับเทรน ภาพที่หาไม่เจอถูกข้ามและรายงานใน skipped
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
