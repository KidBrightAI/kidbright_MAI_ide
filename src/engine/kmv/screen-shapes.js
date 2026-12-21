// สิ่งที่โปรแกรมวาดลงภาพในซิม: สี่เหลี่ยม เส้น ลูกศร วงกลม วงรี กากบาท และข้อความบนภาพจากกล้อง
// mock ภาพของซิม (_MockImage ใน src/store/simulator.js) จำไว้ตอนโปรแกรมวาด แล้ว disp.show() ส่งมาเป็น JSON
// จอบอร์ดในซิมแสดงภาพกล้องสดจาก IDE ไม่ใช่ภาพที่โปรแกรมส่งไปแสดง จึงวาดสิ่งเหล่านี้ทับภาพกล้องแทน (drawOnScreen ใน ai/sim-ai.js)
// ข้อความบนภาพอื่น (เช่นบล็อกแสดงข้อความบนจอ) ยังขึ้นจอด้วยพิน DRAW_TEXT ของ KMV เหมือนเดิม
// ไฟล์นี้ไม่มี DOM จึงทดสอบด้วย node ได้

// พิกัดที่แต่ละชนิดต้องมี ชื่อตามที่ _MockImage ส่งมา
export const FIELDS = Object.freeze({
  rect: ['x', 'y', 'w', 'h'], // draw_rect ของ MaixCAM: มุมซ้ายบน กว้าง สูง
  box: ['x1', 'y1', 'x2', 'y2'], // draw_rectangle ของ V831: มุมสองมุม
  line: ['x1', 'y1', 'x2', 'y2'],
  arrow: ['x1', 'y1', 'x2', 'y2'],
  circle: ['x', 'y', 'radius'],
  ellipse: ['x', 'y', 'a', 'b', 'angle', 'start', 'end'],
  cross: ['x', 'y', 'size'],
  text: ['x', 'y'], // draw_string บนภาพจากกล้อง: มุมซ้ายบนของข้อความ
})

// ความหนาติดลบคือระบายทึบ ใช้ได้กับรูปที่มีพื้นที่
const FILLABLE = new Set(['rect', 'box', 'circle', 'ellipse'])

const rad = deg => (deg * Math.PI) / 180

export function isShape(shape) {
  const fields = shape && Object.hasOwn(FIELDS, shape.kind) ? FIELDS[shape.kind] : null

  if (!fields || !fields.every(name => Number.isFinite(shape[name]))) return false

  return shape.kind !== 'text' || typeof shape.text === 'string'
}

// JSON จาก disp.show() เป็นรายการรูป ข้ามรายการที่อ่านไม่ได้
export function parseShapes(text) {
  let list
  try {
    list = JSON.parse(text || '[]')
  } catch (e) {
    return []
  }

  return Array.isArray(list) ? list.filter(isShape) : []
}

// ปลายลูกศรแบบ cv::arrowedLine ที่ draw_arrow ของ MaixCAM ใช้: สองขายาว 10% ของเส้น เอียง 45 องศา
function arrowHead(ctx, { x1, y1, x2, y2 }) {
  const size = Math.hypot(x1 - x2, y1 - y2) * 0.1
  const angle = Math.atan2(y1 - y2, x1 - x2)
  for (const turn of [Math.PI / 4, -Math.PI / 4]) {
    ctx.moveTo(x2 + size * Math.cos(angle + turn), y2 + size * Math.sin(angle + turn))
    ctx.lineTo(x2, y2)
  }
}

// เส้นทางของแต่ละชนิดในพิกัดของภาพ
const PATH = {
  rect: (ctx, s) => ctx.rect(s.x, s.y, s.w, s.h),
  box: (ctx, s) => ctx.rect(Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1)),
  line: (ctx, s) => {
    ctx.moveTo(s.x1, s.y1)
    ctx.lineTo(s.x2, s.y2)
  },
  arrow: (ctx, s) => {
    PATH.line(ctx, s)
    arrowHead(ctx, s)
  },
  circle: (ctx, s) => ctx.ellipse(s.x, s.y, Math.abs(s.radius), Math.abs(s.radius), 0, 0, Math.PI * 2),

  // มุมเป็นองศาตามเข็มนาฬิกาบนภาพ เหมือน cv::ellipse ซึ่งสลับมุมเริ่มกับมุมจบให้เมื่อเริ่มมากกว่า
  ellipse: (ctx, s) => {
    const from = Math.min(s.start, s.end)
    const to = Math.max(s.start, s.end)
    ctx.ellipse(s.x, s.y, Math.abs(s.a), Math.abs(s.b), rad(s.angle), rad(from), rad(to))
  },
  cross: (ctx, s) => {
    ctx.moveTo(s.x - s.size, s.y)
    ctx.lineTo(s.x + s.size, s.y)
    ctx.moveTo(s.x, s.y - s.size)
    ctx.lineTo(s.x, s.y + s.size)
  },
}

const cssColor = c => (Array.isArray(c) && c.length >= 3 ? `rgb(${c[0]}, ${c[1]}, ${c[2]})` : 'rgb(255, 255, 255)')

// draw_string ของ MaixPy: มุมซ้ายบนอยู่ที่ (x, y) ตัวอักษรสูงราว 16 พิกเซลของภาพต่อ scale 1
function drawText(ctx, s, kx, ky) {
  const scale = Number.isFinite(s.scale) && s.scale > 0 ? s.scale : 1
  ctx.save()
  ctx.font = `${s.thickness > 1 ? 'bold ' : ''}${Math.max(6, Math.round(16 * scale * ky))}px sans-serif`
  ctx.textBaseline = 'top'
  ctx.fillStyle = cssColor(s.color)
  ctx.fillText(s.text, s.x * kx, s.y * ky)
  ctx.restore()
}

// วาดรูปที่โปรแกรมวาดลงภาพ (พิกัดในภาพ) ลง canvas 2D ที่ย่อภาพด้วย kx, ky
// เส้นทางสร้างในพิกัดของภาพภายใต้ scale ส่วนความหนาของเส้นคิดหลังคืนค่า จึงหนาตามสัดส่วนเดียวกับภาพ
export function drawShapes(ctx, shapes, { kx = 1, ky = kx } = {}) {
  const k = (kx + ky) / 2
  for (const shape of shapes || []) {
    if (!isShape(shape)) continue
    if (shape.kind === 'text') {
      drawText(ctx, shape, kx, ky)
      continue
    }
    const thickness = Number.isFinite(shape.thickness) ? shape.thickness : 1
    ctx.beginPath()
    ctx.save()
    ctx.scale(kx, ky)
    PATH[shape.kind](ctx, shape)
    ctx.restore()
    if (thickness < 0 && FILLABLE.has(shape.kind)) {
      ctx.fillStyle = cssColor(shape.color)
      ctx.fill()
    } else {
      ctx.strokeStyle = cssColor(shape.color)
      ctx.lineWidth = Math.max(1, Math.abs(thickness) * k)
      ctx.lineCap = 'butt'
      ctx.lineJoin = 'miter'
      ctx.stroke()
    }
  }
}
