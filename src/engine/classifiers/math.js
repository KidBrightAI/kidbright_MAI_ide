// เครื่องมือเลขที่ตัวจำแนกทุกตัวใช้ ลำดับการบวกต้องเหมือนใน landmark_classifier.py
// เพราะบอร์ดและซิมต้องได้ค่าเท่ากันทุกบิต

// สุ่มแบบกำหนด seed ได้ (mulberry32) เทรนซ้ำจึงได้ผลเดิม
export function createRandom(seed = 1) {
  let state = seed >>> 0

  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffledIndices(n, rand) {
  const order = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const tmp = order[i]
    order[i] = order[j]
    order[j] = tmp
  }

  return order
}

// ค่าสุ่มแบบปกติด้วย Box-Muller
export function gaussian(rand) {
  let u = 0
  while (u === 0) u = rand()

  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand())
}

export function dot(a, b) {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]

  return s
}

export function argmax(values) {
  let best = 0
  for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i

  return best
}

export function softmax(values) {
  let max = -Infinity
  for (const v of values) if (v > max) max = v
  const exps = Array.from(values, v => Math.exp(v - max))
  let sum = 0
  for (const e of exps) sum += e

  return exps.map(e => e / sum)
}

// standardize ต่อ feature: (x - mean) / sd ตัวที่ไม่แปรผันหารด้วย 1
// sd ที่ต่ำกว่าค่ากลางของ feature ที่แปรผันทั้งหมดใช้ค่ากลางแทน: feature ที่แทบไม่ขยับในชุดเทรน
// (ภาพในคลาสเดียวกันแทบเหมือนกันทุกภาพ ซึ่งเด็กถ่ายแบบนี้บ่อย) ถ้าหารด้วย sd ของมันเอง ความคลาดนิดเดียวตอนใช้งาน
// เช่นภาพจากกล้องคนละความละเอียด จะพองจนกลบ feature ที่แยกคลาสได้จริง ทดสอบ 2026-12-21: หน้า 2 แบบที่เทรนได้ 100%
// ทายเป็นคลาสเดียวทุกภาพ เพราะ 2 ใน 194 feature มี sd 0.00001 บอร์ดอ่าน scaler จากไฟล์โมเดล จึงได้ผลเดียวกัน
export function fitScaler(X) {
  const n = X.length
  const d = X[0].length
  const mean = new Array(d).fill(0)
  const sd = new Array(d).fill(0)
  for (const row of X) for (let j = 0; j < d; j++) mean[j] += row[j]
  for (let j = 0; j < d; j++) mean[j] /= n
  for (const row of X) for (let j = 0; j < d; j++) sd[j] += (row[j] - mean[j]) * (row[j] - mean[j])
  for (let j = 0; j < d; j++) sd[j] = Math.sqrt(sd[j] / n)
  const moving = sd.filter(v => v > 1e-12).sort((a, b) => a - b)
  const floor = moving.length ? moving[Math.floor(moving.length / 2)] : 1
  const scale = sd.map(v => (v > 1e-12 ? Math.max(v, floor) : 1))

  return { mean, scale }
}

export function applyScaler(scaler, x) {
  if (!scaler) return Array.from(x)

  return Array.from(x, (v, j) => (v - scaler.mean[j]) / scaler.scale[j])
}
