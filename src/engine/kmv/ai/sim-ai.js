// AI ในซิม KMV บนตัวรันของ NECTEC (src/store/simulator.js)
// - Python: kmv_ai.py ติดตั้ง classifier_runtime, detector_runtime, voice_runtime ลง sys.modules ก่อน mock ของ simulator.js
//   (mock ของ NECTEC ข้ามเมื่อมีโมดูลชื่อนั้นอยู่แล้ว) แล้วถามผลผ่าน window.kmv.ai_*
// - โมเดล: model.onnx (เทรนบนเซิร์ฟเวอร์) หรือ model.json (landmarks + ตัวจำแนกที่เทรนใน Designer) ของโปรเจคที่เปิดอยู่
// - ภาพ: กล้องที่ IDE เปิดเอง (ide-webcam-frames.js)
import { toast } from 'vue3-toastify'
import { ideWebcamFrames } from './ide-webcam-frames'
import { VisionRuntime } from './vision'
import aiSource from '@/engine/kmv/py/kmv_ai.py?raw'
import { readSimModel } from '@/engine/model-formats'
import { t } from '@/plugins/i18n'
import { useWorkspaceStore } from '@/store/workspace'

export const kmvVision = new VisionRuntime({ camera: ideWebcamFrames })

function labelNames(labels) {
  return (labels || []).map(l => (l && typeof l === 'object' ? l.label : l)).filter(l => l !== undefined && l !== null).map(String).sort()
}

export async function simModelSource() {
  const ws = useWorkspaceStore()
  if (!ws.id || !ws.model || !ws.model.hash) return null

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

// ฟังก์ชันที่ kmv_ai.py เรียก ค่าที่คืนเป็น string หรือตัวเลขเพื่อให้ Pyodide แปลงง่าย
export const simAi = {
  // 1 = KidBright mAI (V831), 2 = KidBright mAI Plus (MaixCAM) เหมือนเลขบอร์ดของ KMV
  board() {
    const ws = useWorkspaceStore()

    return ws.currentBoard?.id === 'kidbright-mai-plus' ? 2 : 1
  },

  ai_load(labelsJson) {
    let labels = []
    try {
      labels = JSON.parse(labelsJson || '[]')
    } catch (e) {
      labels = []
    }

    return kmvVision.load(labels)
  },

  ai_status() {
    return kmvVision.status
  },

  ai_classify() {
    const result = kmvVision.classify()

    return result ? JSON.stringify(result) : ''
  },

  // กรอบในพิกัดของภาพ w × h ที่ Python ใช้
  ai_detect(conf, iou, w, h) {
    return JSON.stringify(kmvVision.detect(Number(conf), Number(iou), Number(w) || 0, Number(h) || 0))
  },
}

if (typeof window !== 'undefined') {
  window.kmv = Object.assign(window.kmv || {}, simAi)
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

  // บล็อก AI: รู้ก่อนเริ่มว่าโปรเจคมีโมเดลไหม ผลครั้งแรกจึงตรงกับรอบที่เหลือ
  if (/\b(classifier_runtime|detector_runtime)\b/.test(rawCode || '')) await kmvVision.prepare()
}
