/* eslint-disable import/extensions -- Node ESM needs the extension */
// Run: node --test src/engine/kmv/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { coalesceKey, makeMessage, messageBytes, PROTO_VERSION, validateMessage } from '../protocol.js'
import { boardNumberFromId, canonicalPin, idleLevel, isPinInKmv, pinCaps, servoPin } from '../pins.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')

// Values of a field_dropdown named `field` inside the JSON block definition of `type`.
function dropdownValues(board, type, field) {
  const src = fs.readFileSync(path.join(ROOT, 'boards', board, 'blocks', 'blocks_gpio.js'), 'utf8')
  const start = src.indexOf(`"type": "${type}"`)
  assert.ok(start >= 0, `${type} not found in ${board}`)
  const rest = src.slice(start)
  const nameAt = rest.indexOf(`"name": "${field}"`)
  const optsAt = rest.indexOf('"options"', nameAt)
  const end = rest.indexOf('],\n        },', optsAt)
  const chunk = rest.slice(optsAt, end)

  return [...chunk.matchAll(/\[\s*"[^"]*"\s*,\s*"([^"]*)"\s*,?\s*\]/g)].map(m => m[1])
}

test('board numbers follow useProjectActions.js', () => {
  assert.equal(boardNumberFromId('kidbright-mai'), 1)
  assert.equal(boardNumberFromId('kidbright-mai-plus'), 2)
  assert.equal(boardNumberFromId(undefined), 1)
})

test('every V831 gpio dropdown value maps to a PH pin', () => {
  const values = [...dropdownValues('kidbright-mai', 'maixpy3_gpio_get', 'pin'), ...dropdownValues('kidbright-mai', 'maixpy3_gpio_set', 'pin')]
  assert.ok(values.length >= 13, `read ${values.length} values`)
  for (const v of values) {
    assert.equal(canonicalPin(1, v), `PH${v}`)
    assert.equal(canonicalPin(1, Number(v)), `PH${v}`)
  }
  assert.deepEqual(pinCaps(1, 'PH9'), ['write'])
})

test('every MaixCAM gpio dropdown value maps to an IO pin', () => {
  const expected = { A23: 'IO2', A27: 'IO3', A25: 'IO4', A22: 'IO5', A24: 'IO6', P24: 'IO7', A15: 'IO8' }
  const values = dropdownValues('kidbright-mai-plus', 'maixpy3_gpio_set', 'pin')
  assert.deepEqual(values.sort(), Object.keys(expected).sort())
  for (const v of values) {
    assert.equal(canonicalPin(2, v), expected[v])
    assert.equal(canonicalPin(2, v.toLowerCase()), expected[v])
    assert.equal(canonicalPin(2, expected[v]), expected[v])
  }
})

test('servo values map per board, so MaixCAM servo 2 is IO7 and not PH2', () => {
  for (const v of dropdownValues('kidbright-mai', 'maixpy3_gpio_servo', 'pin')) {
    assert.equal(servoPin(1, v), `PH${v}`)
  }
  const plus = dropdownValues('kidbright-mai-plus', 'maixpy3_gpio_servo', 'pin')
  assert.deepEqual(plus, ['2', '7', '6'])
  assert.deepEqual(plus.map(v => servoPin(2, v)), ['IO7', 'UART_TX', 'UART_RX'])
  assert.equal(servoPin(2, 'IO7'), 'IO7')
  assert.equal(servoPin(2, 'IO2'), null)
})

test('pins of the other board are rejected', () => {
  assert.equal(canonicalPin(1, 'A23'), null)
  assert.equal(canonicalPin(1, 'IO2'), null)
  assert.equal(canonicalPin(2, '14'), null)
  assert.equal(canonicalPin(2, 'PH14'), null)
  assert.equal(canonicalPin(1, 'PH4'), null)
})

test('KMV build has no PH0 and PH1; idle levels differ per board', () => {
  assert.equal(isPinInKmv(1, 'PH0'), false)
  assert.equal(isPinInKmv(1, 'PH14'), true)
  assert.equal(isPinInKmv(2, 'IO8'), true)
  assert.equal(idleLevel(1), 1)
  assert.equal(idleLevel(2), 0)
})

test('messages carry the protocol version and validate', () => {
  const m = makeMessage('pin.write', { pin: 'IO2', value: 1 })
  assert.equal(m.v, PROTO_VERSION)
  assert.equal(validateMessage(m, 'ide'), null)
  assert.match(validateMessage({ t: 'pin.write', pin: 'IO2', value: 2 }, 'ide'), /value/)
  assert.match(validateMessage({ t: 'nope' }, 'ide'), /unknown type/)
  assert.equal(validateMessage({ t: 'config', board: 2, disp_w: 240, disp_h: 240, lang: 'th' }, 'ide'), null)
  assert.match(validateMessage({ t: 'config', board: 3 }, 'ide'), /board/)
  assert.equal(validateMessage({ t: 'camera.stream', source: 'webcam', fps: 0 }, 'ide'), null)
  assert.match(validateMessage({ t: 'camera.stream', source: 'webcam', fps: 15 }, 'ide'), /w and h/)
  assert.equal(validateMessage({ t: 'switch', id: 'S1', pressed: true }, 'unity'), null)
  assert.match(validateMessage({ t: 'switch', id: 'S3', pressed: true }, 'unity'), /S1 or S2/)
})

test('display.frame example from the spec validates', () => {
  const example = { v: 1, t: 'display.frame', seq: 88, bg: 'camera', frame: 412, ops: [
    { op: 'rect', x: 40, y: 52, w: 96, h: 80, color: '#00ff00', thickness: 2 },
    { op: 'text', x: 40, y: 36, text: 'cat 0.91', color: '#00ff00', scale: 1 },
  ] }
  assert.equal(validateMessage(example, 'ide'), null)
  assert.match(validateMessage({ ...example, ops: [{ op: 'rect', x: 1, y: 2 }] }, 'ide'), /ops\[0\]\.w/)
  assert.match(validateMessage({ ...example, bg: 'red' }, 'ide'), /bg/)
  assert.ok(messageBytes(example) < 300)
})

test('coalesce keys: one slot per pin or device, ordered for run/stop', () => {
  assert.equal(coalesceKey({ t: 'pin.write', pin: 'IO2' }), 'pin:IO2')
  assert.equal(coalesceKey({ t: 'servo', pin: 'PH6' }), 'servo:PH6')
  assert.equal(coalesceKey({ t: 'display.frame' }), 'display')
  assert.equal(coalesceKey({ t: 'run' }), null)
  assert.equal(coalesceKey({ t: 'stop' }), null)
})
