/* eslint-disable import/extensions -- node --test imports these files directly and Node ESM needs the extension */
// แปลงภาพที่ Python ส่งมาตอน show() เป็นข้อความ display.frame
// Python (py/kmv_hal.py) ส่ง { w, h, bg: 'camera' | 'color', color, frame, ops } เป็น JSON
import { DRAW_OPS, LIMITS, makeMessage } from './protocol.js'

const NUM_FIELDS = ['x', 'y', 'x2', 'y2', 'w', 'h', 'r', 'rx', 'ry', 'rotate', 'a0', 'a1', 'size', 'scale']

export function toHex(color, fallback = '#ffffff') {
  if (typeof color === 'string') {
    const s = color.trim().toLowerCase()
    if (/^#[0-9a-f]{6}$/.test(s)) return s
    if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`

    return fallback
  }
  if (Array.isArray(color) && color.length >= 3) {
    const c = color.slice(0, 3).map(v => Math.max(0, Math.min(255, Math.round(Number(v) || 0))))

    return `#${c.map(v => v.toString(16).padStart(2, '0')).join('')}`
  }

  return fallback
}

function cleanOp(raw) {
  if (!raw || !DRAW_OPS.includes(raw.op)) return null
  const op = { op: raw.op }
  for (const f of NUM_FIELDS) {
    if (raw[f] === undefined || raw[f] === null) continue
    const v = Number(raw[f])
    if (Number.isFinite(v)) op[f] = Math.round(v * 100) / 100
  }
  if (raw.op === 'text') op.text = String(raw.text === undefined || raw.text === null ? '' : raw.text)
  op.color = toHex(raw.color)
  const t = Number(raw.thickness)
  op.thickness = Number.isFinite(t) ? Math.round(t) : 1

  return op
}

// สี่เหลี่ยมทึบที่คลุมทั้งภาพ เช่นบล็อกเติมสีจอของ MaixCAM คือการเปลี่ยนพื้นหลัง
function coversImage(op, w, h) {
  return op.op === 'rect' && op.thickness < 0 && op.x <= 0 && op.y <= 0 && op.x + op.w >= w && op.y + op.h >= h
}

export function buildDisplayFrame(image, { maxOps = LIMITS.maxOps } = {}) {
  const img = image || {}
  const w = Number.isInteger(img.w) && img.w > 0 ? img.w : 240
  const h = Number.isInteger(img.h) && img.h > 0 ? img.h : 240
  let bg = img.bg === 'camera' ? 'camera' : toHex(img.color, '#000000')
  let ops = (Array.isArray(img.ops) ? img.ops : []).map(cleanOp).filter(Boolean)

  for (let i = ops.length - 1; i >= 0; i--) {
    if (coversImage(ops[i], w, h)) {
      bg = ops[i].color
      ops = ops.slice(i + 1)
      break
    }
  }

  // เก็บสิ่งที่วาดทีหลังไว้ เพราะอยู่บนสุดของภาพ
  if (ops.length > maxOps) ops = ops.slice(ops.length - maxOps)

  const fields = { bg, w, h, ops }
  if (bg === 'camera') fields.frame = Number.isInteger(img.frame) && img.frame >= 0 ? img.frame : 0

  return makeMessage('display.frame', fields)
}
