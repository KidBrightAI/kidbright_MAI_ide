/*
 * Worker ที่หา landmark ด้วย MediaPipe tasks-vision (module worker)
 * ใช้ทั้งตอนเทรนใน IDE (ภาพในชุดข้อมูล) และในซิม KMV (ภาพจากกล้อง) คืนจุดเป็นพิกเซลของภาพ
 * ส่วน feature คำนวณที่ src/engine/landmarks/features.js ให้ตรงกับบอร์ด
 *
 *   -> {type:'init', id, task:'hand', base?, model?}         <- {type:'ready', id, ms}
 *   -> {type:'detect', id, image: ImageBitmap | Blob}         <- {type:'result', id, w, h, hands:[{points:[[x,y,z]...21], handedness, score}], ms}
 *   ทุกคำสั่งตอบ {type:'error', id, error} เมื่อพัง
 *
 * ไฟล์นี้ไม่ผ่าน bundler (คัดลอกไป dist ด้วย npm run copy) โหลด MediaPipe จาก jsDelivr แบบเดียวกับ Pyodide
 * MediaPipe เป็น Apache-2.0 และเป็นต้นทางของ hand_landmarks.mud ใน MaixPy จุดจึงเป็นชุดเดียวกับบนบอร์ด
 */
const VERSION = '1.2.3'
const DEFAULT_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`
const MODELS = {
  hand: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
}

const state = { vision: null, task: null, kind: null }

async function loadVision(base) {
  if (!state.vision) {
    const mod = await import(`${base}/vision_bundle.mjs`)
    const fileset = await mod.FilesetResolver.forVisionTasks(`${base}/wasm`, true)
    state.vision = { mod, fileset }
  }

  return state.vision
}

async function init(msg) {
  const t0 = performance.now()
  const kind = msg.task || 'hand'
  if (kind !== 'hand') throw new Error(`landmark task "${kind}" is not supported yet`)
  if (state.kind === kind && state.task) return { type: 'ready', id: msg.id, ms: 0 }
  const { mod, fileset } = await loadVision(msg.base || DEFAULT_BASE)
  if (state.task) state.task.close()
  state.task = await mod.HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: msg.model || MODELS.hand, delegate: 'CPU' },
    runningMode: 'IMAGE',
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
  })
  state.kind = kind

  return { type: 'ready', id: msg.id, ms: performance.now() - t0 }
}

// MediaPipe คืน x, y เป็นสัดส่วนของกว้างและสูง (หน่วยต่างกันถ้าภาพไม่จัตุรัส) จึงคูณกลับเป็นพิกเซล
// z ใช้สเกลเดียวกับ x ตามเอกสาร MediaPipe
function toHands(result, w, h) {
  return (result.landmarks || []).map((pts, i) => {
    const hand = (result.handedness && result.handedness[i] && result.handedness[i][0]) || {}

    return { points: pts.map(p => [p.x * w, p.y * h, p.z * w]), handedness: hand.categoryName || '', score: hand.score || 0 }
  })
}

async function detect(msg) {
  if (!state.task) throw new Error('landmark task not initialised')
  const t0 = performance.now()
  const bitmap = msg.image && typeof msg.image.close === 'function' ? msg.image : await createImageBitmap(msg.image)
  const w = bitmap.width
  const h = bitmap.height
  const result = state.task.detect(bitmap)
  bitmap.close()

  return { type: 'result', id: msg.id, w, h, hands: toHands(result, w, h), ms: performance.now() - t0 }
}

let chain = Promise.resolve()
self.onmessage = ev => {
  const msg = ev.data || {}
  chain = chain.then(async () => {
    try {
      if (msg.type === 'init') return self.postMessage(await init(msg))
      if (msg.type === 'detect') return self.postMessage(await detect(msg))
      throw new Error(`unknown message ${msg.type}`)
    } catch (e) {
      return self.postMessage({ type: 'error', id: msg.id, error: String((e && e.message) || e) })
    }
  })
}
