# แผนสะพาน KMV v1 ฝั่ง IDE

Branch `feat/kmv-protocol-v1` ทำขั้น 1–5 ของแท็บ "โครงสร้างฝั่ง IDE" ใน [เอกสารโปรโตคอล](https://claude.ai/artifact/6ZrNgoKawLeRVJXsWSUvsx) ให้ซิมใช้ข้อความ v1 ทั้งหมด และหน้า KMV แปลงเป็นคำสั่งเดิมให้ build ปัจจุบันของ NECTEC ซิมต้องใช้ได้หลังจบทุกขั้น ขั้น 6–9 (AI ในซิมและทดสอบร่วม) ทำต่อหลังคุยกับ NECTEC วันจันทร์ 2026-11-30

## สถานะ

| ขั้น | งาน | สถานะ |
|---|---|---|
| 1 | `protocol.js`, `pins.js` | เสร็จ 2026-11-28 |
| 2 | `bridge.js`, `kmv-page.js` พร้อมตัวแปลงคำสั่งเดิม, ต่อเข้า `SimulatorController.vue` และ `index.vue` | เสร็จ 2026-11-28 |
| 3 | `hal.js`, `py/kmv_hal.py`, `py/kmv_ai.py` แทน mock ใน `simulator.js` | เสร็จ 2026-11-28 |
| 4 | `display.js` รวมคำสั่งวาดเป็น `display.frame` | เสร็จ 2026-11-28 |
| 5 | `camera.js` รับภาพจาก Unity และทางสำรอง `getUserMedia` | เสร็จ 2026-11-28 แต่ทางสำรองยังไม่มีผู้ใช้ภาพจนถึงขั้น 6 |

ตรวจแล้ว: `npm run test:kmv` (node 33 ข้อ, python 20 ข้อ), `npx eslint` ไฟล์ใหม่ไม่มี error, `npm run i18n:check -- --strict` ผ่าน, `vite build` ผ่าน และทดสอบใน Chrome กับ KMV build 2026-11-22 ทั้งสองบอร์ด ยังไม่ได้ commit

## ผลทดสอบใน browser (2026-11-28)

- หน้า KMV เลือกโหมด v0 เองหลัง Unity โหลด 5 วินาที โปรแกรมของสองบอร์ดวิ่งครบทาง Pyodide → `kmv_hal.py` → `js.kmv` → bridge → `kmv-page.js` → `SendMessage`
- เขียนขาหนึ่งครั้งได้ `SendMessage` หนึ่งครั้ง: `PH14:1`, `PH6:90`, `IO2:1` และเซอร์โวค่า 2 ของ MaixCAM ไปที่ `IO7:45`
- จอเปลี่ยนเป็นสีแดง แล้วเป็นพื้นดำกับข้อความ "Hello KMV" สีเหลือง เมื่อรันจากปุ่มในฉาก (เส้นทาง `ui.run` → Blockly → Pyodide)
- Unity วาดจอและขาออกเฉพาะตอนฉากอยู่ในโหมดรัน (กดปุ่มรันในฉาก) รันจาก IDE อย่างเดียวคำสั่งไปถึงแต่จอไม่เปลี่ยน build เดิมไม่มีคำสั่งให้ IDE สั่งเข้าโหมดนี้
- `GameManager`, `LoadUp`, `KMV_Main`, `KMV_Webcam` ไม่มีในฉาก Unity ตอบ `SendMessage: object ... not found!` ทุกครั้งที่หน้าเดิมยิงไป ตัวแปลงจึงส่งไปที่ `[ComunicationIDE]` อย่างเดียว
- ข้อความจาก `DRAW_TEXT:1,Hello KMV,20,100,...` ขึ้นตัวเล็กที่ขอบบนขวาของจอ พิกัดของ build เดิมไม่ตรงกับพิกเซลของจอ 240 × 240
- เปลี่ยนบอร์ดตอนฉากอยู่ในโหมดรัน Unity เรียก `onSimRunButtonPressed` เอง (IDE จึงรันโปรแกรม) และส่ง `SensorInput` ของทุกขามาพร้อมกัน
- ไฟ LED TX, RX, SCK, SDA บนบอร์ด 1 ยังไม่เห็นติดจาก `PH9`–`PH12`
- ฟังก์ชันที่ใช้ `global` ทำงานแล้ว (ได้ค่า 2) ส่วนฟังก์ชันที่มี `sleep` ข้างในยังเป็น SyntaxError ตามที่จดไว้
- ยังไม่ได้ทดสอบ: กดสวิตช์ S1 ในฉากด้วยเมาส์จริง (คลิกจาก automation ไม่ส่ง `Switch1Push`) และต่อโมดูลในฉากเข้ากับขา ทั้งสองข้อทดสอบผ่านการเรียกฟังก์ชันเดิมโดยตรงแล้ว

## สิ่งที่เจอตอนวางแผน (2026-11-28)

- origin/main มี 2 commit ใหม่จาก NECTEC (bc1e08c, b7f4150) เพิ่มคำสั่ง `CAMERA_RESOLUTION` และ `CAMERA_CLOSE` และ build ใหม่มีเมธอด `ComunicationIDE.SetCameraResolution`, `ComunicationIDE.CameraClose`, `KMV_Webcam.ApplyResolution` ตัวแปลงคำสั่งเดิมต้องส่งสองคำสั่งนี้ด้วย
- ตาราง string literal ใน `Build/KMV.data` มีชื่อขา PH2, PH3, PH6–PH14 และ IO2–IO8 เท่านั้น ไม่มี PH0, PH1, IO9, IO10, A23 ฯลฯ แปลว่าบล็อกอ่าน/เขียนขา PH0 และ PH1 ของ V831 ไม่มีผลใน KMV และส่งชื่อมาตรฐานชื่อเดียวก็พอ
- Unity ยังเรียกฟังก์ชันเดิม 7 ตัว: `Switch1Push`, `Switch2Push`, `SensorInput`, `ImageBase64`, `onSimRunButtonPressed`, `onSimStopButtonPressed` และ `SetBoardVersion` (Unity ถามเลขบอร์ดเอง)
- generator ของบล็อกจอและกล้องฝัง `js.writePinToKMV(...)` ไว้ในโค้ดที่ลงบอร์ดจริงด้วย (`generators_basic.js`, `generators_camera.js`, `generators_maix_v4.js`) ต้องรับต่อไป แต่ค่าเหล่านี้ซ้ำกับสิ่งที่ `show()`, `Camera()` และ `close()` ทำอยู่แล้ว
- บั๊กเดิมที่แผนนี้แก้ไปด้วย
  - ซิมเลือกบอร์ดจาก `localStorage.kmv_board_type` ที่ตั้งตอนสร้างโปรเจค เปิดโปรเจคเก่าของอีกบอร์ดจะได้บอร์ดผิด
  - เซอร์โวของ MaixCAM ใช้ค่า `2`, `7`, `6` ซึ่งตาราง alias แปลงเป็น `PH2`, `PH7`, `PH6` ของ V831 จึงไม่ไปที่ IO7
  - buzzer ของ V831 ดังค้างจนกดหยุด เพราะ mock ไม่อ่านเวลาใน `speaker-test ... sleep N`
  - `imu.read()` ของ MaixCAM คืน 9.8 แต่โค้ดคูณ 10 เอง บล็อกความเร่งแกน z จึงได้ 98
  - อ่านสวิตช์จาก DOM ของ iframe ตัวแรกในหน้า (`document.querySelector('iframe')`)
  - เขียนขาเดียวยิง `SendMessage` ราว 10 ครั้ง เพราะส่งทุก alias ทั้งฝั่ง Vue และหน้า KMV
- NECTEC แก้ `simulator.js`, `SimulatorController.vue` และ `index.html` อยู่ ซึ่งเป็นไฟล์ที่ branch นี้รื้อ ต้องตกลงวันจันทร์ว่าหลัง merge ฝั่ง NECTEC เพิ่มความสามารถผ่านโปรโตคอลแทนการแก้ไฟล์เหล่านี้ และสคริปต์ใน `scratch/test_*.mjs` ที่ตรวจข้อความในไฟล์เดิมจะใช้ไม่ได้อีก

## หลักที่ใช้

- `pins.js` เป็นที่เดียวที่แปลงชื่อขา โค้ดอื่นใช้ชื่อมาตรฐาน (PHn, IOn) อย่างเดียว
- Python ไม่รอ Unity ทุกการอ่านคืนค่าจากแคชใน `bridge.js` ทันที
- HAL คืนระดับไฟจริงที่ขาเหมือนบอร์ดจริง จึงเลิกตัด `1 - (...)` ออกจากโค้ดผู้ใช้ใน `CodeToSim` ส่วนตัวแปลงคำสั่งเดิมกลับค่าจาก `SensorInput` ของบอร์ด 1 ให้เป็นระดับไฟ ผลที่ผู้ใช้เห็นจึงเท่าเดิม
- `CodeToSim` แปลงโค้ดอย่างเดียว ไม่ส่งคำสั่งไป KMV ระหว่างแปลง (ตัดการสแกน `DISPLAY_CAMERA`, `DRAW_TEXT`, `CAMERA_RESOLUTION`, `CAMERA_CLOSE` และ fast-path)
- `window.writePinToKMV` เหลือเป็นทางเข้าเดิมให้โค้ดที่ generator สร้าง ค่าเรื่องจอและกล้องข้ามไปเพราะ `display.frame` และ `camera.stream` ส่งแทนแล้ว ค่า `BOARD` และชื่อขายังใช้ได้
- ตัวแปลงคำสั่งเดิมอยู่ใน `kmv-page.js` ที่เดียว ส่งเฉพาะเมื่อสถานะเปลี่ยน และส่งไปที่เมธอดของ `[ComunicationIDE]` เท่านั้น ค่าพิเศษอย่าง `DRAW_TEXT` ยังส่งทาง `SetPinState` แบบหน้าเดิม
- stop มีเหตุผลกำกับ (`user`, `end`, `error`) ตัวแปลงคำสั่งเดิมทำแบบเดิม คือกดหยุดล้างจอและกล้อง โปรแกรมจบเองล้างจอ ขาออกคงค่าไว้ทั้งสองแบบ
- โค้ดผู้ใช้รันระดับบนสุดใต้ `try` ใน namespace ใหม่ทุกรอบ แทนการห่อในฟังก์ชัน ตัวแปรจึงเป็น global จริงและ `global` ในฟังก์ชันของ Blockly ใช้ได้

ส่วนที่เพิ่มในโปรโตคอลระหว่างทำ (ต้องอัปเดตเอกสารและแจ้ง NECTEC):

- `stop` มีฟิลด์ `reason` (`user`, `end`, `error`)
- `display.frame` มีฟิลด์ `w`, `h` คือขนาดภาพที่พิกัดใน `ops` อ้างถึง Unity ย่อขยายให้พอดีจอเอง
- ข้อความระหว่างหน้า KMV กับ IDE มี `page.hello` และ `page.status` ไว้รู้ว่าหน้าโหลดใหม่ ไม่ผ่าน Unity

## ไฟล์

| ไฟล์ | หน้าที่ |
|---|---|
| `src/engine/kmv/protocol.js` | รุ่นโปรโตคอล ชนิดข้อความ ตัวสร้างและตรวจข้อความ คีย์รวมค่าซ้ำ |
| `src/engine/kmv/pins.js` | เลขบอร์ดจาก id, ชื่อขามาตรฐาน, ขาเซอร์โว, ระดับไฟตอนไม่มีอะไรต่อ |
| `src/engine/kmv/bridge.js` | `KmvBridge`: ต่อ iframe, รอ ready, คิวที่รวมค่าซ้ำต่อเฟรม, แคชอินพุต, ส่งสถานะซ้ำเมื่อเชื่อมต่อใหม่ |
| `src/engine/kmv/hal.js` | ฟังก์ชัน `window.kmv.*` ที่ Python เรียก และ `writePinToKMV` เดิม |
| `src/engine/kmv/display.js` | แปลงภาพจาก Python เป็น `display.frame` พื้นสีหรือกล้องพร้อม ops |
| `src/engine/kmv/camera.js` | เก็บภาพล่าสุดจาก `camera.frame` และเปิด webcam เองเมื่อไม่มีภาพ |
| `src/engine/kmv/buzzer.js` | เสียง buzzer ด้วย Web Audio ย้ายมาจาก `simulator.js` |
| `src/engine/kmv/py/kmv_hal.py` | mock ของ `maix`, `v831adc`, `machine`, `msa311`, `servo`, `os.system`, sysfs LED ที่เรียก `js.kmv` |
| `src/engine/kmv/py/kmv_ai.py` | mock ของ `classifier_runtime`, `detector_runtime`, `voice_runtime` ค่าคงที่เหมือนเดิมจนถึงขั้น 6 |
| `src/engine/kmv/__tests__/` | ทดสอบด้วย `node --test` และ `python3` ไม่เพิ่ม dependency |
| `src/static/KMV/kmv-page.js` | ฝั่งหน้า KMV: รับ v1 จาก IDE, ส่ง `OnIdeMessage` หรือแปลงเป็นคำสั่งเดิม, รับฟังก์ชันที่ Unity เรียกแล้วส่ง v1 กลับ |

ไฟล์เดิมที่แก้

| ไฟล์ | หลังแก้ |
|---|---|
| `src/store/simulator.js` | เหลือ Pyodide, โหลด HAL, `CodeToSim`, รัน หยุด พัก สเต็ป |
| `src/components/SimulatorController.vue` | `<script setup>` สร้าง iframe, `kmvBridge.attach`, ส่ง config จาก `workspaceStore.currentBoard` |
| `src/pages/index.vue` | ฟัง `ui.run` และ `ui.stop` จาก bridge แทน `window.runBlocklyFromSim` และ `KMV_RUN_CODE` |
| `src/static/KMV/index.html` | ตัวโหลด Unity, DOM เดิม และ `<script src="kmv-page.js">` |
| `package.json` | เพิ่ม `npm run test:kmv` |

## ลำดับงานและเกณฑ์ผ่าน

1. `protocol.js`, `pins.js`: ทดสอบการแปลงชื่อขาทุกค่าใน dropdown ของสองบอร์ด (ดึงจาก `blocks_gpio.js`) และคีย์รวมค่าซ้ำ
2. `bridge.js`, `kmv-page.js`: ทดสอบด้วย window ปลอม ว่าเขียนขาหนึ่งครั้งได้ `SendMessage` หนึ่งครั้ง, ค่าที่เขียนซ้ำในเฟรมเดียวเหลือค่าล่าสุด, ไม่ได้ ready จาก Unity ภายในเวลาที่กำหนดแล้วเป็นโหมด v0, ฟังก์ชันเดิมที่ Unity เรียกออกมาเป็นข้อความ v1
3. HAL: ทดสอบ mock ด้วย CPython และ `js` ปลอม ให้ครอบคลุมโค้ดที่ generator ของสองบอร์ดสร้าง
4. `display.js`: ภาพพื้นสี, ภาพกล้อง, ข้อความหลายชิ้น, `draw_rectangle` สองมุมของ V831, สี่เหลี่ยมทึบเต็มจอกลายเป็นพื้นสี
5. `camera.js`: ภาพจาก `camera.frame` และจาก `ImageBase64`, ทางสำรองเปิดเมื่อมีผู้ใช้ภาพและไม่มีภาพเกิน 2 วินาที
6. ทดสอบรวมใน browser: `vite` บนเครื่อง, เปิด KMV ทั้งสองบอร์ด, รันโปรแกรมตัวอย่าง (ไฟขา, สวิตช์, เซอร์โว, buzzer, จอสี, ข้อความ, กล้อง) แล้วดู log `SendMessage` จาก `?kmv_debug=1`
7. `npx eslint` เฉพาะไฟล์ที่แก้ และ `npm run i18n:check -- --strict`

## ไม่ทำใน branch นี้

- AI ในซิม (ขั้น 6–8) ตัวจำแนกและตัวตรวจจับยังคืนค่าคงที่
- ลบ `js.writePinToKMV` ออกจาก generator ต้องคุยกับ NECTEC ก่อน
- ฟังก์ชันที่มี `sleep` หรือลูปข้างใน: `CodeToSim` ใส่ `await` ใน `def` ธรรมดาแล้วเป็น SyntaxError เป็นบั๊กเดิม แยกแก้
- บล็อกจาก plugin (I2C, SHT31, iKB-1, MQTT, NETPIE)

## คำถามเพิ่มสำหรับ NECTEC วันจันทร์

- ข้อความ `run` ของ v1 ต้องพาฉากเข้าโหมดรันด้วย เพราะตอนนี้รันจาก IDE แล้วจอกับขาออกไม่แสดงจนกว่าจะกดปุ่มในฉาก
- KMV ไม่มี PH0 และ PH1 ตั้งใจหรือไม่ ถ้าตั้งใจ ควรซ่อนสองขานี้จากบล็อกตอนใช้ซิม
- ไฟ LED TX, RX, SCK, SDA (PH9–PH12) ต้องส่งชื่ออะไร
- พิกัดของ `DRAW_TEXT` ใน build เดิมอ้างอะไร เพราะ (20, 100) ไปขึ้นที่ขอบบนขวา v1 ใช้พิกเซลของจอ 240 × 240
- เปลี่ยนบอร์ดตอนอยู่ในโหมดรันแล้ว Unity เรียก `onSimRunButtonPressed` เอง ตั้งใจหรือไม่
- stop จากการกดหยุดกับโปรแกรมจบเองควรต่างกันไหม แผนนี้คงขาออกไว้ทั้งสองแบบเหมือนตอนนี้
- หลัง merge ใครแก้ `simulator.js`, `SimulatorController.vue`, `index.html`
- `ImageBase64` ส่งภาพทุกเฟรมตอนเปิด webcam หรือไม่ เป็น JPEG หรือ PNG และมีส่วนหัว `data:` ไหม
