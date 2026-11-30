/* eslint-disable import/extensions -- Node ESM needs the extension */
// IDE bridge <-> KMV page <-> fake Unity, wired without a browser.
// Run: node --test src/engine/kmv/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { KmvBridge } from '../bridge.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const PAGE_SRC = fs.readFileSync(path.join(ROOT, 'src/static/KMV/kmv-page.js'), 'utf8')

function loadPageFactory() {
  const sandbox = { KMV_PAGE_NO_AUTOSTART: true, console }
  vm.createContext(sandbox)
  vm.runInContext(PAGE_SRC, sandbox, { filename: 'kmv-page.js' })

  return sandbox
}

function fakeClock() {
  let now = 0
  let timers = []
  let id = 0

  return {
    now: () => now,
    setTimeout(fn, ms) {
      timers.push({ id: ++id, fn, at: now + (ms || 0) })

      return id
    },
    clearTimeout(tid) {
      timers = timers.filter(t => t.id !== tid)
    },
    advance(ms) {
      const end = now + ms
      for (;;) {
        timers.sort((a, b) => a.at - b.at)
        const next = timers[0]
        if (!next || next.at > end) break
        timers.shift()
        now = next.at
        next.fn()
      }
      now = end
    },
  }
}

// Bridge + page + fake Unity. `frame()` runs one bridge flush.
function setup({ board = 2, unityVersion = 'v0' } = {}) {
  const sandbox = loadPageFactory()
  const clock = fakeClock()
  const unityCalls = []
  const unity = {
    SendMessage(obj, method, arg) {
      unityCalls.push(arg === undefined ? [obj, method] : [obj, method, arg])
    },
  }
  let unityLoaded = false
  const frames = []
  const bridge = new KmvBridge({
    host: { addEventListener() {}, removeEventListener() {} },
    schedule: fn => frames.push(fn),
    now: clock.now,
    logger: { warn() {}, debug() {}, error() {}, log() {} },
  })
  const page = sandbox.createKmvPage({
    post: msg => bridge.handle(JSON.parse(JSON.stringify(msg))),
    getUnity: () => (unityLoaded ? unity : null),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    version: '1.00.1',
    board: 1,
    log: { log() {}, warn() {} },
  })
  const peerWin = { postMessage: data => page.fromIde(JSON.parse(JSON.stringify(data.msg))) }
  bridge.attach(peerWin, { origin: '*' })
  bridge.configure({ board })

  const frame = () => {
    const pending = frames.splice(0)
    for (const fn of pending) fn()
  }
  const loadUnity = () => {
    unityLoaded = true
    page.onUnityLoaded()
    if (unityVersion === 'v1') page.fromUnityJson(JSON.stringify({ v: 1, t: 'ready', proto: 1, app: 'KMV', ver: '2.0.0', caps: ['servo', 'display.ops'] }))
    else clock.advance(5000)
    frame()
  }

  return { bridge, page, unityCalls, clock, frame, loadUnity, sandbox }
}

// [ComunicationIDE] is the only GameObject in the KMV scene that receives SendMessage
const calls = (list, method) => list.filter(c => c[0] === '[ComunicationIDE]' && c[1] === method)

test('nothing reaches Unity before it loads; v0 is chosen 5 s after load without ready', () => {
  const s = setup()
  s.bridge.send({ t: 'pin.write', pin: 'IO2', value: 1 })
  s.frame()
  assert.equal(s.unityCalls.length, 0)
  assert.equal(s.bridge.mode, 'connecting')

  s.loadUnity()
  assert.equal(s.bridge.mode, 'v0')
  assert.equal(s.bridge.info.proto, 0)
  assert.deepEqual(calls(s.unityCalls, 'SetBoardVersion').at(-1), ['[ComunicationIDE]', 'SetBoardVersion', '2'])
  assert.deepEqual(calls(s.unityCalls, 'SetPinState').filter(c => c[2].startsWith('IO2')), [['[ComunicationIDE]', 'SetPinState', 'IO2:1']])
})

