/* eslint-disable import/extensions -- Node ESM needs the extension */
// model.onnx for the simulator: download, browser FS, and the project zip.
// Run: node --test src/engine/kmv/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import {
  downloadSimModel,
  loadSimModel,
  packSimModel,
  readSimModel,
  saveSimModel,
  simModelPath,
  simModelSupported,
} from '../../model-formats/sim-onnx.js'

// The subset of src/engine/storage.js the module uses, kept in memory.
function fakeFs() {
  const files = new Map()

  return {
    files,
    async writeFile(name, blob) {
      files.set(name, blob)
    },
    async exists(name) {
      return files.has(name) ? { name } : false
    },
    async readAsFile(name) {
      if (!files.has(name)) throw new Error('NotFoundError')

      return files.get(name)
    },
    async removeFile(name) {
      if (!files.delete(name)) throw new Error('NotFoundError')
    },
  }
}

const bytes = async blob => new Uint8Array(await blob.arrayBuffer())

test('only image classification and object detection have a simulator model', () => {
  assert.equal(simModelSupported('IMAGE_CLASSIFICATION'), true)
  assert.equal(simModelSupported('OBJECT_DETECTION'), true)
  assert.equal(simModelSupported('VOICE_CLASSIFICATION'), false)
  assert.equal(simModelPath('p1'), 'p1/model.onnx')
})

test('download asks the training server for output/model.onnx and returns null when it is missing', async () => {
  const asked = []
  const axios = {
    get: async (url, opts) => {
      asked.push([url, opts.responseType])
      if (url.includes('missing')) throw Object.assign(new Error('404'), { response: { status: 404 } })

      return { data: new Blob([new Uint8Array([1, 2, 3])]) }
    },
  }
  const blob = await downloadSimModel(axios, 'http://srv', 'p1')
  assert.deepEqual([...(await bytes(blob))], [1, 2, 3])
  assert.deepEqual(asked[0], ['http://srv/projects/p1/output/model.onnx', 'blob'])
  assert.equal(await downloadSimModel(axios, 'http://srv', 'missing'), null)
})

test('browser FS: save, read, and read of a project without one', async () => {
  const fs = fakeFs()
  assert.equal(await readSimModel(fs, 'p1'), null)
  await saveSimModel(fs, 'p1', new Blob([new Uint8Array([7])]))
  assert.deepEqual([...(await bytes(await readSimModel(fs, 'p1')))], [7])
})

test('project zip round trip, and a zip without one removes a stale model', async () => {
  const fs = fakeFs()
  const zip = new JSZip()
  assert.equal(await packSimModel(zip, fs, 'p1'), false, 'nothing to pack yet')
  assert.equal(zip.file('model/model.onnx'), null)

  await saveSimModel(fs, 'p1', new Blob([new Uint8Array([4, 5])]))
  assert.equal(await packSimModel(zip, fs, 'p1'), true)
  const reopened = await JSZip.loadAsync(await zip.generateAsync({ type: 'uint8array' }))

  const fs2 = fakeFs()
  assert.equal(await loadSimModel(reopened, 'p1', fs2), true)
  assert.deepEqual([...(await bytes(await readSimModel(fs2, 'p1')))], [4, 5])

  const older = await JSZip.loadAsync(await new JSZip().generateAsync({ type: 'uint8array' }))
  assert.equal(await loadSimModel(older, 'p1', fs2), false)
  assert.equal(await readSimModel(fs2, 'p1'), null, 'the model of another version of the project is gone')
})
