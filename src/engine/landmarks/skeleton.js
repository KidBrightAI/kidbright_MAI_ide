// เส้นเชื่อมจุดสำหรับวาดทับภาพ (หน้าไม่มีเส้น วาดแค่จุด)
// มือ: 21 จุดแบบ MediaPipe, ร่างกาย: 17 จุดแบบ COCO
const pairs = text => Object.freeze(text.split(' ').map(pair => pair.split('-').map(Number)))

export const SKELETON = Object.freeze({
  hand: pairs('0-1 1-2 2-3 3-4 0-5 5-6 6-7 7-8 5-9 9-10 10-11 11-12 9-13 13-14 14-15 15-16 13-17 0-17 17-18 18-19 19-20'),
  body: pairs('5-6 5-7 7-9 6-8 8-10 5-11 6-12 11-12 11-13 13-15 12-14 14-16 0-1 0-2 1-3 2-4'),
  face: Object.freeze([]),
})

// ชนิดที่มีจุดให้วาด (มือ หน้า ร่างกาย) ชนิดอื่นเช่นทั้งภาพ (image) ไม่มี
export const hasPoints = kind => Object.hasOwn(SKELETON, kind ?? '')

const seen = p => p && p[0] >= 0 && p[1] >= 0

// เส้นที่วาดได้ (ปลายทั้งสองข้างมองเห็น) เป็นคู่ [[x1, y1], [x2, y2]]
export function skeletonLines(kind, points) {
  if (!points) return []

  return (SKELETON[kind] || []).filter(([a, b]) => seen(points[a]) && seen(points[b])).map(([a, b]) => [points[a], points[b]])
}

export const visiblePoints = points => (points || []).filter(seen)

// ขนาดจุดตามขนาดภาพ หน้ามี 478 จุดจึงเล็กกว่า
export const pointRadius = (kind, w, h) => Math.max(w, h) / (kind === 'face' ? 350 : 120)