test('v0: one pin write is one SendMessage, repeated writes in a frame keep the last value', () => {
  const s = setup()
  s.loadUnity()
  s.unityCalls.length = 0

  s.bridge.send({ t: 'pin.write', pin: 'IO3', value: 1 })
  s.frame()
  assert.deepEqual(s.unityCalls, [['[ComunicationIDE]', 'SetPinState', 'IO3:1']])

  s.unityCalls.length = 0
  for (let i = 0; i < 5; i++) s.bridge.send({ t: 'pin.write', pin: 'IO3', value: i % 2 })
  s.bridge.send({ t: 'servo', pin: 'IO7', angle: 90.4 })
  s.frame()
  assert.deepEqual(s.unityCalls, [
    ['[ComunicationIDE]', 'SetPinState', 'IO3:0'],
    ['[ComunicationIDE]', 'SetPinState', 'IO7:90'],
  ])
})

test('v0: display frames become colour, camera and text calls only when they change', () => {
  const s = setup({ board: 1 })
  s.loadUnity()
  s.unityCalls.length = 0

  const textFrame = { t: 'display.frame', bg: '#ff0000', ops: [
    { op: 'rect', x: 1, y: 1, w: 5, h: 5, color: '#00ff00', thickness: 1 },
    { op: 'text', x: 10, y: 20, text: 'first', color: '#ffffff', scale: 1 },
    { op: 'text', x: 30, y: 40, text: 'hello, world', color: '#0000ff', scale: 2 },
  ] }
  s.bridge.send(textFrame)
  s.frame()
  assert.deepEqual(calls(s.unityCalls, 'SetDisplayColor'), [['[ComunicationIDE]', 'SetDisplayColor', '9']])
  const text = s.unityCalls.find(c => c[1] === 'SetPinState' && c[2].startsWith('DRAW_TEXT:'))
  assert.equal(text[2], `DRAW_TEXT:1,hello, world,30,40,${s.sandbox.KMV_PAGE_UTILS.nearestPaletteIndex('#0000ff')},2`)

  // the scene draws text only on DrawText: SetPinState("DRAW_TEXT:...") alone leaves the screen without it
  assert.deepEqual(calls(s.unityCalls, 'DrawText'), [['[ComunicationIDE]', 'DrawText', text[2].slice('DRAW_TEXT:'.length)]])

  // the same frame again is free
  s.unityCalls.length = 0
  s.clock.advance(100)
  s.bridge.send(textFrame)
  s.frame()
  assert.deepEqual(s.unityCalls, [])

  // camera frames: EnableWebcam once, text cleared
  for (let i = 0; i < 10; i++) {
    s.clock.advance(100)
    s.bridge.send({ t: 'display.frame', bg: 'camera', frame: i, ops: [] })
    s.frame()
  }
  assert.deepEqual(calls(s.unityCalls, 'EnableWebcam'), [['[ComunicationIDE]', 'EnableWebcam', '1']])
  assert.deepEqual(s.unityCalls.filter(c => c[0] !== '[ComunicationIDE]'), [], 'only [ComunicationIDE] exists in the KMV scene')
  assert.ok(s.unityCalls.some(c => c[2] === 'DRAW_TEXT:0'))
  assert.deepEqual(calls(s.unityCalls, 'DrawText'), [['[ComunicationIDE]', 'DrawText', '0']], 'DrawText("0") takes the text off the screen')
  assert.ok(!s.unityCalls.some(c => c[2] === true || c[2] === false), 'booleans make Unity SendMessage throw')
})

