// โปรโตคอล KMV v1 ระหว่าง IDE กับหน้า KMV (Unity WebGL ของ NECTEC)
// สเปก: https://claude.ai/artifact/6ZrNgoKawLeRVJXsWSUvsx แท็บ "โปรโตคอล"
// ไฟล์นี้ไม่มี dependency และไม่แตะ DOM เพื่อให้ทดสอบด้วย node ได้ตรง ๆ

export const PROTO_VERSION = 1

// ข้อความจาก IDE ไป Unity
export const IDE_TYPES = Object.freeze([
  'config',
  'run',
  'stop',
  'pin.mode',
  'pin.write',
  'servo',
  'led',
  'buzzer',
  'display.frame',
  'camera.stream',
  'state.get',
])

// ข้อความจาก Unity มา IDE
export const UNITY_TYPES = Object.freeze([
  'ready',
  'state',
  'switch',
  'pin.input',
  'imu',
  'camera.frame',
  'ui.run',
  'ui.stop',
  'module',
  'error',
])

export const DRAW_OPS = Object.freeze(['text', 'rect', 'line', 'circle', 'ellipse', 'cross', 'arrow'])

export const STOP_REASONS = Object.freeze(['user', 'end', 'error'])

export const LIMITS = Object.freeze({
  // SendMessage รับ string ใหญ่ไม่ได้ (UUM-49331 ล่มที่ราว 2 MB) จึงจำกัดข้อความจาก IDE ไว้ที่ 64 KB
  maxIdeMessageBytes: 64 * 1024,

  // รวมคำสั่งซ้ำแล้วส่งไม่เกิน 60 ครั้งต่อวินาที และ display.frame ไม่เกิน 20 ครั้งต่อวินาที
  flushIntervalMs: 1000 / 60,
  displayIntervalMs: 1000 / 20,
  maxOps: 256,

  // หน้า KMV รอ ready จาก Unity นานเท่านี้หลัง Unity โหลดเสร็จ ถ้าไม่ได้ถือว่าเป็น build เดิม (v0)
  readyTimeoutMs: 5000,
})

// ป้ายของ window.postMessage ระหว่าง IDE กับหน้า KMV
export const ENVELOPE = Object.freeze({
  fromIde: 'kmv:ide',
  fromPage: 'kmv:page',
})

export function makeMessage(t, fields = {}) {
  return { v: PROTO_VERSION, t, ...fields }
}

// คีย์สำหรับรวมค่าซ้ำในเฟรมเดียวกัน ข้อความที่คืน null ต้องส่งครบทุกตัวตามลำดับ
export function coalesceKey(msg) {
  switch (msg && msg.t) {
  case 'config': return 'config'
  case 'pin.mode': return `pin.mode:${msg.pin}`
  case 'pin.write': return `pin:${msg.pin}`
  case 'servo': return `servo:${msg.pin}`
  case 'led': return `led:${msg.id}`
  case 'buzzer': return 'buzzer'
  case 'display.frame': return 'display'
  case 'camera.stream': return 'camera'
  default: return null
  }
}

const isNum = v => typeof v === 'number' && Number.isFinite(v)
const isInt = v => Number.isInteger(v)
const isStr = v => typeof v === 'string'
const isBool = v => typeof v === 'boolean'
const isHex = v => isStr(v) && /^#[0-9a-f]{6}$/i.test(v)

const OP_FIELDS = {
  text: ['x', 'y'],
  rect: ['x', 'y', 'w', 'h'],
  line: ['x', 'y', 'x2', 'y2'],
  circle: ['x', 'y', 'r'],
  ellipse: ['x', 'y', 'rx', 'ry'],
  cross: ['x', 'y'],
  arrow: ['x', 'y', 'x2', 'y2'],
}

function checkOp(op, i) {
  if (!op || typeof op !== 'object') return `ops[${i}] is not an object`
  if (!DRAW_OPS.includes(op.op)) return `ops[${i}].op "${op.op}" is not a draw op`
  for (const f of OP_FIELDS[op.op]) {
    if (!isNum(op[f])) return `ops[${i}].${f} must be a number`
  }
  if (op.color !== undefined && !isHex(op.color)) return `ops[${i}].color must be #rrggbb`
  if (op.op === 'text' && !isStr(op.text)) return `ops[${i}].text must be a string`

  return null
}

