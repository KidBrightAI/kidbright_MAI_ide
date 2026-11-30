/*
 * ฝั่งหน้าเว็บของ KMV: ตัวกลางระหว่าง IDE (window.parent) กับ Unity ใน iframe นี้
 *
 *   IDE   --postMessage {__kmv:'kmv:ide', msg}-->   หน้านี้   --SendMessage-->   Unity
 *   Unity --KMV_OnUnityMessage(json) หรือฟังก์ชันเดิม-->   หน้านี้   --postMessage {__kmv:'kmv:page', msg}-->   IDE
 *
 * IDE ส่งข้อความ v1 เสมอ ถ้า Unity ไม่ส่ง ready ภายในเวลาที่กำหนดหลังโหลดเสร็จ หน้านี้ถือว่าเป็น build เดิม (v0)
 * แล้วแปลงข้อความ v1 เป็นคำสั่งเดิม และแปลงฟังก์ชันเดิมที่ Unity เรียกเป็นข้อความ v1
 * สเปก: https://claude.ai/artifact/6ZrNgoKawLeRVJXsWSUvsx
 *
 * build เดิม (2026-11-22) รับคำสั่งได้ที่ GameObject [ComunicationIDE] ที่เดียว ทดสอบแล้ว GameManager, LoadUp, KMV_Main
 * และ KMV_Webcam ไม่มีในฉาก (Unity ตอบ "SendMessage: object ... not found!") หน้าเดิมยิงไปที่ชื่อเหล่านั้นด้วย ตัวแปลงนี้ไม่ส่งแล้ว
 * และ Unity วาดจอกับขาออกเฉพาะตอนฉากอยู่ในโหมดรัน (กดปุ่มรันในฉาก) build เดิมไม่มีคำสั่งให้ IDE สั่งเข้าโหมดนี้
 *
 * ไฟล์นี้เป็นสคริปต์ธรรมดา ไม่ผ่าน Vite (คัดลอกไป dist ด้วย npm run copy) จึงห้าม import
 * ฟังก์ชันทุกตัวรับ ctx ของหน้า (สร้างใน makeContext) แทนการซ้อนใน createKmvPage
 * เปิด log ด้วย localStorage.setItem('kmv_debug', '1')
 */
