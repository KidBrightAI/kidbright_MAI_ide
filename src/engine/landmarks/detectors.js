/* eslint-disable import/extensions -- Node ESM needs the extension */
// ตัวหา landmark ตามชนิด: มือและหน้าใช้ MediaPipe ร่างกายใช้ YOLO11n-pose
import { LandmarkDetector } from './detector.js'
import { PoseDetector } from './pose.js'

export const LANDMARK_KINDS = Object.freeze(['hand', 'face', 'body'])

export function createDetector(kind, options = {}) {
  if (kind === 'body') return new PoseDetector(options)

  return new LandmarkDetector(options)
}