const IDE_CHECKS = {
  'config': m => ([1, 2].includes(m.board) ? null : 'board must be 1 or 2')
    || (m.lang === undefined || isStr(m.lang) ? null : 'lang must be a string')
    || (m.disp_w === undefined || (isInt(m.disp_w) && m.disp_w > 0) ? null : 'disp_w must be a positive integer')
    || (m.disp_h === undefined || (isInt(m.disp_h) && m.disp_h > 0) ? null : 'disp_h must be a positive integer'),
  'run': () => null,
  'stop': m => (m.reason === undefined || STOP_REASONS.includes(m.reason) ? null : 'reason must be user, end or error'),
  'pin.mode': m => (isStr(m.pin) ? null : 'pin must be a string')
    || (['in', 'out', 'servo'].includes(m.mode) ? null : 'mode must be in, out or servo'),
  'pin.write': m => (isStr(m.pin) ? null : 'pin must be a string')
    || (m.value === 0 || m.value === 1 ? null : 'value must be 0 or 1'),
  'servo': m => (isStr(m.pin) ? null : 'pin must be a string')
    || (isNum(m.angle) && m.angle >= 0 && m.angle <= 180 ? null : 'angle must be 0-180'),
  'led': m => (isStr(m.id) ? null : 'id must be a string')
    || (isBool(m.on) ? null : 'on must be a boolean'),
  'buzzer': m => (isNum(m.freq) && m.freq >= 0 ? null : 'freq must be >= 0')
    || (isNum(m.ms) && m.ms >= 0 ? null : 'ms must be >= 0'),
  'display.frame': m => (m.bg === 'camera' || isHex(m.bg) ? null : 'bg must be camera or #rrggbb')
    || (m.frame === undefined || (isInt(m.frame) && m.frame >= 0) ? null : 'frame must be an integer >= 0')
    || (Array.isArray(m.ops) ? m.ops.map(checkOp).find(Boolean) || null : 'ops must be an array'),
  'camera.stream': m => (['webcam', 'scene'].includes(m.source) ? null : 'source must be webcam or scene')
    || (isNum(m.fps) && m.fps >= 0 ? null : 'fps must be >= 0')
    || (m.fps === 0 || (isInt(m.w) && m.w > 0 && isInt(m.h) && m.h > 0) ? null : 'w and h must be positive integers'),
  'state.get': () => null,
}

const UNITY_CHECKS = {
  'ready': m => (isNum(m.proto) ? null : 'proto must be a number'),
  'state': () => null,
  'switch': m => (['S1', 'S2'].includes(m.id) ? null : 'id must be S1 or S2')
    || (isBool(m.pressed) ? null : 'pressed must be a boolean'),
  'pin.input': m => (isStr(m.pin) ? null : 'pin must be a string')
    || (isNum(m.value) ? null : 'value must be a number'),
  'imu': () => null,
  'camera.frame': m => (isStr(m.data) && m.data.length > 0 ? null : 'data must be a non-empty string'),
  'ui.run': () => null,
  'ui.stop': () => null,
  'module': m => (isStr(m.pin) ? null : 'pin must be a string'),
  'error': () => null,
}

// ตรวจรูปแบบข้อความ direction เป็น 'ide' (ไป Unity) หรือ 'unity' (มา IDE) คืนข้อความผิดหรือ null
export function validateMessage(msg, direction) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return 'message must be an object'
  if (!isStr(msg.t)) return 't must be a string'
  const checks = direction === 'unity' ? UNITY_CHECKS : IDE_CHECKS
  const check = checks[msg.t]
  if (!check) return `unknown type "${msg.t}"`

  return check(msg)
}

export function messageBytes(msg) {
  const json = JSON.stringify(msg)

  // นับเป็น UTF-8 เพราะ SendMessage ส่ง string ผ่าน UTF8ToString
  return typeof TextEncoder === 'function' ? new TextEncoder().encode(json).length : json.length
}
