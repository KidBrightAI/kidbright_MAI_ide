/* eslint-disable import/extensions -- Node ESM needs the extension */
// src/static/KMV/kmv-vision-worker.js without a browser: fit, pixel conversion, and load/run with a fake onnxruntime.
// Run: node --test src/engine/kmv/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const SRC = fs.readFileSync(path.join(ROOT, 'src/static/KMV/kmv-vision-worker.js'), 'utf8')

function loadWorker() {
  const sandbox = { console }
  vm.createContext(sandbox)
  vm.runInContext(SRC, sandbox, { filename: 'kmv-vision-worker.js' })

  return sandbox.KMV_VISION
}

const plain = v => JSON.parse(JSON.stringify(v))

test('stretch fills the input; letterbox keeps the aspect ratio and centres the image', () => {
  const { fitRect } = loadWorker()
  assert.deepEqual(plain(fitRect(640, 480, 224, 224, 'stretch')), { x: 0, y: 0, w: 224, h: 224, sx: 0.35, sy: 224 / 480 })
  const lb = plain(fitRect(640, 480, 320, 224, 'letterbox'))
  assert.equal(lb.h, 224)
  assert.equal(lb.w, 299)
  assert.equal(lb.x, 10)
  assert.equal(lb.y, 0)
  assert.equal(lb.sx, lb.sy)
  assert.deepEqual(plain(fitRect(224, 224, 320, 224, 'letterbox')), { x: 48, y: 0, w: 224, h: 224, sx: 1, sy: 1 })
  const cover = plain(fitRect(640, 480, 224, 224, 'cover'))
  assert.deepEqual([cover.w, cover.h, cover.x, cover.y], [299, 224, -38, 0], 'centre crop like FIT_COVER')
})

test('RGBA bytes become planar float input with per-channel mean and scale', () => {
  const { rgbaToChw } = loadWorker()
  const rgba = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255])
  assert.deepEqual([...rgbaToChw(rgba, 2, 1, [0, 0, 0], [1, 1, 1], false)], [10, 40, 20, 50, 30, 60])
  assert.deepEqual([...rgbaToChw(rgba, 2, 1, [0, 0, 0], [1, 1, 1], true)], [30, 60, 20, 50, 10, 40], 'bgr swaps the planes')
  const norm = rgbaToChw(rgba, 2, 1, [10, 20, 30], [0.5, 0.25, 2], false)
  assert.deepEqual([...norm], [0, 15, 0, 7.5, 0, 60])
})

function fakeEnv({ color = [100, 150, 200] } = {}) {
  const log = { loaded: [], created: [], feeds: [], drawn: [] }
  class Tensor {
    constructor(type, data, dims) {
      Object.assign(this, { type, data, dims })
    }
  }
  const session = {
    inputNames: ['images'],
    outputNames: ['output0'],
    async run(feeds) {
      log.feeds.push(feeds)

      return { output0: { dims: [1, 2], data: new Float32Array([0.25, 0.75]) } }
    },
    async release() {
      log.released = true
    },
  }
  const ort = {
    env: { wasm: {} },
    Tensor,
    InferenceSession: {
      async create(bytes, opts) {
        log.created.push({ size: bytes.length, opts })

        return session
      },
    },
  }
  const env = {
    loadOrt: base => log.loaded.push(base),
    ort: () => ort,
    now: () => 0,
    createImageBitmap: async blob => ({ width: 640, height: 480, close() {}, fromBlob: blob }),
    createCanvas: (w, h) => ({
      getContext: () => ({
        fillRect() {},
        drawImage: (img, x, y, dw, dh) => log.drawn.push([x, y, dw, dh]),
        getImageData: () => ({ data: new Uint8ClampedArray(Array.from({ length: w * h }, () => [...color, 255]).flat()) }),
      }),
    }),
  }

  return { env, ort, log }
}

test('runner: run before load fails, load creates a session once, run returns transferable outputs', async () => {
  const { createRunner, DEFAULT_ORT_BASE } = loadWorker()
  const { env, ort, log } = fakeEnv()
  const runner = createRunner(env)

  const early = await runner.handle({ type: 'run', id: 1, image: {}, pre: {} })
  assert.equal(early.reply.type, 'error')
  assert.match(early.reply.error, /no model/)

  const loaded = await runner.handle({ type: 'load', id: 2, model: new Uint8Array(12).buffer })
  assert.deepEqual(plain(loaded.reply), { type: 'loaded', id: 2, inputs: ['images'], outputs: ['output0'], ms: 0 })
  assert.deepEqual(log.loaded, [DEFAULT_ORT_BASE])
  assert.equal(ort.env.wasm.wasmPaths, DEFAULT_ORT_BASE)
  assert.equal(ort.env.wasm.numThreads, 1)
  assert.equal(log.created[0].size, 12)

  await runner.handle({ type: 'load', id: 3, model: new Uint8Array(4).buffer })
  assert.deepEqual(log.loaded.length, 1, 'onnxruntime is loaded once')
  assert.equal(log.released, true, 'the previous session is released')

  const pre = { w: 4, h: 2, mean: [100, 150, 200], scale: [1, 1, 1], fit: 'letterbox', pad: 114 }
  const out = await runner.handle({ type: 'run', id: 4, image: new Blob([new Uint8Array([1])]), pre })
  assert.equal(out.reply.type, 'result')
  assert.deepEqual(plain(out.reply.src), { w: 640, h: 480 })
  assert.deepEqual(plain(out.reply.rect), { x: 0, y: 0, w: 3, h: 2, sx: 1 / 240, sy: 1 / 240 })
  assert.deepEqual([...out.reply.outputs.output0.data], [0.25, 0.75])
  assert.deepEqual(plain(out.reply.outputs.output0.dims), [1, 2])
  assert.equal(out.transfer.length, 1)
  const feed = log.feeds[0].images
  assert.deepEqual(plain(feed.dims), [1, 3, 2, 4])
  assert.ok(feed.data.every(v => v === 0), 'mean subtracted from every channel')

  const bad = await runner.handle({ type: 'nope', id: 5 })
  assert.match(bad.reply.error, /unknown message/)
})
