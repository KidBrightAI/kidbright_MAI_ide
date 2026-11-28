// ชื่อขาของสองบอร์ด ที่เดียวที่แปลงชื่อขาในโค้ดเป็นชื่อในโปรโตคอล
// ค่าใน dropdown มาจาก boards/<id>/blocks/blocks_gpio.js
// ชื่อที่ KMV รู้จักดึงจากตาราง string literal ใน src/static/KMV/Build/KMV.data (2026-11-28)

// เลขบอร์ดตาม useProjectActions.js: 1 = KidBright mAI (V831), 2 = KidBright mAI Plus (MaixCAM)
export const BOARD_IDS = Object.freeze({ 1: 'kidbright-mai', 2: 'kidbright-mai-plus' })

export function boardNumberFromId(id) {
  return id === BOARD_IDS[2] ? 2 : 1
}

export function normalizeBoard(board) {
  return Number(board) === 2 ? 2 : 1
}

const BOARDS = {
  1: {
    // gpio.gpio(14, "H", 1) ใช้เลขขา ป้ายบนบอร์ดคือ PHn และ 9–12 คือไฟ LED TX, RX, SCK, SDA
    gpio: { 0: 'PH0', 1: 'PH1', 2: 'PH2', 3: 'PH3', 6: 'PH6', 7: 'PH7', 8: 'PH8', 9: 'PH9', 10: 'PH10', 11: 'PH11', 12: 'PH12', 13: 'PH13', 14: 'PH14' },

    // V831Servo(6)
    servo: { 6: 'PH6', 7: 'PH7', 8: 'PH8' },
    caps: {
      PH0: ['read', 'write'],
      PH1: ['read', 'write'],
      PH2: ['read', 'write'],
      PH3: ['read', 'write'],
      PH6: ['read', 'write', 'servo'],
      PH7: ['read', 'write', 'servo'],
      PH8: ['read', 'write', 'servo'],
      PH9: ['write'],
      PH10: ['write'],
      PH11: ['write'],
      PH12: ['write'],
      PH13: ['read', 'write'],
      PH14: ['read', 'write'],
    },

    // ไม่มี PH0 และ PH1 ใน build ของ KMV
    inKmv: ['PH2', 'PH3', 'PH6', 'PH7', 'PH8', 'PH9', 'PH10', 'PH11', 'PH12', 'PH13', 'PH14'],

    // ขาเข้ามี pull-up บล็อกอ่านขาจึงสร้าง (1 - get_value()) ขาที่ไม่มีอะไรต่อจึงอ่านได้ 1
    idleLevel: 1,
  },
  2: {
    // gpio.GPIO('A23', gpio.Mode.OUT) ใช้ชื่อขาของชิป ป้ายบนบอร์ดคือ IO2–IO8
    gpio: { A23: 'IO2', A27: 'IO3', A25: 'IO4', A22: 'IO5', A24: 'IO6', P24: 'IO7', A15: 'IO8' },

    // C906Servo(2) คือ IO7, 7 คือ UART_TX, 6 คือ UART_RX
    servo: { 2: 'IO7', 7: 'UART_TX', 6: 'UART_RX' },
    caps: {
      IO2: ['read', 'write'],
      IO3: ['read', 'write'],
      IO4: ['read', 'write'],
      IO5: ['read', 'write'],
      IO6: ['read', 'write'],
      IO7: ['read', 'write', 'servo'],
      IO8: ['read', 'write'],
      UART_TX: ['servo'],
      UART_RX: ['servo'],
    },
    inKmv: ['IO2', 'IO3', 'IO4', 'IO5', 'IO6', 'IO7', 'IO8'],
    idleLevel: 0,
  },
}

const boardSpec = board => BOARDS[normalizeBoard(board)]

// ชื่อในโค้ด (14, "14", "PH14", "A23", "IO2") เป็นชื่อในโปรโตคอล คืน null ถ้าบอร์ดนี้ไม่มีขานั้น
export function canonicalPin(board, name) {
  if (name === undefined || name === null) return null
  const spec = boardSpec(board)
  const key = String(name).trim().toUpperCase()
  if (spec.caps[key]) return key
  if (spec.gpio[key] !== undefined) return spec.gpio[key]

  return null
}

// ค่าที่ส่งให้ V831Servo หรือ C906Servo เป็นชื่อในโปรโตคอล
export function servoPin(board, value) {
  if (value === undefined || value === null) return null
  const spec = boardSpec(board)
  const key = String(value).trim().toUpperCase()
  if (spec.servo[key] !== undefined) return spec.servo[key]
  if (spec.caps[key] && spec.caps[key].includes('servo')) return key

  return null
}

export function pinCaps(board, canon) {
  return boardSpec(board).caps[canon] || []
}

export function isPinInKmv(board, canon) {
  return boardSpec(board).inKmv.includes(canon)
}

export function idleLevel(board) {
  return boardSpec(board).idleLevel
}

export function boardPins(board) {
  return Object.keys(boardSpec(board).caps)
}
