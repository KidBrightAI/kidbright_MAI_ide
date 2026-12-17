/* eslint-disable import/extensions -- Node ESM needs the extension */
// The JavaScript side of the JS/Python parity check: fixtures-parity.json must still match what the code computes.
// If this fails after a deliberate algorithm change, regenerate with make-parity-fixture.mjs.
// Run: node --test src/engine/classifiers/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { predict } from '../index.js'
import { computeFeatures, face97Features, hand21Features, mbv2Features, pose17Features } from '../../landmarks/features.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const fx = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures-parity.json'), 'utf8'))

// JSON has no -0, so compare what the fixture can hold (-0 and 0 compute the same)
const asJson = v => JSON.parse(JSON.stringify(v))

test('hand features still match the fixture, including mirrored hands and a degenerate hand', () => {
  for (const { points, expected } of fx.features) assert.deepEqual(hand21Features(points), expected)
  assert.ok(fx.features.at(-1).expected.every(v => v === 0), 'all points equal: no division by zero')
})

test('every model still predicts the fixture', () => {
  for (const { features, expected } of fx.cases) {
    for (const kind of Object.keys(fx.models)) {
      const r = predict(fx.models[kind], features)
      assert.deepEqual({ class_id: r.class_id, label: r.label, probability: r.probability }, expected[kind])
    }
  }
})

test('mirrored hands give the same features as unmirrored ones', () => {
  // an open hand and its mirror image, same pose otherwise
  const hand = fx.features[0].points
  const mirrored = hand.map(([x, y, z]) => [-x, y, z])
  const a = hand21Features(hand)
  const b = hand21Features(mirrored)
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-12, `feature ${i}: ${v} vs ${b[i]}`))
})

test('face and body features still match the fixture, including degenerate cases', () => {
  for (const { points, expected } of fx.face) assert.deepEqual(asJson(face97Features(points)), expected)
  for (const { points, expected } of fx.pose) assert.deepEqual(asJson(pose17Features(points)), expected)
  assert.ok(fx.pose.at(-1).expected.every(v => v === 0), 'nobody visible: all zeros')
  assert.equal(fx.face[0].expected.length, 194)
  assert.equal(fx.pose[0].expected.length, 51)
})

test('whole-image features and their classifier still match the fixture', () => {
  for (const { values, expected } of fx.image.features) assert.deepEqual(asJson(mbv2Features(values)), expected)
  assert.ok(fx.image.features.at(-1).expected.every(v => v === 0), 'an all-zero feature stays zero')
  for (const { values, expected } of fx.image.cases) {
    const r = predict(fx.image.model, computeFeatures('mbv2_1280', values))
    assert.deepEqual({ class_id: r.class_id, label: r.label, probability: r.probability }, expected)
  }
})
