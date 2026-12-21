/* eslint-disable import/extensions -- Node ESM needs the extension */
// The Python that the simulator puts before every program (mockHeader in CodeToSim, src/store/simulator.js),
// run in CPython with a stand-in for Pyodide's js module. A mistake in that header stops every program in the simulator.
// Run: node --test src/engine/kmv/__tests__/   (needs python3)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))

// The header template with the program in place of userBody, the way CodeToSim indents it
function simProgram(body) {
  const source = fs.readFileSync(path.join(HERE, '../../../store/simulator.js'), 'utf8')
  const start = source.indexOf('const mockHeader = `')
  const end = source.indexOf('`', start + 'const mockHeader = `'.length)
  assert.ok(start >= 0 && end > start, 'mockHeader template in simulator.js')
  const literal = source.slice(start + 'const mockHeader = '.length, end + 1)
  const userBody = body.split('\n').map(line => (line.trim() ? `    ${line}` : '')).join('\n')

  return new Function('userBody', `return ${literal}`)(userBody)
}

// What the program asked of the page: pin writes and the shapes each disp.show() sent
const RUNNER = `
import sys, types, json, asyncio
calls = []
js = types.ModuleType('js')
class Kmv:
    def show_shapes(self, text, w, h):
        calls.append(['show_shapes', json.loads(text), w, h])
js.kmv = Kmv()
js.writePinToKMV = lambda pin, val: calls.append(['pin', pin, val])
js._kmv_sim_running = True
sys.modules['js'] = js
scope = {'__name__': '__sim__'}
exec(compile(sys.stdin.read(), 'simulator.py', 'exec'), scope)
asyncio.run(scope['_kmv_runner_wrapper']())
print(json.dumps(calls))
`

function run(body) {
  const res = spawnSync('python3', ['-I', '-c', RUNNER], { input: simProgram(body), encoding: 'utf8' })
  assert.equal(res.status, 0, res.stderr)

  return JSON.parse(res.stdout.trim().split('\n').at(-1))
}

const shows = calls => calls.filter(c => c[0] === 'show_shapes').map(c => c.slice(1))

test('MaixCAM: what the program draws on a camera picture reaches the board screen at disp.show()', () => {
  const calls = run(`
from maix import camera, display, image
disp = display.Display()
cam = camera.Camera(disp.width(), disp.height())
img = cam.read()
img.draw_rect(10, 20, 30, 40, color=image.Color.from_rgb(255, 0, 0), thickness=3)
img.draw_line(0, 0, 5, 5, color=image.Color.from_rgb(0, 255, 0), thickness=1)
img.draw_circle(50, 60, 7, color=image.Color.from_rgb(0, 0, 255), thickness=-1)
img.draw_ellipse(10, 10, 8, 4, 30, 0, 180, color=image.Color.from_rgb(1, 2, 3), thickness=2)
img.draw_cross(5, 6, color=image.Color.from_rgb(9, 9, 9), size=4, thickness=1)
img.draw_arrow(1, 2, 3, 4, color=image.Color.from_rgb(7, 7, 7), thickness=2)
disp.show(img)
disp.show(cam.read())
`)
  const [[drawn, w, h], [cleared]] = shows(calls)
  assert.deepEqual([w, h], [240, 240], 'in the coordinates of the 240 x 240 simulator picture')
  assert.deepEqual(drawn.map(s => s.kind), ['rect', 'line', 'circle', 'ellipse', 'cross', 'arrow'])
  assert.deepEqual(drawn[0], { kind: 'rect', x: 10, y: 20, w: 30, h: 40, thickness: 3, color: [255, 0, 0] })
  assert.deepEqual(drawn[3], { kind: 'ellipse', x: 10, y: 10, a: 8, b: 4, angle: 30, start: 0, end: 180, thickness: 2, color: [1, 2, 3] })
  assert.deepEqual(drawn[4], { kind: 'cross', x: 5, y: 6, size: 4, thickness: 1, color: [9, 9, 9] })
  assert.deepEqual(cleared, [], 'a new picture with nothing drawn clears the screen')
})

test('text on a camera picture is drawn over the camera; text on other pictures still goes to KMV as DRAW_TEXT', () => {
  const calls = run(`
from maix import camera, display, image
disp = display.Display()
cam = camera.Camera(disp.width(), disp.height())
img = cam.read()
img.draw_string(10, 20, str('cat'), scale=2, thickness=1, color=image.Color.from_rgb(255, 255, 0))
disp.show(img)
blank = image.Image(240, 240)
blank.draw_string(5, 6, 'hi', scale=1, color=image.Color.from_rgb(255, 255, 255))
disp.show(blank)
`)
  const [[onCamera], [onBlank]] = shows(calls)
  assert.deepEqual(onCamera, [{ kind: 'text', x: 10, y: 20, text: 'cat', scale: 2, thickness: 1, color: [255, 255, 0] }])
  assert.deepEqual(onBlank, [], 'the blank picture is drawn by KMV, not over the camera')
  const texts = calls.filter(c => c[0] === 'pin' && c[1] === 'DRAW_TEXT').map(c => c[2])
  assert.deepEqual(texts, ['1,hi,5,6,1,1'], 'only the text on the blank picture switches KMV to its text screen')
})

test('V831: rectangles from two corners, and display.show()', () => {
  const calls = run(`
from maix import display, image
img = image.new(size=(240, 240), color=(0, 0, 0), mode="RGB")
img.draw_rectangle(50, 40, 10, 20, color=(255, 255, 0), thickness=2)
display.show(img)
`)
  assert.deepEqual(shows(calls), [[[{ kind: 'box', x1: 50, y1: 40, x2: 10, y2: 20, thickness: 2, color: [255, 255, 0] }], 240, 240]])
})

test('MaixCAM picture blocks that open a file, build from bytes or change format run in the simulator', () => {
  const calls = run(`
from maix import display, image
disp = display.Display()
img1 = image.load("./tmp.png")
img2 = image.from_bytes(int(64), int(48), image.Format.FMT_RGB888, b"")
img3 = img1.to_format(image.Format.FMT_GRAYSCALE)
img2.draw_rect(1, 2, 3, 4, color=image.Color.from_rgb(1, 2, 3), thickness=1)
disp.show(img2)
`)
  assert.deepEqual(shows(calls), [[[{ kind: 'rect', x: 1, y: 2, w: 3, h: 4, thickness: 1, color: [1, 2, 3] }], 64, 48]])
})

test('drawing calls the simulator cannot read are skipped, and the program keeps running', () => {
  const calls = run(`
from maix import display, image
disp = display.Display()
img = image.Image(240, 240)
img.draw_rect('left', 2, 3, 4, color=(1, 2, 3))
img.draw_rect(1, 2)
img.draw_circle(5, 5, 2)
disp.show(img)
print("still running")
`)
  assert.deepEqual(shows(calls), [[[{ kind: 'circle', x: 5, y: 5, radius: 2, thickness: 1, color: [255, 255, 255] }], 240, 240]])
})
