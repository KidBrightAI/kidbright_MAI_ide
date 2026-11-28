/* eslint-disable import/extensions -- node --test imports these files directly and Node ESM needs the extension */
// KmvBridge: ช่องเดียวระหว่าง IDE กับหน้า KMV ใน iframe
// - ส่งข้อความ v1 ผ่าน postMessage ไป src/static/KMV/kmv-page.js ซึ่งส่งต่อให้ Unity หรือแปลงเป็นคำสั่งเดิม
// - รวมค่าที่เขียนซ้ำแล้วส่งรอบละครั้ง ส่ง display.frame ไม่ถี่กว่าที่ LIMITS กำหนด
// - เก็บค่าอินพุตล่าสุดจาก Unity ให้ Python อ่านได้ทันทีโดยไม่ต้องรอ
// - จำสถานะขาออกไว้ส่งซ้ำเมื่อหน้า KMV โหลดใหม่
import { coalesceKey, ENVELOPE, LIMITS, makeMessage, messageBytes, PROTO_VERSION, validateMessage } from './protocol.js'
import { canonicalPin, normalizeBoard } from './pins.js'

export const DEFAULT_IMU = Object.freeze({ ax: 0, ay: 0, az: 9.8, gx: 0, gy: 0, gz: 0, temp: 25 })

const DEFAULT_CONFIG = Object.freeze({ board: 1, lang: 'th', disp_w: 240, disp_h: 240 })

function configFields(src, base = DEFAULT_CONFIG) {
  const pick = (k, ok) => (src && ok(src[k]) ? src[k] : base[k])
  const posInt = v => Number.isInteger(v) && v > 0

  return {
    board: normalizeBoard(pick('board', v => v !== undefined && v !== null)),
    lang: pick('lang', v => typeof v === 'string' && v.length > 0),
    disp_w: pick('disp_w', posInt),
    disp_h: pick('disp_h', posInt),
  }
}

// คำสั่งที่เป็นสถานะขาออก จำไว้ส่งซ้ำเมื่อเชื่อมต่อใหม่
const STATE_TYPES = new Set(['config', 'pin.mode', 'pin.write', 'servo', 'led', 'display.frame', 'camera.stream'])

// stop ล้างสิ่งเหล่านี้ ส่วนขาออกคงค่าไว้เหมือนซิมเดิม
const CLEARED_ON_STOP = ['display', 'camera', 'buzzer']

function defaultOrigin() {
  return typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : '*'
}

function debugEnabled() {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem('kmv_debug') === '1'
  } catch (e) {
    return false
  }
}

