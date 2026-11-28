//simulator edit (start)
// รันโค้ด Python ของผู้ใช้ใน Pyodide แล้วคุยกับ KMV ผ่าน src/engine/kmv
// mock ของบอร์ดอยู่ใน src/engine/kmv/py/*.py และเรียก js.kmv.* (src/engine/kmv/hal.js)
// การส่งและรับข้อมูลกับ Unity อยู่ใน src/engine/kmv/bridge.js ที่เดียว
import { ref } from 'vue'
import { toast } from 'vue3-toastify'
import { kmvVision } from '@/engine/kmv/ai/vision'
import { kmvBridge } from '@/engine/kmv/bridge'
import { buzzerSynth } from '@/engine/kmv/buzzer'
import { installHal, kmvHal } from '@/engine/kmv/hal'
import aiSource from '@/engine/kmv/py/kmv_ai.py?raw'
import halSource from '@/engine/kmv/py/kmv_hal.py?raw'
import simSource from '@/engine/kmv/py/kmv_sim.py?raw'
import { readSimModel } from '@/engine/model-formats'
import { t } from '@/plugins/i18n'
import { useWorkspaceStore } from '@/store/workspace'

let currentHighlightCallback = null
let stepResolver = null

// รอบการรันปัจจุบัน { id, stopped } ใช้แยกการกดหยุดออกจากโปรแกรมที่จบเอง
let activeRun = null
let runCounter = 0

// สถานะการรันของ Simulator
export const SIM_STATE = {
  IDLE: 'IDLE',
  RUNNING: 'RUNNING',
  PAUSED: 'PAUSED',
  STEPPING: 'STEPPING',
}

export const simState = ref(SIM_STATE.IDLE)
export const simSpeed = ref(250) // ความเร็วการรันในหน่วย ms ต่อบล็อก (ค่าเริ่มต้น 250ms)
export const currentBlockId = ref(null)

if (typeof window !== 'undefined') {
  window._kmv_sim_running = false
}

export function registerHighlightCallback(callback) {
  currentHighlightCallback = callback
}

export function highlightBlockInIDE(blockId) {
  currentBlockId.value = blockId || null
  if (currentHighlightCallback) {
    try {
      currentHighlightCallback(blockId || null)
    } catch (e) {
      console.warn("[Simulator] highlight callback error:", e)
    }
  }
}

// 1. โหลด Pyodide (WebAssembly Python) และ HAL ของซิม
let pyodidePromise = null
let halPromise = null

export async function ensurePyodide() {
  if (typeof window === 'undefined') return null
  if (window.pyodide) return window.pyodide
  if (pyodidePromise) return pyodidePromise

  pyodidePromise = (async () => {
    if (typeof window.loadPyodide !== 'function') {
      await new Promise((resolve, reject) => {
        const existing = document.querySelector('script[src*="pyodide.js"]')
        if (existing) {
          existing.addEventListener('load', resolve)
          existing.addEventListener('error', reject)

          return
        }
        const script = document.createElement('script')
        script.src = 'https://cdn.jsdelivr.net/pyodide/v0.24.1/full/pyodide.js'
        script.onload = resolve
        script.onerror = reject
        document.head.appendChild(script)
      })
    }

    if (typeof window.loadPyodide === 'function') {
      window.pyodide = await window.loadPyodide()
    }

    return window.pyodide
  })()

  return pyodidePromise
}

// เขียน kmv_hal.py, kmv_ai.py และ kmv_sim.py ลง FS ของ Pyodide แล้วติดตั้ง mock ครั้งเดียว
async function ensureHal(pyodide) {
  if (!halPromise) {
    halPromise = (async () => {
      pyodide.FS.writeFile('/home/pyodide/kmv_hal.py', halSource)
      pyodide.FS.writeFile('/home/pyodide/kmv_ai.py', aiSource)
      pyodide.FS.writeFile('/home/pyodide/kmv_sim.py', simSource)
      pyodide.runPython([
        'import sys, importlib',
        'if "/home/pyodide" not in sys.path:',
        '    sys.path.insert(0, "/home/pyodide")',
        'importlib.invalidate_caches()',
        'import kmv_hal, kmv_ai',
        'kmv_hal.install()',
        'kmv_ai.install()',
      ].join('\n'))
    })().catch(err => {
      halPromise = null
      throw err
    })
  }

  return halPromise
}

// 2. ฟังก์ชันควบคุมการรัน (Run, Pause, Resume, Step, Stop, Speed)
export function startSimulator(mode = SIM_STATE.RUNNING) {
  if (typeof window !== 'undefined') {
    window._kmv_sim_running = true
  }
  simState.value = mode
}

