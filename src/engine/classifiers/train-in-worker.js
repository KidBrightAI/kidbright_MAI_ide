/* eslint-disable import/extensions -- Node ESM needs the extension */
// เทรนใน worker แล้วคืน { model, report } onEpoch ได้ความคืบหน้าของ MLP ทีละ epoch

function defaultWorker() {
  return new Worker(new URL('./train.worker.js', import.meta.url), { type: 'module' })
}

export function trainInWorker(args, { onEpoch, createWorker = defaultWorker } = {}) {
  const worker = createWorker()

  return new Promise((resolve, reject) => {
    const finish = (err, result) => {
      worker.terminate()
      if (err) reject(err)
      else resolve(result)
    }
    worker.onmessage = ev => {
      const msg = ev.data || {}
      if (msg.type === 'epoch') return onEpoch && onEpoch(msg)
      if (msg.type === 'done') return finish(null, { model: msg.model, report: msg.report })

      return finish(new Error(msg.error || 'training failed'))
    }
    worker.onerror = ev => finish(new Error((ev && ev.message) || 'training worker failed'))
    worker.postMessage(args)
  })
}
