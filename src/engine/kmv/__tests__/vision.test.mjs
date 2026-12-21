/* eslint-disable import/extensions -- Node ESM needs the extension */
// AI in the simulator: decoding model outputs and the VisionRuntime around the worker.
// Run: node --test src/engine/kmv/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { classifyResult, decodeSlimYoloV2, decodeYolo11, iou, nms, softmax, toImageSpace } from '../ai/decode.js'
import { modelSpec, parseMud, VisionRuntime } from '../ai/vision.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))

const close = (a, b, eps = 1e-6) => Math.abs(a - b) < eps

test('softmax and the classification result', () => {
  const p = softmax([1, 2, 3])
  assert.ok(close(p.reduce((a, b) => a + b, 0), 1))
  assert.ok(p[2] > p[1] && p[1] > p[0])
  const r = classifyResult(new Float32Array([0.1, 3, -1]), ['cat', 'dog', 'bird'])
  assert.equal(r.class_id, 1)
  assert.equal(r.label, 'dog')
  assert.ok(r.probability > 0.9 && r.probability < 1)
  assert.equal(classifyResult([0, 5], []).label, '1', 'no labels: the class number')
  const v831 = classifyResult(new Float32Array([0.1, 3, -1]), ['cat', 'dog', 'bird'], { probability: 'logit' })
  assert.ok(close(v831.probability, 3), 'V831 reports the largest logit, as classifier_runtime.py does')
})

test('iou and class-aware nms', () => {
  const a = { x: 0, y: 0, w: 10, h: 10, class_id: 0, score: 0.9 }
  const b = { x: 5, y: 0, w: 10, h: 10, class_id: 0, score: 0.8 }
  const c = { x: 1, y: 0, w: 10, h: 10, class_id: 1, score: 0.7 }
  assert.ok(close(iou(a, b), 50 / 150))
  assert.deepEqual(nms([b, a, c], 0.3), [a, c], 'b overlaps a of the same class; c is another class')
  assert.deepEqual(nms([b, a], 0.5), [a, b])
})

// [1, 4 + nc, N] like Ultralytics ONNX: rows cx, cy, w, h, then one score row per class
function yoloOutput(candidates, nc) {
  const n = candidates.length
  const data = new Float32Array((4 + nc) * n)
  candidates.forEach((c, i) => {
    data[i] = c.cx
    data[n + i] = c.cy
    data[2 * n + i] = c.w
    data[3 * n + i] = c.h
    c.scores.forEach((s, k) => {
      data[(4 + k) * n + i] = s
    })
  })

  return { dims: [1, 4 + nc, n], data }
}

test('YOLO11: threshold, best class, centre to corner, nms', () => {
  const out = yoloOutput([
    { cx: 100, cy: 100, w: 40, h: 20, scores: [0.1, 0.9] },
    { cx: 102, cy: 101, w: 40, h: 20, scores: [0.2, 0.8] },
    { cx: 200, cy: 50, w: 10, h: 10, scores: [0.6, 0.1] },
    { cx: 10, cy: 10, w: 5, h: 5, scores: [0.3, 0.2] },
  ], 2)
  const boxes = decodeYolo11(out, { conf: 0.5, iou: 0.45, labels: ['cat', 'dog'] })
  assert.deepEqual(boxes.map(b => [b.label, b.x, b.y, b.w, b.h]), [['dog', 80, 90, 40, 20], ['cat', 195, 45, 10, 10]])
  assert.ok(close(boxes[0].score, 0.9))
  assert.equal(decodeYolo11(out, { conf: 0.95 }).length, 0)
  assert.deepEqual(decodeYolo11(out, { conf: 0.5, labels: ['cat'] }).map(b => b.label), ['cat'], 'MaixCAM skips classes without a label')
})

test('YOLO11 standing in for a smaller model: only its classes, numbered and named its way', () => {
  // model classes 0 bird, 1 cup, 2 cat; the smaller model knows cat (0) and bird (1)
  const out = yoloOutput([
    { cx: 100, cy: 100, w: 40, h: 20, scores: [0.2, 0.9, 0.7] }, // a cup, but also a likely cat: the cat counts
    { cx: 200, cy: 50, w: 10, h: 10, scores: [0.6, 0.1, 0.1] }, // a bird
    { cx: 10, cy: 10, w: 5, h: 5, scores: [0.1, 0.95, 0.1] }, // only a cup: not a thing the smaller model finds
  ], 3)
  const boxes = decodeYolo11(out, { conf: 0.5, iou: 0.45, labels: ['cat', 'bird'], classes: [2, 0] })
  assert.deepEqual(boxes.map(b => [b.class_id, b.label, b.x]), [[0, 'cat', 80], [1, 'bird', 195]])
  assert.ok(close(boxes[0].score, 0.7))

  // the spec of such a model carries the classes to the decoder
  assert.deepEqual(modelSpec({ projectType: 'OBJECT_DETECTION', modelType: 'yolo11n', boardId: 'kidbright-mai-plus', classes: [2, 0] }).classes, [2, 0])
  assert.equal(modelSpec({ projectType: 'OBJECT_DETECTION', modelType: 'yolo11n', boardId: 'kidbright-mai-plus' }).classes, undefined)
})