(function (root) {
  'use strict'

  var ENV_IDE = 'kmv:ide'
  var ENV_PAGE = 'kmv:page'
  var COMM = '[ComunicationIDE]'
  var READY_TIMEOUT_MS = 5000
  var MAX_QUEUE = 500

  // palette 70 สีที่ KMV 1.00.1 ใช้กับ SetDisplayColor และ DRAW_TEXT (ย้ายมาจาก simulator.js) แถวละ 7 สี
  var PALETTE = [
    'ffffff cccccc c0c0c0 999999 666666 333333 000000',
    'ffcccc ff6666 ff0000 cc0000 990000 660000 330000',
    'ffcc99 ff9966 ff9900 ff6600 cc6600 993300 663300',
    'ffff99 ffff66 ffcc66 ffcc33 cc9933 996633 663333',
    'ffffcc ffff33 ffff00 ffcc00 999900 666600 333300',
    '99ff99 66ff99 33ff33 33cc00 009900 006600 003300',
    '99ffff 33ffff 66cccc 00cccc 339999 336666 003333',
    'ccffff 66ffff 33ccff 3366ff 3333ff 000099 000066',
    'ccccff 9999ff 6666cc 6633ff 6600cc 333399 330099',
    'ffccff ff99ff cc66cc cc33cc 993399 663366 330033',
  ].join(' ').split(' ').map(function (hex) {
    return '#' + hex
  })

  // ค่าเริ่มต้นของข้อความเมื่อไม่ได้ระบุสี ตรงกับ simulator.js เดิม
  var DEFAULT_TEXT_COLOR_INDEX = 10

  // ความสามารถของ build เดิมที่ตัวแปลงทำแทนได้
  var V0_CAPS = ['pin.write', 'servo', 'display.color', 'display.camera', 'display.text', 'camera.resolution', 'camera.close', 'switch', 'pin.input', 'ui.run', 'ui.stop']

  function hexToRgb(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''))
    if (!m) return null

    return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
  }

  // สีที่ใกล้ที่สุดใน palette คืนเลข 1–70 เหมือน _kmv_rgb_to_color_index เดิม
  function nearestPaletteIndex(hex) {
    var rgb = hexToRgb(hex)
    if (!rgb) return DEFAULT_TEXT_COLOR_INDEX
    var best = 1
    var bestDist = Infinity
    for (var i = 0; i < PALETTE.length; i++) {
      var p = hexToRgb(PALETTE[i])
      var d = (rgb[0] - p[0]) * (rgb[0] - p[0]) + (rgb[1] - p[1]) * (rgb[1] - p[1]) + (rgb[2] - p[2]) * (rgb[2] - p[2])
      if (d < bestDist) {
        bestDist = d
        best = i + 1
      }
    }

    return best
  }

  // ข้อความ v0 ได้ทีละข้อความ ใช้ข้อความสุดท้ายที่วาดเหมือนซิมเดิม
  function v0TextValue(ops) {
    var last = null
    for (var i = 0; ops && i < ops.length; i++) if (ops[i] && ops[i].op === 'text') last = ops[i]
    if (!last) return '0'
    var color = last.color ? nearestPaletteIndex(last.color) : DEFAULT_TEXT_COLOR_INDEX

    return '1,' + String(last.text) + ',' + Math.round(last.x) + ',' + Math.round(last.y) + ',' + color + ',' + (last.scale || 1)
  }

  function truthy(v) {
    return v === 1 || v === '1' || v === true || String(v).toLowerCase() === 'true'
  }

  // เรียกผ่าน wrapper เพราะ setTimeout ของเบราว์เซอร์โยน Illegal invocation ถ้า this ไม่ใช่ window
  function defaultSetTimer(fn, ms) {
    return setTimeout(fn, ms)
  }

  function defaultClearTimer(id) {
    clearTimeout(id)
  }

  // ------------------------------------------------------------ page context

  function makeContext(opts) {
    var o = opts || {}

    return {
      o: o,
      post: o.post,
      getUnity: o.getUnity,
      setTimer: o.setTimeout || defaultSetTimer,
      clearTimer: o.clearTimeout || defaultClearTimer,
      log: o.log || console,
      debug: Boolean(o.debug),
      readyTimeoutMs: o.readyTimeoutMs || READY_TIMEOUT_MS,
      readyTimer: null,
      buzzerTimer: null,
      page: {
        mode: 'loading',
        board: o.board === 2 ? 2 : 1,
        disp: { w: 240, h: 240 },
        readyInfo: null,
        queue: [],
        v0: { camera: null, color: null, text: null, res: null, closed: null, board: null, buzzer: false },
        sent: 0,
      },
    }
  }

  function version(ctx) {
    var v = ctx.o.version

    return String((typeof v === 'function' ? v() : v) || '')
  }

  function emit(ctx, msg) {
    msg.v = 1
    if (ctx.debug && msg.t !== 'camera.frame') ctx.log.log('[KMV page] -> IDE', msg)
    ctx.post(msg)
  }

  function unitySend(ctx, obj, method, arg) {
    var u = ctx.getUnity()
    if (!u || typeof u.SendMessage !== 'function') return false
    ctx.page.sent++
    if (ctx.debug) ctx.log.log('[KMV page] SendMessage', obj, method, arg)
    try {
      if (arg === undefined) u.SendMessage(obj, method)
      else u.SendMessage(obj, method, arg)
    } catch (e) {
      if (ctx.debug) ctx.log.warn('[KMV page] SendMessage failed', obj, method, e)
    }

    return true
  }

  // ค่าขา และค่าพิเศษแบบ "ชื่อ:ค่า" ที่หน้าเดิมส่งคู่กับเมธอดเฉพาะของแต่ละค่า (SetDisplayColor, DrawText, ...)
  function setPinState(ctx, name, value) {
    return unitySend(ctx, COMM, 'SetPinState', name + ':' + value)
  }

  // ------------------------------------------------------------ lifecycle

  function onUnityLoaded(ctx) {
    var page = ctx.page
    if (page.mode !== 'loading') return
    page.mode = 'waiting'
    emit(ctx, { t: 'page.status', unity: 'loaded' })
    ctx.readyTimer = ctx.setTimer(function () {
      if (page.mode === 'waiting') becomeV0(ctx)
    }, ctx.readyTimeoutMs)
  }

  function finishReady(ctx, info) {
    if (ctx.readyTimer) ctx.clearTimer(ctx.readyTimer)
    ctx.readyTimer = null
    ctx.page.readyInfo = info
    emit(ctx, info)
    var queued = ctx.page.queue
    ctx.page.queue = []

    // ผ่าน page.fromIde เพื่อให้ผู้ที่ห่อฟังก์ชันนี้ (เช่นในเทสต์) เห็นข้อความที่ค้างคิวด้วย
    for (var i = 0; i < queued.length; i++) ctx.page.fromIde(queued[i])
  }

  function becomeV1(ctx, msg) {
    ctx.page.mode = 'v1'
    finishReady(ctx, { t: 'ready', proto: 1, app: msg.app || 'KMV', ver: msg.ver || version(ctx), caps: Array.isArray(msg.caps) ? msg.caps : [] })
  }

  function becomeV0(ctx) {
    ctx.page.mode = 'v0'
    v0Board(ctx, true)
    finishReady(ctx, { t: 'ready', proto: 0, app: 'KMV', ver: version(ctx), caps: V0_CAPS.slice() })
  }

  function reportStatus(ctx) {
    if (ctx.page.readyInfo) emit(ctx, JSON.parse(JSON.stringify(ctx.page.readyInfo)))
    else emit(ctx, { t: 'page.status', unity: ctx.page.mode })
  }

  // ------------------------------------------------------------ IDE -> Unity

  function fromIde(ctx, msg) {
    var page = ctx.page
    if (!msg || typeof msg.t !== 'string') return
    if (msg.t === 'page.hello') return reportStatus(ctx)

    // บอร์ดต้องรู้ทุกโหมด เพราะใช้แปลงค่า SensorInput และตอบ SetBoardVersion ที่ Unity ถาม
    if (msg.t === 'config') {
      page.board = msg.board === 2 ? 2 : 1
      if (msg.disp_w > 0 && msg.disp_h > 0) page.disp = { w: msg.disp_w, h: msg.disp_h }
    }
    if (page.mode === 'v1') {
      unitySend(ctx, COMM, 'OnIdeMessage', JSON.stringify(msg))

      return
    }
    if (page.mode === 'v0') return applyV0(ctx, msg)
    if (page.queue.length < MAX_QUEUE) page.queue.push(msg)
  }

  // ------------------------------------------------------------ v0 adapter

  function applyV0(ctx, msg) {
    switch (msg.t) {
    case 'config': return v0Board(ctx, false)
    case 'run': return v0Reset(ctx, true)
    case 'stop': return v0Reset(ctx, msg.reason !== 'end')
    case 'pin.write': return setPinState(ctx, msg.pin, msg.value ? 1 : 0)
    case 'servo': return setPinState(ctx, msg.pin, Math.round(msg.angle))
    case 'led': return v0Led(ctx, Boolean(msg.on))
    case 'buzzer': return v0Buzzer(ctx, Number(msg.freq) || 0, Number(msg.ms) || 0)
    case 'display.frame': return v0Display(ctx, msg)
    case 'camera.stream': return v0CameraStream(ctx, msg)
    default: return null
    }
  }

  function v0Board(ctx, force) {
    var b = ctx.page.board
    if (!force && ctx.page.v0.board === b) return
    ctx.page.v0.board = b
    unitySend(ctx, COMM, 'SetBoardVersion', String(b))
    setPinState(ctx, 'BOARD', b)
  }

  function setDisplayCamera(ctx, on) {
    if (ctx.page.v0.camera === on) return
    ctx.page.v0.camera = on
    var v = on ? '1' : '0'
    unitySend(ctx, COMM, 'EnableWebcam', v)
    setPinState(ctx, 'DISPLAY_CAMERA', v)
  }

  function setDisplayColor(ctx, idx) {
    if (ctx.page.v0.color === idx) return
    ctx.page.v0.color = idx
    unitySend(ctx, COMM, 'SetDisplayColor', String(idx - 1))
    setPinState(ctx, 'DISPLAY_COLOR', idx)
  }

  // build เดิมวาดข้อความเมื่อเรียก DrawText เท่านั้น ส่ง SetPinState("DRAW_TEXT:...") อย่างเดียวจอไม่ขึ้นข้อความ
  // (ทดสอบกับ build 2026-11-22: "0" ลบข้อความ, ข้อความอยู่ต่อเมื่อเปลี่ยนสีพื้น)
  // พิกัดส่งตามที่โปรแกรมให้มาเหมือนหน้าเดิม แต่ build นี้ใช้ตาราง 120 × 120 ที่จุดกำเนิดอยู่มุมล่างซ้าย
  function setDrawText(ctx, value) {
    if (ctx.page.v0.text === value) return
    ctx.page.v0.text = value
    unitySend(ctx, COMM, 'DrawText', value)
    setPinState(ctx, 'DRAW_TEXT', value)
  }

  function setCameraResolution(ctx, value) {
    if (ctx.page.v0.res === value) return
    ctx.page.v0.res = value
    unitySend(ctx, COMM, 'SetCameraResolution', value)
    setPinState(ctx, 'CAMERA_RESOLUTION', value)
  }

  function setCameraClosed(ctx, closed) {
    if (ctx.page.v0.closed === closed) return
    ctx.page.v0.closed = closed
    var v = closed ? '1' : '0'
    unitySend(ctx, COMM, 'CameraClose', v)
    setPinState(ctx, 'CAMERA_CLOSE', v)
  }

  function v0Display(ctx, msg) {
    var cam = msg.bg === 'camera'
    setDisplayCamera(ctx, cam)
    if (!cam) setDisplayColor(ctx, nearestPaletteIndex(msg.bg))
    setDrawText(ctx, v0TextValue(msg.ops))
  }

  function v0CameraStream(ctx, msg) {
    var page = ctx.page
    if (Number(msg.fps) > 0) {
      // ซิมเดิมส่งความละเอียดเฉพาะจากบล็อกตั้งความละเอียด กล้องขนาดเท่าจอ (ค่าเริ่มต้น) จึงไม่ส่ง
      var isDefault = msg.w === page.disp.w && msg.h === page.disp.h
      if (msg.w && msg.h && !(isDefault && (page.v0.res === null || page.v0.res === '0'))) {
        setCameraResolution(ctx, '1,' + msg.w + ',' + msg.h)
      }
      setCameraClosed(ctx, false)
    } else {
      setCameraClosed(ctx, true)
      setDisplayCamera(ctx, false)
    }
  }

  function v0Led(ctx, on) {
    // mock เดิมของ board_led เขียน LED และ PH14
    var v = on ? '1' : '0'
    setPinState(ctx, 'LED', v)
    setPinState(ctx, 'PH14', v)
  }

  function v0Buzzer(ctx, freq, ms) {
    var page = ctx.page
    if (ctx.buzzerTimer) ctx.clearTimer(ctx.buzzerTimer)
    ctx.buzzerTimer = null
    var on = freq > 0
    if (on !== page.v0.buzzer) {
      page.v0.buzzer = on
      setPinState(ctx, 'BUZZER', on ? 1 : 0)
    }
    if (on && ms > 0) {
      ctx.buzzerTimer = ctx.setTimer(function () {
        ctx.buzzerTimer = null
        page.v0.buzzer = false
        setPinState(ctx, 'BUZZER', 0)
      }, ms)
    }
  }

  // ตอนเริ่มรันและกดหยุด ล้างจอและกล้องแบบที่ CodeToSim กับ stopSimulatorPython เดิมทำ
  // โปรแกรมจบเอง (camera=false) ล้างเฉพาะจอ เหมือน onSimulatorFinish เดิม ขาออกคงค่าทั้งสองแบบ
  function v0Reset(ctx, camera) {
    var v0 = ctx.page.v0
    v0.camera = null
    v0.text = null
    setDisplayCamera(ctx, false)
    setDrawText(ctx, '0')
    if (camera) {
      v0.res = null
      v0.closed = null
      setCameraResolution(ctx, '0')
      setCameraClosed(ctx, false)
    }
    if (v0.buzzer) v0Buzzer(ctx, 0, 0)
  }

  // ------------------------------------------------------------ Unity -> IDE

  function fromUnityJson(ctx, json) {
    var msg
    try {
      msg = typeof json === 'string' ? JSON.parse(json) : json
    } catch (e) {
      ctx.log.warn('[KMV page] bad JSON from Unity', e)

      return
    }
    if (!msg || typeof msg.t !== 'string') return
    if (msg.t === 'ready') {
      if (ctx.page.mode !== 'v1') becomeV1(ctx, msg)

      return
    }
    emit(ctx, msg)
  }

  // SensorInput เดิมรับได้หลายแบบ: (pin, value), ({PH14: 1}), (['PH14', 'PH13'], 1), ('PH14,PH13', 1)
  // คืนรายการ [ชื่อขา, ค่า] ที่มีค่า
  function sensorEntries(pin, value) {
    if (pin === undefined || pin === null) return []
    if (typeof pin === 'object' && !Array.isArray(pin) && value === undefined) {
      return Object.keys(pin).reduce(function (all, k) {
        return all.concat(sensorEntries(k, pin[k]))
      }, [])
    }
    if (Array.isArray(pin)) {
      return pin.reduce(function (all, p) {
        return all.concat(sensorEntries(p, value))
      }, [])
    }
    if (value === undefined) return []

    return String(pin).split(',').map(function (n) {
      return n.trim()
    }).filter(Boolean).map(function (n) {
      return [n, value]
    })
  }

  function v0SensorInput(ctx, pin, value) {
    sensorEntries(pin, value).forEach(function (entry) {
      // ค่าเดิมเป็น 1 เมื่อโมดูลทำงาน ส่วน v1 ส่งระดับไฟที่ขา บอร์ด 1 มี pull-up จึงกลับค่า
      var active = truthy(entry[1]) ? 1 : 0
      emit(ctx, { t: 'pin.input', pin: entry[0], value: ctx.page.board === 1 ? 1 - active : active })
    })
  }

  function v0Image(ctx, value) {
    if (typeof value !== 'string' || value.length === 0) return
    var data = value
    var comma = data.indexOf('base64,')
    if (data.indexOf('data:') === 0 && comma !== -1) data = data.slice(comma + 7)
    emit(ctx, { t: 'camera.frame', data: data })
  }

  function createKmvPage(opts) {
    var ctx = makeContext(opts)
    var page = ctx.page
    page.onUnityLoaded = function () {
      onUnityLoaded(ctx)
    }
    page.fromIde = function (msg) {
      fromIde(ctx, msg)
    }
    page.fromUnityJson = function (json) {
      fromUnityJson(ctx, json)
    }
    page.v0Switch = function (id, value) {
      emit(ctx, { t: 'switch', id: id, pressed: truthy(value) })
    }
    page.v0SensorInput = function (pin, value) {
      v0SensorInput(ctx, pin, value)
    }
    page.v0Image = function (value) {
      v0Image(ctx, value)
    }
    page.v0BoardRequest = function () {
      unitySend(ctx, COMM, 'SetBoardVersion', String(page.board))
    }
    page.uiRun = function () {
      emit(ctx, { t: 'ui.run' })
    }
    page.uiStop = function () {
      emit(ctx, { t: 'ui.stop' })
    }

    return page
  }

  // ------------------------------------------------------------ boot inside the KMV iframe

  function readStorage(key) {
    try {
      return root.localStorage ? root.localStorage.getItem(key) : null
    } catch (e) {
      return null
    }
  }

  function setDom(id, value) {
    var el = root.document.getElementById(id)
    if (el) el.innerHTML = String(value)
  }

  // ฟังก์ชันที่ Unity build เดิมเรียกผ่าน Application.ExternalCall และ KMV_OnUnityMessage ของ v1 (KMVBridge.jslib)
  function installUnityCallbacks(page) {
    root.Switch1Push = function (value) {
      setDom('Switch_1', value)
      page.v0Switch('S1', value)
    }
    root.Switch2Push = function (value) {
      setDom('Switch_2', value)
      page.v0Switch('S2', value)
    }
    root.SensorInput = function (pin, value) {
      page.v0SensorInput(pin, value)
    }
    root.ImageBase64 = function (value) {
      page.v0Image(value)
    }
    root.SetBoardVersion = function () {
      page.v0BoardRequest()
    }
    root.onSimRunButtonPressed = page.uiRun
    root.onSimStopButtonPressed = page.uiStop
    root.runCodeFromSim = page.uiRun
    root.stopCodeFromSim = page.uiStop
    root.KMV_OnUnityMessage = function (json) {
      page.fromUnityJson(json)
    }
  }

  function listenToIde(page, parentWin, targetOrigin) {
    root.addEventListener('message', function (ev) {
      if (!parentWin || ev.source !== parentWin) return
      if (targetOrigin !== '*' && ev.origin !== targetOrigin) return
      var data = ev.data
      if (!data || data.__kmv !== ENV_IDE || !data.msg) return
      page.fromIde(data.msg)
    })
  }

  // index.html เรียก KMVPage.onUnityLoaded() หลัง createUnityInstance และตรวจซ้ำไว้เผื่อ
  function pollUnity(page) {
    var poll = root.setInterval(function () {
      if (root.gameInstance) {
        root.clearInterval(poll)
        page.onUnityLoaded()
      }
    }, 250)
  }

  function boot() {
    if (!root.document || root.KMV_PAGE_NO_AUTOSTART) return
    var parentWin = root.parent && root.parent !== root ? root.parent : null
    var origin = root.location && root.location.origin
    var targetOrigin = origin && origin !== 'null' ? origin : '*'

    var page = createKmvPage({
      post: function (msg) {
        if (parentWin) parentWin.postMessage({ __kmv: ENV_PAGE, msg: msg }, targetOrigin)
      },
      getUnity: function () {
        return root.gameInstance || null
      },
      board: Number(readStorage('kmv_board_type')) === 2 ? 2 : 1,
      version: function () {
        return root.KMV_PRODUCT_VERSION || ''
      },
      debug: readStorage('kmv_debug') === '1',
    })
    root.KMVPage = page
    installUnityCallbacks(page)
    listenToIde(page, parentWin, targetOrigin)
    pollUnity(page)
    page.fromIde({ t: 'page.hello' })
  }

  root.createKmvPage = createKmvPage
  root.KMV_PAGE_UTILS = { nearestPaletteIndex: nearestPaletteIndex, v0TextValue: v0TextValue, PALETTE: PALETTE }
  boot()
})(typeof window !== 'undefined' ? window : globalThis)
