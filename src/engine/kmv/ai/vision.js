/* eslint-disable import/extensions -- Node ESM needs the extension */
// AI ภาพในซิม: โหลด model.onnx ของโปรเจคเข้า worker (src/static/KMV/kmv-vision-worker.js) แล้วรันกับภาพล่าสุดจากกล้อง
// Python เรียกผ่าน window.kmv (sim-ai.js) และไม่รอผล: classify และ detect คืนผลล่าสุดทันที แล้วสั่งรันภาพใหม่ถ้า worker ว่าง
// ผลจึงช้ากว่าภาพราวหนึ่งรอบการรันโมเดล ส่วนบนบอร์ดจริงรอผลของภาพนั้น
import { classifyResult, decodeSlimYoloV2, decodeYolo11, toImageSpace } from './decode.js'
import { predict as predictFeatures } from '../../classifiers/index.js'
import { bestObject } from '../../landmarks/detector.js'
import { sharedDetector } from '../../landmarks/detectors.js'
import { computeFeatures } from '../../landmarks/features.js'

export const WORKER_URL = '/src/static/KMV/kmv-vision-worker.js'

// ซิมทำตาม runtime บนบอร์ด ไม่ใช่ตามตอนเทรน เพราะเซิร์ฟเวอร์แต่ละรุ่น normalize ต่างกัน (ImageNet หรือ (x - 127.5) / 128)
// แต่บอร์ดป้อนค่าแบบเดียวเสมอ: V831 ใช้ค่าตั้งต้นของ classifier_runtime.py และ detector_runtime.py ส่วน MaixCAM อ่านจาก model.mud
const HALF = { mean: [127.5, 127.5, 127.5], scale: [0.0078125, 0.0078125, 0.0078125] }
const UNIT = { mean: [0, 0, 0], scale: [1 / 255, 1 / 255, 1 / 255] }

// mean และ scale ใน [extra] ของ model.mud ที่เซิร์ฟเวอร์เขียนให้ MaixCAM
export function parseMud(text) {
  if (typeof text !== 'string') return null
  const read = name => {
    const m = new RegExp(`^\\s*${name}\\s*=\\s*([^\\r\\n]+)`, 'm').exec(text)
    const values = m ? m[1].split(',').map(v => Number(v.trim())) : []

    return values.length === 3 && values.every(Number.isFinite) ? values : null
  }
  const mean = read('mean')
  const scale = read('scale')

  return mean && scale ? { mean, scale } : null
}

// บอร์ดจริง: V831 จำแนกภาพ 224 × 224 จากกล้องที่ตั้งไว้ 224 × 224 และไม่ทำ softmax
// MaixCAM: nn.Classifier ครอปกลาง (FIT_COVER) และทำ softmax, nn.YOLO11 ย่อแบบคงสัดส่วนเติมขอบดำ (FIT_CONTAIN)
// classes: เลข class ของโมเดลที่ให้เห็น (โมเดลที่ไม่ต้องเทรนซึ่งซิมแทนด้วยโมเดลที่รู้จักมากกว่า, PRETRAINED ใน sim-ai.js)
export function modelSpec({ projectType, modelType, boardId, mud, classes } = {}) {
  const plus = boardId === 'kidbright-mai-plus'
  const norm = plus ? parseMud(mud) : null
  if (projectType === 'IMAGE_CLASSIFICATION') {
    return plus
      ? { task: 'classify', probability: 'softmax', pre: { w: 224, h: 224, ...(norm || HALF), fit: 'cover' } }
      : { task: 'classify', probability: 'logit', pre: { w: 224, h: 224, ...HALF, fit: 'stretch' } }
  }
  if (projectType !== 'OBJECT_DETECTION') return null
  if (modelType === 'slim_yolo_v2') return { task: 'detect', decoder: 'slim_yolo_v2', pre: { w: 224, h: 224, ...HALF, fit: 'stretch' } }
  if (typeof modelType === 'string' && modelType.startsWith('yolo11')) {
    return { task: 'detect', decoder: 'yolo11', classes, pre: { w: 320, h: 224, ...(norm || UNIT), fit: 'letterbox', pad: 0 } }
  }

  return null
}