test('slim_yolo_v2 matches the server post-processing (fixture from models/slim_yolo_v2.py)', () => {
  // made by __tests__/make_slim_fixture.py from origin/main of the training server
  const fx = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures-slim-yolo-v2.json'), 'utf8'))
  const out = { dims: fx.dims, data: Float32Array.from(fx.data) }
  const got = decodeSlimYoloV2(out, { conf: fx.conf, iou: fx.iou, anchors: fx.anchors })
  const order = list => [...list].sort((a, b) => b.score - a.score)
  const want = order(fx.boxes)
  assert.equal(got.length, want.length)
  order(got).forEach((g, i) => {
    const w = want[i]
    assert.equal(g.class_id, w.class_id)
    for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(g[k] - w[k]) < 0.01, `box ${i} ${k}: ${g[k]} vs ${w[k]}`)
    assert.ok(Math.abs(g.score - w.score) < 1e-4, `box ${i} score`)
  })
  assert.ok(want.some(b => b.x === 0 && b.y === 0), 'the fixture has boxes clamped at the edge')
})

test('boxes go back from the letterboxed input to the image the code sees', () => {
  // 640x480 camera letterboxed into 320x224: scale 0.4667, 10 px bars left and right
  const rect = { x: 10, y: 0, w: 299, h: 224, sx: 224 / 480, sy: 224 / 480 }
  const box = toImageSpace({ x: 10 + 112, y: 56, w: 56, h: 112, label: 'x' }, rect, { w: 640, h: 480 }, 640, 480)
  assert.deepEqual([box.x, box.y, box.w, box.h, box.label], [240, 120, 120, 240, 'x'])
  // the code asked for 320x240 while the frame is 640x480: halve
  const half = toImageSpace({ x: 10 + 112, y: 56, w: 56, h: 112 }, rect, { w: 640, h: 480 }, 320, 240)
  assert.deepEqual([half.x, half.y, half.w, half.h], [120, 60, 60, 120])
  // clipped to the image
  const edge = toImageSpace({ x: 0, y: -10, w: 30, h: 20 }, rect, { w: 640, h: 480 }, 640, 480)
  assert.deepEqual([edge.x, edge.y], [0, 0])
})

test('model specs follow what each board feeds its network', () => {
  const v831 = modelSpec({ projectType: 'IMAGE_CLASSIFICATION', modelType: 'resnet18', boardId: 'kidbright-mai' })
  assert.deepEqual([v831.pre.w, v831.pre.h, v831.pre.fit, v831.probability], [224, 224, 'stretch', 'logit'])
  assert.deepEqual(v831.pre.mean, [127.5, 127.5, 127.5], 'runtime defaults, whatever the server used for training')

  const mud = '[basic]\ntype = cvimodel\nmodel = model.cvimodel\n\n[extra]\nmodel_type = classifier\nmean = 123.675, 116.28, 103.53\nscale = 0.0171, 0.0175, 0.0174\nlabels = a, b\n'
  assert.deepEqual(parseMud(mud), { mean: [123.675, 116.28, 103.53], scale: [0.0171, 0.0175, 0.0174] })
  assert.equal(parseMud('[basic]\nmodel = x\n'), null)
  const plus = modelSpec({ projectType: 'IMAGE_CLASSIFICATION', modelType: 'mobilenet-100', boardId: 'kidbright-mai-plus', mud })
  assert.deepEqual([plus.pre.fit, plus.probability, plus.pre.mean[0]], ['cover', 'softmax', 123.675])
  const plusNoMud = modelSpec({ projectType: 'IMAGE_CLASSIFICATION', modelType: 'mobilenet-100', boardId: 'kidbright-mai-plus' })
  assert.equal(plusNoMud.pre.mean[0], 127.5)

  const y11 = modelSpec({ projectType: 'OBJECT_DETECTION', modelType: 'yolo11n', boardId: 'kidbright-mai-plus' })
  assert.deepEqual([y11.pre.w, y11.pre.h, y11.pre.fit, y11.pre.pad, y11.decoder], [320, 224, 'letterbox', 0, 'yolo11'])
  assert.ok(close(y11.pre.scale[0], 1 / 255))
  assert.equal(modelSpec({ projectType: 'OBJECT_DETECTION', modelType: 'yolo11s', boardId: 'kidbright-mai-plus' }).decoder, 'yolo11')
  const slim = modelSpec({ projectType: 'OBJECT_DETECTION', modelType: 'slim_yolo_v2', boardId: 'kidbright-mai' })
  assert.deepEqual([slim.decoder, slim.pre.w, slim.pre.fit], ['slim_yolo_v2', 224, 'stretch'])
  assert.equal(modelSpec({ projectType: 'VOICE_CLASSIFICATION', modelType: 'voice-cnn' }), null)
})