test('display.frame is sent at most 20 times a second', () => {
  const s = setup()
  s.loadUnity()
  const sent = []
  s.page.fromIde = (orig => msg => {
    if (msg.t === 'display.frame') sent.push({ frame: msg.frame, at: s.clock.now() })
    orig(msg)
  })(s.page.fromIde)
  for (let i = 1; i <= 30; i++) {
    s.bridge.send({ t: 'display.frame', bg: 'camera', frame: i, ops: [] })
    s.clock.advance(16)
    s.frame()
  }
  for (let i = 0; i < 5; i++) {
    s.clock.advance(16)
    s.frame()
  }
  for (let i = 1; i < sent.length; i++) assert.ok(sent[i].at - sent[i - 1].at >= 50, `frames ${sent[i - 1].frame} and ${sent[i].frame} too close`)
  assert.ok(sent.length >= 8 && sent.length <= 11, `sent ${sent.length} of 30 frames in ~560 ms`)
  assert.equal(sent.at(-1).frame, 30, 'the latest frame is never lost')
})

test('v0: stop by user resets display and camera, program end resets only the display, pins stay', () => {
  const s = setup()
  s.loadUnity()
  s.bridge.run()
  s.bridge.send({ t: 'pin.write', pin: 'IO2', value: 1 })
  s.bridge.send({ t: 'display.frame', bg: 'camera', frame: 1, ops: [] })
  s.frame()
  s.unityCalls.length = 0

  s.bridge.stop('end')
  s.frame()
  assert.ok(s.unityCalls.some(c => c[1] === 'EnableWebcam' && c[2] === '0'))
  assert.ok(s.unityCalls.some(c => c[2] === 'DRAW_TEXT:0'))
  assert.ok(s.unityCalls.some(c => c[1] === 'DrawText' && c[2] === '0'))
  assert.ok(!s.unityCalls.some(c => c[1] === 'CameraClose' || c[1] === 'SetCameraResolution'))
  assert.ok(!s.unityCalls.some(c => typeof c[2] === 'string' && c[2].startsWith('IO2')))

  s.unityCalls.length = 0
  s.bridge.stop('user')
  s.frame()
  assert.ok(s.unityCalls.some(c => c[1] === 'CameraClose' && c[2] === '0'))
  assert.ok(s.unityCalls.some(c => c[1] === 'SetCameraResolution' && c[2] === '0'))
})

test('v0: camera stream sends resolution only when it is not the default size, fps 0 closes the camera', () => {
  const s = setup()
  s.loadUnity()
  s.bridge.run()
  s.frame()
  s.unityCalls.length = 0

  s.bridge.send({ t: 'camera.stream', source: 'webcam', fps: 15, w: 240, h: 240, quality: 70 })
  s.frame()
  assert.deepEqual(calls(s.unityCalls, 'SetCameraResolution'), [])

  s.bridge.send({ t: 'camera.stream', source: 'webcam', fps: 15, w: 640, h: 480, quality: 70 })
  s.frame()
  assert.deepEqual(calls(s.unityCalls, 'SetCameraResolution').map(c => c[2]), ['1,640,480'])

  s.unityCalls.length = 0
  s.bridge.send({ t: 'camera.stream', source: 'webcam', fps: 0 })
  s.frame()
  assert.ok(s.unityCalls.some(c => c[1] === 'CameraClose' && c[2] === '1'))
})

test('v0: legacy callbacks from Unity become v1 inputs, board 1 levels are inverted', () => {
  const s = setup({ board: 1 })
  s.loadUnity()
  s.page.v0Switch('S1', '1')
  assert.equal(s.bridge.inputs.switches.S1, true)
  s.page.v0Switch('S1', '0')
  assert.equal(s.bridge.inputs.switches.S1, false)

  // pressed module on V831 pulls the pin low; the block computes 1 - level = 1
  s.page.v0SensorInput('PH14', 1)
  assert.equal(s.bridge.inputs.pins.PH14, 0)
  s.page.v0SensorInput({ PH13: 1, PH3: 0 })
  assert.equal(s.bridge.inputs.pins.PH13, 0)
  assert.equal(s.bridge.inputs.pins.PH3, 1)
  s.page.v0SensorInput('14', 0)
  assert.equal(s.bridge.inputs.pins.PH14, 1)

  s.bridge.configure({ board: 2 })
  s.frame()
  s.page.v0SensorInput('A23,IO4', 1)
  assert.equal(s.bridge.inputs.pins.IO2, 1)
  assert.equal(s.bridge.inputs.pins.IO4, 1)
})

