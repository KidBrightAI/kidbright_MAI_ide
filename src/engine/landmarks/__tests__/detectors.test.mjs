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
import { hasPoints, skeletonLines, SKELETON, visiblePoints } from '../skeleton.js'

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
