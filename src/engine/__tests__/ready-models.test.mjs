/* eslint-disable import/extensions -- Node ESM needs the extension */
// The models some types come with: their names, the simulator's stand-in
// for the V831's 20 kinds, and the check on files fetched for a board.
// Run: npm run test:extensions
import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { READY_LABELS, VOC20_IN_COCO80, fetchReadyFile } from '../ready-models.js'

test('each of the 20 VOC kinds is a COCO kind the simulator finds under the VOC name', () => {
  assert.equal(READY_LABELS.coco80.length, 80)
  assert.equal(READY_LABELS.voc20.length, 20)
  assert.equal(VOC20_IN_COCO80.length, 20)
  assert.ok(VOC20_IN_COCO80.every(i => i >= 0), 'every VOC kind found in COCO')
  assert.equal(new Set(VOC20_IN_COCO80).size, 20, 'no COCO kind twice')
  const pairs = Object.fromEntries(READY_LABELS.voc20.map((name, i) => [name, READY_LABELS.coco80[VOC20_IN_COCO80[i]]]))
  assert.deepEqual(
    [pairs.aeroplane, pairs.cat, pairs.dog, pairs.person, pairs.sofa, pairs.tvmonitor, pairs.motorbike, pairs.diningtable, pairs.pottedplant],
    ['airplane', 'cat', 'dog', 'person', 'couch', 'tv', 'motorcycle', 'dining table', 'potted plant'],
  )
})

function fakeFetch(bytes, status = 200) {
  return async () => ({ ok: status === 200, status, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) })
}

test('a fetched model file goes to the board only when it is the file the config names', async () => {
  const bytes = new Uint8Array([1, 2, 3, 4, 5])
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex')
  const file = { name: 'm.bin', url: 'https://example.test/m.bin', size: 5, sha256 }

  const blob = await fetchReadyFile(file, fakeFetch(bytes))
  assert.equal(blob.size, 5)
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [1, 2, 3, 4, 5])

  await assert.rejects(fetchReadyFile(file, fakeFetch(bytes, 404)), /HTTP 404/)
  await assert.rejects(fetchReadyFile({ ...file, size: 6 }, fakeFetch(bytes)), /5 bytes, expected 6/)
  await assert.rejects(fetchReadyFile(file, fakeFetch(new Uint8Array([1, 2, 3, 4, 6]))), /SHA-256 differs/)
})