test('v0: Unity asking for the board gets the configured one; run and stop buttons reach the IDE', () => {
  const s = setup({ board: 2 })
  s.loadUnity()
  s.unityCalls.length = 0
  s.page.v0BoardRequest()
  assert.deepEqual(s.unityCalls, [['[ComunicationIDE]', 'SetBoardVersion', '2']])

  const seen = []
  s.bridge.on('ui.run', () => seen.push('run'))
  s.bridge.on('ui.stop', () => seen.push('stop'))
  s.page.uiRun()
  s.page.uiStop()
  assert.deepEqual(seen, ['run', 'stop'])
})

test('v0: ImageBase64 frames arrive as camera.frame without a data: header', () => {
  const s = setup()
  s.loadUnity()
  const got = []
  s.bridge.on('camera.frame', m => got.push(m.data))
  s.page.v0Image('data:image/jpeg;base64,AAAA')
  s.page.v0Image('BBBB')
  s.page.v0Image('')
  assert.deepEqual(got, ['AAAA', 'BBBB'])
})

test('v0: buzzer on for its duration then off', () => {
  const s = setup()
  s.loadUnity()
  s.unityCalls.length = 0
  s.bridge.send({ t: 'buzzer', freq: 4000, ms: 500 })
  s.frame()
  assert.deepEqual(s.unityCalls, [['[ComunicationIDE]', 'SetPinState', 'BUZZER:1']])
  s.clock.advance(499)
  assert.equal(s.unityCalls.length, 1)
  s.clock.advance(1)
  assert.deepEqual(s.unityCalls.at(-1), ['[ComunicationIDE]', 'SetPinState', 'BUZZER:0'])
})

test('v1: a Unity ready switches to JSON over OnIdeMessage and asks for state', () => {
  const s = setup({ unityVersion: 'v1' })
  s.loadUnity()
  assert.equal(s.bridge.mode, 'v1')
  assert.deepEqual(s.bridge.info.caps, ['servo', 'display.ops'])
  const sent = s.unityCalls.map(c => {
    assert.deepEqual(c.slice(0, 2), ['[ComunicationIDE]', 'OnIdeMessage'])

    return JSON.parse(c[2])
  })
  assert.deepEqual(sent.map(m => m.t), ['config', 'state.get'])
  assert.equal(sent[0].board, 2)
  assert.ok(sent.every(m => m.v === 1 && Number.isInteger(m.seq)))

  s.page.fromUnityJson(JSON.stringify({ v: 1, t: 'state', s1: true, s2: false, pins: [{ pin: 'IO5', value: 1 }], az: 9.7 }))
  assert.equal(s.bridge.inputs.switches.S1, true)
  assert.equal(s.bridge.inputs.pins.IO5, 1)
  assert.equal(s.bridge.inputs.imu.az, 9.7)

  s.page.fromUnityJson('{"v":1,"t":"imu","ax":1.5,"tap":true}')
  assert.equal(s.bridge.inputs.imu.ax, 1.5)
  assert.equal(s.bridge.takeTap(), true)
  assert.equal(s.bridge.takeTap(), false)
})

test('a reloaded KMV page gets the current outputs again', () => {
  const s = setup()
  s.loadUnity()
  s.bridge.send({ t: 'pin.write', pin: 'IO2', value: 1 })
  s.bridge.send({ t: 'servo', pin: 'IO7', angle: 45 })
  s.frame()

  // a fresh page boots and says it is loading, then picks v0 again
  const page2 = s.sandbox.createKmvPage({
    post: msg => s.bridge.handle(JSON.parse(JSON.stringify(msg))),
    getUnity: () => ({ SendMessage: (...a) => s.unityCalls.push(a) }),
    setTimeout: s.clock.setTimeout,
    clearTimeout: s.clock.clearTimeout,
    log: { log() {}, warn() {} },
  })
  s.bridge.peer.win = { postMessage: data => page2.fromIde(JSON.parse(JSON.stringify(data.msg))) }
  page2.fromIde({ t: 'page.hello' })
  assert.equal(s.bridge.mode, 'connecting')
  s.unityCalls.length = 0
  page2.onUnityLoaded()
  s.clock.advance(5000)
  s.frame()
  assert.ok(s.unityCalls.some(c => c[2] === 'IO2:1'))
  assert.ok(s.unityCalls.some(c => c[2] === 'IO7:45'))
})

