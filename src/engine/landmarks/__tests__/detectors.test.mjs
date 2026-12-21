/* eslint-disable import/extensions -- Node ESM needs the extension */
// The Capture/Annotate overlay: what it finds feeds the training cache.
// Run: node --test src/engine/landmarks/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { lookAtDatasetImage } from '../detectors.js'
import { extractFeatures, featureCacheKey } from '../detector.js'
import { hand21Features } from '../features.js'
import { drawLandmarks, hasPoints, LINE_COLOR, POINT_COLOR, skeletonLines, SKELETON, visiblePoints } from '../skeleton.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const fx = JSON.parse(fs.readFileSync(path.join(HERE, '../../classifiers/__tests__/fixtures-parity.json'), 'utf8'))
const HAND = fx.features[0].points

test('a picture checked in Capture is not looked at again when training', async () => {
  const cache = new Map()
  let detects = 0
  const detector = {
    init: async () => {},
    detect: async image => {
      detects++

      return { w: 640, h: 480, objects: image === 'empty' ? [] : [{ points: HAND, score: 0.9 }] }
    },
  }
  const seen = await lookAtDatasetImage({ kind: 'hand', id: 'a', image: 'img-a', detector, cache })
  assert.deepEqual([seen.w, seen.h, seen.points.length], [640, 480, 21])
  const none = await lookAtDatasetImage({ kind: 'hand', id: 'b', image: 'empty', detector, cache })
  assert.equal(none.points, null)
  assert.deepEqual(cache.get(featureCacheKey('hand21', 'a')), hand21Features(HAND))
  assert.equal(cache.get(featureCacheKey('hand21', 'b')), null)

  const items = [{ id: 'a', class: 'x' }, { id: 'b', class: 'y' }]
  const out = await extractFeatures({ detector, items, featureType: 'hand21', getImage: () => 'unused', labelOf: i => i.class, labels: ['x', 'y'], cache })
  assert.equal(detects, 2, 'training used the cache')
  assert.equal(out.X.length, 1)
  assert.deepEqual(out.skipped, ['b'])
})

test('skeleton lines skip points the board reports as hidden', () => {
  const body = Array.from({ length: 17 }, (_, k) => (k === 7 ? [-1, -1] : [k, k]))
  const lines = skeletonLines('body', body)
  assert.equal(lines.length, SKELETON.body.length - 2, 'both lines through the left elbow are gone')
  assert.equal(visiblePoints(body).length, 16)
  assert.deepEqual(skeletonLines('face', body), [])
  assert.equal(skeletonLines('hand', HAND).length, 21)
})

test('the Capture camera shows live points only for kinds that have points', () => {
  for (const kind of ['hand', 'face', 'body']) assert.equal(hasPoints(kind), true, kind)

  // whole-image features (transfer learning) have no points; null: trained on Colab
  for (const kind of ['image', null, undefined, 'toString']) assert.equal(hasPoints(kind), false, String(kind))
})

// a 2D context that records what is drawn
function recorder() {
  const calls = { lines: [], dots: [], strokeStyle: [], fillStyle: [] }
  let path = []

  return {
    calls,
    set strokeStyle(v) { calls.strokeStyle.push(v) },
    set fillStyle(v) { calls.fillStyle.push(v) },
    lineWidth: 0,
    lineCap: '',
    beginPath() { path = [] },
    moveTo(x, y) { path.push([x, y]) },
    lineTo(x, y) { path.push([x, y]) },
    stroke() { calls.lines.push(path) },
    arc(x, y, r) { calls.dots.push([x, y, r]) },
    fill() {},
  }
}

test('points are drawn the same way in every view, scaled to it', () => {
  const ctx = recorder()
  drawLandmarks(ctx, { kind: 'hand', points: HAND, w: 640, h: 480 }, { kx: 0.5, dx: 10, dy: 20 })
  assert.equal(ctx.calls.lines.length, SKELETON.hand.length, 'every line of a hand that is seen')
  assert.equal(ctx.calls.dots.length, 21)
  assert.deepEqual(ctx.calls.dots[0].slice(0, 2), [10 + HAND[0][0] * 0.5, 20 + HAND[0][1] * 0.5])
  assert.deepEqual([ctx.calls.strokeStyle[0], ctx.calls.fillStyle[0]], [LINE_COLOR, POINT_COLOR])

  // stretched to another size (the simulator's board screen): x and y apart
  const screen = recorder()
  drawLandmarks(screen, { kind: 'hand', points: HAND, w: 640, h: 480 }, { kx: 0.5, ky: 0.25 })
  assert.deepEqual(screen.calls.dots[3].slice(0, 2), [HAND[3][0] * 0.5, HAND[3][1] * 0.25])

  // a body point that is not seen is -1, and its lines are left out; a face has points only
  const body = Array.from({ length: 17 }, (_, i) => [10 + i, 20 + i])
  body[9] = [-1, -1]
  const b = recorder()
  drawLandmarks(b, { kind: 'body', points: body, w: 100, h: 100 })
  assert.equal(b.calls.dots.length, 16)
  assert.equal(b.calls.lines.length, SKELETON.body.length - 1, 'the left wrist line (7-9) is left out')
  const f = recorder()
  drawLandmarks(f, { kind: 'face', points: Array.from({ length: 478 }, () => [5, 5]), w: 100, h: 100 }, { minRadius: 1 })
  assert.deepEqual([f.calls.lines.length, f.calls.dots.length, f.calls.dots[0][2]], [0, 478, 1], 'tiny points get the smallest radius')

  const none = recorder()
  drawLandmarks(none, { kind: 'hand', points: null, w: 640, h: 480 })
  assert.deepEqual(none.calls.dots, [], 'no hand found: nothing')
})
