/* eslint-disable import/extensions -- Node ESM needs the extension */
// LinearSVC แบบ one-vs-rest: squared hinge loss กับ L2 แก้ด้วย dual coordinate descent
// แบบเดียวกับ liblinear ที่ scikit-learn LinearSVC ใช้ (Hsieh et al. 2008) ไม่ต้องตั้ง learning rate
// intercept เป็น feature ค่าคงที่ 1 ที่ถูก regularize ด้วย เหมือน liblinear (intercept_scaling = 1)
import { argmax, createRandom, shuffledIndices, softmax } from './math.js'

function rowNorms(X, diag) {
  return X.map(row => {
    let s = 1
    for (const v of row) s += v * v

    return s + diag
  })
}

// หนึ่งรอบของ coordinate descent คืนช่วงของ projected gradient ไว้ตัดสินว่าลู่เข้าหรือยัง
function sweep(X, ySign, state, order) {
  const { w, alpha, qd, diag } = state
  const d = X[0].length
  let maxPG = -Infinity
  let minPG = Infinity
  for (const i of order) {
    const row = X[i]
    let wx = w[d]
    for (let j = 0; j < d; j++) wx += w[j] * row[j]
    const g = ySign[i] * wx - 1 + diag * alpha[i]
    const pg = alpha[i] === 0 ? Math.min(g, 0) : g
    if (pg > maxPG) maxPG = pg
    if (pg < minPG) minPG = pg
    if (Math.abs(pg) > 1e-12) {
      const old = alpha[i]
      alpha[i] = Math.max(old - g / qd[i], 0)
      const step = (alpha[i] - old) * ySign[i]
      for (let j = 0; j < d; j++) w[j] += step * row[j]
      w[d] += step
    }
  }

  return maxPG - minPG
}

function trainBinary(X, ySign, { C, maxIter, tol, rand }) {
  const diag = 0.5 / C
  const state = { w: new Array(X[0].length + 1).fill(0), alpha: new Array(X.length).fill(0), qd: rowNorms(X, diag), diag }
  for (let iter = 0; iter < maxIter; iter++) {
    if (sweep(X, ySign, state, shuffledIndices(X.length, rand)) <= tol) break
  }

  return state.w
}

export function trainLinearSvc(X, y, numClasses, { C = 1, maxIter = 1000, tol = 1e-4, seed = 1 } = {}) {
  const rand = createRandom(seed)
  const opts = { C: Math.max(Number(C) || 1, 1e-6), maxIter: Math.max(1, Math.round(maxIter)), tol, rand }
  const W = []
  const b = []
  for (let c = 0; c < numClasses; c++) {
    const w = trainBinary(X, y.map(v => (v === c ? 1 : -1)), opts)
    b.push(w.pop())
    W.push(w)
  }

  return { W, b }
}

// ค่า decision ของแต่ละ class: b + w · x (บวก b ก่อนแล้วไล่ j ตามลำดับ)
export function svcScores(params, x) {
  return params.W.map((w, c) => {
    let s = params.b[c]
    for (let j = 0; j < w.length; j++) s += w[j] * x[j]

    return s
  })
}

// LinearSVC ไม่มีความน่าจะเป็นในตัว ใช้ softmax ของค่า decision แทน
export function predictSvc(params, x) {
  const scores = svcScores(params, x)

  return { classId: argmax(scores), probs: softmax(scores) }
}
