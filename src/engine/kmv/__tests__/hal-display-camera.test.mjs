/* eslint-disable import/extensions -- Node ESM needs the extension */
// hal.js, display.js and camera.js against a bridge whose peer records what would reach the KMV page.
// Run: node --test src/engine/kmv/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KmvBridge } from '../bridge.js'
import { CameraSource, LOCAL_FALLBACK_MS } from '../camera.js'
import { buildDisplayFrame, toHex } from '../display.js'
import { createHal, installHal } from '../hal.js'

const quiet = { warn() {}, debug() {}, error() {}, log() {} }

function setup({ board = 1, proto = 1 } = {}) {
  let now = 0
  const frames = []
  const posted = []
  const bridge = new KmvBridge({
    host: { addEventListener() {}, removeEventListener() {} },
    schedule: fn => frames.push(fn),
    now: () => now,
    logger: quiet,
  })
  bridge.attach({ postMessage: data => posted.push(data.msg) }, { origin: '*' })
  bridge.configure({ board })
  bridge.handle({ t: 'ready', proto })
  const timers = []
  const camera = new CameraSource({
    bridge,
    now: () => now,
    setTimer: (fn, ms) => timers.push({ fn, at: now + ms }) && timers.length,
    clearTimer: id => {
      if (timers[id - 1]) timers[id - 1].fn = null
    },
  })
  const tones = []
  const buzzer = { playTone: (f, d) => tones.push(['play', f, d]), stopTone: () => tones.push(['stop']) }
  const hal = createHal({ bridge, buzzer, camera, log: quiet })
  const flush = () => {
    for (const fn of frames.splice(0)) fn()
    const out = posted.splice(0)

    return out.filter(m => m.t !== 'config' && m.t !== 'state.get')
  }
  flush()
  const advance = ms => {
    now += ms
    for (const t of timers) {
      if (t.fn && t.at <= now) {
        const fn = t.fn
        t.fn = null
        fn()
      }
    }
  }

  return { bridge, hal, camera, flush, tones, advance, setNow: v => { now = v } }
}

const strip = list => list.map(({ v, seq, ...rest }) => rest)

test('write_pin converts code names to protocol names per board', () => {
  const s = setup({ board: 2 })
  s.hal.write_pin('A23', 1)
  s.hal.write_pin('A15', 0)
  s.hal.write_pin('IO5', true)
  assert.deepEqual(strip(s.flush()), [
    { t: 'pin.write', pin: 'IO2', value: 1 },
    { t: 'pin.write', pin: 'IO8', value: 0 },
    { t: 'pin.write', pin: 'IO5', value: 1 },
  ])
  s.hal.write_pin('14', 1)
  assert.deepEqual(s.flush(), [], 'a V831 pin name does nothing on MaixCAM')
})

test('read_pin: idle level per board, then the newest of own write and Unity input', () => {
  const s = setup({ board: 1 })
  assert.equal(s.hal.read_pin('14'), 1, 'V831 inputs float high')
  s.setNow(10)
  s.bridge.handle({ t: 'pin.input', pin: 'PH14', value: 0 })
  assert.equal(s.hal.read_pin(14), 0)
  s.setNow(20)
  s.hal.write_pin(14, 1)
  assert.equal(s.hal.read_pin('14'), 1)
  s.setNow(30)
  s.bridge.handle({ t: 'pin.input', pin: '14', value: 0 })
  assert.equal(s.hal.read_pin('14'), 0)
  s.hal.reset()
  assert.equal(s.hal.read_pin('14'), 0, 'reset forgets own writes but keeps what Unity reported')

  const p = setup({ board: 2 })
  assert.equal(p.hal.read_pin('A27'), 0)
})

