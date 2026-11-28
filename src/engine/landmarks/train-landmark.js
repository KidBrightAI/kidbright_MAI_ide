/* eslint-disable import/extensions -- Node ESM needs the extension */
// เทรนโมเดล landmark จากภาพที่ติด label แล้ว: หา landmark ทุกภาพ → feature → ตัวจำแนก (ใน worker)
// ไม่ผูกกับ Vue หน้า Train ส่ง callback มารับความคืบหน้า
import { trainInWorker } from '../classifiers/train-in-worker.js'
import { extractFeatures } from './detector.js'
import { FEATURE_BY_LANDMARK, FEATURE_SPECS } from './features.js'

export { FEATURE_BY_LANDMARK }

// ค่าจากโหนด FeatureClassifier ใน Designer → ค่าตั้งของตัวจำแนก
export function classifierOptions(config) {
  if (config.classifier === 'knn') return { k: config.k, metric: config.metric }
  if (config.classifier === 'svc') return { C: config.C }

  return { hidden: config.hidden, epochs: config.epochs, learningRate: config.learning_rate }
}

// train_split ของ Designer เป็นเปอร์เซ็นต์ที่ใช้เทรน ที่เหลือใช้วัดผล (100 = ไม่กันไว้วัด)
export function validationShare(trainSplit) {
  const split = Number(trainSplit)
  if (!Number.isFinite(split)) return 0.2

  return Math.max(0, Math.min(0.5, 1 - split / 100))
}

// label ที่ไม่มีภาพใช้ได้เลย ตัวจำแนกจะทายเป็น label นี้ไม่ได้
export function labelsWithoutSamples(y, labels) {
  const seen = new Set(y)

  return labels.filter((_, i) => !seen.has(i))
}

/**
 *   config: trainConfig จาก Designer ({ pipeline: 'landmark', landmark, train_split, classifier, ... })
 *   items: ภาพที่ติด label, labels: ชื่อ label เรียงแบบเซิร์ฟเวอร์ (ลำดับนี้คือเลข class)
 *   detector: LandmarkDetector, getImage(item) → Blob, labelOf(item) → ชื่อ label
 *   onStage('loading' | 'extracting' | 'training'), onProgress({done, total}), onEpoch(ข้อมูลของ MLP)
 */
export async function trainLandmarkModel({ config, items, labels, detector, getImage, labelOf, cache, onStage, onProgress, onEpoch, train = trainInWorker }) {
  const featureType = FEATURE_BY_LANDMARK[config.landmark]
  if (!featureType) throw new Error(`unsupported landmark "${config.landmark}"`)
  const stage = name => onStage && onStage(name)
  stage('loading')
  await detector.init(config.landmark)
  stage('extracting')
  const { X, y, skipped, unreadable, firstError } = await extractFeatures({ detector, items, featureType, getImage, labelOf, labels, cache, onProgress })
  const unread = { unreadable, unreadableError: firstError ? firstError.message : '' }
  if (!X.length) return { model: null, report: null, skipped, ...unread, used: 0, missing: [...labels] }
  stage('training')
  const { model, report } = await train({
    kind: config.classifier,
    X,
    y,
    labels,
    options: classifierOptions(config),
    feature: { type: featureType, dim: FEATURE_SPECS[featureType].dim, landmark: config.landmark },
    validation: validationShare(config.train_split),
    seed: 1,
  }, { onEpoch })

  return { model, report, skipped, ...unread, used: X.length, missing: labelsWithoutSamples(y, labels) }
}
