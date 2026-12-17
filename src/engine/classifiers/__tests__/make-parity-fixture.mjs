/* eslint-disable import/extensions -- Node ESM needs the extension */
// Writes fixtures-parity.json: synthetic hands, their features and the predictions of every classifier, as computed in JavaScript.
// test_landmark_classifier.py checks that boards/kidbright-mai-plus/libs/landmark_classifier.py gives the same numbers,
// and parity.test.mjs checks that the JavaScript still does. Regenerate only on purpose, after changing an algorithm:
//   node src/engine/classifiers/__tests__/make-parity-fixture.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { predict, trainClassifier } from '../index.js'
import { createRandom, gaussian } from '../math.js'
import { face97Features, hand21Features, mbv2Features, pose17Features } from '../../landmarks/features.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const GESTURES = ['fist', 'open', 'point']
const BASE_ANGLES = [-2.3, -1.9, -1.57, -1.25, -0.95]
const EXTENDED = [0.45, 0.7, 0.85, 1]
const CURLED = [0.45, 0.6, 0.5, 0.4]

// 21 points like MediaPipe: 0 wrist, then 4 per finger (thumb, index, middle, ring, pinky)
function syntheticHand(gesture, rand, { mirror = false } = {}) {
  const pts = [[0, 0, 0]]
  BASE_ANGLES.forEach((angle, f) => {
    const extended = gesture === 'open' || (gesture === 'point' && f === 1)
    const lengths = extended ? EXTENDED : CURLED
    lengths.forEach((len, j) => {
      const bend = extended ? 0 : j * 0.5
      pts.push([len * Math.cos(angle + bend), len * Math.sin(angle + bend), 0])
    })
  })
  const scale = 50 + rand() * 150
  const rot = (rand() - 0.5) * 0.8
  const tx = rand() * 300
  const ty = rand() * 200

  return pts.map(([x, y, z]) => {
    const mx = mirror ? -x : x
    const rx = mx * Math.cos(rot) - y * Math.sin(rot)
    const ry = mx * Math.sin(rot) + y * Math.cos(rot)

    return [tx + scale * (rx + gaussian(rand) * 0.02), ty + scale * (ry + gaussian(rand) * 0.02), z]
  })
}

function dataset(perClass, rand) {
  const X = []
  const y = []
  const points = []
  GESTURES.forEach((g, c) => {
    for (let i = 0; i < perClass; i++) {
      const p = syntheticHand(g, rand, { mirror: i % 2 === 1 })
      points.push(p)
      X.push(hand21Features(p))
      y.push(c)
    }
  })

  return { X, y, points }
}

function build() {
  const rand = createRandom(2026)
  const train = dataset(20, rand)
  const test = dataset(5, rand)
  const options = { knn: { k: 3 }, svc: { C: 1 }, mlp: { hidden: 16, epochs: 60 } }
  const models = {}
  for (const kind of ['knn', 'svc', 'mlp']) {
    models[kind] = trainClassifier({ kind, X: train.X, y: train.y, labels: GESTURES, options: options[kind], feature: { type: 'hand21', dim: 40 }, seed: 11 }).model
  }
  const degenerate = Array.from({ length: 21 }, () => [5, 5, 0])
  const features = [...test.points.slice(0, 6), degenerate].map(p => ({ points: p, expected: hand21Features(p) }))
  const cases = test.X.map(x => {
    const expected = {}
    for (const kind of Object.keys(models)) {
      const r = predict(models[kind], x)
      expected[kind] = { class_id: r.class_id, label: r.label, probability: r.probability }
    }

    return { features: x, expected }
  })

  return { note: 'made by make-parity-fixture.mjs; JavaScript is the reference', features, models, cases, ...faceAndPose(), image: imageCases() }
}

// a face: 478 points on an ellipse with noise, tilted, scaled and moved
function syntheticFace(rand) {
  const tilt = (rand() - 0.5) * 0.6
  const scale = 80 + rand() * 120
  const tx = 100 + rand() * 300
  const ty = 100 + rand() * 200

  return Array.from({ length: 478 }, (_, i) => {
    const a = (i / 478) * Math.PI * 2
    const r = 0.3 + 0.7 * rand()
    const x = Math.cos(a) * r * 0.8
    const y = Math.sin(a) * r
    const rx = x * Math.cos(tilt) - y * Math.sin(tilt)
    const ry = x * Math.sin(tilt) + y * Math.cos(tilt)

    return [tx + scale * rx, ty + scale * ry, gaussian(rand)]
  })
}

// a body: 17 points; hide lists the keypoints the board would report as -1
function syntheticBody(rand, hide = []) {
  return Array.from({ length: 17 }, (_, k) => (hide.includes(k) ? [-1, -1] : [100 + rand() * 200, 50 + k * 20 + rand() * 10]))
}

// separate random stream, so adding these cases left the hand cases and models as they were
function faceAndPose() {
  const rand = createRandom(4242)
  const face = [0, 1, 2].map(() => syntheticFace(rand)).map(p => ({ points: p, expected: face97Features(p) }))
  const flatEyes = syntheticFace(rand)
  flatEyes[263] = [...flatEyes[33]]
  face.push({ points: flatEyes, expected: face97Features(flatEyes) })
  const pose = [[], [11, 12], [11, 12, 5, 6], [0, 1, 2, 3, 4], Array.from({ length: 17 }, (_, k) => k)]
    .map(hide => syntheticBody(rand, hide))
    .map(p => ({ points: p, expected: pose17Features(p) }))

  return { face, pose }
}

// whole-image features (transfer learning): MobileNetV2 values are ReLU6 outputs averaged over the picture, so 0 to 6.
// Its own random stream, so the cases above stay as they were. A linear SVC checks predictions on 1280 features.
function imageCases() {
  const rand = createRandom(9001)
  const vector = odd => Array.from({ length: 1280 }, (_, i) => Math.round((rand() * 3 + (i % 2 === odd ? 2 : 0)) * 1000) / 1000)
  const features = [vector(0), vector(1), new Array(1280).fill(0)].map(values => ({ values, expected: mbv2Features(values) }))
  const X = []
  const y = []
  for (let k = 0; k < 6; k++) {
    X.push(mbv2Features(vector(k % 2)))
    y.push(k % 2)
  }
  const feature = { type: 'mbv2_1280', dim: 1280, landmark: 'image' }
  const model = trainClassifier({ kind: 'svc', X, y, labels: ['even', 'odd'], options: { C: 1 }, feature, seed: 5 }).model
  const cases = [vector(0), vector(1)].map(values => {
    const r = predict(model, mbv2Features(values))

    return { values, expected: { class_id: r.class_id, label: r.label, probability: r.probability } }
  })

  return { features, model, cases }
}

const fixture = build()
fs.writeFileSync(path.join(HERE, 'fixtures-parity.json'), `${JSON.stringify(fixture)}\n`)
console.log(`cases ${fixture.cases.length}, feature cases ${fixture.features.length}, bytes ${JSON.stringify(fixture).length}`)
