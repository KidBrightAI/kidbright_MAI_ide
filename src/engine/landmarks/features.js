// feature จาก landmark ที่ตัวจำแนกใช้ ต้องคำนวณลำดับเดียวกับ boards/kidbright-mai-plus/libs/landmark_classifier.py
// เพราะบนบอร์ดคำนวณจากจุดของ nn.HandLandmarks ส่วนใน IDE คำนวณจากจุดของ MediaPipe

export const FEATURE_SPECS = Object.freeze({
  // 21 จุดของมือแบบ MediaPipe: 0 ข้อมือ, 5 โคนนิ้วชี้, 17 โคนนิ้วก้อย
  hand21: Object.freeze({ landmark: 'hand', points: 21, dim: 40 }),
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

export function computeFeatures(type, points) {
  if (type === 'hand21') return hand21Features(points)
  throw new Error(`unknown feature type "${type}"`)
}
