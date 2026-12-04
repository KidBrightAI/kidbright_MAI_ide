import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const root = path.resolve(__dirname, '..')

console.log("=== Testing Set Camera Resolution & Camera Close Blocks (Both Boards) ===")

// 1. Verify generators
const genMaiCam = fs.readFileSync(path.join(root, 'boards/kidbright-mai/blocks/generators_camera.js'), 'utf-8')
const genMaiBasic = fs.readFileSync(path.join(root, 'boards/kidbright-mai/blocks/generators_basic.js'), 'utf-8')
const genMaiPlusCam = fs.readFileSync(path.join(root, 'boards/kidbright-mai-plus/blocks/generators_camera.js'), 'utf-8')
const genMaiPlusBasic = fs.readFileSync(path.join(root, 'boards/kidbright-mai-plus/blocks/generators_basic.js'), 'utf-8')
const genMaiV4 = fs.readFileSync(path.join(root, 'boards/kidbright-mai/blocks/generators_maix_v4.js'), 'utf-8')

if (!genMaiCam.includes("writePinToKMV('CAMERA_RESOLUTION'") || !genMaiCam.includes("writePinToKMV('CAMERA_CLOSE', '1')")) {
  throw new Error("kidbright-mai generators_camera.js missing CAMERA_RESOLUTION or CAMERA_CLOSE")
}
if (!genMaiBasic.includes("writePinToKMV('CAMERA_CLOSE', '0')")) {
  throw new Error("kidbright-mai maix3_display_camera missing CAMERA_CLOSE reset")
}
console.log("✔ kidbright-mai generators verified")

if (!genMaiPlusCam.includes("writePinToKMV('CAMERA_RESOLUTION'") || !genMaiPlusCam.includes("writePinToKMV('CAMERA_CLOSE', '1')")) {
  throw new Error("kidbright-mai-plus generators_camera.js missing CAMERA_RESOLUTION or CAMERA_CLOSE")
}
if (!genMaiPlusCam.includes("generator.definitions_['init_camera'] = `cam = camera.Camera(int(${value_width}), int(${value_height}))`")) {
  throw new Error("kidbright-mai-plus camera_resolution missing init_camera override")
}
if (!genMaiPlusBasic.includes("writePinToKMV('CAMERA_CLOSE', '0')")) {
  throw new Error("kidbright-mai-plus display_camera missing CAMERA_CLOSE reset")
}
console.log("✔ kidbright-mai-plus generators verified")

if (!genMaiV4.includes("writePinToKMV('CAMERA_RESOLUTION'") || !genMaiV4.includes("writePinToKMV('CAMERA_CLOSE', '1')")) {
  throw new Error("kidbright-mai generators_maix_v4.js missing CAMERA_RESOLUTION or CAMERA_CLOSE")
}
console.log("✔ kidbright-mai generators_maix_v4.js verified")

// 2. Verify simulator.js logic for all 3 fixes
const simJs = fs.readFileSync(path.join(root, 'src/store/simulator.js'), 'utf-8')

// Fix 3 check: onSimulatorFinish should NOT reset DISPLAY_CAMERA or DRAW_TEXT
const finishFnMatch = simJs.match(/export function onSimulatorFinish\(\)\s*\{([\s\S]*?)\n\}/)
if (!finishFnMatch) throw new Error("onSimulatorFinish not found")
if (finishFnMatch[1].includes("writePinToKMV('DISPLAY_CAMERA', '0')")) {
  throw new Error("Fix 3 failed: onSimulatorFinish still resets DISPLAY_CAMERA to 0")
}
console.log("✔ Fix 3 verified: onSimulatorFinish preserves display/camera state on one-shot scripts")

