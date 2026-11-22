import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const root = path.resolve(__dirname, '..')

console.log("=== Testing Set Camera Resolution & Camera Close Blocks ===")

// 1. Verify generators
const genMaiCam = fs.readFileSync(path.join(root, 'boards/kidbright-mai/blocks/generators_camera.js'), 'utf-8')
const genMaiPlusCam = fs.readFileSync(path.join(root, 'boards/kidbright-mai-plus/blocks/generators_camera.js'), 'utf-8')
const genMaiV4 = fs.readFileSync(path.join(root, 'boards/kidbright-mai/blocks/generators_maix_v4.js'), 'utf-8')

if (!genMaiCam.includes("writePinToKMV('CAMERA_RESOLUTION'") || !genMaiCam.includes("writePinToKMV('CAMERA_CLOSE', '1')")) {
  throw new Error("kidbright-mai generators_camera.js missing CAMERA_RESOLUTION or CAMERA_CLOSE")
}
if (!genMaiCam.includes("camera.camera.config(size=(int(") || !genMaiCam.includes("camera.close()")) {
  throw new Error("kidbright-mai generators_camera.js missing real hardware calls")
}
console.log("✔ kidbright-mai generators_camera.js verified (Sim + Real Board V831)")

if (!genMaiPlusCam.includes("writePinToKMV('CAMERA_RESOLUTION'") || !genMaiPlusCam.includes("writePinToKMV('CAMERA_CLOSE', '1')")) {
  throw new Error("kidbright-mai-plus generators_camera.js missing CAMERA_RESOLUTION or CAMERA_CLOSE")
}
if (!genMaiPlusCam.includes("cam = camera.Camera(int(") || genMaiPlusCam.includes(", 3)") || !genMaiPlusCam.includes("cam.close()")) {
  throw new Error("kidbright-mai-plus generators_camera.js has invalid real hardware call")
}
console.log("✔ kidbright-mai-plus generators_camera.js verified (Sim + Real Board MaixCAM)")

if (!genMaiV4.includes("writePinToKMV('CAMERA_RESOLUTION'") || !genMaiV4.includes("writePinToKMV('CAMERA_CLOSE', '1')")) {
  throw new Error("kidbright-mai generators_maix_v4.js missing CAMERA_RESOLUTION or CAMERA_CLOSE")
}
console.log("✔ kidbright-mai generators_maix_v4.js verified")

// 2. Verify simulator.js
const simJs = fs.readFileSync(path.join(root, 'src/store/simulator.js'), 'utf-8')
if (!simJs.includes("CAMERA_RESOLUTION") || !simJs.includes("CAMERA_CLOSE")) {
  throw new Error("simulator.js missing CAMERA_RESOLUTION or CAMERA_CLOSE")
}
console.log("✔ simulator.js includes CAMERA_RESOLUTION and CAMERA_CLOSE handling")

// 3. Verify SimulatorController.vue
const simVue = fs.readFileSync(path.join(root, 'src/components/SimulatorController.vue'), 'utf-8')
if (!simVue.includes('this.writePinToKMV("CAMERA_RESOLUTION", "0")') || !simVue.includes('this.writePinToKMV("CAMERA_CLOSE", "0")')) {
  throw new Error("SimulatorController.vue missing default init for CAMERA_RESOLUTION / CAMERA_CLOSE")
}
if (!simVue.includes('setCameraResolution') || !simVue.includes('setCameraClose')) {
  throw new Error("SimulatorController.vue missing forwarding for setCameraResolution / setCameraClose")
}
console.log("✔ SimulatorController.vue verified")

// 4. Verify index.html
const indexHtml = fs.readFileSync(path.join(root, 'src/static/KMV/index.html'), 'utf-8')
for (const id of ['CAMERA_RESOLUTION', 'CAMERA_RESOLUTION_STATUS', 'CAMERA_WIDTH', 'CAMERA_HEIGHT', 'CAMERA_CLOSE']) {
  if (!indexHtml.includes(`<p id="${id}">0</p>`)) {
    throw new Error(`index.html missing <p id="${id}">0</p>`)
  }
}
if (!indexHtml.includes('window.setCameraResolution') || !indexHtml.includes('window.setCameraClose')) {
  throw new Error("index.html missing window.setCameraResolution or window.setCameraClose")
}
console.log("✔ index.html DOM elements and helper methods verified")

console.log("=== All Camera Resolution & Camera Close Tests Passed! ===")
