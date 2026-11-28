/* eslint-disable import/extensions -- node --test imports these files directly and Node ESM needs the extension */
// ฟังก์ชันที่ Python ใน Pyodide เรียกผ่าน js.kmv (ดู py/kmv_hal.py)
// ทุกฟังก์ชันคืนค่าทันที ค่าที่มีโครงสร้างส่งเป็น JSON string เพื่อไม่ต้องจัดการ JsProxy
// ห้ามใช้ this ในฟังก์ชันเหล่านี้ เพราะ Pyodide อาจเรียกโดยไม่ผูก this
import { kmvBridge } from './bridge.js'
import { buzzerSynth } from './buzzer.js'
import { cameraSource } from './camera.js'
import { buildDisplayFrame } from './display.js'
import { kmvVision } from './ai/vision.js'
import { canonicalPin, idleLevel, pinCaps, servoPin } from './pins.js'

// ค่าเหล่านี้ generator ฝังไว้ด้วย js.writePinToKMV แต่ display.frame และ camera.stream ส่งแทนแล้ว
const LEGACY_SUPERSEDED = new Set([
  'DISPLAY_CAMERA',
  'CAMERA',
  'DISPLAY_COLOR',
  'COLOR',
  'DRAW_TEXT',
  'DISPLAY_DRAW_TEXT',
  'CAMERA_RESOLUTION',
  'SET_CAMERA_RESOLUTION',
  'CAMERA_CLOSE',
  'CLOSE_CAMERA',
])
const LEGACY_BOARD = new Set(['BOARD', 'BOARD_VER', 'BOARD_TYPE'])

const isTrue = v => v === true || v === 1 || String(v).trim().toLowerCase() === 'true' || String(v).trim() === '1'

function toLevel(value) {
  if (typeof value === 'boolean') return value ? 1 : 0
  const n = Number(value)
  if (Number.isFinite(n)) return n ? 1 : 0

  return isTrue(value) ? 1 : 0
}

