/* eslint-disable import/extensions -- Node ESM needs the extension */
// MLP หนึ่ง hidden layer: input → hidden (ReLU) → output (softmax) เทรนด้วย Adam แบบ mini-batch
// หยุดเมื่อ validation loss ไม่ดีขึ้นตาม patience แล้วคืนน้ำหนักที่ดีที่สุด
// ไฟล์โมเดลเก็บน้ำหนักเป็น array ธรรมดา landmark_classifier.py คำนวณ forward ลำดับเดียวกันจึงได้ค่าเท่ากัน
import { argmax, createRandom, gaussian, shuffledIndices, softmax } from './math.js'

const BETA1 = 0.9
const BETA2 = 0.999
const EPS = 1e-8

function makeLayer(rows, cols, scale, rand) {
  const W = new Float64Array(rows * cols)
  for (let i = 0; i < W.length; i++) W[i] = gaussian(rand) * scale

  return { W, b: new Float64Array(rows), rows, cols }
}

function zerosLike(layer) {
  return { W: new Float64Array(layer.W.length), b: new Float64Array(layer.b.length) }
}

function affine(layer, input, output, relu) {
  for (let r = 0; r < layer.rows; r++) {
    let s = layer.b[r]
    const off = r * layer.cols
    for (let j = 0; j < layer.cols; j++) s += layer.W[off + j] * input[j]
    output[r] = relu && s < 0 ? 0 : s
  }
}

function forward(net, x, work) {
  affine(net.l1, x, work.hid, true)
  affine(net.l2, work.hid, work.logits, false)
  const probs = softmax(work.logits)
  for (let r = 0; r < probs.length; r++) work.probs[r] = probs[r]
}

// บวก gradient ของตัวอย่างหนึ่งตัวเข้า grads (cross-entropy กับ softmax)
function backward(net, x, label, work, grads) {
  const { l1, l2 } = net
  for (let r = 0; r < l2.rows; r++) work.dz[r] = work.probs[r] - (r === label ? 1 : 0)
  for (let j = 0; j < l2.cols; j++) work.dh[j] = 0
  for (let r = 0; r < l2.rows; r++) {
    const off = r * l2.cols
    grads.l2.b[r] += work.dz[r]
    for (let j = 0; j < l2.cols; j++) {
      grads.l2.W[off + j] += work.dz[r] * work.hid[j]
      work.dh[j] += l2.W[off + j] * work.dz[r]
    }
  }
  for (let r = 0; r < l1.rows; r++) {
    if (work.hid[r] <= 0) continue
    const off = r * l1.cols
    grads.l1.b[r] += work.dh[r]
    for (let j = 0; j < l1.cols; j++) grads.l1.W[off + j] += work.dh[r] * x[j]
  }
}

function adamUpdate(param, grad, m, v, { lr, scale, l2, t, decay }) {
  const c1 = 1 - BETA1 ** t
  const c2 = 1 - BETA2 ** t
  for (let i = 0; i < param.length; i++) {
    const g = grad[i] * scale + (decay ? l2 * param[i] : 0)
    m[i] = BETA1 * m[i] + (1 - BETA1) * g
    v[i] = BETA2 * v[i] + (1 - BETA2) * g * g
    param[i] -= lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + EPS)
    grad[i] = 0
  }
}

function lossAndAccuracy(net, X, y, work) {
  if (!X.length) return { loss: null, acc: null }
  let loss = 0
  let correct = 0
  for (let i = 0; i < X.length; i++) {
    forward(net, X[i], work)
    loss -= Math.log(Math.max(work.probs[y[i]], 1e-12))
    if (argmax(work.probs) === y[i]) correct++
  }

  return { loss: loss / X.length, acc: correct / X.length }
}

function snapshot(net) {
  return { l1: { ...net.l1, W: Float64Array.from(net.l1.W), b: Float64Array.from(net.l1.b) }, l2: { ...net.l2, W: Float64Array.from(net.l2.W), b: Float64Array.from(net.l2.b) } }
}

function toParams(net) {
  const layer = (l, activation) => ({
    W: Array.from({ length: l.rows }, (_, r) => Array.from(l.W.subarray(r * l.cols, (r + 1) * l.cols))),
    b: Array.from(l.b),
    activation,
  })

  return { layers: [layer(net.l1, 'relu'), layer(net.l2, 'softmax')] }
}