// classifier_runtime.py ของ MaixCAM คืนค่านี้เมื่อไม่เจอมือ หน้า หรือคน
const NO_LANDMARKS = Object.freeze({ label: 'None', class_id: -1, probability: 0 })

function firstOutput(outputs) {
  return outputs[Object.keys(outputs)[0]]
}

function decodeBoxes(spec, outputs, opts) {
  if (spec.decoder === 'yolo11') return decodeYolo11(firstOutput(outputs), { ...opts, classes: spec.classes })

  return decodeSlimYoloV2(firstOutput(outputs), opts)
}

function base64ToBlob(data) {
  const bin = atob(data)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)

  return new Blob([bytes])
}

// ภาพจาก Unity เป็น base64 ส่งเป็น Blob ให้ worker ถอดเอง ส่วนภาพจาก webcam ของ IDE เป็น canvas หรือ <video>
async function frameImage(frame) {
  if (frame.canvas) return createImageBitmap(frame.canvas)
  if (frame.data) return base64ToBlob(frame.data)

  return null
}

export class VisionRuntime {
  constructor({ camera, modelSource, createWorker, createLandmarkDetector, frameToImage, log, now } = {}) {
    this.camera = camera
    this.now = now || (() => Date.now())

    // ตัวหา landmark ตัวเดียวกับหน้า Capture และ Train: ถ้าโหลดโมเดลที่นั่นแล้ว ซิมใช้ต่อได้เลย
    this.createLandmarkDetector = createLandmarkDetector || (kind => sharedDetector(kind))
    this.landmarks = null
    this.landmarksKind = null
    this.landmarkModel = null
    this.modelSource = modelSource || (async () => null)
    this.createWorker = createWorker || (() => new Worker(WORKER_URL))
    this.frameToImage = frameToImage || frameImage
    this.log = log || console
    this.status = 'none'
    this.spec = null
    this.labels = []
    this.loadedKey = null
    this.loading = null
    this.checked = Promise.resolve()
    this.worker = null
    this.requests = new Map()
    this.nextId = 0
    this.busy = false
    this.lastFrameId = 0
    this.latest = null
    this.classified = null
    this.decoded = null
    this.onMissing = null
    this.drawnAt = null
  }

  // Classifier() หรือ Detector() ใน Python: เริ่มโหลดแล้วคืนสถานะทันที
  // none → loading → ready, หรือ missing (โปรเจคไม่มี model.onnx) และ error
  load(labels) {
    if (Array.isArray(labels) && labels.length) this.labels = labels.map(String)
    if (this.camera) this.camera.setNeedFrames(true)
    this._start()

    return this.status
  }

  // simulator.js เรียกก่อนรันโค้ดที่ใช้บล็อก AI: รอแค่รู้ว่าโปรเจคมีโมเดลไหม ส่วนการโหลดโมเดลทำต่อเบื้องหลัง
  // ไม่อย่างนั้น classify ครั้งแรกถูกเรียกระหว่างเช็คไฟล์ และได้ None แทนค่าคงที่ของโปรเจคที่ไม่มีโมเดล
  prepare() {
    this._start()

    return this.checked
  }

  _start() {
    if (this.loading) return
    let markChecked
    this.checked = new Promise(resolve => {
      markChecked = resolve
    })
    this.loading = this._load(markChecked)
      .catch(e => {
        this.status = 'error'
        this.log.warn('[KMV vision] model load failed', e)
      })
      .finally(() => markChecked())
  }