// ---------------------------------------------------------------- VisionRuntime with a fake worker

function fakeWorker(answer) {
  const w = {
    posted: [],
    postMessage(msg, transfer) {
      w.posted.push({ msg, transfer })
      Promise.resolve().then(() => w.onmessage({ data: answer(msg) }))
    },
  }

  return w
}

function setup({ source, answer } = {}) {
  const camera = {
    latest: null,
    need: [],
    setNeedFrames(on) {
      this.need.push(on)
    },
  }
  let worker = null
  const sources = []
  const vision = new VisionRuntime({
    camera,
    modelSource: async () => {
      sources.push(1)

      return source === undefined ? {
        key: 'p1:abc',
        info: { projectType: 'IMAGE_CLASSIFICATION', modelType: 'mobilenet-100' },
        labels: ['cat', 'dog'],
        read: async () => new Uint8Array([1, 2, 3]).buffer,
      } : source
    },
    createWorker: () => {
      worker = fakeWorker(answer || (msg => (msg.type === 'load'
        ? { type: 'loaded', id: msg.id }
        : { type: 'result', id: msg.id, outputs: { output0: { dims: [1, 2], data: new Float32Array([0, 2]) } }, src: { w: 224, h: 224 }, rect: { x: 0, y: 0, w: 224, h: 224, sx: 1, sy: 1 } })))

      return worker
    },
    frameToImage: async frame => ({ blobOf: frame.id }),
    log: { warn() {} },
  })
  const settle = () => new Promise(resolve => setTimeout(resolve, 0))

  return { vision, camera, settle, sources, worker: () => worker }
}

test('load: no model in the project means missing and calls onMissing', async () => {
  const s = setup({ source: null })
  let missing = 0
  s.vision.onMissing = () => missing++
  assert.equal(s.vision.load(['a']), 'loading')
  await s.settle()
  assert.equal(s.vision.status, 'missing')
  assert.equal(missing, 1)
  assert.equal(s.vision.classify(), null)
  assert.equal(s.worker(), null, 'no worker without a model')
})

test('prepare resolves once it is known whether the project has a model', async () => {
  const none = setup({ source: null })
  await none.vision.prepare()
  assert.equal(none.vision.status, 'missing')

  const some = setup()
  await some.vision.prepare()
  assert.ok(['loading', 'ready'].includes(some.vision.status), `status ${some.vision.status}`)
  assert.equal(some.vision.load([]), some.vision.status, 'the program reuses the same check')
  assert.equal(some.sources.length, 1)
})

test('classify: loads once, runs the newest frame, answers with the latest result', async () => {
  const s = setup()
  s.vision.load([])
  assert.deepEqual(s.camera.need, [true], 'asks the camera for frames')
  await s.settle()
  await s.settle()
  assert.equal(s.vision.status, 'ready')
  assert.equal(s.worker().posted[0].msg.type, 'load')
  assert.equal(s.worker().posted[0].transfer.length, 1, 'model bytes are transferred')

  assert.equal(s.vision.classify(), null, 'no frame yet')
  s.camera.latest = { id: 7 }
  assert.equal(s.vision.classify(), null, 'first frame is running')
  await s.settle()
  await s.settle()
  const r = s.vision.classify()
  assert.equal(r.label, 'dog', 'labels from the project when the code gives none')
  assert.equal(s.vision.landmarkView(), null, 'a model that looks at the whole picture has no points to draw')
  const runs = () => s.worker().posted.filter(p => p.msg.type === 'run').length
  assert.equal(runs(), 1)
  s.vision.classify()
  assert.equal(runs(), 1, 'the same frame is not run twice')
  s.camera.latest = { id: 8 }
  s.vision.classify()
  await s.settle()
  assert.equal(runs(), 2)
  assert.deepEqual(s.worker().posted.at(-1).msg.image, { blobOf: 8 })
  assert.equal(s.worker().posted.at(-1).msg.pre.w, 224)
})