function trainEpoch(net, X, y, state) {
  const { grads, adam, work, opts } = state
  const order = shuffledIndices(X.length, state.rand)
  for (let start = 0; start < order.length; start += opts.batchSize) {
    const batch = order.slice(start, start + opts.batchSize)
    for (const i of batch) {
      forward(net, X[i], work)
      backward(net, X[i], y[i], work, grads)
    }
    state.t += 1
    const step = { lr: opts.learningRate, scale: 1 / batch.length, l2: opts.l2, t: state.t }
    adamUpdate(net.l1.W, grads.l1.W, adam.m1.W, adam.v1.W, { ...step, decay: true })
    adamUpdate(net.l1.b, grads.l1.b, adam.m1.b, adam.v1.b, { ...step, decay: false })
    adamUpdate(net.l2.W, grads.l2.W, adam.m2.W, adam.v2.W, { ...step, decay: true })
    adamUpdate(net.l2.b, grads.l2.b, adam.m2.b, adam.v2.b, { ...step, decay: false })
  }
}

function setup(X, numClasses, opts) {
  const rand = createRandom(opts.seed)
  const d = X[0].length
  const net = {
    l1: makeLayer(opts.hidden, d, Math.sqrt(2 / d), rand),
    l2: makeLayer(numClasses, opts.hidden, Math.sqrt(1 / opts.hidden), rand),
  }
  const work = { hid: new Float64Array(opts.hidden), logits: new Float64Array(numClasses), probs: new Float64Array(numClasses), dz: new Float64Array(numClasses), dh: new Float64Array(opts.hidden) }
  const adam = { m1: zerosLike(net.l1), v1: zerosLike(net.l1), m2: zerosLike(net.l2), v2: zerosLike(net.l2) }

  return { net, state: { rand, work, adam, grads: { l1: zerosLike(net.l1), l2: zerosLike(net.l2) }, opts, t: 0 } }
}

function normalizeOptions(o) {
  return {
    hidden: Math.max(1, Math.round(Number(o.hidden) || 64)),
    epochs: Math.max(1, Math.round(Number(o.epochs) || 100)),
    learningRate: Number(o.learningRate) > 0 ? Number(o.learningRate) : 0.01,
    batchSize: Math.max(1, Math.round(Number(o.batchSize) || 32)),
    l2: o.l2 === undefined ? 1e-4 : Number(o.l2),
    patience: Math.max(1, Math.round(Number(o.patience) || 20)),
    seed: o.seed === undefined ? 1 : o.seed,
  }
}

export function trainMlp(X, y, numClasses, options = {}) {
  const opts = normalizeOptions(options)
  const { Xval = [], yval = [], onEpoch } = options
  const { net, state } = setup(X, numClasses, opts)
  let best = null
  let bestLoss = Infinity
  let waited = 0
  for (let epoch = 1; epoch <= opts.epochs; epoch++) {
    trainEpoch(net, X, y, state)
    const tr = lossAndAccuracy(net, X, y, state.work)
    const va = lossAndAccuracy(net, Xval, yval, state.work)
    if (onEpoch) onEpoch({ epoch, epochs: opts.epochs, loss: tr.loss, acc: tr.acc, valLoss: va.loss, valAcc: va.acc })
    if (va.loss === null) continue
    if (va.loss < bestLoss - 1e-9) {
      bestLoss = va.loss
      best = snapshot(net)
      waited = 0
    } else if (++waited >= opts.patience) {
      break
    }
  }

  return toParams(best || net)
}

// forward ของไฟล์โมเดล (array ธรรมดา) ลำดับการบวกเดียวกับ landmark_classifier.py
export function mlpProbs(params, x) {
  let act = Array.from(x)
  for (const layer of params.layers) {
    const next = layer.W.map((row, r) => {
      let s = layer.b[r]
      for (let j = 0; j < row.length; j++) s += row[j] * act[j]

      return s
    })
    act = layer.activation === 'relu' ? next.map(v => (v < 0 ? 0 : v)) : next
  }

  return softmax(act)
}

export function predictMlp(params, x) {
  const probs = mlpProbs(params, x)

  return { classId: argmax(probs), probs }
}