test('stop drops a display frame that has not been sent yet', () => {
  const s = setup()
  s.loadUnity()
  s.unityCalls.length = 0
  s.bridge.send({ t: 'display.frame', bg: 'camera', frame: 3, ops: [] })
  s.bridge.stop('user')
  s.frame()
  assert.ok(!s.unityCalls.some(c => c[1] === 'EnableWebcam' && c[2] === '1'))
})

// The real boot path inside the iframe: globals Unity calls, the parent window, origin checks and the Unity poll.
test('boot in the iframe: Unity callbacks reach the parent, foreign messages are ignored', () => {
  const ORIGIN = 'http://localhost:5173'
  const posted = []
  const listeners = {}
  const intervals = []
  const clock = fakeClock()
  const dom = { Switch_1: { innerHTML: '' } }
  const unityCalls = []
  const parent = { postMessage: (data, origin) => posted.push({ env: data.__kmv, origin, msg: JSON.parse(JSON.stringify(data.msg)) }) }
  const win = {
    console,
    parent,
    document: { getElementById: id => dom[id] || null },
    location: { origin: ORIGIN },
    localStorage: { getItem: k => (k === 'kmv_board_type' ? '2' : null) },
    addEventListener: (type, fn) => { listeners[type] = fn },
    setInterval: fn => intervals.push(fn),
    clearInterval: () => { intervals.length = 0 },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
  }
  vm.createContext(win)
  vm.runInContext(PAGE_SRC, win, { filename: 'kmv-page.js' })
  const last = () => posted.at(-1).msg

  assert.deepEqual(posted.map(p => [p.env, p.origin, p.msg.t, p.msg.unity]), [['kmv:page', ORIGIN, 'page.status', 'loading']])

  win.Switch1Push('1')
  assert.equal(dom.Switch_1.innerHTML, '1')
  assert.deepEqual(last(), { t: 'switch', id: 'S1', pressed: true, v: 1 })
  win.SensorInput('IO2', 1)
  assert.deepEqual(last(), { t: 'pin.input', pin: 'IO2', value: 1, v: 1 }, 'board 2 from localStorage, so no inversion')
  win.onSimRunButtonPressed()
  assert.equal(last().t, 'ui.run')

  const count = posted.length
  const hello = { __kmv: 'kmv:ide', msg: { t: 'page.hello' } }
  listeners.message({ source: {}, origin: ORIGIN, data: hello })
  listeners.message({ source: parent, origin: 'http://evil.test', data: hello })
  listeners.message({ source: parent, origin: ORIGIN, data: { __kmv: 'other', msg: { t: 'page.hello' } } })
  assert.equal(posted.length, count, 'only the parent window on the same origin is heard')
  listeners.message({ source: parent, origin: ORIGIN, data: hello })
  assert.deepEqual(last(), { t: 'page.status', unity: 'loading', v: 1 })

  intervals[0]()
  assert.equal(posted.length, count + 1, 'no Unity yet')
  win.gameInstance = { SendMessage: (...a) => unityCalls.push(a) }
  intervals[0]()
  assert.equal(intervals.length, 0, 'the poll stops once Unity is there')
  assert.deepEqual(last(), { t: 'page.status', unity: 'loaded', v: 1 })
  clock.advance(5000)
  assert.equal(last().t, 'ready')
  assert.equal(last().proto, 0)
  assert.deepEqual(unityCalls.slice(0, 2), [['[ComunicationIDE]', 'SetBoardVersion', '2'], ['[ComunicationIDE]', 'SetPinState', 'BOARD:2']])
})
