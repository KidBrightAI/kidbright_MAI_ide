// K-nearest neighbours: เก็บ feature ที่ standardize แล้วของทุกตัวอย่าง ทำนายด้วยเสียงโหวตของ k ตัวที่ใกล้ที่สุด
// เสมอกันให้ class ที่ระยะรวมน้อยกว่า และเสมออีกให้เลข class น้อยกว่า

export function trainKnn(X, y, { k = 3, metric = 'euclidean' } = {}) {
  return {
    k: Math.max(1, Math.round(Number(k) || 3)),
    metric: metric === 'cosine' ? 'cosine' : 'euclidean',
    X: X.map(row => Array.from(row)),
    y: Array.from(y),
  }
}

function euclidean(a, b) {
  let s = 0
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i]
    s += diff * diff
  }

  return Math.sqrt(s)
}

function cosine(a, b) {
  let ab = 0
  let aa = 0
  let bb = 0
  for (let i = 0; i < a.length; i++) {
    ab += a[i] * b[i]
    aa += a[i] * a[i]
    bb += b[i] * b[i]
  }
  if (aa === 0 || bb === 0) return 1

  return 1 - ab / (Math.sqrt(aa) * Math.sqrt(bb))
}

export function predictKnn(params, x, numClasses) {
  const distance = params.metric === 'cosine' ? cosine : euclidean
  const near = params.X.map((row, i) => ({ d: distance(row, x), c: params.y[i], i }))
  near.sort((a, b) => a.d - b.d || a.i - b.i)
  const k = Math.min(params.k, near.length)
  const votes = new Array(numClasses).fill(0)
  const sums = new Array(numClasses).fill(0)
  for (let n = 0; n < k; n++) {
    votes[near[n].c] += 1
    sums[near[n].c] += near[n].d
  }
  let best = 0
  for (let c = 1; c < numClasses; c++) {
    const more = votes[c] > votes[best]
    const tieCloser = votes[c] === votes[best] && votes[c] > 0 && sums[c] < sums[best]
    if (more || tieCloser) best = c
  }

  return { classId: best, probs: votes.map(v => v / k) }
}
