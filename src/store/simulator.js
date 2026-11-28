//simulator edit (start)
// รันโค้ด Python ของผู้ใช้ใน Pyodide แล้วคุยกับ KMV ผ่าน src/engine/kmv
// mock ของบอร์ดอยู่ใน src/engine/kmv/py/*.py และเรียก js.kmv.* (src/engine/kmv/hal.js)
// การส่งและรับข้อมูลกับ Unity อยู่ใน src/engine/kmv/bridge.js ที่เดียว
import { ref } from 'vue'
import { kmvBridge } from '@/engine/kmv/bridge'
import { buzzerSynth } from '@/engine/kmv/buzzer'
import { installHal, kmvHal } from '@/engine/kmv/hal'
import aiSource from '@/engine/kmv/py/kmv_ai.py?raw'
import halSource from '@/engine/kmv/py/kmv_hal.py?raw'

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

// เขียน kmv_hal.py และ kmv_ai.py ลง FS ของ Pyodide แล้วติดตั้ง mock ครั้งเดียว
async function ensureHal(pyodide) {
  if (!halPromise) {
    halPromise = (async () => {
      pyodide.FS.writeFile('/home/pyodide/kmv_hal.py', halSource)
      pyodide.FS.writeFile('/home/pyodide/kmv_ai.py', aiSource)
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
    const pyodide = await ensurePyodide()
    if (!pyodide) {
      throw new Error("Pyodide engine could not be initialized.")
    }
    await ensureHal(pyodide)
    pyodide.runPython('import kmv_hal\nkmv_hal.reset()')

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

// 3. แปลงโค้ด Python ก่อนรันใน Simulator
// แปลงโค้ดอย่างเดียว ไม่ส่งคำสั่งไป KMV ระหว่างแปลง (ของเดิมสแกนหาบล็อกจอและกล้องแล้วส่งล่วงหน้า)
// และไม่ตัด (1 - (...)) ของบล็อกอ่านขา V831 แล้ว เพราะ HAL คืนระดับไฟจริงที่ขา
export function CodeToSim(code) {
  if (!code) return ""

  // 3.1 แปลง sleep() และ time.sleep() ให้เป็น await _kmv_sleep() เพื่อหยุดได้ทันทีเมื่อกดยกเลิก
  let asyncCode = code
    .replace(/\bfrom\s+time\s+import\s+sleep\b/g, "# from time import sleep")
    .replace(/\btime\.sleep\s*\(/g, "await _kmv_sleep(")
    .replace(/(^|[^\w.])sleep\s*\(/g, "$1await _kmv_sleep(")

  // 3.2 ป้องกันลูป while ค้าง และรองรับการสั่งหยุดผ่าน window._kmv_sim_running พร้อม yield ให้เบราว์เซอร์
  asyncCode = asyncCode.replace(
    /(^[ \t]*)while\s+([^:\n]+)\s*:/gm,
    (match, indent, cond) => {
      const trimmed = cond.trim()
      let condCode = `getattr(sys.modules.get('js', None), '_kmv_sim_running', True)`
      if (trimmed !== 'True' && trimmed !== '1' && !trimmed.includes('_kmv_sim_running')) {
        condCode += ` and (${trimmed})`
      }

      return `${indent}while ${condCode}:\n${indent}  await asyncio.sleep(0.005)`
    },
  )

  // 3.3 ป้องกันลูป for ค้าง และรองรับการสั่งหยุดผ่าน window._kmv_sim_running พร้อม yield ให้เบราว์เซอร์
  asyncCode = asyncCode.replace(
    /(^[ \t]*)for\s+([^:\n]+)\s*:/gm,
    (match, indent, loopExpr) => {
      return `${indent}for ${loopExpr}:\n${indent}  if not getattr(sys.modules.get('js', None), '_kmv_sim_running', True): break\n${indent}  await asyncio.sleep(0.005)`
    },
  )

  // 3.4 แทรก asyncio.sleep ให้กับบล็อกว่าง (pass) เพื่อป้องกันลูปว่างดูด CPU
  asyncCode = asyncCode.replace(/(\n[ \t]*)pass([ \t]*(?:\n|$))/g, '$1await asyncio.sleep(0.01)\n$1pass$2')

  // ย่อหน้าโค้ดผู้ใช้ให้อยู่ใต้ try ระดับบนสุด ตัวแปรจึงเป็น global จริง และ global ในฟังก์ชันของ Blockly ใช้ได้
  // Pyodide รัน await ระดับบนสุดได้ (runPythonAsync)
  const indentedUserCode = asyncCode
    .split('\n')
    .map(line => line.trim().length > 0 ? '    ' + line : '')
    .join('\n')

  const userBody = indentedUserCode.trim().length > 0 ? indentedUserCode : '    pass'

  return `import sys
import asyncio
from kmv_hal import _kmv_sleep, _kmv_step
from machine import Pin

try:
${userBody}
    # สำหรับโปรแกรมที่ไม่มีลูป ให้หน่วงเวลาแสดงผลบน Simulator สักครู่ก่อนสิ้นสุด
    await asyncio.sleep(0.5)
except KeyboardInterrupt:
    pass
`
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