  async _load(markChecked) {
    this.status = 'loading'
    const source = await this.modelSource()
    if (source && source.landmark) return this._loadLandmark(source, markChecked)
    const spec = source ? modelSpec(source.info) : null
    if (!source || !spec) return this._missing()
    if (!this.labels.length && Array.isArray(source.labels)) this.labels = source.labels.map(String)
    if (source.key && source.key === this.loadedKey) {
      this.spec = spec
      this.status = 'ready'

      return
    }
    const bytes = await source.read()
    if (!bytes) return this._missing()
    markChecked()
    this._ensureWorker()
    this.spec = spec
    await this._request({ type: 'load', model: bytes }, [bytes])
    this.loadedKey = source.key || null
    this.status = 'ready'
  }

  // โมเดลจาก Designer (model.json): landmark จาก MediaPipe แล้วทำนายด้วยตัวจำแนกชุดเดียวกับตอนเทรน
  async _loadLandmark(source, markChecked) {
    if (!this.labels.length && Array.isArray(source.labels)) this.labels = source.labels.map(String)
    if (!(source.key && source.key === this.loadedKey && this.landmarkModel)) {
      const model = await source.read()
      if (!model) return this._missing()
      this.landmarkModel = model
    }
    markChecked()
    const feature = this.landmarkModel.feature || { type: 'hand21', landmark: 'hand' }
    this.spec = { task: 'classify', pipeline: 'landmark', landmark: feature.landmark || 'hand', featureType: feature.type }

    // ไม่ปิดตัวเดิมเมื่อเปลี่ยนชนิด เพราะหน้าอื่นอาจใช้อยู่ (แต่ละชนิดมีตัวเดียวทั้งหน้าเว็บ)
    if (!this.landmarks || this.landmarksKind !== this.spec.landmark) {
      this.landmarks = this.createLandmarkDetector(this.spec.landmark)
      this.landmarksKind = this.spec.landmark
    }
    await this.landmarks.init(this.spec.landmark)
    this.loadedKey = source.key || null
    this.status = 'ready'
  }

  async _runLandmarkFrame(frame) {
    const image = await this.frameToImage(frame)
    if (!image) return
    const res = await this.landmarks.detect(image)
    const found = bestObject(res)
    let result = NO_LANDMARKS
    if (found) {
      const r = predictFeatures(this.landmarkModel, computeFeatures(this.spec.featureType, found.points))

      // ชื่อจาก label ในโมเดล เหมือนบนบอร์ด: label ของโปรเจคอาจเปลี่ยนหลังเทรน แต่เลข class ยังชี้ label ตอนเทรน
      result = { class_id: r.class_id, label: r.label, probability: r.probability }
    }

    // จุดที่เจอในพิกัดของภาพ w × h เก็บไว้ให้หน้า IDE วาดทับภาพกล้อง (landmarkView)
    const seen = found ? { points: found.points, w: res.w || frame.w, h: res.h || frame.h } : null
    this.latest = { frameId: frame.id, landmarkResult: result, seen, at: this.now() }
    this.classified = null
  }

  // สิ่งที่โมเดลมือ หน้า หรือร่างกายเห็นในภาพล่าสุด ให้หน้า IDE วาดโครงทับภาพกล้องเหมือนหน้าเขียนโค้ดของระบบเดิม:
  // { kind, points, w, h, result, at } โดย points เป็น null เมื่อไม่เจอ, at คือเวลาที่ได้ผล (now())
  // คืน null ถ้ายังไม่มีผล หรือโมเดลไม่ใช่แบบ landmark
  landmarkView() {
    if (!this.spec || this.spec.pipeline !== 'landmark' || !this.latest || !this.latest.landmarkResult) return null
    const { seen, landmarkResult, at } = this.latest

    return {
      kind: this.spec.landmark,
      points: seen ? seen.points : null,
      w: seen ? seen.w : 0,
      h: seen ? seen.h : 0,
      result: { ...landmarkResult },
      at,
    }
  }

  // บล็อกวาดจุด (Classifier.draw ใน kmv_ai.py): บนบอร์ดจริงวาดลงภาพเอง ในซิมจำเวลาไว้ให้จอบอร์ดวาดทับภาพกล้อง
  markDrawn() {
    this.drawnAt = this.now()
  }

