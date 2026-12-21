// AI ในซิม KMV บนตัวรันของ NECTEC (src/store/simulator.js)
// - Python: kmv_ai.py ติดตั้ง classifier_runtime, detector_runtime, voice_runtime ลง sys.modules ก่อน mock ของ simulator.js
//   (mock ของ NECTEC ข้ามเมื่อมีโมดูลชื่อนั้นอยู่แล้ว) แล้วถามผลผ่าน window.kmv.ai_*
// - โมเดล: model.onnx (เทรนบนเซิร์ฟเวอร์) หรือ model.json (landmarks + ตัวจำแนกที่เทรนใน Designer) ของโปรเจคที่เปิดอยู่
// - ภาพ: กล้องที่ IDE เปิดเอง (ide-webcam-frames.js)
import { toast } from 'vue3-toastify'
import { ideWebcamFrames } from './ide-webcam-frames'
import { VisionRuntime } from './vision'
import { drawLandmarks } from '@/engine/landmarks/skeleton'
import { drawShapes, parseShapes } from '@/engine/kmv/screen-shapes'
import aiSource from '@/engine/kmv/py/kmv_ai.py?raw'
import { readSimModel } from '@/engine/model-formats'
import { isReadyModel } from '@/engine/extensions'
import { t } from '@/plugins/i18n'
import { useWorkspaceStore } from '@/store/workspace'

export const kmvVision = new VisionRuntime({ camera: ideWebcamFrames })

// โมเดลที่ไม่ต้องเทรน เรียกด้วยชื่อแทน hash ของโปรเจค (บล็อก maix3_nn_yolo_load_coco)
// บนบอร์ดเป็นโมเดลที่มากับ MaixPy ใน /root/models ส่วนในซิมเป็นไฟล์ ONNX ตัวเดียวกันที่แจกไปกับ IDE
export const PRETRAINED = Object.freeze({
  coco80: Object.freeze({
    url: '/src/static/ml/models/yolo11n.onnx',
    info: Object.freeze({ projectType: 'OBJECT_DETECTION', modelType: 'yolo11n', boardId: 'kidbright-mai-plus' }),
  }),
})

const pretrained = new Map()

// runtime ของโมเดลตามชื่อ ไม่มีชื่อ (หรือไม่รู้จัก) คือโมเดลของโปรเจค
export function visionFor(which) {
  const spec = which ? PRETRAINED[which] : null
  if (!spec) return kmvVision
  if (!pretrained.has(which)) {
    const runtime = new VisionRuntime({ camera: ideWebcamFrames })
    runtime.modelSource = async () => ({ key: which, info: spec.info, labels: [], read: async () => (await fetch(spec.url)).arrayBuffer() })
    pretrained.set(which, runtime)
  }

  return pretrained.get(which)
}

function labelNames(labels) {
  return (labels || []).map(l => (l && typeof l === 'object' ? l.label : l)).filter(l => l !== undefined && l !== null).map(String).sort()
}

export async function simModelSource() {
  const ws = useWorkspaceStore()

  // a ready-made model is loaded by name (visionFor), not from the project
  if (!ws.id || !ws.model || !ws.model.hash || isReadyModel(ws.model)) return null

  // landmarks + ตัวจำแนกที่เทรนใน Designer: ไฟล์โมเดลคือ model.json ของโปรเจคเอง
  if (ws.model.type === 'json') {
    return {
      key: `${ws.id}:${ws.model.hash}`,
      landmark: true,
      labels: labelNames(ws.labels),
      read: async () => {
        const file = await ws.$fs.readAsFile(`${ws.id}/model.json`)

        return file ? JSON.parse(await file.text()) : null
      },
    }
  }

  return {
    key: `${ws.id}:${ws.model.hash}`,
    info: { projectType: ws.projectType, modelType: ws.trainConfig?.modelType, boardId: ws.currentBoard?.id },

    // เซิร์ฟเวอร์เรียง label ตามตัวอักษรก่อนเทรน ลำดับนี้จึงตรงกับเลข class
    labels: labelNames(ws.labels),
    read: async () => {
      const file = await readSimModel(ws.$fs, ws.id)

      return file ? file.arrayBuffer() : null
    },
  }
}

let missingWarnedFor = null
kmvVision.modelSource = simModelSource
kmvVision.onMissing = () => {
  const ws = useWorkspaceStore()
  const key = `${ws.id}:${ws.model?.hash}`
  if (missingWarnedFor === key) return
  missingWarnedFor = key
  toast.info(t('simulator.noSimModel'))
}

// รูปที่โปรแกรมวาดลงภาพล่าสุดที่สั่งแสดง (show_shapes) ล้างทุกครั้งที่เริ่มรันใหม่ (prepareSimAi)
let shown = null

