// feature จาก landmark ที่ตัวจำแนกใช้ ต้องคำนวณลำดับเดียวกับ boards/kidbright-mai-plus/libs/landmark_classifier.py
// เพราะบนบอร์ดคำนวณจากจุดของ nn.HandLandmarks ส่วนใน IDE คำนวณจากจุดของ MediaPipe

// 97 จุดจาก 478 จุดของหน้าแบบ MediaPipe (ลำดับนี้คือลำดับของ feature ต้องตรงกับ landmark_classifier.py)
// ปาก 40, ตาขวา 16, ตาซ้าย 16, คิ้วขวา 10, คิ้วซ้าย 10, ปลายจมูก หน้าผาก คาง และแก้มสองข้าง 5
export const FACE_POINTS = Object.freeze([
  '61 146 91 181 84 17 314 405 321 375 291 185 40 39 37 0 267 269 270 409',
  '78 95 88 178 87 14 317 402 318 324 308 191 80 81 82 13 312 311 310 415',
  '33 7 163 144 145 153 154 155 133 246 161 160 159 158 157 173',
  '263 249 390 373 374 380 381 382 362 466 388 387 386 385 384 398',
  '46 53 52 65 55 70 63 105 66 107',
  '276 283 282 295 285 300 293 334 296 336',
  '1 10 152 234 454',
].join(' ').split(' ').map(Number))

// ชนิด landmark ในโหนดของ Designer → ชนิด feature
export const FEATURE_BY_LANDMARK = Object.freeze({ hand: 'hand21', face: 'face97', body: 'pose17', image: 'mbv2_1280' })

export const FEATURE_SPECS = Object.freeze({
  // 21 จุดของมือแบบ MediaPipe: 0 ข้อมือ, 5 โคนนิ้วชี้, 17 โคนนิ้วก้อย
  hand21: Object.freeze({ landmark: 'hand', points: 21, dim: 40 }),

  // 478 จุดของหน้าแบบ MediaPipe ใช้ 97 จุด: 33 และ 263 คือหางตาสองข้าง
  face97: Object.freeze({ landmark: 'face', points: 478, dim: FACE_POINTS.length * 2 }),

  // 17 จุดแบบ COCO ของ YOLO11-pose: 5 6 ไหล่, 11 12 สะโพก จุดที่มองไม่เห็นเป็น -1 แบบบนบอร์ด
  pose17: Object.freeze({ landmark: 'body', points: 17, dim: 51 }),

  // ทั้งภาพ: 1280 ค่าจาก MobileNetV2 (ImageNet) ที่ตัดชั้นท้าย (image-features.js)
  mbv2_1280: Object.freeze({ landmark: 'image', points: 1280, dim: 1280 }),
})

/**
 * มือ 21 จุด → 40 ค่า
 * 1. ใช้ x, y ของจุด 1–20 ลบตำแหน่งข้อมือ (จุด 0)
 * 2. หารด้วยระยะที่ไกลที่สุดจากข้อมือ จึงไม่ขึ้นกับขนาดมือในภาพหรือระยะจากกล้อง
 * 3. กลับแกน x เมื่อ (โคนนิ้วชี้ × โคนนิ้วก้อย) ติดลบ มือซ้ายและขวาจึงหันทางเดียวกัน
 * points: [[x, y, z?], ...] หน่วยใดก็ได้ที่ x และ y เป็นหน่วยเดียวกัน
 */
export function hand21Features(points) {
  const x0 = points[0][0]
  const y0 = points[0][1]
  const rel = []
  for (let i = 1; i < 21; i++) rel.push([points[i][0] - x0, points[i][1] - y0])
  let s = 0
  for (const [rx, ry] of rel) {
    const dist = Math.sqrt(rx * rx + ry * ry)
    if (dist > s) s = dist
  }
  if (s === 0) s = 1
  const ix = points[5][0] - x0
  const iy = points[5][1] - y0
  const px = points[17][0] - x0
  const py = points[17][1] - y0
  const flip = ix * py - iy * px < 0 ? -1 : 1
  const out = []
  for (const [rx, ry] of rel) {
    out.push(flip * rx / s)
    out.push(ry / s)
  }

  return out
}

/**
 * หน้า 478 จุด → 194 ค่า
 * 1. ย้ายจุดกึ่งกลางระหว่างหางตาสองข้าง (จุด 33 และ 263) มาเป็นจุดศูนย์กลาง
 * 2. หมุนให้เส้นหางตาอยู่แนวนอนและหารด้วยความยาวเส้นนี้ยกกำลังสอง ไม่ใช้ตรีโกณ: cos = ex / d, sin = ey / d
 *    จึงไม่ขึ้นกับการเอียงหัว ขนาดหน้า และตำแหน่งในภาพ และได้ค่าเท่ากันทุกบิตใน JavaScript กับ Python
 * 3. เก็บ x, y ของ 97 จุดใน FACE_POINTS
 */
