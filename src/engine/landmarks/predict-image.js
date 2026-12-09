/* eslint-disable import/extensions -- Node ESM needs the extension */
// ทายภาพหนึ่งภาพด้วยโมเดลจาก Designer (model.json): หา landmark → feature → ตัวจำแนก
// ใช้ในหน้าต่างลองโมเดลของหน้า Train ผลรูปเดียวกับ classifier_runtime.py บนบอร์ด
import { predict } from '../classifiers/index.js'
import { bestObject } from './detector.js'
import { computeFeatures } from './features.js'

export function modelLandmark(model) {
  return (model && model.feature && model.feature.landmark) || 'hand'
}

/**
 * คืน { points, result, w, h }
 *   points: จุดของสิ่งที่เจอ (พิกเซลของภาพ) หรือ null ถ้าไม่เจอ
 *   result: { label, class_id, probability } หรือ null ถ้าไม่เจอ
 */
export async function predictImage({ detector, model, image }) {
  const found = bestObject(await detector.detect(image))
  if (!found) return { points: null, result: null }
  const r = predict(model, computeFeatures(model.feature.type, found.points))

  return { points: found.points, result: { label: r.label, class_id: r.class_id, probability: r.probability } }
}