export function pauseSimulator() {
  if (simState.value === SIM_STATE.RUNNING) {
    simState.value = SIM_STATE.PAUSED
    console.log("[Simulator] Paused at block:", currentBlockId.value)
  }
}

export function resumeSimulator() {
  if (simState.value === SIM_STATE.PAUSED || simState.value === SIM_STATE.STEPPING) {
    simState.value = SIM_STATE.RUNNING
    console.log("[Simulator] Resumed running")
    if (stepResolver) {
      const resolve = stepResolver
      stepResolver = null
      resolve()
    }
  }
}

export function stepSimulator() {
  if (simState.value === SIM_STATE.PAUSED || simState.value === SIM_STATE.STEPPING) {
    simState.value = SIM_STATE.STEPPING
    console.log("[Simulator] Stepping 1 block...")
    if (stepResolver) {
      const resolve = stepResolver
      stepResolver = null
      resolve()
    }
  }
}

function releaseStep() {
  if (stepResolver) {
    const resolve = stepResolver
    stepResolver = null
    resolve()
  }
}

// ผู้ใช้กดหยุด (หรือปิดหน้าซิม): Python หยุดที่ sleep หรือรอบลูปถัดไป แล้วล้างจอและกล้องใน KMV
export function stopSimulatorPython() {
  if (typeof window !== 'undefined') {
    window._kmv_sim_running = false
  }
  simState.value = SIM_STATE.IDLE
  highlightBlockInIDE(null)
  buzzerSynth.stopTone()
  if (!activeRun || !activeRun.stopped) {
    if (activeRun) activeRun.stopped = true
    kmvBridge.stop('user')
  }
  releaseStep()
}

export function setSimulatorSpeed(ms) {
  simSpeed.value = Math.max(0, Math.min(2000, Number(ms) || 250))
}

// โปรแกรมจบเองหรือมีข้อผิดพลาด: ล้างจอแต่คงขาออกไว้เหมือนบอร์ดจริง
export function onSimulatorFinish(run = activeRun, reason = 'end') {
  if (run && run !== activeRun) return
  activeRun = null
  if (typeof window !== 'undefined') {
    window._kmv_sim_running = false
  }
  simState.value = SIM_STATE.IDLE
  highlightBlockInIDE(null)
  buzzerSynth.stopTone()
  if (run && !run.stopped) kmvBridge.stop(reason)
  releaseStep()
}

// Pyodide พร้อม mock ของบอร์ดที่ล้างค่าของรอบก่อนแล้ว
async function preparePython(rawCode) {
  const pyodide = await ensurePyodide()
  if (!pyodide) {
    throw new Error("Pyodide engine could not be initialized.")
  }
  await ensureHal(pyodide)
  pyodide.runPython('import kmv_hal\nkmv_hal.reset()')

  // บล็อก AI: รู้ก่อนเริ่มว่าโปรเจคมี model.onnx ไหม ผลครั้งแรกจึงตรงกับรอบที่เหลือ
  if (/\b(classifier_runtime|detector_runtime)\b/.test(rawCode)) await kmvVision.prepare()

  return pyodide
}

// ฟังก์ชันหลักในการรันโค้ด Python ผ่าน Pyodide
export async function runSimulatorPython(rawCode) {
  if (!rawCode || typeof rawCode !== 'string' || rawCode.trim().length === 0) {
    console.warn("[Simulator] Empty code provided, skipping execution.")

    return
  }

  // หากมีงานเก่าค้างอยู่ ให้สั่งหยุดก่อนเริ่มงานใหม่
  if (typeof window !== 'undefined' && window._kmv_sim_running) {
    stopSimulatorPython()
    await new Promise(resolve => setTimeout(resolve, 100))
  }

  const run = { id: ++runCounter, stopped: false }
  activeRun = run
  startSimulator(SIM_STATE.RUNNING)
  kmvHal.reset()
  kmvBridge.run()

  let reason = 'end'
  let scope = null
  try {
    const pyodide = await preparePython(rawCode)

    const simCode = CodeToSim(rawCode)
    console.log("[Simulator] Running Python simulation in Pyodide...")

    // namespace ใหม่ทุกรอบ ตัวแปรของรอบก่อนจะไม่ค้าง
    scope = pyodide.globals.get('dict')()
    scope.set('__name__', '__main__')
    await pyodide.runPythonAsync(simCode, { globals: scope })
    console.log("[Simulator] Python simulation completed successfully.")
  } catch (err) {
    const errStr = String(err && (err.message || err))
    if (errStr.includes("SIM_STOPPED") || errStr.includes("KeyboardInterrupt")) {
      console.log("[Simulator] Execution stopped by user.")
    } else {
      reason = 'error'
      console.error("[Simulator Runtime Error]:", err)
    }
  } finally {
    if (scope) {
      try {
        scope.destroy()
      } catch (e) {
        // ถูกทำลายไปแล้ว
      }
    }
    onSimulatorFinish(run, reason)
  }
}