export function createHal({ bridge = kmvBridge, buzzer = buzzerSynth, camera = cameraSource, vision = kmvVision, log = console } = {}) {
  const outputs = new Map()
  const warned = new Set()

  const board = () => bridge.board
  const warnOnce = (key, message) => {
    if (warned.has(key)) return
    warned.add(key)
    log.warn(`[KMV] ${message}`)
  }

  const hal = {
    board,

    // เรียกก่อนรันโปรแกรมทุกครั้ง
    reset() {
      outputs.clear()
      warned.clear()
      buzzer.stopTone()
      camera.reset()
      if (vision) vision.reset()
    },

    pin_mode(pin, mode) {
      const canon = canonicalPin(board(), pin)
      if (!canon) return
      const m = mode === 'in' || mode === 'servo' ? mode : 'out'
      bridge.send({ t: 'pin.mode', pin: canon, mode: m })
    },

    write_pin(pin, value) {
      const canon = canonicalPin(board(), pin)
      if (!canon) {
        warnOnce(`pin:${pin}`, `board ${board()} has no pin "${pin}"`)

        return
      }
      const level = toLevel(value)
      outputs.set(canon, { level, at: bridge.now() })
      bridge.send({ t: 'pin.write', pin: canon, value: level })
    },

    // ระดับไฟที่ขา: ค่าล่าสุดระหว่างที่เขียนเองกับที่ Unity ส่งมา ถ้ายังไม่มีเลยใช้ระดับตอนไม่มีอะไรต่อ
    read_pin(pin) {
      const b = board()
      const canon = canonicalPin(b, pin)
      if (!canon) {
        warnOnce(`pin:${pin}`, `board ${b} has no pin "${pin}"`)

        return idleLevel(b)
      }
      const out = outputs.get(canon)
      const inp = bridge.pinInput(canon)
      if (out && (!inp || out.at >= inp.at)) return out.level
      if (inp) return inp.value ? 1 : 0

      return idleLevel(b)
    },

    servo(pin, angle) {
      const canon = servoPin(board(), pin)
      if (!canon) {
        warnOnce(`servo:${pin}`, `board ${board()} has no servo pin "${pin}"`)

        return
      }
      const a = Number(angle)
      bridge.send({ t: 'servo', pin: canon, angle: Number.isFinite(a) ? Math.max(0, Math.min(180, a)) : 0 })
    },

    led(on) {
      bridge.send({ t: 'led', id: 'user', on: Boolean(on) })
    },

    // freq 0 คือปิด ms 0 คือดังจนกว่าจะสั่งใหม่
    buzzer(freq, ms) {
      const f = Math.max(0, Number(freq) || 0)
      const d = Math.max(0, Number(ms) || 0)
      if (f > 0) buzzer.playTone(f, d || null)
      else buzzer.stopTone()
      bridge.send({ t: 'buzzer', freq: f, ms: d })
    },

    // สวิตช์ทั้งสองต่อ ADC ตัวเดียว: ต่ำกว่า 300 คือ S1, 300–1000 คือ S2 (generators_gpio.js)
    read_buttons_adc() {
      const s = bridge.inputs.switches
      if (s.S1) return 100
      if (s.S2) return 500

      return 1500
    },

    read_switch(id) {
      return Boolean(bridge.inputs.switches[id])
    },

    // m/s², องศาต่อวินาที, °C ตามโปรโตคอล py/kmv_hal.py แปลงเป็นหน่วยของแต่ละบอร์ดเอง
    read_imu() {
      return JSON.stringify(bridge.inputs.imu)
    },

    read_tap() {
      return bridge.takeTap()
    },

    camera_open(w, h) {
      camera.start({ w: Math.round(Number(w)) || bridge.config.disp_w, h: Math.round(Number(h)) || bridge.config.disp_h })
    },

    // ขอภาพครั้งแรกเปิดสตรีมให้เอง คืนเลขภาพล่าสุด (0 ถ้ายังไม่มี) ไว้ให้ display.frame อ้างถึง
    camera_read() {
      if (!camera.streaming) camera.start({})

      return camera.frameId()
    },

    camera_close() {
      camera.stop()
    },

    display_show(json) {
      let img
      try {
        img = typeof json === 'string' ? JSON.parse(json) : json
      } catch (e) {
        warnOnce('display:json', 'display_show got invalid JSON')

        return
      }
      bridge.send(buildDisplayFrame(img))
    },

    display_size() {
      return JSON.stringify([bridge.config.disp_w, bridge.config.disp_h])
    },

    // AI ภาพ (src/engine/kmv/ai/vision.js): Classifier() และ Detector() ใน Python เรียก ai_load แล้วถามผลล่าสุด
    // สถานะ: none, loading, ready, missing (โปรเจคไม่มี model.onnx) หรือ error
    ai_load(labelsJson) {
      let labels = []
      try {
        labels = JSON.parse(labelsJson || '[]')
      } catch (e) {
        labels = []
      }

      return vision ? vision.load(labels) : 'missing'
    },

    ai_status() {
      return vision ? vision.status : 'missing'
    },

    ai_classify() {
      const result = vision ? vision.classify() : null

      return result ? JSON.stringify(result) : ''
    },

    // กรอบในพิกัดของภาพ w × h ที่ Python ใช้
    ai_detect(conf, iou, w, h) {
      if (!vision) return '[]'

      return JSON.stringify(vision.detect(Number(conf), Number(iou), Number(w) || 0, Number(h) || 0))
    },

    // js.writePinToKMV(pin, value) ที่ generator และโค้ดเดิมเรียก
    legacy(pin, value) {
      if (pin === undefined || pin === null || value === undefined) return
      const key = String(pin).trim().toUpperCase()
      if (LEGACY_SUPERSEDED.has(key)) return
      if (LEGACY_BOARD.has(key)) bridge.configure({ board: Number(value) === 2 ? 2 : 1 })
      else if (key === 'BUZZER') hal.buzzer(legacyBuzzerFreq(value), 0)
      else if (key === 'LED') hal.led(isTrue(value))
      else legacyPin(pin, value)
    },
  }

  // ค่าเดิมของ BUZZER: 1 คือดัง 1000 Hz, ตัวเลขมากกว่า 1 คือความถี่, 0 คือปิด
  function legacyBuzzerFreq(value) {
    if (isTrue(value)) return 1000
    const f = Number(value)

    return Number.isFinite(f) && f > 1 ? f : 0
  }

  // ชื่อขาเดิม: ค่ามากกว่า 1 บนขาเซอร์โวคือมุม นอกนั้นคือค่าขา
  function legacyPin(pin, value) {
    const b = board()
    const n = Number(value)
    if (servoPin(b, pin) && Number.isFinite(n) && n > 1) {
      hal.servo(pin, n)

      return
    }
    const canon = canonicalPin(b, pin)
    if (canon && pinCaps(b, canon).includes('write')) hal.write_pin(pin, value)
  }

  return hal
}

export const kmvHal = createHal()

// ให้ Python เรียก js.kmv.* และโค้ดเดิมเรียก js.writePinToKMV(...)
export function installHal(win = typeof window !== 'undefined' ? window : null, hal = kmvHal) {
  if (!win) return hal
  win.kmv = hal
  win.writePinToKMV = (pin, value) => hal.legacy(pin, value)

  return hal
}