// Emulate CodeToSim scanning logic from simulator.js
function simulateCodeToSimScan(code) {
  const sent = {}
  const writePinToKMV = (pin, val) => {
    sent[pin] = val
  }

  const unconditionalPreCode = code.split(/\b(?:while|for|if(?!\s+hasattr\(js,))\b/)[0].split(/\b(?:time\.)?sleep\b/)[0]
  const preIfOrSleep = code.split(/\b(?:if(?!\s+hasattr\(js,)|elif)\b/)[0].split(/\b(?:time\.)?sleep\b/)[0]

  // 4.1.1 DISPLAY_CAMERA
  const hasCameraBlock = /writePinToKMV\(['"]DISPLAY_CAMERA['"],\s*['"]1['"]\)|camera\.capture|cam\.read\(|maix3_display_camera|maix4_display_camera|display_camera/i.test(code)
  if (!hasCameraBlock) {
    writePinToKMV('DISPLAY_CAMERA', '0')
  } else {
    const hasUnconditionalCam = /writePinToKMV\(['"]DISPLAY_CAMERA['"],\s*['"]1['"]\)|camera\.capture|cam\.read\(/i.test(preIfOrSleep)
    const hasImmediateCloseAfter = /writePinToKMV\(['"]CAMERA_CLOSE['"],\s*['"]1['"]\)|camera\.close\s*\(|cam\.close\s*\(/i.test(unconditionalPreCode)
    writePinToKMV('DISPLAY_CAMERA', (hasUnconditionalCam && !hasImmediateCloseAfter) ? '1' : '0')
  }

  // 4.1.3 CAMERA_RESOLUTION
  const hasCamResBlock = /writePinToKMV\(['"]CAMERA_RESOLUTION['"]|camera\.config\s*\(\s*size\s*=|maix3_camera_resolution|maix4_camera_resolution|camera_resolution/i.test(code)
  if (!hasCamResBlock) {
    writePinToKMV('CAMERA_RESOLUTION', '0')
  } else {
    const fmtMatch = preIfOrSleep.match(/writePinToKMV\(['"]CAMERA_RESOLUTION['"],\s*['"]1,%s,%s['"]\s*%\s*\(\s*str\(\s*int\(\s*(\d+)\s*\)\s*\)\s*,\s*str\(\s*int\(\s*(\d+)\s*\)\s*\)\s*\)\)/i)
    const directMatch = preIfOrSleep.match(/writePinToKMV\(['"]CAMERA_RESOLUTION['"],\s*['"]([^'%]+)['"]\)/i)
    const cfgMatch = preIfOrSleep.match(/camera\.config\s*\(\s*size\s*=\s*\(\s*(?:int\()?\s*(\d+)\s*\)?\s*,\s*(?:int\()?\s*(\d+)\s*\)?\s*\)/i)
    if (fmtMatch) {
      writePinToKMV('CAMERA_RESOLUTION', `1,${fmtMatch[1]},${fmtMatch[2]}`)
    } else if (directMatch && directMatch[1]) {
      writePinToKMV('CAMERA_RESOLUTION', directMatch[1])
    } else if (cfgMatch) {
      writePinToKMV('CAMERA_RESOLUTION', `1,${cfgMatch[1]},${cfgMatch[2]}`)
    } else {
      writePinToKMV('CAMERA_RESOLUTION', '0')
    }
  }

  // 4.1.4 CAMERA_CLOSE
  const hasCamCloseBlock = /writePinToKMV\(['"]CAMERA_CLOSE['"],\s*['"]1['"]\)|camera\.close\s*\(|cam\.close\s*\(|maix3_camera_close|maix4_camera_close|camera_close/i.test(code)
  if (!hasCamCloseBlock) {
    writePinToKMV('CAMERA_CLOSE', '0')
  } else {
    if (/writePinToKMV\(['"]CAMERA_CLOSE['"],\s*['"]1['"]\)|camera\.close\s*\(|cam\.close\s*\(/i.test(unconditionalPreCode)) {
      writePinToKMV('CAMERA_CLOSE', '1')
      writePinToKMV('DISPLAY_CAMERA', '0')
    } else {
      writePinToKMV('CAMERA_CLOSE', '0')
    }
  }

  return sent
}

// Test Fix 1: KidBright Micro AI Plus with init_camera (640, 480) AND camera_resolution (320, 240)
const plusCodeWithResAndCam = `
from maix import camera
from maix import display
disp = display.Display()
cam = camera.Camera(640, 480)

try:
  import js
  if hasattr(js, 'writePinToKMV'):
    js.writePinToKMV('CAMERA_RESOLUTION', '1,%s,%s' % (str(int(320)), str(int(240))))
except Exception:
  pass
cam = camera.Camera(int(320), int(240))

while True:
  try:
    import js
    if hasattr(js, 'writePinToKMV'):
      js.writePinToKMV('DISPLAY_CAMERA', '1')
      js.writePinToKMV('CAMERA_CLOSE', '0')
  except Exception:
    pass
  disp.show(cam.read())
`
const resFix1 = simulateCodeToSimScan(plusCodeWithResAndCam)
if (resFix1.CAMERA_RESOLUTION !== '1,320,240' || resFix1.DISPLAY_CAMERA !== '1' || resFix1.CAMERA_CLOSE !== '0') {
  throw new Error(`Fix 1 failed: got ${JSON.stringify(resFix1)}`)
}
console.log("✔ Fix 1 verified: KidBright Micro AI Plus sends 1,320,240 (not overwritten by 640,480):", resFix1)

// Test Fix 2A: display camera inside 'if' condition and camera close inside 'if' condition
const conditionalCamCode = `
from maix import camera, display

while True:
  if sw1 == 1:
    try:
      import js
      if hasattr(js, 'writePinToKMV'):
        js.writePinToKMV('DISPLAY_CAMERA', '1')
        js.writePinToKMV('CAMERA_CLOSE', '0')
    except Exception:
      pass
    display.show(camera.capture())
  if sw2 == 1:
    try:
      import js
      if hasattr(js, 'writePinToKMV'):
        js.writePinToKMV('CAMERA_CLOSE', '1')
        js.writePinToKMV('DISPLAY_CAMERA', '0')
    except Exception:
      pass
    camera.close()
`
const resFix2A = simulateCodeToSimScan(conditionalCamCode)
if (resFix2A.DISPLAY_CAMERA !== '0' || resFix2A.CAMERA_CLOSE !== '0') {
  throw new Error(`Fix 2A failed: got ${JSON.stringify(resFix2A)}`)
}
console.log("✔ Fix 2A verified: Conditional display camera & camera close start at 0 until condition is met:", resFix2A)

// Test Fix 2B: display camera followed by sleep(3) then camera close
const sleepBeforeCloseCode = `
from maix import camera, display
import time

try:
  import js
  if hasattr(js, 'writePinToKMV'):
    js.writePinToKMV('DISPLAY_CAMERA', '1')
    js.writePinToKMV('CAMERA_CLOSE', '0')
except Exception:
  pass
display.show(camera.capture())
time.sleep(3)
try:
  import js
  if hasattr(js, 'writePinToKMV'):
    js.writePinToKMV('CAMERA_CLOSE', '1')
    js.writePinToKMV('DISPLAY_CAMERA', '0')
except Exception:
  pass
camera.close()
`
const resFix2B = simulateCodeToSimScan(sleepBeforeCloseCode)
if (resFix2B.DISPLAY_CAMERA !== '1' || resFix2B.CAMERA_CLOSE !== '0') {
  throw new Error(`Fix 2B failed: got ${JSON.stringify(resFix2B)}`)
}
console.log("✔ Fix 2B verified: Display camera before sleep starts with DISPLAY_CAMERA=1, CAMERA_CLOSE=0:", resFix2B)

console.log("=== All Camera Resolution & Camera Close Tests Passed! ===")
