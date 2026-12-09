/*
 * Worker ที่รันโมเดลของโปรเจค (model.onnx) ด้วย onnxruntime-web นอก main thread
 * เพราะ Pyodide และ Unity ใช้ main thread อยู่แล้ว งานนี้ทำแค่ preprocess กับรันโมเดล
 * การตีความผล (softmax, ถอดกรอบ YOLO, NMS) อยู่ที่ src/engine/kmv/ai/ ฝั่ง IDE
 *
 *   IDE -> {type:'load', id, model: ArrayBuffer, ortBase?}
 *       <- {type:'loaded', id, inputs, outputs, ms}
 *   IDE -> {type:'run', id, image: ImageBitmap | Blob, pre: {w, h, mean, scale, fit, pad, bgr}}
 *       <- {type:'result', id, outputs: {name: {dims, data}}, src: {w, h}, rect: {x, y, w, h, sx, sy}, ms}
 *   ทุกคำสั่งตอบ {type:'error', id, error} เมื่อพัง
 *
 * สคริปต์ธรรมดาเหมือน kmv-page.js (คัดลอกไป dist ด้วย npm run copy) โหลด onnxruntime-web จาก jsDelivr
 * แบบเดียวกับที่ซิมโหลด Pyodide
 */
(function (root) {
  'use strict'

  var DEFAULT_ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/'

  // ตำแหน่งของภาพในอินพุตโมเดล: stretch ยืดเต็ม, letterbox คงสัดส่วนแล้วเติมขอบ (FIT_CONTAIN ของ MaixPy)
  // cover คงสัดส่วนแล้วครอปส่วนเกินออกเท่ากันสองข้าง (FIT_COVER) x และ y จึงติดลบได้
  function fitRect(srcW, srcH, dstW, dstH, fit) {
    if (fit !== 'letterbox' && fit !== 'cover') return { x: 0, y: 0, w: dstW, h: dstH, sx: dstW / srcW, sy: dstH / srcH }
    var s = fit === 'cover' ? Math.max(dstW / srcW, dstH / srcH) : Math.min(dstW / srcW, dstH / srcH)
    var w = Math.round(srcW * s)
    var h = Math.round(srcH * s)

    return { x: Math.floor((dstW - w) / 2), y: Math.floor((dstH - h) / 2), w: w, h: h, sx: s, sy: s }
  }

  // RGBA จาก canvas เป็น Float32 แบบ CHW: (ค่า - mean) * scale ต่อช่องสี
  function rgbaToChw(rgba, w, h, mean, scale, bgr) {
    var plane = w * h
    var out = new Float32Array(3 * plane)
    var src = bgr ? [2, 1, 0] : [0, 1, 2]
    for (var c = 0; c < 3; c++) {
      var off = c * plane
      var ch = src[c]
      var m = mean[c]
      var k = scale[c]
      for (var i = 0; i < plane; i++) out[off + i] = (rgba[i * 4 + ch] - m) * k
    }

    return out
  }

  function errorText(e) {
    return String((e && (e.message || e)) || 'error')
  }

  function ensureOrt(env, state, base) {
    if (state.ortReady) return
    env.loadOrt(base || DEFAULT_ORT_BASE)
    var ort = env.ort()
    ort.env.wasm.wasmPaths = base || DEFAULT_ORT_BASE
    ort.env.wasm.numThreads = 1
    state.ortReady = true
  }

  async function loadModel(env, state, msg) {
    ensureOrt(env, state, msg.ortBase)
    var t0 = env.now()
    if (state.session && state.session.release) await state.session.release()
    state.session = null
    state.session = await env.ort().InferenceSession.create(new Uint8Array(msg.model), { executionProviders: ['wasm'] })

    return { type: 'loaded', id: msg.id, inputs: state.session.inputNames, outputs: state.session.outputNames, ms: env.now() - t0 }
  }

  async function toBitmap(env, image) {
    if (image && typeof image.close === 'function' && image.width) return image

    return env.createImageBitmap(image)
  }

  // วาดภาพลงขนาดอินพุตของโมเดลแล้วคืนพิกเซล RGBA กับตำแหน่งภาพในอินพุต
  function drawInput(env, bitmap, pre) {
    var rect = fitRect(bitmap.width, bitmap.height, pre.w, pre.h, pre.fit)
    var canvas = env.createCanvas(pre.w, pre.h)
    var ctx = canvas.getContext('2d', { willReadFrequently: true })
    var pad = pre.pad === undefined ? 0 : pre.pad
    ctx.fillStyle = 'rgb(' + pad + ',' + pad + ',' + pad + ')'
    ctx.fillRect(0, 0, pre.w, pre.h)
    ctx.drawImage(bitmap, rect.x, rect.y, rect.w, rect.h)

    return { rgba: ctx.getImageData(0, 0, pre.w, pre.h).data, rect: rect }
  }

  function packOutputs(results) {
    var outputs = {}
    var transfer = []
    Object.keys(results).forEach(function (name) {
      var data = Float32Array.from(results[name].data)
      outputs[name] = { dims: Array.from(results[name].dims), data: data }
      transfer.push(data.buffer)
    })

    return { outputs: outputs, transfer: transfer }
  }

  async function runModel(env, state, msg) {
    if (!state.session) throw new Error('no model loaded')
    var pre = msg.pre
    var t0 = env.now()
    var bitmap = await toBitmap(env, msg.image)
    var src = { w: bitmap.width, h: bitmap.height }
    var drawn = drawInput(env, bitmap, pre)
    if (bitmap.close) bitmap.close()
    var ort = env.ort()
    var input = new ort.Tensor('float32', rgbaToChw(drawn.rgba, pre.w, pre.h, pre.mean, pre.scale, pre.bgr), [1, 3, pre.h, pre.w])
    var feeds = {}
    feeds[state.session.inputNames[0]] = input
    var packed = packOutputs(await state.session.run(feeds))

    return {
      reply: { type: 'result', id: msg.id, outputs: packed.outputs, src: src, rect: drawn.rect, ms: env.now() - t0 },
      transfer: packed.transfer,
    }
  }

  async function handleMessage(env, state, msg) {
    try {
      if (msg.type === 'load') return { reply: await loadModel(env, state, msg), transfer: [] }
      if (msg.type === 'run') return await runModel(env, state, msg)
      throw new Error('unknown message ' + msg.type)
    } catch (e) {
      return { reply: { type: 'error', id: msg.id, error: errorText(e) }, transfer: [] }
    }
  }

  function createRunner(env) {
    var state = { session: null, ortReady: false }

    return {
      state: state,
      handle: function (msg) {
        return handleMessage(env, state, msg)
      },
    }
  }

  function boot() {
    if (typeof root.importScripts !== 'function' || root.KMV_VISION_NO_AUTOSTART) return
    var runner = createRunner({
      loadOrt: function (base) {
        root.importScripts(base + 'ort.wasm.min.js')
      },
      ort: function () {
        return root.ort
      },
      now: function () {
        return root.performance.now()
      },
      createImageBitmap: function (image) {
        return root.createImageBitmap(image)
      },
      createCanvas: function (w, h) {
        return new root.OffscreenCanvas(w, h)
      },
    })

    // ทำทีละงานตามลำดับ ภาพที่มาระหว่างรันไม่แทรกงานก่อนหน้า
    var chain = Promise.resolve()
    root.onmessage = function (ev) {
      var msg = ev.data || {}
      chain = chain.then(function () {
        return runner.handle(msg)
      }).then(function (out) {
        root.postMessage(out.reply, out.transfer)
      })
    }
  }

  root.KMV_VISION = { fitRect: fitRect, rgbaToChw: rgbaToChw, createRunner: createRunner, DEFAULT_ORT_BASE: DEFAULT_ORT_BASE }
  boot()
})(typeof self !== 'undefined' ? self : globalThis)
