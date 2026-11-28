/* eslint-disable import/extensions -- Node ESM needs the extension */
// YOLO11n-pose output decoding and the PoseDetector around the ONNX worker.
// Run: node --test src/engine/landmarks/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodePose, POSE_PRE, PoseDetector } from '../pose.js'
import { createDetector } from '../detectors.js'
import { LandmarkDetector } from '../detector.js'

// [1, 56, N] like the export: cx, cy, w, h, person score, then x, y, visibility for 17 keypoints
function poseOutput(candidates) {
  const n = candidates.length
  const data = new Float32Array(56 * n)
  candidates.forEach((c, i) => {
    ;[c.cx, c.cy, c.w, c.h, c.score].forEach((v, r) => {
      data[r * n + i] = v
    })
    c.kpts.forEach(([x, y, v], k) => {
      data[(5 + k * 3) * n + i] = x
      data[(6 + k * 3) * n + i] = y
      data[(7 + k * 3) * n + i] = v
    })
  })

  return { dims: [1, 56, n], data }
}

const kpts = (x0, visibleUpTo) => Array.from({ length: 17 }, (_, k) => [x0 + k * 4, 50 + k * 8, k < visibleUpTo ? 0.9 : 0.1])

test('decodePose keeps the best person, maps points back from the letterbox, hides invisible points', () => {
  // a 640 x 480 frame letterboxed into 320 x 224: scale 0.4667, 10 px bars left and right
  const rect = { x: 10, y: 0, w: 299, h: 224, sx: 224 / 480, sy: 224 / 480 }
  const out = poseOutput([
    { cx: 100, cy: 100, w: 60, h: 160, score: 0.6, kpts: kpts(80, 17) },
    { cx: 200, cy: 110, w: 70, h: 180, score: 0.9, kpts: kpts(180, 12) },
    { cx: 20, cy: 20, w: 10, h: 10, score: 0.3, kpts: kpts(10, 17) },
  ])
  const [person] = decodePose(out, rect)
  assert.ok(Math.abs(person.score - 0.9) < 1e-6)
  assert.equal(person.points.length, 17)
  const [x0, y0] = person.points[0]
  assert.ok(Math.abs(x0 - (180 - 10) / (224 / 480)) < 1e-3)
  assert.ok(Math.abs(y0 - 50 / (224 / 480)) < 1e-3)
  assert.deepEqual(person.points.slice(12), Array.from({ length: 5 }, () => [-1, -1]), 'like -1 from nn.YOLO11 on the board')
  assert.deepEqual(decodePose(out, rect, { conf: 0.95 }), [])
})

test('PoseDetector loads the model once and runs it with the board preprocessing', async () => {
  const posted = []
  let loads = 0
  const out = poseOutput([{ cx: 160, cy: 112, w: 50, h: 150, score: 0.8, kpts: kpts(150, 17) }])
  const det = new PoseDetector({
    loadModel: async () => {
      loads++

      return new Uint8Array([1, 2]).buffer
    },
    createWorker: () => {
      const w = {
        postMessage(msg, transfer) {
          posted.push({ msg, transfer })
          Promise.resolve().then(() => w.onmessage({
            data: msg.type === 'load'
              ? { type: 'loaded', id: msg.id }
              : { type: 'result', id: msg.id, outputs: { output0: out }, src: { w: 320, h: 224 }, rect: { x: 0, y: 0, w: 320, h: 224, sx: 1, sy: 1 } },
          }))
        },
        terminate() {},
      }

      return w
    },
  })
  const r1 = await det.detect('frame-1')
  await det.detect('frame-2')
  assert.equal(loads, 1)
  assert.equal(posted.filter(p => p.msg.type === 'load').length, 1)
  assert.equal(posted[0].transfer.length, 1, 'model bytes are transferred')
  assert.deepEqual(posted[1].msg.pre, POSE_PRE)
  assert.equal(r1.objects.length, 1)
  assert.equal(r1.objects[0].points[0][0], 150)
})

test('createDetector picks MediaPipe for hands and faces, YOLO11n-pose for bodies', () => {
  assert.ok(createDetector('hand', { createWorker: () => null }) instanceof LandmarkDetector)
  assert.ok(createDetector('face', { createWorker: () => null }) instanceof LandmarkDetector)
  assert.ok(createDetector('body', { createWorker: () => null }) instanceof PoseDetector)
})
