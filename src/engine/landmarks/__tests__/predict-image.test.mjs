/* eslint-disable import/extensions -- Node ESM needs the extension */
// predictImage: the try-model window of the Train step answers like the board runtime.
// Run: node --test src/engine/landmarks/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { modelLandmark, predictImage } from '../predict-image.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const fx = JSON.parse(fs.readFileSync(path.join(HERE, '../../classifiers/__tests__/fixtures-parity.json'), 'utf8'))

test('a found hand gives the label and probability of the model, nothing found gives null', async () => {
  const model = fx.models.mlp
  let objects = [{ points: fx.features[0].points, score: 0.9 }]
  const detector = { detect: async () => ({ objects }) }
  const r = await predictImage({ detector, model, image: 'img' })
  const want = fx.cases[0].expected.mlp
  assert.equal(r.result.label, want.label)
  assert.equal(r.result.class_id, want.class_id)
  assert.equal(r.points.length, 21)
  objects = []
  assert.deepEqual(await predictImage({ detector, model, image: 'img' }), { points: null, result: null })
  assert.equal(modelLandmark(model), 'hand')
  assert.equal(modelLandmark({ feature: { landmark: 'body' } }), 'body')
  assert.equal(modelLandmark(null), 'hand')
})