test('a new run keeps the loaded model when the project model did not change', async () => {
  const s = setup()
  s.vision.load(['x', 'y'])
  await s.settle()
  await s.settle()
  s.vision.reset()
  assert.deepEqual(s.camera.need, [true, false])
  s.vision.load([])
  await s.settle()
  assert.equal(s.vision.status, 'ready')
  assert.equal(s.worker().posted.filter(p => p.msg.type === 'load').length, 1, 'the worker loads the model once')
  assert.equal(s.sources.length, 2, 'but the project is asked again in case it was retrained')
})

test('worker errors become status error and the next run tries again', async () => {
  const s = setup({ answer: msg => ({ type: 'error', id: msg.id, error: 'bad model' }) })
  s.vision.load([])
  await s.settle()
  await s.settle()
  await s.settle()
  assert.equal(s.vision.status, 'error')
  s.vision.reset()
  assert.equal(s.vision.status, 'none')
})

test('designer landmark models: MediaPipe points in, the same prediction as the board out', async () => {
  const fx = JSON.parse(fs.readFileSync(path.join(HERE, '../../classifiers/__tests__/fixtures-parity.json'), 'utf8'))
  const model = fx.models.svc
  const camera = { latest: null, setNeedFrames() {} }
  const detected = []
  let hands = []
  const vision = new VisionRuntime({
    camera,
    modelSource: async () => ({ key: 'p:json', landmark: true, labels: ['FIST', 'OPEN', 'POINT'], read: async () => model }),
    createWorker: () => {
      throw new Error('the ONNX worker is not used for landmark models')
    },
    createLandmarkDetector: () => ({
      init: async task => detected.push(['init', task]),
      detect: async image => {
        detected.push(['detect', image])

        return { objects: hands }
      },
    }),
    frameToImage: async frame => `frame-${frame.id}`,
    log: { warn() {} },
    now: () => clock,
  })
  let clock = 1000
  const settle = () => new Promise(resolve => setTimeout(resolve, 0))
  await vision.prepare()
  vision.load(['FIST', 'OPEN', 'POINT'])
  await settle()
  assert.equal(vision.status, 'ready')
  assert.deepEqual(detected[0], ['init', 'hand'])
  assert.equal(vision.landmarkView(), null, 'nothing seen yet')

  hands = [{ points: fx.features[0].points, score: 0.9 }]
  camera.latest = { id: 1 }
  vision.classify()
  await settle()
  await settle()
  const r = vision.classify()
  const want = fx.cases[0].expected.svc
  assert.equal(r.class_id, want.class_id)
  assert.equal(r.label, want.label, "the model's own labels, like the board runtime, even when the code's list differs")
  assert.ok(Math.abs(r.probability - want.probability) < 1e-12)

  // what the page draws over the camera: the points of that frame and the answer
  const seen = vision.landmarkView()
  assert.equal(seen.kind, 'hand')
  assert.deepEqual(seen.points, fx.features[0].points)
  assert.deepEqual(seen.result, r)
  assert.equal(seen.at, 1000)

  clock = 2000
  hands = []
  camera.latest = { id: 2 }
  vision.classify()
  await settle()
  await settle()
  assert.deepEqual(vision.classify(), { label: 'None', class_id: -1, probability: 0 }, 'no hand: the MaixCAM runtime answer')
  assert.deepEqual(detected.filter(d => d[0] === 'detect').map(d => d[1]), ['frame-1', 'frame-2'])
  assert.equal(vision.landmarkView().points, null, 'no hand: no points to draw')
  assert.equal(vision.landmarkView().at, 2000)

  // the board screen draws the points only while the program uses the draw block
  assert.equal(vision.screenView(), null, 'no hand in the last picture')
  hands = [{ points: fx.features[0].points, score: 0.9 }]
  camera.latest = { id: 3 }
  vision.classify()
  await settle()
  await settle()
  assert.equal(vision.screenView(), null, 'the program has not asked to draw')
  vision.markDrawn()
  assert.deepEqual(vision.screenView().points, fx.features[0].points)
  clock = 3500
  assert.equal(vision.screenView(), null, 'the program stopped drawing a while ago')

  vision.reset()
  assert.equal(vision.landmarkView(), null, 'a new run starts with nothing seen')
  assert.equal(vision.drawnAt, null)
})
