/*
 * Worker ที่หา landmark ด้วย MediaPipe tasks-vision (module worker)
 * ใช้ทั้งตอนเทรนใน IDE (ภาพในชุดข้อมูล) และในซิม KMV (ภาพจากกล้อง) คืนจุดเป็นพิกเซลของภาพ
 * ส่วน feature คำนวณที่ src/engine/landmarks/features.js ให้ตรงกับบอร์ด
 *
 *   -> {type:'init', id, task:'hand' | 'face', base?, model?}   <- {type:'ready', id, ms}
 *   -> {type:'detect', id, image: ImageBitmap | Blob}           <- {type:'result', id, w, h, objects:[{points:[[x,y,z]...], label, score}], ms}
 *   มือได้ 21 จุด (มือเดียว label เป็นมือซ้ายหรือขวา) หน้าได้ 478 จุดต่อหน้า (score คือขนาดหน้าเทียบกับภาพ)
 *   ทุกคำสั่งตอบ {type:'error', id, error} เมื่อพัง
 *
 * ไฟล์นี้ไม่ผ่าน bundler (คัดลอกไป dist ด้วย npm run copy) โหลด MediaPipe จาก jsDelivr แบบเดียวกับ Pyodide
 * MediaPipe เป็น Apache-2.0 และเป็นต้นทางของ hand_landmarks.mud ใน MaixPy จุดจึงเป็นชุดเดียวกับบนบอร์ด
 */
const VERSION = '1.2.3'
const DEFAULT_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`

// ระบุเวอร์ชันของโมเดล ไม่ใช้ latest ซึ่ง Google เปลี่ยนได้ทุกเมื่อ แล้วจุดในซิมจะไม่ตรงกับตอนเทรน
// (ตรวจ 2026-11-28: เวอร์ชัน 1 คือไฟล์เดียวกับ latest, md5 ตรงกัน)
const MODELS = {
  hand: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  face: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
}

// สัดส่วนพื้นที่กรอบของจุดทั้งหมดต่อภาพ
function boxShare(points, w, h) {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const [x, y] of points) {
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
  }

  return points.length ? ((x1 - x0) * (y1 - y0)) / (w * h) : 0
}

// ค่าตั้งของแต่ละ task (MediaPipe ใช้ชื่อ class ต่างกัน) เลือกมือหรือหน้าแบบเดียวกับ classifier_runtime.py บนบอร์ด
const TASKS = {
  // บนบอร์ด nn.HandLandmarks.detect(conf_th=0.7, conf_th2=0.8): 0.7 คือคะแนนหาฝ่ามือ 0.8 คือคะแนนว่ามีมือจริงของโมเดลจุด
  // แล้วใช้มือที่คะแนนหาฝ่ามือสูงสุด ซึ่งคือมือเดียวที่ MediaPipe คืนเมื่อ numHands เป็น 1
  hand: {
    create: (mod, fileset, model) => mod.HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: model, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numHands: 1,
      minHandDetectionConfidence: 0.7,
      minHandPresenceConfidence: 0.8,
    }),
    objects: (result, w, h) => (result.landmarks || []).map((pts, i) => {
      const hand = (result.handedness && result.handedness[i] && result.handedness[i][0]) || {}

      return { points: toPixels(pts, w, h), label: hand.categoryName || '', score: hand.score || 0 }
    }),
  },

  // บนบอร์ดเรียงหน้าจากใหญ่ไปเล็ก (sort=1) แล้วใช้หน้าแรกที่หาจุดได้ จึงให้ score เป็นขนาดหน้าเทียบกับภาพ
  // bestObject จะเลือกหน้าที่ใหญ่ที่สุดเหมือนกัน
  face: {
    create: (mod, fileset, model) => mod.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: model, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numFaces: 4,
      minFaceDetectionConfidence: 0.5,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    }),
    objects: (result, w, h) => (result.faceLandmarks || []).map(pts => {
      const points = toPixels(pts, w, h)

      return { points, label: 'face', score: boxShare(points, w, h) }
    }),
  },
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
  if (!TASKS[kind]) throw new Error(`landmark task "${kind}" is not supported`)
  if (state.kind === kind && state.task) return { type: 'ready', id: msg.id, ms: 0 }
  const { mod, fileset } = await loadVision(msg.base || DEFAULT_BASE)
  if (state.task) state.task.close()
  state.task = null
  state.task = await TASKS[kind].create(mod, fileset, msg.model || MODELS[kind])
  state.kind = kind

  return { type: 'ready', id: msg.id, ms: performance.now() - t0 }
}

// MediaPipe คืน x, y เป็นสัดส่วนของกว้างและสูง (หน่วยต่างกันถ้าภาพไม่จัตุรัส) จึงคูณกลับเป็นพิกเซล
// z ใช้สเกลเดียวกับ x ตามเอกสาร MediaPipe
function toPixels(pts, w, h) {
  return pts.map(p => [p.x * w, p.y * h, p.z * w])
}

async function detect(msg) {
  if (!state.task) throw new Error('landmark task not initialised')
  const t0 = performance.now()
  const bitmap = msg.image && typeof msg.image.close === 'function' ? msg.image : await createImageBitmap(msg.image)
  const w = bitmap.width
  const h = bitmap.height
  const result = state.task.detect(bitmap)
  bitmap.close()

  return { type: 'result', id: msg.id, w, h, objects: TASKS[state.kind].objects(result, w, h), ms: performance.now() - t0 }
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
