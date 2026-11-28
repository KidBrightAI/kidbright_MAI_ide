/* eslint-disable import/extensions -- node --test imports these files directly and Node ESM needs the extension */
// แหล่งภาพกล้องของซิม: camera.frame จาก Unity (หรือ ImageBase64 ของ build เดิม)
// ถ้ามีผู้ใช้ภาพ (needFrames เช่น AI ในขั้น 6) แต่ไม่ได้ภาพจาก Unity ภายใน 2 วินาที จะเปิด webcam เองด้วย getUserMedia
import { kmvBridge } from './bridge.js'

export const LOCAL_FALLBACK_MS = 2000

const DEFAULT_REQUEST = Object.freeze({ w: 240, h: 240, fps: 15, quality: 70, source: 'webcam' })

export class CameraSource {
  constructor({ bridge = kmvBridge, now, setTimer, clearTimer, mediaDevices, createElement } = {}) {
    this.bridge = bridge
    this._now = now || (() => Date.now())
    this._setTimer = setTimer || ((fn, ms) => setTimeout(fn, ms))
    this._clearTimer = clearTimer || (id => clearTimeout(id))
    this._mediaDevices = mediaDevices
    this._createElement = createElement || (tag => document.createElement(tag))

    this.streaming = false
    this.request = { ...DEFAULT_REQUEST }
    this.latest = null
    this.needFrames = false
    this._nextId = 0
    this._fallbackTimer = null
    this._streamStartedAt = 0
    this._local = null
    this._listeners = new Set()
    this._off = bridge.on('camera.frame', m => this._onUnityFrame(m))
  }

  start(req = {}) {
    const next = { ...this.request, ...req }
    next.w = Math.round(next.w) || DEFAULT_REQUEST.w
    next.h = Math.round(next.h) || DEFAULT_REQUEST.h
    const changed = !this.streaming || next.w !== this.request.w || next.h !== this.request.h || next.fps !== this.request.fps
    this.request = next
    if (!changed) return
    this.streaming = true
    this._streamStartedAt = this._now()
    this.bridge.send({ t: 'camera.stream', source: next.source, fps: next.fps, w: next.w, h: next.h, quality: next.quality })
    this._armFallback()
  }

  stop() {
    this._disarmFallback()
    this._stopLocal()
    if (!this.streaming) return
    this.streaming = false
    this.bridge.send({ t: 'camera.stream', source: this.request.source, fps: 0 })
  }

  // ปิดเฉพาะฝั่ง IDE ใช้ตอนเริ่มรันและกดหยุด เพราะ stop ของ bridge ล้างกล้องฝั่ง Unity อยู่แล้ว
  // ลืมภาพล่าสุดด้วย ไม่อย่างนั้นรอบใหม่จะได้ภาพค้างจากรอบก่อน (ขนาดหรือฉากอาจไม่ตรงกับที่โค้ดใหม่เปิด)
  reset() {
    this._disarmFallback()
    this._stopLocal()
    this.streaming = false
    this.request = { ...DEFAULT_REQUEST }
    this.latest = null
  }

  frameId() {
    return this.latest ? this.latest.id : 0
  }

  setNeedFrames(on) {
    this.needFrames = Boolean(on)
    if (this.needFrames) this._armFallback()
    else this._stopLocal()
  }

  onFrame(fn) {
    this._listeners.add(fn)

    return () => this._listeners.delete(fn)
  }

  // ImageBitmap ของภาพล่าสุดสำหรับป้อนโมเดล
  async bitmap() {
    const f = this.latest
    if (!f) return null
    if (f.bitmap) return f.bitmap
    if (f.canvas) return createImageBitmap(f.canvas)
    const bytes = Uint8Array.from(atob(f.data), c => c.charCodeAt(0))
    f.bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))

    return f.bitmap
  }

  _onUnityFrame(m) {
    if (!m || typeof m.data !== 'string' || !m.data) return
    const id = Number.isInteger(m.seq) && m.seq > this._nextId ? m.seq : this._nextId + 1
    this._nextId = id
    this.latest = { id, w: m.w || this.request.w, h: m.h || this.request.h, data: m.data, source: 'unity', at: this._now() }

    // Unity ส่งภาพมาแล้ว ไม่ต้องใช้ webcam ของ IDE
    if (this._local) this._stopLocal()
    this._emit()
  }

  _emit() {
    for (const fn of [...this._listeners]) {
      try {
        fn(this.latest)
      } catch (e) {
        console.error('[KMV camera] listener failed', e)
      }
    }
  }

  _armFallback() {
    this._disarmFallback()
    if (!this.streaming || !this.needFrames || this._local) return
    const armedAt = this._now()
    this._fallbackTimer = this._setTimer(() => {
      this._fallbackTimer = null
      const fresh = this.latest && this.latest.source === 'unity' && this.latest.at >= armedAt
      if (!fresh && this.streaming && this.needFrames) this._startLocal()
    }, LOCAL_FALLBACK_MS)
  }

  _disarmFallback() {
    if (this._fallbackTimer) this._clearTimer(this._fallbackTimer)
    this._fallbackTimer = null
  }

  async _startLocal() {
    if (this._local) return
    const md = this._mediaDevices || (typeof navigator !== 'undefined' ? navigator.mediaDevices : null)
    if (!md || typeof md.getUserMedia !== 'function') return
    const { w, h, fps } = this.request
    const local = { stream: null, timer: null }
    this._local = local
    try {
      local.stream = await md.getUserMedia({ video: { width: { ideal: w }, height: { ideal: h } }, audio: false })
    } catch (e) {
      console.warn('[KMV camera] getUserMedia failed', e)
      if (this._local === local) this._local = null

      return
    }
    if (this._local !== local) {
      local.stream.getTracks().forEach(t => t.stop())

      return
    }
    const video = this._createElement('video')
    video.muted = true
    video.playsInline = true
    video.srcObject = local.stream
    try {
      await video.play()
    } catch (e) {
      // บางเบราว์เซอร์เล่นได้เองเมื่อมีภาพ
    }
    const canvas = this._createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    local.timer = setInterval(() => {
      const vw = video.videoWidth
      const vh = video.videoHeight
      if (!vw || !vh) return

      // ครอปกลางให้ได้สัดส่วน w × h เหมือนกล้องบนบอร์ด
      const scale = Math.max(w / vw, h / vh)
      const sw = w / scale
      const sh = h / scale
      ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h)
      this._nextId += 1
      this.latest = { id: this._nextId, w, h, canvas, source: 'local', at: this._now() }
      this._emit()
    }, Math.max(30, Math.round(1000 / (fps || 15))))
    local.video = video
  }

  _stopLocal() {
    const local = this._local
    this._local = null
    if (!local) return
    if (local.timer) clearInterval(local.timer)
    if (local.stream) local.stream.getTracks().forEach(t => t.stop())
    if (local.video) local.video.srcObject = null
  }
}

export const cameraSource = new CameraSource()
