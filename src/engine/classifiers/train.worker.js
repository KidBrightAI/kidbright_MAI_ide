/* eslint-disable import/extensions -- Node ESM needs the extension */
// เทรนตัวจำแนกนอก main thread เพราะ MLP อาจใช้หลายวินาที หน้าเว็บจะได้ไม่ค้าง
//   -> {kind, X, y, labels, options, feature, validation, seed}
//   <- {type:'epoch', ...} ระหว่างเทรน MLP แล้ว {type:'done', model, report} หรือ {type:'error', error}
import { trainClassifier } from './index.js'

self.onmessage = ev => {
  try {
    const result = trainClassifier({ ...ev.data, onEpoch: info => self.postMessage({ type: 'epoch', ...info }) })
    self.postMessage({ type: 'done', ...result })
  } catch (e) {
    self.postMessage({ type: 'error', error: String((e && e.message) || e) })
  }
}
