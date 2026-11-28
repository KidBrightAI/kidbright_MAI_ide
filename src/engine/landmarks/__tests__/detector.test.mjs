/* eslint-disable import/extensions -- Node ESM needs the extension */
// LandmarkDetector against a fake landmark-worker, and feature extraction over a dataset.
// Run: node --test src/engine/landmarks/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bestObject, extractFeatures, LandmarkDetector } from '../detector.js'
import { hand21Features } from '../features.js'

const HAND = Array.from({ length: 21 }, (_, i) => [100 + (i % 5) * 7 + i, 200 - i * 6, 0])

function fakeWorker(hands) {
  const w = {
    posted: [],
    terminated: false,
    postMessage(msg, transfer) {
      w.posted.push({ msg, transfer })
      Promise.resolve().then(() => {
        if (msg.type === 'init') w.onmessage({ data: { type: 'ready', id: msg.id, ms: 1 } })
        else if (msg.image === 'broken') w.onmessage({ data: { type: 'error', id: msg.id, error: 'cannot decode' } })
        else w.onmessage({ data: { type: 'result', id: msg.id, w: 640, h: 480, objects: hands(msg.image) } })
      })
    },
    terminate() {
      w.terminated = true
    },
  }

  return w
}

test('init once, detect waits for init, errors reject only their request', async () => {
  let worker = null
  const det = new LandmarkDetector({ createWorker: () => (worker = fakeWorker(() => [{ points: HAND, label: 'Left', score: 0.9 }])) })
  const r = await det.detect('img-1')
  assert.equal(r.objects.length, 1)
  await det.detect('img-2')
  assert.equal(worker.posted.filter(p => p.msg.type === 'init').length, 1)
  await assert.rejects(det.detect('broken'), /cannot decode/)
  const bitmap = { close() {}, width: 2 }
  await det.detect(bitmap)
  assert.deepEqual(worker.posted.at(-1).transfer, [bitmap], 'ImageBitmaps are transferred')
  det.dispose()
  assert.ok(worker.terminated)
})

test('bestObject takes the highest score', () => {
  assert.equal(bestObject({ objects: [] }), null)
  assert.equal(bestObject(null), null)
  assert.equal(bestObject({ objects: [{ score: 0.2, id: 'a' }, { score: 0.8, id: 'b' }] }).id, 'b')
})

test('extractFeatures: features per image, skips images without a hand or label, reuses the cache', async () => {
  const seen = []
  const det = new LandmarkDetector({
    createWorker: () => fakeWorker(image => (image === 'no-hand.jpg' ? [] : [{ points: HAND, score: 0.9 }])),
  })
  const items = [
    { id: 'a', class: 'fist', file: 'a.jpg' },
    { id: 'b', class: 'open', file: 'no-hand.jpg' },
    { id: 'c', class: 'open', file: 'c.jpg' },
    { id: 'd', class: 'unknown', file: 'd.jpg' },
  ]
  const cache = new Map()
  const args = {
    detector: det,
    items,
    featureType: 'hand21',
    getImage: async item => {
      seen.push(item.id)

      return item.file
    },
    labelOf: item => item.class,
    labels: ['fist', 'open'],
    cache,
  }
  const progress = []
  const out = await extractFeatures({ ...args, onProgress: p => progress.push(p.done) })
  assert.deepEqual(out.y, [0, 1])
  assert.deepEqual(out.skipped, ['b', 'd'])
  assert.deepEqual(out.X[0], hand21Features(HAND))
  assert.deepEqual(progress, [1, 2, 3, 4])
  await extractFeatures(args)
  assert.deepEqual(seen, ['a', 'b', 'c', 'd'], 'the second run reads no image: everything came from the cache')
})
