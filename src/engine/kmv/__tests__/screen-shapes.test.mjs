/* eslint-disable import/extensions -- Node ESM needs the extension */
// Shapes a program draws on a picture in the simulator, drawn over the camera on the board screen.
// Run: node --test src/engine/kmv/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { drawShapes, FIELDS, isShape, parseShapes } from '../screen-shapes.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))

// A 2D context that records what is drawn, with points in screen pixels (after scale)
function fakeCtx() {
  const ops = []
  const stack = []
  let sx = 1
  let sy = 1
  const at = (x, y) => [x * sx, y * sy]

  return {
    ops,
    beginPath: () => ops.push(['begin']),
    save: () => stack.push([sx, sy]),
    restore: () => {
      [sx, sy] = stack.pop()
    },
    scale: (a, b) => {
      sx *= a
      sy *= b
    },
    moveTo: (x, y) => ops.push(['moveTo', ...at(x, y)]),
    lineTo: (x, y) => ops.push(['lineTo', ...at(x, y)]),
    rect: (x, y, w, h) => ops.push(['rect', ...at(x, y), w * sx, h * sy]),
    ellipse: (x, y, rx, ry, rotation, start, end) => ops.push(['ellipse', ...at(x, y), rx * sx, ry * sy, rotation, start, end]),
    fill() {
      ops.push(['fill', this.fillStyle])
    },
    stroke() {
      ops.push(['stroke', this.strokeStyle, this.lineWidth])
    },
    fillText(text, x, y) {
      ops.push(['fillText', text, x, y, this.font, this.textBaseline, this.fillStyle])
    },
  }
}

const RED = [255, 0, 0]
const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps

test('parseShapes keeps the shapes it can draw and skips the rest', () => {
  const good = { kind: 'rect', x: 1, y: 2, w: 3, h: 4, color: RED, thickness: 2 }
  const text = JSON.stringify([
    good,
    { kind: 'rect', x: 1, y: 2, w: 3 },
    { kind: 'triangle', x: 1, y: 2 },
    { kind: 'circle', x: 1, y: 'two', radius: 3 },
    null,
  ])
  assert.deepEqual(parseShapes(text), [good])
  assert.deepEqual(parseShapes('not json'), [])
  assert.deepEqual(parseShapes('{"kind":"rect"}'), [], 'one object is not a list')
  assert.deepEqual(parseShapes(''), [])
  assert.equal(isShape({ kind: 'toString', x: 1 }), false, 'only the kinds this file draws')
})

test('a rectangle from a 240 × 240 picture lands on a 480 × 360 screen at the same place', () => {
  const ctx = fakeCtx()
  drawShapes(ctx, [{ kind: 'rect', x: 10, y: 20, w: 30, h: 40, color: RED, thickness: 3 }], { kx: 2, ky: 1.5 })
  assert.deepEqual(ctx.ops, [['begin'], ['rect', 20, 30, 60, 60], ['stroke', 'rgb(255, 0, 0)', 3 * 1.75]])
})

test('V831 rectangles are two corners, in either order', () => {
  const ctx = fakeCtx()
  drawShapes(ctx, [{ kind: 'box', x1: 50, y1: 40, x2: 10, y2: 20, color: RED, thickness: 1 }])
  assert.deepEqual(ctx.ops[1], ['rect', 10, 20, 40, 20])
})

test('a thickness of -1 fills shapes with an area; lines stay lines', () => {
  const ctx = fakeCtx()
  drawShapes(ctx, [
    { kind: 'rect', x: 0, y: 0, w: 5, h: 5, color: [0, 255, 0], thickness: -1 },
    { kind: 'circle', x: 5, y: 5, radius: 2, color: [0, 0, 255], thickness: -1 },
    { kind: 'line', x1: 0, y1: 0, x2: 5, y2: 5, color: RED, thickness: -1 },
  ], { kx: 2 })
  const ends = ctx.ops.filter(op => op[0] === 'fill' || op[0] === 'stroke')
  assert.deepEqual(ends, [['fill', 'rgb(0, 255, 0)'], ['fill', 'rgb(0, 0, 255)'], ['stroke', 'rgb(255, 0, 0)', 2]])
})

