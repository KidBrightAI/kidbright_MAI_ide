/* eslint-disable import/extensions -- Node ESM needs the extension */
// KNN, LinearSVC and MLP trained in the browser: accuracy on synthetic data, determinism, and the JSON model format.
// Run: node --test src/engine/classifiers/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { predict, stratifiedSplit, trainClassifier } from '../index.js'
import { createRandom, gaussian, softmax } from '../math.js'

// Three blobs in 2-D plus 6 noise features, like landmark features where only some coordinates matter.
function blobs({ perClass = 40, seed = 3, spread = 0.6 } = {}) {
  const rand = createRandom(seed)
  const centres = [[0, 0], [4, 0], [2, 3.5]]
  const X = []
  const y = []
  centres.forEach(([cx, cy], c) => {
    for (let i = 0; i < perClass; i++) {
      const noise = Array.from({ length: 6 }, () => gaussian(rand) * 0.3)
      X.push([cx + gaussian(rand) * spread, cy + gaussian(rand) * spread, ...noise])
      y.push(c)
    }
  })

  return { X, y, labels: ['a', 'b', 'c'] }
}

// XOR: not linearly separable, so a linear SVC fails where the MLP and KNN succeed.
function xor({ perQuadrant = 30, seed = 5 } = {}) {
  const rand = createRandom(seed)
  const X = []
  const y = []
  for (const [sx, sy] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    for (let i = 0; i < perQuadrant; i++) {
      X.push([sx * (0.5 + rand()), sy * (0.5 + rand())])
      y.push(sx * sy > 0 ? 0 : 1)
    }
  }

  return { X, y, labels: ['same', 'diff'] }
}

test('every classifier separates three blobs', () => {
  const data = blobs()
  for (const kind of ['knn', 'svc', 'mlp']) {
    const { model, report } = trainClassifier({ kind, ...data, options: kind === 'mlp' ? { epochs: 60 } : {} })
    assert.equal(model.kind, kind)
    assert.ok(report.validation.accuracy >= 0.9, `${kind} validation accuracy ${report.validation.accuracy}`)
    assert.ok(report.train.accuracy >= 0.9, `${kind} train accuracy ${report.train.accuracy}`)
    assert.equal(report.samples.train + report.samples.validation, 120)
    const r = predict(model, [4.1, 0.2, 0, 0, 0, 0, 0, 0])
    assert.equal(r.label, 'b')
    assert.ok(r.probability > 0.5 && r.probability <= 1)
  }
})

// Pictures of one class that are nearly the same (a child snapping the same pose again and again): some features
// barely move. Dividing a tiny difference at use time (a camera of another resolution) by their own tiny spread let
// those features outweigh the ones that separate the classes, so every picture got one label (face mesh, 2026-12-21).
test('a feature that barely moves in training does not outweigh the ones that separate the classes', () => {
  const rand = createRandom(7)
  const X = []
  const y = []
  for (const [c, centre] of [[0, 0], [1, 1]]) {
    for (let i = 0; i < 5; i++) {
      X.push([centre + gaussian(rand) * 0.01, 0.5 + gaussian(rand) * 1e-6, 0.3 + gaussian(rand) * 0.02])
      y.push(c)
    }
  }
  const labels = ['narrow', 'wide']
  for (const kind of ['knn', 'svc', 'mlp']) {
    const { model } = trainClassifier({ kind, X, y, labels, validation: 0, options: kind === 'mlp' ? { epochs: 80 } : {} })
    assert.equal(model.scaler.scale[1], model.scaler.scale.slice().sort((a, b) => a - b)[1], `${kind}: the still feature is scaled like a typical one`)
    for (const [x, want] of [[[0, 0.51, 0.3], 'narrow'], [[1, 0.49, 0.3], 'wide']]) {
      assert.equal(predict(model, x).label, want, `${kind}: ${x} off by 0.01 on the still feature`)
    }
  }
})