test('servo maps the generator value per board and clamps the angle', () => {
  const s = setup({ board: 2 })
  s.hal.servo('2', 200)
  s.hal.servo(7, -5)
  s.hal.servo('A23', 10)
  assert.deepEqual(strip(s.flush()), [
    { t: 'servo', pin: 'IO7', angle: 180 },
    { t: 'servo', pin: 'UART_TX', angle: 0 },
  ])
  const v = setup({ board: 1 })
  v.hal.servo('6', 90)
  assert.deepEqual(strip(v.flush()), [{ t: 'servo', pin: 'PH6', angle: 90 }])
})

test('buttons, imu and tap come from the cache', () => {
  const s = setup()
  assert.equal(s.hal.read_buttons_adc(), 1500)
  s.bridge.handle({ t: 'switch', id: 'S2', pressed: true })
  assert.equal(s.hal.read_buttons_adc(), 500)
  s.bridge.handle({ t: 'switch', id: 'S1', pressed: true })
  assert.equal(s.hal.read_buttons_adc(), 100, 'both pressed reads as S1 like the real ADC ladder')
  assert.deepEqual(JSON.parse(s.hal.read_imu()), { ax: 0, ay: 0, az: 9.8, gx: 0, gy: 0, gz: 0, temp: 25 })
  s.bridge.handle({ t: 'imu', ax: 1, tap: true })
  assert.equal(JSON.parse(s.hal.read_imu()).ax, 1)
  assert.equal(s.hal.read_tap(), true)
  assert.equal(s.hal.read_tap(), false)
})

test('buzzer plays in the IDE and tells Unity', () => {
  const s = setup()
  s.hal.buzzer(4000, 500)
  s.hal.buzzer(0, 0)
  assert.deepEqual(s.tones, [['play', 4000, 500], ['stop']])
  assert.deepEqual(strip(s.flush()), [{ t: 'buzzer', freq: 0, ms: 0 }], 'coalesced to the latest state')
})

test('legacy writePinToKMV: display and camera keys are superseded, BOARD and pins still work', () => {
  const s = setup({ board: 1 })
  for (const [k, v] of [['DISPLAY_CAMERA', '1'], ['DISPLAY_COLOR', '10'], ['DRAW_TEXT', '1,hi,0,0,10,1'], ['CAMERA_RESOLUTION', '1,640,480'], ['CAMERA_CLOSE', '1']]) s.hal.legacy(k, v)
  assert.deepEqual(s.flush(), [])

  s.hal.legacy('PH14', '1')
  s.hal.legacy('LED', 'true')
  s.hal.legacy('7', '90')
  assert.deepEqual(strip(s.flush()), [
    { t: 'pin.write', pin: 'PH14', value: 1 },
    { t: 'led', id: 'user', on: true },
    { t: 'servo', pin: 'PH7', angle: 90 },
  ])

  s.hal.legacy('BOARD', '2')
  assert.equal(s.bridge.board, 2)
})

test('installHal exposes window.kmv and window.writePinToKMV', () => {
  const s = setup({ board: 2 })
  const win = {}
  installHal(win, s.hal)
  assert.equal(win.kmv, s.hal)
  win.writePinToKMV('A23', 1)
  assert.deepEqual(strip(s.flush()), [{ t: 'pin.write', pin: 'IO2', value: 1 }])
})

