/* eslint-disable import/extensions -- Node ESM needs the extension */
// ตัวจำแนกที่เทรนในเบราว์เซอร์จาก feature (เช่น landmark ของมือ) ไฟล์โมเดลเป็น JSON
// ที่ landmark_classifier.py ใช้ทำนายบนบอร์ดและในซิมได้ผลเดียวกัน
import { predictKnn, trainKnn } from './knn.js'
import { predictSvc, trainLinearSvc } from './linear-svc.js'
import { applyScaler, createRandom, fitScaler, shuffledIndices } from './math.js'
import { predictMlp, trainMlp } from './mlp.js'

export const MODEL_FORMAT = 'kbmai-feature-classifier'
export const MODEL_VERSION = 1
export const CLASSIFIER_KINDS = Object.freeze(['knn', 'svc', 'mlp'])

// แบ่ง validation ตามสัดส่วนในแต่ละ class class ที่มีตัวอย่างเดียวอยู่ฝั่ง train ทั้งหมด
export function stratifiedSplit(y, ratio, rand) {
  const byClass = new Map()
  y.forEach((c, i) => {
    if (!byClass.has(c)) byClass.set(c, [])
    byClass.get(c).push(i)
  })
  const train = []
  const val = []
  for (const idx of byClass.values()) {
    const order = shuffledIndices(idx.length, rand).map(k => idx[k])
    const nVal = idx.length < 2 || !(ratio > 0) ? 0 : Math.min(idx.length - 1, Math.max(1, Math.round(idx.length * ratio)))
    val.push(...order.slice(0, nVal))
    train.push(...order.slice(nVal))
  }

  return { train: train.sort((a, b) => a - b), val: val.sort((a, b) => a - b) }
}

function fit(kind, X, y, numClasses, options, extra) {
  if (kind === 'knn') return trainKnn(X, y, options)
  if (kind === 'svc') return trainLinearSvc(X, y, numClasses, { ...options, seed: extra.seed })
  if (kind === 'mlp') return trainMlp(X, y, numClasses, { ...options, seed: extra.seed, Xval: extra.Xval, yval: extra.yval, onEpoch: extra.onEpoch })
  throw new Error(`unknown classifier "${kind}"`)
}

// ทำนายจาก feature ดิบ (ยังไม่ standardize) คืน class_id, label, probability แบบ runtime บนบอร์ด
export function predict(model, features) {
  const x = applyScaler(model.scaler, features)
  const n = model.labels.length
  let out
  if (model.kind === 'knn') out = predictKnn(model.params, x, n)
  else if (model.kind === 'svc') out = predictSvc(model.params, x)
  else out = predictMlp(model.params, x)

  return { class_id: out.classId, label: model.labels[out.classId], probability: out.probs[out.classId], probs: out.probs }
}

export function evaluate(model, X, y) {
  const n = model.labels.length
  const confusion = Array.from({ length: n }, () => new Array(n).fill(0))
  let correct = 0
  X.forEach((x, i) => {
    const p = predict(model, x).class_id
    confusion[y[i]][p] += 1
    if (p === y[i]) correct++
  })

  return { total: X.length, correct, accuracy: X.length ? correct / X.length : null, confusion }
}

/**
 * เทรนตัวจำแนก
 *   kind: 'knn' | 'svc' | 'mlp'
 *   X: feature ดิบ (array ของ array), y: เลข class ตามลำดับของ labels
 *   validation: สัดส่วนที่กันไว้วัดผล (0 = ใช้ทั้งหมดเทรน)
 *   feature: สเปกของ feature เก็บไว้ในไฟล์โมเดลให้บอร์ดคำนวณแบบเดียวกัน
 * คืน { model, report } report มีความแม่นยำของชุด train และ validation
 */
export function trainClassifier({ kind, X, y, labels, options = {}, feature = null, validation = 0.2, seed = 1, onEpoch } = {}) {
  if (!CLASSIFIER_KINDS.includes(kind)) throw new Error(`unknown classifier "${kind}"`)
  if (!X.length) throw new Error('no training samples')
  const rand = createRandom(seed)
  const split = stratifiedSplit(y, validation, rand)
  const scaler = fitScaler(split.train.map(i => X[i]))
  const pick = (idx, scaled) => idx.map(i => (scaled ? applyScaler(scaler, X[i]) : X[i]))
  const params = fit(kind, pick(split.train, true), split.train.map(i => y[i]), labels.length, options, {
    seed,
    Xval: pick(split.val, true),
    yval: split.val.map(i => y[i]),
    onEpoch,
  })
  const model = { format: MODEL_FORMAT, version: MODEL_VERSION, kind, labels: labels.map(String), feature, scaler, params }

  return {
    model,
    report: {
      train: evaluate(model, pick(split.train, false), split.train.map(i => y[i])),
      validation: evaluate(model, pick(split.val, false), split.val.map(i => y[i])),
      samples: { train: split.train.length, validation: split.val.length },
    },
  }
}