export function face97Features(points) {
  const ax = points[33][0]
  const ay = points[33][1]
  const bx = points[263][0]
  const by = points[263][1]
  const cx = (ax + bx) / 2
  const cy = (ay + by) / 2
  const ex = bx - ax
  const ey = by - ay
  let s = ex * ex + ey * ey
  if (s === 0) s = 1
  const out = []
  for (const i of FACE_POINTS) {
    const dx = points[i][0] - cx
    const dy = points[i][1] - cy
    out.push((dx * ex + dy * ey) / s)
    out.push((dy * ex - dx * ey) / s)
  }

  return out
}

const poseSeen = (points, i) => points[i][0] >= 0 && points[i][1] >= 0

function poseMid(points, a, b) {
  return poseSeen(points, a) && poseSeen(points, b) ? [(points[a][0] + points[b][0]) / 2, (points[a][1] + points[b][1]) / 2] : null
}

// ค่าเฉลี่ยของจุดที่เห็น ใช้เมื่อไม่เห็นทั้งสะโพกและไหล่
function poseMean(points) {
  let sx = 0
  let sy = 0
  let n = 0
  for (let i = 0; i < 17; i++) {
    if (!poseSeen(points, i)) continue
    sx += points[i][0]
    sy += points[i][1]
    n += 1
  }

  return n ? [sx / n, sy / n] : [0, 0]
}

// ระยะไกลสุดจากจุดศูนย์กลาง ใช้เมื่อวัดความยาวลำตัวไม่ได้
function poseSpread(points, centre) {
  let s = 0
  for (let i = 0; i < 17; i++) {
    if (!poseSeen(points, i)) continue
    const dx = points[i][0] - centre[0]
    const dy = points[i][1] - centre[1]
    const dist = Math.sqrt(dx * dx + dy * dy)
    if (dist > s) s = dist
  }

  return s
}

// จุดศูนย์กลาง (กึ่งกลางสะโพก หรือไหล่ หรือค่าเฉลี่ย) และขนาด (ความยาวลำตัว หรือระยะไกลสุด)
function poseFrame(points) {
  const hips = poseMid(points, 11, 12)
  const shoulders = poseMid(points, 5, 6)
  const centre = hips || shoulders || poseMean(points)
  let s
  if (hips && shoulders) {
    const dx = shoulders[0] - hips[0]
    const dy = shoulders[1] - hips[1]
    s = Math.sqrt(dx * dx + dy * dy)
  } else {
    s = poseSpread(points, centre)
  }

  return { cx: centre[0], cy: centre[1], s: s > 0 ? s : 1 }
}

/**
 * ร่างกาย 17 จุด (COCO) → 51 ค่า: x, y เทียบกึ่งกลางสะโพก หารด้วยความยาวลำตัว แล้วตามด้วย 1
 * จุดที่มองไม่เห็น (บนบอร์ดเป็น -1) ได้ 0, 0, 0 ไม่กลับซ้ายขวา เพราะท่ายกมือซ้ายกับขวาต่างกัน
 */
export function pose17Features(points) {
  const { cx, cy, s } = poseFrame(points)
  const out = []
  for (let i = 0; i < 17; i++) {
    if (poseSeen(points, i)) out.push((points[i][0] - cx) / s, (points[i][1] - cy) / s, 1)
    else out.push(0, 0, 0)
  }

  return out
}

/**
 * ทั้งภาพ: feature 1280 ค่าของ MobileNetV2 หารด้วยความยาวของเวกเตอร์ (L2) ให้ตัวจำแนกดูแค่ทิศของ feature
 * ไม่ขึ้นกับขนาดโดยรวมของค่า ซึ่งต่างกันได้ระหว่างโมเดล float ในเบราว์เซอร์กับ int8 บนบอร์ด
 */
export function mbv2Features(values) {
  let sum = 0
  for (let i = 0; i < values.length; i++) sum += values[i] * values[i]
  const norm = Math.sqrt(sum)
  const out = new Array(values.length)
  for (let i = 0; i < values.length; i++) out[i] = norm > 0 ? values[i] / norm : 0

  return out
}

export function computeFeatures(type, points) {
  if (type === 'hand21') return hand21Features(points)
  if (type === 'face97') return face97Features(points)
  if (type === 'pose17') return pose17Features(points)
  if (type === 'mbv2_1280') return mbv2Features(points)
  throw new Error(`unknown feature type "${type}"`)
}