test('display frames: colour background, camera background with ops, full filled rect becomes the background', () => {
  assert.equal(toHex([255, 0, 16]), '#ff0010')
  assert.equal(toHex('#ABC'), '#aabbcc')
  assert.equal(toHex('red', '#000000'), '#000000')

  const colour = buildDisplayFrame({ w: 240, h: 240, bg: 'color', color: '#FF0000', ops: [] })
  assert.deepEqual({ bg: colour.bg, ops: colour.ops, frame: colour.frame }, { bg: '#ff0000', ops: [], frame: undefined })

  const cam = buildDisplayFrame({ w: 640, h: 480, bg: 'camera', frame: 7, ops: [{ op: 'rect', x: 1.234, y: 2, w: 3, h: 4, color: '#00ff00', thickness: 2 }, { op: 'nope' }] })
  assert.equal(cam.bg, 'camera')
  assert.equal(cam.frame, 7)
  assert.deepEqual([cam.w, cam.h], [640, 480])
  assert.deepEqual(cam.ops, [{ op: 'rect', x: 1.23, y: 2, w: 3, h: 4, color: '#00ff00', thickness: 2 }])

  const fill = buildDisplayFrame({ w: 240, h: 240, bg: 'color', color: '#000000', ops: [
    { op: 'text', x: 0, y: 0, text: 'covered', color: '#ffffff' },
    { op: 'rect', x: 0, y: 0, w: 240, h: 240, color: '#0000ff', thickness: -1 },
    { op: 'text', x: 5, y: 6, text: 'on top', color: '#ffffff', scale: 1 },
  ] })
  assert.equal(fill.bg, '#0000ff')
  assert.deepEqual(fill.ops.map(o => o.text), ['on top'])

  const many = buildDisplayFrame({ bg: 'color', ops: Array.from({ length: 300 }, (_, i) => ({ op: 'circle', x: i, y: 0, r: 1 })) }, { maxOps: 256 })
  assert.equal(many.ops.length, 256)
  assert.equal(many.ops.at(-1).x, 299, 'the newest drawing is kept')
})

test('display_show sends a display.frame', () => {
  const s = setup()
  s.hal.display_show(JSON.stringify({ w: 240, h: 240, bg: 'camera', frame: 3, ops: [{ op: 'text', x: 1, y: 2, text: 'hi', color: '#ffffff', scale: 1 }] }))
  const [m] = s.flush()
  assert.equal(m.t, 'display.frame')
  assert.equal(m.ops[0].text, 'hi')
  s.hal.display_show('{not json')
  assert.deepEqual(s.flush(), [])
})

test('camera: first read opens the default stream once, a new size re-sends, close sends fps 0', () => {
  const s = setup()
  assert.equal(s.hal.camera_read(), 0)
  s.hal.camera_read()
  assert.deepEqual(strip(s.flush()), [{ t: 'camera.stream', source: 'webcam', fps: 15, w: 240, h: 240, quality: 70 }])
  s.hal.camera_open(640, 480)
  s.hal.camera_open(640, 480)
  assert.deepEqual(strip(s.flush()).map(m => [m.w, m.h]), [[640, 480]])
  s.bridge.handle({ t: 'camera.frame', seq: 41, w: 640, h: 480, data: 'AAAA' })
  assert.equal(s.hal.camera_read(), 41)
  s.bridge.handle({ t: 'camera.frame', data: 'BBBB' })
  assert.equal(s.hal.camera_read(), 42)
  s.hal.camera_close()
  assert.deepEqual(strip(s.flush()), [{ t: 'camera.stream', source: 'webcam', fps: 0 }])
  s.hal.reset()
  assert.equal(s.hal.camera_read(), 0, 'a new run does not see the last frame of the previous one')
})

test('camera fallback opens getUserMedia only when frames are needed and Unity sends none', async () => {
  const s = setup()
  const asked = []
  const md = {
    getUserMedia: c => {
      asked.push(c)

      return Promise.reject(new Error('no camera in tests'))
    },
  }
  s.camera._mediaDevices = md
  s.camera.start({ w: 240, h: 240 })
  s.advance(LOCAL_FALLBACK_MS + 10)
  assert.equal(asked.length, 0, 'nobody needs frames yet')

  s.camera.setNeedFrames(true)
  s.advance(LOCAL_FALLBACK_MS - 100)
  s.bridge.handle({ t: 'camera.frame', data: 'AAAA' })
  s.advance(200)
  assert.equal(asked.length, 0, 'Unity frames arrived in time')

  s.camera.setNeedFrames(false)
  s.camera.setNeedFrames(true)
  s.advance(LOCAL_FALLBACK_MS + 10)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(asked.length, 1)
  assert.deepEqual(asked[0].video, { width: { ideal: 240 }, height: { ideal: 240 } })
})