test('MLP and KNN learn XOR, a linear SVC cannot', () => {
  const data = xor()
  const acc = kind => trainClassifier({ kind, ...data, options: kind === 'mlp' ? { hidden: 16, epochs: 150, learningRate: 0.03 } : {} }).report.validation.accuracy
  assert.ok(acc('mlp') >= 0.9, `mlp ${acc('mlp')}`)
  assert.ok(acc('knn') >= 0.9, `knn ${acc('knn')}`)
  assert.ok(acc('svc') <= 0.75, `svc ${acc('svc')}`)
})

test('training is deterministic for a seed and the model survives JSON', () => {
  const data = blobs()
  for (const kind of ['knn', 'svc', 'mlp']) {
    const a = trainClassifier({ kind, ...data, seed: 7, options: { epochs: 20 } }).model
    const b = trainClassifier({ kind, ...data, seed: 7, options: { epochs: 20 } }).model
    assert.equal(JSON.stringify(a), JSON.stringify(b), `${kind} differs between runs`)
    const back = JSON.parse(JSON.stringify(a))
    for (const x of data.X.slice(0, 10)) assert.deepEqual(predict(back, x), predict(a, x))
  }
})

test('model format carries what the board needs', () => {
  const { model } = trainClassifier({ kind: 'svc', ...blobs(), feature: { type: 'hand21', dim: 8 } })
  assert.equal(model.format, 'kbmai-feature-classifier')
  assert.equal(model.version, 1)
  assert.deepEqual(model.labels, ['a', 'b', 'c'])
  assert.deepEqual(model.feature, { type: 'hand21', dim: 8 })
  assert.equal(model.scaler.mean.length, 8)
  assert.equal(model.params.W.length, 3)
  assert.equal(model.params.W[0].length, 8)
})

test('KNN: votes become the probability, ties go to the closer class', () => {
  const X = [[0], [1], [10], [11.5]]
  const y = [0, 0, 1, 1]
  const { model } = trainClassifier({ kind: 'knn', X, y, labels: ['near', 'far'], validation: 0, options: { k: 4 } })
  // 2 votes each; class 0 is closer to 5.4 in total distance (after standardizing, the order is the same)
  const r = predict(model, [5.4])
  assert.equal(r.label, 'near')
  assert.equal(r.probability, 0.5)
  const k1 = trainClassifier({ kind: 'knn', X, y, labels: ['near', 'far'], validation: 0, options: { k: 1 } }).model
  assert.equal(predict(k1, [10.2]).probability, 1)
  const cos = trainClassifier({ kind: 'knn', X: [[1, 0], [0.9, 0.1], [0, 1], [0.1, 0.9]], y, labels: ['x', 'y'], validation: 0, options: { k: 1, metric: 'cosine' } }).model
  assert.equal(cos.params.metric, 'cosine')
  assert.equal(predict(cos, [5, 0.1]).label, 'x')
})

test('SVC and MLP probabilities are a softmax and sum to one', () => {
  const data = blobs()
  for (const kind of ['svc', 'mlp']) {
    const { model } = trainClassifier({ kind, ...data, options: { epochs: 20 } })
    const r = predict(model, data.X[5])
    assert.ok(Math.abs(r.probs.reduce((a, b) => a + b, 0) - 1) < 1e-9)
  }
  const s = softmax([1000, 1000])
  assert.deepEqual(s, [0.5, 0.5], 'large values do not overflow')
})

test('stratified split keeps every class on both sides when it can', () => {
  const y = [0, 0, 0, 0, 0, 1, 1, 2]
  const { train, val } = stratifiedSplit(y, 0.2, createRandom(1))
  assert.equal(train.length + val.length, y.length)
  assert.deepEqual([...new Set(val.map(i => y[i]))].sort(), [0, 1], 'class 2 has one sample and stays in train')
  assert.ok(train.some(i => y[i] === 2))
  assert.deepEqual(stratifiedSplit(y, 0, createRandom(1)).val, [])
})

test('bad input is refused', () => {
  assert.throws(() => trainClassifier({ kind: 'tree', X: [[1]], y: [0], labels: ['a'] }), /unknown classifier/)
  assert.throws(() => trainClassifier({ kind: 'knn', X: [], y: [], labels: ['a'] }), /no training samples/)
})