  // จุดที่จอบอร์ดในซิมวาดทับภาพกล้อง: ผลล่าสุดที่เจอจุด เมื่อโปรแกรมเพิ่งสั่งวาด ทั้งสองอย่างไม่เก่ากว่า maxAge
  // โปรแกรมที่ไม่ใช้บล็อกวาดจุดจึงไม่เห็นจุดบนจอ เหมือนบนบอร์ดจริง
  screenView(maxAge = 1000) {
    const view = this.landmarkView()
    const now = this.now()
    if (!view || !view.points || this.drawnAt == null) return null
    if (now - this.drawnAt > maxAge || now - view.at > maxAge) return null

    return view
  }

  _missing() {
    this.status = 'missing'
    if (typeof this.onMissing === 'function') this.onMissing()
  }

  _ensureWorker() {
    if (this.worker) return
    this.worker = this.createWorker()
    this.worker.onmessage = ev => this._onMessage(ev.data)
    this.worker.onerror = ev => {
      this.log.warn('[KMV vision] worker error', ev && ev.message)
      for (const { reject } of this.requests.values()) reject(new Error('worker error'))
      this.requests.clear()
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

  // ส่งภาพใหม่ที่สุดเข้า worker ถ้าว่างและมีภาพที่ยังไม่ได้รัน
  _pump() {
    if (this.status !== 'ready' || this.busy || !this.camera) return
    const frame = this.camera.latest
    if (!frame || frame.id === this.lastFrameId) return
    this.busy = true
    this.lastFrameId = frame.id
    this._runFrame(frame)
      .catch(e => this.log.warn('[KMV vision] inference failed', e))
      .finally(() => {
        this.busy = false
      })
  }

  async _runFrame(frame) {
    if (this.spec.pipeline === 'landmark') return this._runLandmarkFrame(frame)
    const image = await this.frameToImage(frame)
    if (!image) return
    const transfer = typeof image.close === 'function' ? [image] : []
    const res = await this._request({ type: 'run', image, pre: this.spec.pre }, transfer)
    this.latest = { frameId: frame.id, outputs: res.outputs, rect: res.rect, src: res.src, ms: res.ms }
    this.classified = null
    this.decoded = null
  }

  // ผลจำแนกล่าสุด { class_id, label, probability } หรือ null ถ้ายังไม่มี
  classify() {
    this._pump()
    if (!this.latest || !this.spec || this.spec.task !== 'classify') return null
    if (this.spec.pipeline === 'landmark') return { ...this.latest.landmarkResult }
    if (!this.classified) this.classified = classifyResult(firstOutput(this.latest.outputs).data, this.labels, { probability: this.spec.probability })

    return this.classified
  }

  // กรอบล่าสุดในพิกัดของภาพขนาด w × h ที่ Python ส่งมา
  detect(conf, iouThreshold, w, h) {
    this._pump()
    if (!this.latest || !this.spec || this.spec.task !== 'detect') return []
    const key = [conf, iouThreshold, w, h].join('|')
    if (this.decoded && this.decoded.key === key && this.decoded.ref === this.latest) return this.decoded.boxes
    const { rect, src } = this.latest
    const boxes = decodeBoxes(this.spec, this.latest.outputs, { conf, iou: iouThreshold, labels: this.labels })
      .map(b => toImageSpace(b, rect, src, w, h))
    this.decoded = { key, ref: this.latest, boxes }

    return boxes
  }

  // เริ่มรันใหม่: ลืมผลเดิม แต่เก็บโมเดลที่โหลดแล้วไว้ใช้ต่อถ้ายังเป็นโมเดลเดิม
  reset() {
    this.loading = null
    this.status = this.status === 'error' ? 'none' : this.status
    this.latest = null
    this.classified = null
    this.decoded = null
    this.lastFrameId = 0
    this.drawnAt = null
    if (this.camera) this.camera.setNeedFrames(false)
  }
}

