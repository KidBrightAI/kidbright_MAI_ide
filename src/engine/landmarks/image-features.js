/* eslint-disable import/extensions -- Node ESM needs the extension */
// ทั้งภาพ: MobileNetV2 (ImageNet) ที่ตัดชั้นท้ายออก ได้ feature 1280 ค่าต่อภาพ แล้วเทรนแค่ตัวจำแนก (transfer learning)
// บน mAI Plus ใช้ /root/models/mobilenet_v2_no_top.mud ตัวเดียวกับตัวจำแนกแบบเรียนเองของ MaixPy (nn.SelfLearnClassifier)
// เตรียมภาพแบบเดียวกับตัวนั้น: ครอปกลาง 224 × 224 (FIT_COVER) กับ mean และ scale ของ ImageNet
// จาก maix_nn_self_learn_classifier.hpp ของ MaixCDK รันใน worker ของซิม (onnxruntime-web)
// ที่มาของไฟล์โมเดลอยู่ใน src/static/ml/models/README.md
import { transferOf, WorkerClient } from './detector.js'

export const IMAGE_MODEL_URL = '/src/static/ml/models/mobilenet_v2_no_top.onnx'
export const IMAGE_WORKER_URL = '/src/static/KMV/kmv-vision-worker.js'
export const IMAGE_PRE = Object.freeze({
  w: 224,
  h: 224,
  mean: [123.675, 116.28, 103.53],
  scale: [0.017124753831663668, 0.01750700280112045, 0.017429193899782137],
  fit: 'cover',
})

export class ImageFeatureExtractor extends WorkerClient {
  constructor({ createWorker, loadModel } = {}) {
    super(createWorker || (() => new Worker(IMAGE_WORKER_URL)))
    this.loadModel = loadModel || (async () => (await fetch(IMAGE_MODEL_URL)).arrayBuffer())
  }

  // ไฟล์โมเดลราว 9 MB โหลดครั้งเดียว
  init() {
    if (this.ready) return this.ready
    const ready = this.loadModel()
      .then(bytes => this._request({ type: 'load', model: bytes }, [bytes]))
      .catch(e => {
        if (this.ready === ready) this.ready = null
        throw e
      })
    this.ready = ready

    return ready
  }

  // ทั้งภาพนับเป็นสิ่งที่เจอหนึ่งชิ้นเสมอ points คือ feature ดิบ 1280 ค่า (ไม่มีจุดให้วาดทับภาพ)
  async detect(image) {
    await this.init()
    const res = await this._request({ type: 'run', image, pre: IMAGE_PRE }, transferOf(image))
    const output = res.outputs[Object.keys(res.outputs)[0]]

    return { w: res.src.w, h: res.src.h, objects: [{ points: Array.from(output.data), score: 1, label: 'image' }] }
  }
}
