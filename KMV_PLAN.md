# แผนสะพาน KMV v1 ฝั่ง IDE

Branch `feat/kmv-protocol-v1` ทำตามแท็บ "โครงสร้างฝั่ง IDE" ใน [เอกสารโปรโตคอล](https://claude.ai/artifact/6ZrNgoKawLeRVJXsWSUvsx) ซิมใช้ข้อความ v1 ทั้งหมด หน้า KMV แปลงเป็นคำสั่งเดิมให้ build ปัจจุบันของ NECTEC และ AI ในซิมรันโมเดลจริงของโปรเจค ขั้น 8 (landmark ในซิม) ทำใน branch `feat/landmark-browser-training` ส่วนการทดสอบร่วมในขั้น 9 รอ NECTEC หลังคุยวันจันทร์ 2026-11-30

## สถานะ

| ขั้น | งาน | สถานะ |
|---|---|---|
| 1 | `protocol.js`, `pins.js` | เสร็จ 2026-11-28 |
| 2 | `bridge.js`, `kmv-page.js` พร้อมตัวแปลงคำสั่งเดิม, ต่อเข้า `SimulatorController.vue` และ `index.vue` | เสร็จ 2026-11-28 |
| 3 | `hal.js`, `py/kmv_hal.py`, `py/kmv_ai.py` แทน mock ใน `simulator.js` | เสร็จ 2026-11-28 |
| 4 | `display.js` รวมคำสั่งวาดเป็น `display.frame` | เสร็จ 2026-11-28 |
| 5 | `camera.js` รับภาพจาก Unity และทางสำรอง `getUserMedia` | เสร็จ 2026-11-28 |
| 6 | ดึง `model.onnx` มากับโปรเจค, vision worker (onnxruntime-web) พร้อม preprocess ตามบอร์ด | เสร็จ 2026-11-28 |
| 7 | ถอดผล YOLO11 และ slim_yolo_v2 + NMS | เสร็จ 2026-11-28 |
| 8 | landmark ในซิม | เสร็จ 2026-11-28 ใน branch `feat/landmark-browser-training`: บล็อก classify เดิมใช้โมเดล landmark จาก Designer ได้ทั้งมือ หน้า และร่างกาย (ดู `LANDMARK_PLAN.md`) |
| 9 | หน้าทดสอบโปรโตคอล, ทดสอบร่วมกับ NECTEC, ทดสอบรวม | หน้าทดสอบเสร็จ 2026-11-28, ทดสอบร่วมรอ NECTEC |

งานแก้ที่ทำเพิ่มบน branch นี้

- ฟังก์ชันที่มี `sleep` หรือลูปในซิมเป็น SyntaxError: `CodeToSim` เปลี่ยนจาก regex เป็นการแปลง AST ใน `py/kmv_sim.py`
- บล็อกผลจำแนกตัวเลือก class id คืนชื่อแทนเลข class (V831 ภาพ, ทั้งสองบอร์ดเสียง)
- ลำดับ label ในโค้ดที่ generator สร้างต่างจากเลข class ของเซิร์ฟเวอร์ เมื่อมี label ที่เป็นคำนำหน้าของอีก label ตามด้วยช่องว่าง เช่น "cat" กับ "cat 2" (ทั้งสองบอร์ด)
- ตอน dev ปลั๊กอิน auto-import ฉีด `import` เข้า `kmv-page.js` จนหน้าซิมพัง (production ไม่โดน)
- รอบใหม่ของซิมได้ภาพกล้องค้างจากรอบก่อน

ตรวจแล้ว: `npm run test:kmv` (node 55 ข้อ, python 23 + 18 ข้อ), `npx eslint` ไฟล์ใหม่ไม่มี error และไฟล์เดิมไม่มี error เพิ่ม, `npm run i18n:check -- --strict` ผ่าน, `vite build` ผ่าน และทดสอบใน Chrome กับ KMV build 2026-11-22

## ผลทดสอบใน browser (2026-11-28)

สะพานและหน้า KMV

- หน้า KMV เลือกโหมด v0 เองหลัง Unity โหลด 5 วินาที โปรแกรมของสองบอร์ดวิ่งครบทาง Pyodide → `kmv_hal.py` → `js.kmv` → bridge → `kmv-page.js` → `SendMessage`
- เขียนขาหนึ่งครั้งได้ `SendMessage` หนึ่งครั้ง: `PH14:1`, `PH6:90`, `IO2:1` และเซอร์โวค่า 2 ของ MaixCAM ไปที่ `IO7:45`
- จอเปลี่ยนเป็นสีแดง แล้วเป็นพื้นดำกับข้อความ "Hello KMV" สีเหลือง เมื่อรันจากปุ่มในฉาก (เส้นทาง `ui.run` → Blockly → Pyodide) ผลเรื่องข้อความทำซ้ำไม่ได้เมื่อ 2026-11-30 ดูหัวข้อ "ทดสอบซ้ำเทียบกับ main"
- Unity วาดจอและขาออกเฉพาะตอนฉากอยู่ในโหมดรัน (กดปุ่มรันในฉาก) รันจาก IDE อย่างเดียวคำสั่งไปถึงแต่จอไม่เปลี่ยน build เดิมไม่มีคำสั่งให้ IDE สั่งเข้าโหมดนี้
- `GameManager`, `LoadUp`, `KMV_Main`, `KMV_Webcam` ไม่มีในฉาก Unity ตอบ `SendMessage: object ... not found!` ทุกครั้งที่หน้าเดิมยิงไป ตัวแปลงจึงส่งไปที่ `[ComunicationIDE]` อย่างเดียว
- ข้อความ `1,Hello KMV,20,100,...` ขึ้นตัวเล็กที่ขอบบนขวาของจอบอร์ด 1 พิกัดของ build เดิมไม่ตรงกับพิกเซลของจอ 240 × 240
- เปลี่ยนบอร์ดตอนฉากอยู่ในโหมดรัน Unity เรียก `onSimRunButtonPressed` เอง (IDE จึงรันโปรแกรม) และส่ง `SensorInput` ของทุกขามาพร้อมกัน รวมขา PH ของบอร์ด 1 แม้เลือกบอร์ด 2
- ไฟ LED TX, RX, SCK, SDA บนบอร์ด 1 ยังไม่เห็นติดจาก `PH9`–`PH12`
- หน้าทดสอบโปรโตคอลเชื่อมกับ build เดิมในโหมด v0 และปุ่มส่งคำสั่งถึง `SetPinState`

โค้ด Python

- ฟังก์ชันที่มีลูป `for` กับ `sleep` เขียน PH14 สลับ 0/1 ผ่านหน้า KMV ได้ และ `while True` ในฟังก์ชันหยุดภายในหนึ่งรอบเมื่อกดหยุด โดยโค้ดหลังลูปไม่รัน
- `asyncio.sleep(0.005)` ต่อรอบลูปใช้เวลาจริงราว 10.8 ms ใน Pyodide เท่าซิมเดิม

AI (onnxruntime-web 1.31.1 จาก jsDelivr ใน Worker)

- ใช้โมเดล ONNX เล็กที่เขียนเอง (`GlobalAveragePool`) ตรวจ preprocess: ได้ค่าตรงกับที่คำนวณทั้งแบบยืดภาพและ letterbox โหลดโมเดลครั้งแรก 434 ms รวมโหลด wasm
- `Classifier` ใน Python ตอบ `red` แล้วเป็น `blue` เมื่อภาพกล้องเปลี่ยนสี (3 รอบแรกเป็น `None` ระหว่างโหลด) รันภาพละ 3 ms
- slim_yolo_v2 ได้กรอบตรงกับ fixture จาก post-processing ของเซิร์ฟเวอร์ทุกกรอบ และ YOLO11 ได้กรอบตรงกับการคำนวณ letterbox ด้วยมือ
- โปรเจคที่ไม่มี `model.onnx` ได้ค่าคงที่แบบเดิมตั้งแต่ครั้งแรก และขึ้นข้อความเตือนครั้งเดียว
- เก็บ อ่าน และใส่ zip ของ `model.onnx` ทำงานกับ FileSystem จริงของ IDE

ยังไม่ได้ทดสอบ

- กดสวิตช์ S1 ในฉากด้วยเมาส์จริง (คลิกจาก automation ไม่ส่ง `Switch1Push`) และต่อโมดูลในฉากเข้ากับขา ทั้งสองข้อทดสอบผ่านการเรียกฟังก์ชันเดิมโดยตรงแล้ว
- AI กับภาพกล้องจริง: build เดิมส่ง `ImageBase64` หรือไม่ยังไม่รู้ และเครื่องที่ทดสอบไม่มีกล้องให้ทางสำรอง `getUserMedia`
- โมเดลที่เทรนจริงจากเซิร์ฟเวอร์ ทดสอบด้วยโมเดลสังเคราะห์ที่มีรูปร่างอินพุตและเอาต์พุตแบบเดียวกันเท่านั้น
- การดาวน์โหลด `model.onnx` จากเซิร์ฟเวอร์ Colab จริง

## ทดสอบซ้ำเทียบกับ main (2026-11-30)

รัน origin/main (b7f4150 ซึ่งยังเป็น commit ล่าสุดบน GitHub) กับ branch นี้ใน Chrome ด้วยบล็อกชุดเดียวกันบน mAI Plus และ build เดียวกัน: วนรอบตั้งสีจอแดง เขียน IO2 เปิด LED บนบอร์ด หน่วง 0.4 วินาที แล้ววาดข้อความ "hello" สีเขียว ปิด IO2 ปิด LED หน่วง 0.4 วินาที

- ทั้งสองฝั่ง Python รันใน Pyodide 0.24.1 ของหน้า IDE (`window.pyodide`) หน้า KMV ใน iframe ไม่มี Pyodide และไฟล์ใน `Build/` ไม่มีคำว่า pyodide, python, Sentis, Barracuda หรือ onnx
- main ทำให้ลูปไม่ค้างด้วยการแทนข้อความ: `while True:` เป็น `while <ธงรัน>:` ตามด้วย `await asyncio.sleep(0.005)` และ `time.sleep(x)` เป็น `await _kmv_sleep(x)` ฟังก์ชันที่มี delay จึงเป็น `SyntaxError: 'await' outside async function` (ลองแล้ว) branch นี้รันโปรแกรมเดียวกันจบ
- ข้อความบนจอ: main ขึ้น ส่วน branch นี้ไม่ขึ้น เพราะตัวแปลงส่งแค่ `SetPinState("DRAW_TEXT:...")` ซึ่ง build นี้ไม่วาด (ส่งตรงเข้า Unity แล้วทั้งบอร์ด 1 และ 2) ตัวที่วาดคือ `[ComunicationIDE].DrawText` ที่หน้าเดิมเรียกด้วย แก้ `setDrawText` ใน `kmv-page.js` ให้เรียก `DrawText` แล้ว จอสลับระหว่างสีแดงกับพื้นดำที่มี "hello" สีเขียว แบบที่บล็อกวาดข้อความทำบนบอร์ดจริง ส่วน main ค้างสีแดงกับข้อความไว้ตลอด
- `DrawText("0")` ลบข้อความ และข้อความอยู่ต่อเมื่อเปลี่ยนสีพื้น
- พิกัดของ `DrawText` บนบอร์ด 2: (0, 0) อยู่มุมล่างซ้าย (60, 60) อยู่กลางจอ (120, 120) อยู่มุมขวาบน คือตาราง 120 × 120 ที่แกน y ชี้ขึ้น ส่วนบนบอร์ด 1 ข้อความที่ (20, 100) ขึ้นที่ขอบขวาบนและล้นออกนอกจอ
- เมธอดของ `[ComunicationIDE]` ที่มีตัวรับ: `SetPinState`, `SetDisplayColor`, `DrawText`, `EnableWebcam`, `SetCameraResolution`, `CameraClose`, `SetBoardVersion` (ชื่อที่ไม่มี เช่น `SetDrawText` Unity ตอบ "does not have receiver") ตัวแปลงเรียกครบทั้ง 7 ตัวแล้ว ส่วน `GameManager`, `LoadUp`, `KMV_Webcam`, `KMV_Main` ไม่มีในฉาก (ลองซ้ำ)
- บล็อกสีจอหนึ่งบล็อกบน main ยิง `SendMessage` 32 ครั้ง และเขียนขาหนึ่งครั้ง 24 ครั้ง branch นี้ 2 และ 1 ครั้ง
- บล็อกจำแนกเมื่อโปรเจคไม่มีโมเดล: ทั้งสองฝั่งตอบ label แรกที่ 0.98 branch นี้ขึ้นข้อความเตือนด้วย
- ยังไม่ได้เห็นไฟของโมดูลที่ต่อกับขาในฉากติดด้วยตา เพราะลากโมดูลไปวางที่ขาด้วย automation ไม่ได้ (ลอง 3 วิธี) ต้องลองด้วยมือ

## สิ่งที่เจอ (2026-11-28)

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
- `workspace_server` ในเครื่องตามหลัง GitHub 29 commit แต่เซิร์ฟเวอร์บน Colab clone จาก GitHub ทุกครั้ง รุ่นบน GitHub normalize งานจำแนกภาพเป็น `(x - 127.5) / 128` ส่วนรุ่นในเครื่องใช้ค่า ImageNet ซิมจึงทำตามสิ่งที่บอร์ดป้อนให้โมเดล ไม่ใช่ตามตอนเทรน
- `classifier_runtime.py` ของ V831 ไม่ทำ softmax ค่า `probability` บนบอร์ดจึงเป็น logit สูงสุด (เกิน 1 หรือติดลบได้) ซิมทำแบบเดียวกัน ถ้าแก้บนบอร์ดให้แก้ `modelSpec` ใน `ai/vision.js` ด้วย
- softmax และวิธีย่อภาพของ `nn.Classifier.classify` บน MaixCAM มาจากเอกสาร MaixPy (`softmax=True`, `FIT_COVER`) ยังไม่ได้ยืนยันบนบอร์ด
- trainer ของ YOLO11 รับ label ที่ `main.py` เรียงแล้ว (`model_label.sort()`) และทำเป็นตัวเล็กเพื่อจับคู่กับไฟล์ annotation ลำดับ class จึงเท่ากับลำดับที่ generator ส่ง

## หลักที่ใช้

- `pins.js` เป็นที่เดียวที่แปลงชื่อขา โค้ดอื่นใช้ชื่อมาตรฐาน (PHn, IOn) อย่างเดียว
- Python ไม่รอ Unity ทุกการอ่านคืนค่าจากแคชใน `bridge.js` ทันที
- HAL คืนระดับไฟจริงที่ขาเหมือนบอร์ดจริง จึงเลิกตัด `1 - (...)` ออกจากโค้ดผู้ใช้ใน `CodeToSim` ส่วนตัวแปลงคำสั่งเดิมกลับค่าจาก `SensorInput` ของบอร์ด 1 ให้เป็นระดับไฟ ผลที่ผู้ใช้เห็นจึงเท่าเดิม
- `CodeToSim` ไม่ส่งคำสั่งไป KMV ระหว่างแปลง และส่งโค้ดให้ `kmv_sim.run` แปลง AST ใน Pyodide: ฟังก์ชันที่มี sleep หรือลูปและผู้เรียกกลายเป็น `async def`, ต้นรอบลูปตรวจปุ่มหยุด, ฟังก์ชันที่ต้องเป็นฟังก์ชันธรรมดา (callback, lambda, generator) คงเดิม
- `window.writePinToKMV` เหลือเป็นทางเข้าเดิมให้โค้ดที่ generator สร้าง ค่าเรื่องจอและกล้องข้ามไปเพราะ `display.frame` และ `camera.stream` ส่งแทนแล้ว ค่า `BOARD` และชื่อขายังใช้ได้
- ตัวแปลงคำสั่งเดิมอยู่ใน `kmv-page.js` ที่เดียว ส่งเฉพาะเมื่อสถานะเปลี่ยน และส่งไปที่เมธอดของ `[ComunicationIDE]` เท่านั้น ข้อความบนจอส่งทาง `DrawText` ซึ่งเป็นตัวที่วาดจริง คู่กับ `SetPinState("DRAW_TEXT:...")` แบบหน้าเดิม
- stop มีเหตุผลกำกับ (`user`, `end`, `error`) ตัวแปลงคำสั่งเดิมทำแบบเดิม คือกดหยุดล้างจอและกล้อง โปรแกรมจบเองล้างจอ ขาออกคงค่าไว้ทั้งสองแบบ
- โค้ดผู้ใช้รันระดับบนสุดใน namespace ใหม่ทุกรอบ ตัวแปรจึงเป็น global จริงและ `global` ในฟังก์ชันของ Blockly ใช้ได้
- AI ในซิมทำตาม runtime บนบอร์ด: V831 ใช้ค่าตั้งต้นของ runtime, MaixCAM อ่าน mean และ scale จาก `model.mud` ผลมีรูปเดียวกับ `boards/*/libs/*_runtime.py` และคืนผลล่าสุดทันที (ช้ากว่าภาพราวหนึ่งรอบการรันโมเดล) Python จึงไม่ต้องรอ
- งานหนักอยู่ใน Worker เพราะ Pyodide และ Unity ใช้ main thread และสคริปต์ที่หน้า KMV หรือ Worker โหลดตรงอยู่ใน `src/static/KMV` ซึ่งไม่ผ่าน bundler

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
| `src/engine/kmv/hal.js` | ฟังก์ชัน `window.kmv.*` ที่ Python เรียก รวม `ai_load`, `ai_classify`, `ai_detect` และ `writePinToKMV` เดิม |
| `src/engine/kmv/display.js` | แปลงภาพจาก Python เป็น `display.frame` พื้นสีหรือกล้องพร้อม ops |
| `src/engine/kmv/camera.js` | เก็บภาพล่าสุดจาก `camera.frame` และเปิด webcam เองเมื่อไม่มีภาพ |
| `src/engine/kmv/buzzer.js` | เสียง buzzer ด้วย Web Audio ย้ายมาจาก `simulator.js` |
| `src/engine/kmv/ai/vision.js` | `VisionRuntime`: โหลด `model.onnx` เข้า worker, ส่งภาพล่าสุด, เก็บผลล่าสุด, `modelSpec` ตามบอร์ด |
| `src/engine/kmv/ai/decode.js` | softmax, NMS, ถอดผล YOLO11 และ slim_yolo_v2, แปลงพิกัดกลับเป็นภาพของโค้ด |
| `src/engine/kmv/py/kmv_hal.py` | mock ของ `maix`, `v831adc`, `machine`, `msa311`, `servo`, `os.system`, sysfs LED ที่เรียก `js.kmv` |
| `src/engine/kmv/py/kmv_ai.py` | `classifier_runtime`, `detector_runtime` ที่เรียก `js.kmv.ai_*` และ `voice_runtime` ค่าคงที่ |
| `src/engine/kmv/py/kmv_sim.py` | แปลง AST ของโค้ดผู้ใช้แล้วรัน (แทน regex เดิมใน `CodeToSim`) |
| `src/engine/kmv/devtools/protocol-test.html` | หน้าทดสอบโปรโตคอลสำหรับ NECTEC ใช้ได้เฉพาะ `npm run dev` |
| `src/engine/kmv/__tests__/` | ทดสอบด้วย `node --test` และ `python3` ไม่เพิ่ม dependency รวม fixture ของ slim_yolo_v2 และสคริปต์สร้าง |
| `src/engine/model-formats/sim-onnx.js` | ดาวน์โหลด เก็บ และใส่ zip ของ `model.onnx` |
| `src/static/KMV/kmv-page.js` | ฝั่งหน้า KMV: รับ v1 จาก IDE, ส่ง `OnIdeMessage` หรือแปลงเป็นคำสั่งเดิม, รับฟังก์ชันที่ Unity เรียกแล้วส่ง v1 กลับ |
| `src/static/KMV/kmv-vision-worker.js` | Worker ที่รัน onnxruntime-web และ preprocess (stretch, letterbox, cover) |

ไฟล์เดิมที่แก้

| ไฟล์ | หลังแก้ |
|---|---|
| `src/store/simulator.js` | เหลือ Pyodide, โหลด HAL, `CodeToSim`, รัน หยุด พัก สเต็ป และแหล่ง `model.onnx` ของโปรเจคให้ AI |
| `src/components/SimulatorController.vue` | `<script setup>` สร้าง iframe, `kmvBridge.attach`, ส่ง config จาก `workspaceStore.currentBoard` |
| `src/pages/index.vue` | ฟัง `ui.run` และ `ui.stop` จาก bridge แทน `window.runBlocklyFromSim` และ `KMV_RUN_CODE` |
| `src/static/KMV/index.html` | ตัวโหลด Unity, DOM เดิม และ `<script src="kmv-page.js">` |
| `src/store/server.js`, `src/store/workspace.js` | ดาวน์โหลด `model.onnx` ตามหลังโมเดลของบอร์ด และเก็บลง FS |
| `src/services/ProjectIOService.js`, `src/engine/model-formats/base.js` | ใส่และอ่าน `model.onnx` ใน zip, ลบไฟล์เก่าเมื่อได้โมเดลใหม่ |
| `boards/*/blocks/generators_ai.js` | ตัวเลือก class id และลำดับ label |
| `vite.config.js` | ไม่ให้ auto-import แตะ `src/static` |
| `package.json` | เพิ่ม `npm run test:kmv` |

## ลำดับงานและเกณฑ์ผ่าน

1. `protocol.js`, `pins.js`: ทดสอบการแปลงชื่อขาทุกค่าใน dropdown ของสองบอร์ด (ดึงจาก `blocks_gpio.js`) และคีย์รวมค่าซ้ำ
2. `bridge.js`, `kmv-page.js`: ทดสอบด้วย window ปลอม ว่าเขียนขาหนึ่งครั้งได้ `SendMessage` หนึ่งครั้ง, ค่าที่เขียนซ้ำในเฟรมเดียวเหลือค่าล่าสุด, ไม่ได้ ready จาก Unity ภายในเวลาที่กำหนดแล้วเป็นโหมด v0, ฟังก์ชันเดิมที่ Unity เรียกออกมาเป็นข้อความ v1
3. HAL: ทดสอบ mock ด้วย CPython และ `js` ปลอม ให้ครอบคลุมโค้ดที่ generator ของสองบอร์ดสร้าง
4. `display.js`: ภาพพื้นสี, ภาพกล้อง, ข้อความหลายชิ้น, `draw_rectangle` สองมุมของ V831, สี่เหลี่ยมทึบเต็มจอกลายเป็นพื้นสี
5. `camera.js`: ภาพจาก `camera.frame` และจาก `ImageBase64`, ทางสำรองเปิดเมื่อมีผู้ใช้ภาพและไม่มีภาพเกิน 2 วินาที
6. AI: preprocess ตรงกับค่าที่คำนวณได้, ตัวถอด slim_yolo_v2 ตรงกับ post-processing ของเซิร์ฟเวอร์, YOLO11 ตรงกับ letterbox, ผลมีรูปเดียวกับ runtime ของแต่ละบอร์ด, โปรเจคไม่มีโมเดลได้ค่าคงที่
7. ทดสอบรวมใน browser: `vite` บนเครื่อง, เปิด KMV ทั้งสองบอร์ด, รันโปรแกรมตัวอย่าง (ไฟขา, สวิตช์, เซอร์โว, buzzer, จอสี, ข้อความ, กล้อง, AI) แล้วดู log `SendMessage` จาก `?kmv_debug=1`
8. `npx eslint` เฉพาะไฟล์ที่แก้ และ `npm run i18n:check -- --strict`

## ไม่ทำใน branch นี้

- landmark ในซิม (ขั้น 8) ทำแล้วใน branch `feat/landmark-browser-training` ซึ่งแตกจาก branch นี้
- เสียงในซิม (ตัวเลือก A) `voice_runtime` ยังคืนค่าคงที่
- ลบ `js.writePinToKMV` ออกจาก generator ต้องคุยกับ NECTEC ก่อน
- บล็อกจาก plugin (I2C, SHT31, iKB-1, MQTT, NETPIE)
- แก้ `classifier_runtime.py` ของ V831 ให้ทำ softmax ต้องทดสอบบนบอร์ดก่อน

## คำถามเพิ่มสำหรับ NECTEC วันจันทร์

- ข้อความ `run` ของ v1 ต้องพาฉากเข้าโหมดรันด้วย เพราะตอนนี้รันจาก IDE แล้วจอกับขาออกไม่แสดงจนกว่าจะกดปุ่มในฉาก
- KMV ไม่มี PH0 และ PH1 ตั้งใจหรือไม่ ถ้าตั้งใจ ควรซ่อนสองขานี้จากบล็อกตอนใช้ซิม
- ไฟ LED TX, RX, SCK, SDA (PH9–PH12) ต้องส่งชื่ออะไร
- `DrawText` ของ build เดิมใช้ตาราง 120 × 120 ที่จุดกำเนิดอยู่มุมล่างซ้าย (วัดบนบอร์ด 2) ไม่ตรงกับพิกเซลของจอที่บล็อกใช้ และบนบอร์ด 1 ข้อความล้นออกนอกจอ จะแก้ที่ Unity หรือให้หน้าเว็บแปลงพิกัด v1 ใช้พิกเซลของจอ
- เปลี่ยนบอร์ดตอนอยู่ในโหมดรันแล้ว Unity เรียก `onSimRunButtonPressed` เอง ตั้งใจหรือไม่
- stop จากการกดหยุดกับโปรแกรมจบเองควรต่างกันไหม แผนนี้คงขาออกไว้ทั้งสองแบบเหมือนตอนนี้
- หลัง merge ใครแก้ `simulator.js`, `SimulatorController.vue`, `index.html`
- `ImageBase64` ส่งภาพทุกเฟรมตอนเปิด webcam หรือไม่ เป็น JPEG หรือ PNG และมีส่วนหัว `data:` ไหม
- v1 ต้องส่ง `camera.frame` ที่ขนาด `w × h` ตาม `camera.stream` เพราะ AI แปลงพิกัดกรอบจากขนาดภาพนี้ และต้องวาด `rect` ใน `display.frame` ได้ ไม่อย่างนั้นกรอบที่ตรวจจับได้ไม่ขึ้นบนจอ (build เดิมวาดได้แค่ข้อความ)