test('circles and ellipses scale each axis; ellipse angles are degrees, swapped when start is after end', () => {
  const ctx = fakeCtx()
  drawShapes(ctx, [
    { kind: 'circle', x: 10, y: 10, radius: 5, color: RED, thickness: 1 },
    { kind: 'ellipse', x: 10, y: 10, a: 8, b: 4, angle: 90, start: 180, end: 0, color: RED, thickness: 1 },
  ], { kx: 2, ky: 3 })
  const [circle, ellipse] = ctx.ops.filter(op => op[0] === 'ellipse')
  assert.deepEqual(circle, ['ellipse', 20, 30, 10, 15, 0, 0, Math.PI * 2])
  assert.deepEqual(ellipse.slice(0, 5), ['ellipse', 20, 30, 16, 12])
  assert.ok(close(ellipse[5], Math.PI / 2) && close(ellipse[6], 0) && close(ellipse[7], Math.PI))
})

test('a cross is two lines through its centre; an arrow has a head at its end', () => {
  const ctx = fakeCtx()
  drawShapes(ctx, [{ kind: 'cross', x: 10, y: 20, size: 5, color: RED, thickness: 1 }])
  assert.deepEqual(ctx.ops.slice(1, 5), [['moveTo', 5, 20], ['lineTo', 15, 20], ['moveTo', 10, 15], ['lineTo', 10, 25]])

  const arrow = fakeCtx()
  drawShapes(arrow, [{ kind: 'arrow', x1: 0, y1: 0, x2: 100, y2: 0, color: RED, thickness: 1 }])
  const moves = arrow.ops.filter(op => op[0] === 'moveTo' || op[0] === 'lineTo')
  assert.deepEqual(moves.slice(0, 2), [['moveTo', 0, 0], ['lineTo', 100, 0]])

  // two strokes of 10% of the length, 45 degrees back from the tip
  const leg = 10 * Math.SQRT1_2
  for (const [i, sign] of [[2, 1], [4, -1]]) {
    assert.ok(close(moves[i][1], 100 - leg) && close(moves[i][2], -sign * leg), `head stroke ${i}`)
    assert.deepEqual(moves[i + 1], ['lineTo', 100, 0])
  }
})

test('text from a camera picture: top-left at (x, y), about 16 picture pixels tall per scale', () => {
  const ctx = fakeCtx()
  drawShapes(ctx, [
    { kind: 'text', x: 10, y: 20, text: 'cat', color: [255, 255, 0], scale: 2, thickness: 2 },
    { kind: 'text', x: 10, y: 20, text: 42 },
  ], { kx: 2, ky: 1.5 })
  assert.deepEqual(ctx.ops, [['fillText', 'cat', 20, 30, 'bold 48px sans-serif', 'top', 'rgb(255, 255, 0)']], 'text must be a string')
  assert.equal(isShape({ kind: 'text', x: 1, y: 2, text: '' }), true)
})

test('shapes without a colour or thickness are white and one pixel wide', () => {
  const ctx = fakeCtx()
  drawShapes(ctx, [{ kind: 'line', x1: 0, y1: 0, x2: 1, y2: 1 }], { kx: 0.5 })
  assert.deepEqual(ctx.ops.at(-1), ['stroke', 'rgb(255, 255, 255)', 1])
})

// The simulator's picture mock (src/store/simulator.js) records each shape by kind with named fields;
// this file must draw every kind it records and read the same field names
test('every shape the simulator records has a drawing here, with the same field names', () => {
  const lines = fs.readFileSync(path.join(HERE, '../../../store/simulator.js'), 'utf8').split('\n')
  const twoPoints = lines.find(l => /_KMV_TWO_POINTS = \(/.test(l))
  const calls = lines.filter(l => l.includes("_kmv_shape('"))
  const kinds = calls.map(l => /_kmv_shape\('(\w+)'/.exec(l)[1])
  assert.deepEqual([...kinds].sort(), Object.keys(FIELDS).sort())
  calls.forEach((line, i) => {
    const params = line.includes('_KMV_TWO_POINTS') ? twoPoints : line
    for (const name of [...FIELDS[kinds[i]], 'color', 'thickness']) assert.ok(params.includes(`('${name}',`), `${kinds[i]} sends ${name}`)
  })
})
