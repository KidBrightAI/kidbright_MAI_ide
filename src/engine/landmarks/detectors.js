/* eslint-disable import/extensions -- Node ESM needs the extension */
// ตัวหา landmark ตามชนิด: มือและหน้าใช้ MediaPipe ร่างกายใช้ YOLO11n-pose ทั้งภาพใช้ MobileNetV2 (feature ของทั้งภาพ)
import { bestObject, featureCacheKey, LandmarkDetector } from './detector.js'
import { computeFeatures, FEATURE_BY_LANDMARK } from './features.js'
import { ImageFeatureExtractor } from './image-features.js'
import { PoseDetector } from './pose.js'

export const LANDMARK_KINDS = Object.freeze(['hand', 'face', 'body', 'image'])

// ชนิด landmark ของโปรเจคจาก trainConfig ของ Designer หรือ null ถ้าใช้โมเดล CNN
export function landmarkKindOf(trainConfig) {
  if (!trainConfig || trainConfig.pipeline !== 'landmark') return null

  return FEATURE_BY_LANDMARK[trainConfig.landmark] ? trainConfig.landmark : null
}

export function createDetector(kind, options = {}) {
  if (kind === 'body') return new PoseDetector(options)
  if (kind === 'image') return new ImageFeatureExtractor(options)

  return new LandmarkDetector(options)
}

// ตัวเดียวต่อชนิดทั้งหน้าเว็บ หน้า Capture, Annotate, Train และหน้าต่างลองโมเดลใช้ร่วมกัน โมเดลจึงโหลดครั้งเดียว
const shared = new Map()

export function sharedDetector(kind) {
  if (!shared.has(kind)) shared.set(kind, createDetector(kind))

  return shared.get(kind)
}

// feature ของภาพในชุดข้อมูลที่หาแล้ว (key จาก featureCacheKey) การเทรนครั้งถัดไปไม่ต้องหาใหม่
export const sharedFeatureCache = new Map()

/**
 * หาจุดในภาพหนึ่งภาพของชุดข้อมูล (หน้า Capture และ Annotate) แล้วเก็บ feature ไว้ให้การเทรนใช้ต่อ
 * คืน { w, h, points } โดย points เป็น null ถ้าไม่เจอ ซึ่งภาพนี้จะถูกข้ามตอนเทรน
 */
export async function lookAtDatasetImage({ kind, id, image, detector = sharedDetector(kind), cache = sharedFeatureCache }) {
  await detector.init(kind)
  const res = await detector.detect(image)
  const found = bestObject(res)
  const featureType = FEATURE_BY_LANDMARK[kind]
  if (featureType) cache.set(featureCacheKey(featureType, id), found ? computeFeatures(featureType, found.points) : null)

  return { w: res.w, h: res.h, points: found ? found.points : null }
}
