/* eslint-disable import/extensions -- node --test imports these files directly and Node ESM needs the extension */
// แหล่งภาพของ AI ในซิม: กล้องที่ IDE เปิดเอง (src/pages/index.vue, startBackgroundWebcam)
// ใช้ <video> ตัวเดียวกับที่ส่งเข้าจอของ KMV จึงไม่เปิดกล้องซ้ำและไม่ขอสิทธิ์กล้องเพิ่ม
// IDE เปิดกล้องเมื่อโค้ดมีบล็อกถ่ายภาพหรือแสดงกล้อง ถ้าไม่มี latest เป็น null และบล็อก AI ไม่มีภาพให้ทาย เหมือนบอร์ดที่ไม่ได้เปิดกล้อง
export class IdeWebcamFrames {
  constructor({ getVideo } = {}) {
    this.getVideo = getVideo || (() => (typeof window !== 'undefined' ? window.ideBackgroundWebcamVideo : null))
    this.needFrames = false
    this._id = 0
    this._lastTime = -1
  }

  // VisionRuntime เรียกตอนโหลดและ reset กล้องเปิดปิดตามโค้ดของ IDE อยู่แล้ว จึงแค่จำไว้
  setNeedFrames(on) {
    this.needFrames = Boolean(on)
  }

  // ภาพปัจจุบันของ <video> id เพิ่มเมื่อเฟรมเปลี่ยน VisionRuntime จึงไม่รันภาพเดิมซ้ำ
  get latest() {
    const video = this.getVideo()
    if (!video || !video.srcObject || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null
    if (video.currentTime !== this._lastTime) {
      this._lastTime = video.currentTime
      this._id += 1
    }

    return { id: this._id, w: video.videoWidth, h: video.videoHeight, canvas: video, source: 'ide-webcam' }
  }
}

export const ideWebcamFrames = new IdeWebcamFrames()