// Hook ที่ Python จะเรียกก่อนประมวลผลแต่ละบล็อก
export function _kmv_step_hook(blockId) {
  if (typeof window !== 'undefined' && !window._kmv_sim_running) {
    highlightBlockInIDE(null)
    simState.value = SIM_STATE.IDLE

    return Promise.reject(new Error("SIM_STOPPED"))
  }

  // ไฮไลต์บล็อกปัจจุบันบน Blockly
  highlightBlockInIDE(blockId)

  // ถ้าอยู่ในโหมด STEPPING: ให้สลับกลับเป็น PAUSED แล้วรอคำสั่ง Step/Resume รอบถัดไป
  if (simState.value === SIM_STATE.STEPPING) {
    simState.value = SIM_STATE.PAUSED

    return new Promise(resolve => {
      stepResolver = resolve
    })
  }

  // ถ้าอยู่ในโหมด PAUSED: รอจนกว่าผู้ใช้จะกด Step หรือ Resume
  if (simState.value === SIM_STATE.PAUSED) {
    return new Promise(resolve => {
      stepResolver = resolve
    })
  }

  // ถ้าอยู่ในโหมด RUNNING: หน่วงเวลาตาม simSpeed ก่อนไปบล็อกถัดไป
  const delay = simSpeed.value
  if (delay > 0) {
    return new Promise(resolve => {
      let timer = null
      timer = setTimeout(() => {
        stepResolver = null
        resolve()
      }, delay)

      // ปลดล็อคได้ทันทีหากมีคำสั่ง Pause / Stop ระหว่างหน่วงเวลา
      stepResolver = () => {
        if (timer) clearTimeout(timer)
        resolve()
      }
    })
  }

  return Promise.resolve()
}

// 3. โค้ดที่ Pyodide รัน: ส่งโค้ดผู้ใช้ให้ kmv_sim.run ซึ่งแปลง AST แล้วรันใน namespace นี้
// kmv_sim ทำให้ฟังก์ชันที่มี sleep หรือลูปเป็น async def, ใส่จุดตรวจปุ่มหยุดที่ต้นรอบลูป และคงเลขบรรทัดเดิม
// (ของเดิมแทนข้อความด้วย regex จึงใส่ await ใน def ธรรมดาและเป็น SyntaxError)
// ไม่ส่งคำสั่งไป KMV ระหว่างแปลง และไม่ตัด (1 - (...)) ของบล็อกอ่านขา V831 เพราะ HAL คืนระดับไฟจริงที่ขา
export function CodeToSim(code) {
  if (!code) return ""

  // JSON string เป็น string literal ของ Python ที่ถูกต้องเสมอ
  return `import kmv_sim\nawait kmv_sim.run(${JSON.stringify(code)}, globals())\n`
}

// 3.1 AI ในซิมใช้ model.onnx ของโปรเจคที่เปิดอยู่ (ดาวน์โหลดมาพร้อมโมเดลของบอร์ด ดู src/engine/model-formats/sim-onnx.js)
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

// 4. ทางเข้าเดิมสำหรับโค้ดที่ยังเรียก writePinToKMV (useProjectActions.js, SelectBoardDialog.vue, generator)
export const writePinToKMV = (pin, val) => kmvHal.legacy(pin, val)

// 5. ผูกเข้ากับ Global Window Scope สำหรับ Python และ Simulator Controller
if (typeof window !== 'undefined') {
  installHal(window, kmvHal)
  window.highlightBlockInIDE = highlightBlockInIDE
  window._kmv_step_hook = _kmv_step_hook
  window._kmv_on_finish = () => {}
  window.pauseSimulator = pauseSimulator
  window.resumeSimulator = resumeSimulator
  window.stepSimulator = stepSimulator
  window.stopSimulator = stopSimulatorPython
  window.runSimulatorPython = runSimulatorPython
  window.setSimulatorSpeed = setSimulatorSpeed
}

//simulator edit (end)