export class KmvBridge {
  constructor({ host, schedule, now, logger } = {}) {
    this._host = host || null
    this._schedule = schedule || (fn => setTimeout(fn, LIMITS.flushIntervalMs))
    this._now = now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()))
    this._log = logger || console
    this.debug = debugEnabled()

    // detached: ยังไม่มี iframe, connecting: รอหน้า KMV บอกรุ่น, v1 หรือ v0: ส่งได้
    this.mode = 'detached'
    this.info = null
    this.peer = null
    this.config = { ...DEFAULT_CONFIG }

    this._state = new Map()
    this._pending = new Map()
    this._listeners = new Map()
    this._order = 0
    this._seq = 0
    this._flushQueued = false
    this._lastDisplayAt = -Infinity
    this._onMessage = null
    this.resetInputs()
  }

  get board() {
    return this.config.board
  }

  get ready() {
    return this.mode === 'v1' || this.mode === 'v0'
  }

  // ---------------------------------------------------------------- connection

  // target คือ <iframe> ของ KMV หรือ Window (ใช้ในการทดสอบ)
  attach(target, { origin } = {}) {
    this.detach()
    const win = target && target.contentWindow !== undefined ? target.contentWindow : target
    if (!win) throw new Error('KmvBridge.attach needs an iframe or a window')
    const host = this._host || (typeof window !== 'undefined' ? window : null)
    if (!host) throw new Error('KmvBridge.attach needs a host window')
    this._host = host
    this.peer = { win, origin: origin || defaultOrigin() }
    this.mode = 'connecting'
    this.info = null
    this._onMessage = ev => this._receive(ev)
    host.addEventListener('message', this._onMessage)

    // ถ้าหน้า KMV โหลดเสร็จก่อน attach หน้า KMV จะตอบสถานะกลับมา
    this._post(makeMessage('page.hello'))
  }

  detach() {
    if (this._host && this._onMessage) this._host.removeEventListener('message', this._onMessage)
    this._onMessage = null
    this.peer = null
    this.info = null
    this.mode = 'detached'
  }

  // ---------------------------------------------------------------- sending

  send(msg) {
    if (!msg || typeof msg.t !== 'string') throw new Error('KmvBridge.send needs a message with t')
    let m = { ...msg, v: PROTO_VERSION }
    delete m.seq
    if (m.t === 'config') {
      this.config = configFields(m, this.config)
      m = makeMessage('config', this.config)
    }
    if (this.debug) {
      const err = validateMessage(m, 'ide')
      if (err) this._log.warn(`[KMV] invalid ${m.t}: ${err}`, m)
    }
    if (m.t === 'display.frame' && messageBytes(m) > LIMITS.maxIdeMessageBytes) {
      this._log.warn(`[KMV] display.frame dropped: larger than ${LIMITS.maxIdeMessageBytes} bytes`)

      return
    }
    if (m.t === 'stop') this._clearOnStop()

    const key = coalesceKey(m) || `#${++this._order}`
    if (STATE_TYPES.has(m.t)) this._state.set(key, m)

    // ลบแล้วใส่ใหม่ ข้อความจึงเรียงตามครั้งล่าสุดที่เขียน
    this._pending.delete(key)
    this._pending.set(key, m)
    this._queueFlush()
  }

  // ตั้งบอร์ด ภาษา หรือขนาดจอ ฟิลด์ที่ไม่ส่งมาใช้ค่าเดิม
  configure(fields = {}) {
    this.send({ ...this.config, ...fields, t: 'config' })
  }

  run() {
    this.send(makeMessage('run'))
  }

  stop(reason = 'user') {
    this.send(makeMessage('stop', { reason }))
  }

  flush() {
    if (!this.peer || !this.ready) return
    const now = this._now()
    let deferred = false
    for (const [key, m] of this._pending) {
      if (key === 'display' && now - this._lastDisplayAt < LIMITS.displayIntervalMs) {
        deferred = true
        continue
      }
      this._pending.delete(key)
      if (key === 'display') this._lastDisplayAt = now
      this._post({ ...m, seq: ++this._seq })
    }
    if (deferred) this._queueFlush()
  }

  _queueFlush() {
    if (this._flushQueued) return
    this._flushQueued = true
    this._schedule(() => {
      this._flushQueued = false
      this.flush()
    })
  }

  _clearOnStop() {
    for (const key of CLEARED_ON_STOP) {
      this._pending.delete(key)
      this._state.delete(key)
    }
  }

  _post(m) {
    if (!this.peer) return
    if (this.debug && m.t !== 'display.frame') this._log.debug('[KMV] ->', m)
    try {
      this.peer.win.postMessage({ __kmv: ENVELOPE.fromIde, msg: m }, this.peer.origin)
    } catch (e) {
      this._log.warn('[KMV] postMessage failed', e)
    }
  }

  // ---------------------------------------------------------------- receiving

  _receive(ev) {
    if (!this.peer || ev.source !== this.peer.win) return
    if (this.peer.origin !== '*' && ev.origin !== this.peer.origin) return
    const data = ev.data
    if (!data || data.__kmv !== ENVELOPE.fromPage || !data.msg) return
    this.handle(data.msg)
  }

  // รับข้อความจากหน้า KMV (เรียกตรงได้ในการทดสอบ)
  handle(msg) {
    if (!msg || typeof msg.t !== 'string') return
    if (this.debug && msg.t !== 'camera.frame') this._log.debug('[KMV] <-', msg)
    this._apply(msg)
    this._emit(msg.t, msg)
    this._emit('*', msg)
  }

  _apply(msg) {
    switch (msg.t) {
    case 'page.status':
      this._pageStatus(msg)
      break
    case 'ready':
      this._becomeReady(msg)
      break
    case 'state':
      this._applyState(msg)
      break
    case 'switch':
      if (msg.id === 'S1' || msg.id === 'S2') this.inputs.switches[msg.id] = Boolean(msg.pressed)
      break
    case 'pin.input':
      this._applyPin(msg.pin, msg.value)
      break
    case 'imu':
      this._applyImu(msg)
      break
    case 'module':
      if (typeof msg.pin === 'string') this.inputs.modules[msg.pin] = { kind: msg.kind, connected: Boolean(msg.connected) }
      break
    case 'error':
      this._log.warn(`[KMV] Unity error ${msg.code || ''}: ${msg.msg || ''}`, msg)
      break
    default:
      break
    }
  }

  _pageStatus(msg) {
    if (msg.proto === 1 || msg.proto === 0) {
      this._becomeReady(msg)
    } else if (this.ready) {
      // หน้า KMV โหลดใหม่ รอ ready รอบใหม่แล้วส่งสถานะทั้งหมดซ้ำ
      this.mode = 'connecting'
      this.info = null
    }
  }

  _becomeReady(msg) {
    const proto = msg.proto === 1 ? 1 : 0
    const sameLink = this.ready && this.info && this.info.proto === proto
    this.mode = proto === 1 ? 'v1' : 'v0'
    this.info = { proto, app: msg.app, ver: msg.ver, caps: Array.isArray(msg.caps) ? msg.caps : [] }
    if (!sameLink) {
      // หน้า KMV เพิ่งพร้อม (หรือโหลดใหม่) ส่งสถานะขาออกทั้งหมดก่อนสิ่งที่ค้างอยู่
      const pending = [...this._pending]
      this._pending.clear()
      this._pending.set('config', makeMessage('config', this.config))
      for (const [key, m] of this._state) if (key !== 'config') this._pending.set(key, m)
      for (const [key, m] of pending) {
        this._pending.delete(key)
        this._pending.set(key, m)
      }
      if (proto === 1) this._pending.set(`#${++this._order}`, makeMessage('state.get'))
      this._emit('connected', this.info)
    }
    this.flush()
  }

  // ---------------------------------------------------------------- inputs

  resetInputs() {
    this.inputs = {
      switches: { S1: false, S2: false },
      pins: {},
      imu: { ...DEFAULT_IMU },
      tap: false,
      modules: {},
    }
    this._pinStamp = {}
  }

  _applyPin(pin, value) {
    const canon = canonicalPin(this.board, pin) || (typeof pin === 'string' ? pin.toUpperCase() : null)
    const v = Number(value)
    if (!canon || !Number.isFinite(v)) return
    this.inputs.pins[canon] = v
    this._pinStamp[canon] = this._now()
  }

  _applyImu(msg) {
    for (const k of Object.keys(DEFAULT_IMU)) {
      if (typeof msg[k] === 'number' && Number.isFinite(msg[k])) this.inputs.imu[k] = msg[k]
    }
    if (msg.tap === true) this.inputs.tap = true
  }

  _applyState(msg) {
    if (typeof msg.s1 === 'boolean') this.inputs.switches.S1 = msg.s1
    if (typeof msg.s2 === 'boolean') this.inputs.switches.S2 = msg.s2
    if (Array.isArray(msg.pins)) for (const p of msg.pins) if (p) this._applyPin(p.pin, p.value)
    this._applyImu(msg)
  }

  // ค่าขาเข้าล่าสุดและเวลาที่ได้รับ หรือ undefined ถ้า Unity ยังไม่เคยส่ง
  pinInput(canon) {
    if (this.inputs.pins[canon] === undefined) return undefined

    return { value: this.inputs.pins[canon], at: this._pinStamp[canon] }
  }

  // tap ของ MSA311 อ่านแล้วล้าง เหมือน tapped บนบอร์ดจริง
  takeTap() {
    const t = this.inputs.tap
    this.inputs.tap = false

    return t
  }

  now() {
    return this._now()
  }

  // ---------------------------------------------------------------- events

  on(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set())
    this._listeners.get(type).add(fn)

    return () => this.off(type, fn)
  }

  off(type, fn) {
    const set = this._listeners.get(type)
    if (set) set.delete(fn)
  }

  once(type, timeoutMs = 2000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off()
        reject(new Error(`KMV: no ${type} within ${timeoutMs} ms`))
      }, timeoutMs)
      const off = this.on(type, msg => {
        clearTimeout(timer)
        off()
        resolve(msg)
      })
    })
  }

  // ขอค่าแล้วรอคำตอบ ใช้ตอนเริ่มหรือเชื่อมต่อใหม่เท่านั้น ระหว่างรันโปรแกรมให้อ่านจากแคช
  request(t, reply = 'state', timeoutMs = 2000) {
    const p = this.once(reply, timeoutMs)
    this.send(makeMessage(t))

    return p
  }

  _emit(type, msg) {
    const set = this._listeners.get(type)
    if (!set) return
    for (const fn of [...set]) {
      try {
        fn(msg)
      } catch (e) {
        this._log.error(`[KMV] listener for ${type} failed`, e)
      }
    }
  }
}

// ตัวเดียวทั้งแอป SimulatorController เป็นคน attach ส่วน HAL และหน้าอื่นใช้ตัวนี้
export const kmvBridge = new KmvBridge()