// ฟังก์ชันที่ kmv_ai.py เรียก ค่าที่คืนเป็น string หรือตัวเลขเพื่อให้ Pyodide แปลงง่าย
export const simAi = {
  // 1 = KidBright mAI (V831), 2 = KidBright mAI Plus (MaixCAM) เหมือนเลขบอร์ดของ KMV
  board() {
    const ws = useWorkspaceStore()

    return ws.currentBoard?.id === 'kidbright-mai-plus' ? 2 : 1
  },

  ai_load(labelsJson, which) {
    let labels = []
    try {
      labels = JSON.parse(labelsJson || '[]')
    } catch (e) {
      labels = []
    }

    return visionFor(which).load(labels)
  },

  ai_status(which) {
    return visionFor(which).status
  },

  ai_classify() {
    const result = kmvVision.classify()

    return result ? JSON.stringify(result) : ''
  },

  // กรอบในพิกัดของภาพ w × h ที่ Python ใช้
  ai_detect(conf, iou, w, h, which) {
    return JSON.stringify(visionFor(which).detect(Number(conf), Number(iou), Number(w) || 0, Number(h) || 0))
  },

  // บล็อกวาดจุด: จอบอร์ดวาดจุดทับภาพกล้อง (drawOnScreen) ตราบที่โปรแกรมยังสั่งวาด
  ai_draw() {
    kmvVision.markDrawn()
  },

  // disp.show(ภาพ) ในซิม (_MockDisplay ใน src/store/simulator.js): รูปที่โปรแกรมวาดลงภาพนั้น ในพิกัดของภาพ w × h
  // อยู่บนจอจนกว่าจะแสดงภาพใหม่ ภาพที่ไม่ได้วาดอะไรจึงล้างรูปเดิม เหมือนบอร์ดจริงที่แสดงภาพใหม่ทับ
  show_shapes(json, w, h) {
    const shapes = parseShapes(json)
    shown = shapes.length && w > 0 && h > 0 ? { shapes, w: Number(w), h: Number(h) } : null
  },
}

// หน้า KMV เรียกทุกครั้งที่ส่งภาพกล้องขึ้นจอบอร์ด (getIDEWebcamFrameSource ใน src/static/KMV/index.html)
// ด้วย canvas ขนาด w × h ของจอ: วาดรูปที่โปรแกรมวาดลงภาพ (กรอบของสิ่งที่ตรวจจับได้ เส้น วงกลม)
// และจุดมือ หน้า หรือร่างกายเมื่อโปรแกรมใช้บล็อกวาดจุด
// บนบอร์ดจริงทั้งหมดนี้ถูกวาดลงภาพก่อนแสดง ซิมวาดลงภาพกล้องที่ขึ้นจอแทน เพราะจอบอร์ดในซิมแสดงภาพกล้องสด ไม่ใช่ภาพจาก disp.show()
export function drawOnScreen(ctx, w, h) {
  if (shown) drawShapes(ctx, shown.shapes, { kx: w / shown.w, ky: h / shown.h })
  const view = kmvVision.screenView()
  if (!view || !view.w || !view.h) return
  drawLandmarks(ctx, view, { kx: w / view.w, ky: h / view.h, minRadius: 1 })
}

if (typeof window !== 'undefined') {
  window.kmv = Object.assign(window.kmv || {}, simAi, { drawOnScreen })
}

let installed = null

// เรียกก่อนรันโค้ดทุกครั้ง: ติดตั้ง kmv_ai ครั้งเดียวต่อ Pyodide แล้วเริ่มรอบใหม่ของ AI
export async function prepareSimAi(pyodide, rawCode) {
  if (installed !== pyodide) {
    pyodide.FS.writeFile('/home/pyodide/kmv_ai.py', aiSource)
    pyodide.runPython([
      'import sys, importlib',
      'if "/home/pyodide" not in sys.path:',
      '    sys.path.insert(0, "/home/pyodide")',
      'importlib.invalidate_caches()',
      'import kmv_ai',
      'kmv_ai.install()',
    ].join('\n'))
    installed = pyodide
  }
  kmvVision.reset()
  for (const runtime of pretrained.values()) runtime.reset()
  shown = null

  // บล็อก AI ที่ใช้โมเดลของโปรเจค: รู้ก่อนเริ่มว่าโปรเจคมีโมเดลไหม ผลครั้งแรกจึงตรงกับรอบที่เหลือ
  // โมเดลที่ไม่ต้องเทรน (Detector("coco80", ...)) ไม่นับ เพราะมีไฟล์เสมอและไม่ต้องเตือนว่าโปรเจคไม่มีโมเดล
  if (/\bClassifier\(|\bDetector\(\s*"(?!coco80")/.test(rawCode || '')) await kmvVision.prepare()
}
