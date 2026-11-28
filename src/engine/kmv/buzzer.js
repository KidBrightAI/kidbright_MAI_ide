// เสียง buzzer ของซิมด้วย Web Audio (ย้ายมาจาก simulator.js) เสียงจริงเล่นที่ IDE ส่วน Unity ได้แค่สถานะ
export class WebAudioBuzzer {
  constructor() {
    this.audioCtx = null
    this.oscillator = null
    this.gainNode = null
    this.isPlaying = false
    this._timer = null
  }

  initContext() {
    if (!this.audioCtx && typeof window !== 'undefined') {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext
      if (AudioContextClass) this.audioCtx = new AudioContextClass()
    }
  }

  // freq เป็น Hz, durationMs ว่างหรือ 0 คือดังจนกว่าจะสั่งหยุด
  playTone(freq = 1000, durationMs = null) {
    try {
      this.initContext()
      if (!this.audioCtx) return
      if (this.audioCtx.state === 'suspended') this.audioCtx.resume()

      this.stopTone()

      this.oscillator = this.audioCtx.createOscillator()
      this.gainNode = this.audioCtx.createGain()
      this.oscillator.type = 'square'
      this.oscillator.frequency.value = Number(freq) || 1000
      this.gainNode.gain.setValueAtTime(0.12, this.audioCtx.currentTime)
      this.oscillator.connect(this.gainNode)
      this.gainNode.connect(this.audioCtx.destination)
      this.oscillator.start()
      this.isPlaying = true

      if (durationMs && durationMs > 0) {
        this._timer = setTimeout(() => {
          this._timer = null
          this.stopTone()
        }, durationMs)
      }
    } catch (e) {
      console.warn('[Buzzer] Web Audio error:', e)
    }
  }

  stopTone() {
    if (this._timer) {
      clearTimeout(this._timer)
      this._timer = null
    }
    if (this.isPlaying && this.oscillator) {
      try {
        this.oscillator.stop()
        this.oscillator.disconnect()
      } catch (e) {
        // oscillator หยุดไปแล้ว
      }
      this.oscillator = null
      this.isPlaying = false
    }
  }
}

export const buzzerSynth = new WebAudioBuzzer()
