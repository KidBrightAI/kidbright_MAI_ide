# KidBright mAI IDE

**KidBright mAI (Micro AI) IDE** -- web-based integrated development environment for KidBright mAI and mAI Plus boards. Users author logic using **Blockly** visual programming, generate Python code, train AI models via Google Colab, and deploy to hardware -- all from the browser.

---

## Version

Current release: **1.3.1** (2026-11-17). Live at <https://kidbright-mai.web.app>.

### 1.3.1 — if/elif ที่เทียบผลการจำแนกภาพหรือเสียงเลือก branch ถูกต้อง

**Fixed**
- **if/elif ที่เทียบผลการจำแนกภาพหรือเสียงทำงานแต่ branch แรก** block ผลการจำแนกคืนค่าแบบมีเงื่อนไข แต่ IDE ไม่ใส่วงเล็บเมื่อนำไปเทียบ Python จึงตีความว่าเงื่อนไขเป็นจริงทุกครั้งที่โมเดลตอบ ไม่ว่าจะตอบคลาสไหน เป็นมาตั้งแต่ 1.1.0 บน mAI Plus (ภาพและเสียง) และ mAI (ภาพ) ตอนนี้ IDE ใส่วงเล็บให้แล้ว โปรเจคเดิมไม่ต้องแก้ แค่อัปโหลดโปรแกรมขึ้นบอร์ดใหม่

  ตรวจสอบ: สร้างโค้ดจาก block จริงของทั้งสองบอร์ดแล้วรันด้วย Python โดยจำลองผลจากโมเดล ผลแต่ละคลาสเข้า branch ของตัวเอง คลาสอื่นและกรณียังไม่มีผลเข้า else

### 1.3.0 — บอร์ดจำลอง KMV, หน้าจอสองภาษาไทย/อังกฤษ และ block วาดภาพที่ไม่หยุดเมื่อได้ค่าทศนิยม

**Added**
- **บอร์ดจำลอง KMV จากทีม NECTEC** ปุ่ม KMV บนแถบด้านบนเปิดหน้าต่างบอร์ด KidBright จำลอง โปรแกรม Blockly รันในเบราว์เซอร์ด้วย Python บน WebAssembly แล้วแสดงผลกับไฟ จอแสดงผล buzzer มอเตอร์ เซอร์โว และเซนเซอร์บนบอร์ดจำลอง พร้อมไฮไลต์ block ที่กำลังทำงาน สลับเต็มจอหรือแบ่งจอได้ ใช้ทดลองโปรแกรมได้โดยไม่ต้องมีบอร์ดจริง ต้องต่ออินเทอร์เน็ตเพราะโหลดตัวรัน Python จาก CDN
- **หน้าจอ IDE ภาษาไทยและอังกฤษ** ปุ่มเลือกภาษาอยู่ข้างเลขเวอร์ชันบนแถบด้านบน ครอบคลุมเมนู dialog ข้อความแจ้งเตือน คำแนะนำแต่ละขั้น หน้าออกแบบโมเดล และข้อความบน block ของทั้งสองบอร์ดและปลั๊กอินทุกตัว ครั้งแรกเลือกตามภาษาของเบราว์เซอร์และจำค่าที่เลือกไว้ การสลับภาษาจะโหลดหน้าใหม่โดยโปรเจคที่เปิดอยู่ไม่หาย

**Fixed**
- **block วาดภาพบน mAI Plus ทำให้โปรแกรมหยุดเมื่อได้ค่าทศนิยม** maix.image รับพิกัด ขนาด และความหนาเป็นจำนวนเต็มเท่านั้น แต่การหารใน block ได้ทศนิยมเสมอ เช่น การหาจุดกึ่งกลางของวัตถุที่ตรวจจับได้ โปรแกรมจึงหยุดด้วย TypeError ทันทีที่ block ทำงาน ตอนนี้ block วาดข้อความทั้งสองแบบ เส้น สี่เหลี่ยม วงกลม วงรี กากบาท ลูกศร วางภาพ crop resize สร้างภาพใหม่ และสร้างภาพจาก bytes ปัดค่าเป็นจำนวนเต็มให้เอง
- **block วาดข้อความในหมวดรูปภาพทำให้โปรแกรมหยุดด้วย NameError** เมื่อภาพมาจากกล้องโดยตรง เพราะ block ไม่ได้ import โมดูล image ของ maix ทั้งที่ใช้กำหนดสี
- **ชื่อบอร์ดที่มุมล่างซ้ายบังหมวดสุดท้ายของ toolbox** ย้ายไปอยู่มุมล่างขวาร่วมกับปุ่ม undo/redo และเทอร์มินัล

**Changed**
- ไฟล์ zip ในหน้า release ใหญ่ขึ้นจากราว 4 MB เป็นราว 22 MB เพราะรวมไฟล์ของ KMV
- CI ตรวจว่าข้อความทุกชิ้นมีครบทั้งสองภาษาก่อน build

  ตรวจสอบ: block วาดข้อความทดสอบบนบอร์ด uAI Plus จริง โค้ดจากเวอร์ชันก่อนหยุดด้วย TypeError ส่วนเวอร์ชันนี้รันจนจบ · block วาดอื่นตรวจด้วยโค้ดที่ IDE สร้างจริง รันกับโมดูลจำลองที่บังคับชนิดตามเอกสาร MaixPy · KMV เปิดและโหลดบอร์ดจำลองได้บน production build · สลับภาษาทดสอบใน browser ทั้งสองภาษา

### 1.2.5 — หน้าเก็บเสียงบน mAI Plus เปิดไมค์ได้แม้มีโปรแกรมอื่นถืออยู่ และบอกสาเหตุเมื่อล้มเหลว

**Fixed**
- **หน้าเก็บเสียงบนบอร์ด V2 ขึ้น "Connect board to record" ทันทีทั้งที่บอร์ดต่ออยู่** เกิดเมื่อหน้าเก็บเสียงเป็นหน้าแรกที่เชื่อมต่อบอร์ดหลังโหลดเว็บ `connect()` ของ websocket-shell คืนค่าทันทีในจังหวะเดียวกับที่ส่งคำถาม version ไปบอร์ด ตัวอัดเสียงจึงเช็ค capability `tcp_relay` ตอนที่ยังว่างเปล่าแล้วยอมแพ้ กด Connect Board ซ้ำถึงจะผ่าน ตอนนี้ connect รอคำตอบก่อนคืนค่า และผู้เรียกที่มาซ้อนระหว่างเชื่อมต่อจะได้ promise เดียวกัน
- **อัดเสียงเพิ่มไม่ได้หลังรันโค้ดที่ใช้โมเดลเสียง หรือเมื่อมีแอป auto start ที่ใช้ไมค์** ALSA บน MaixCAM เปิด capture ได้ทีละโปรแกรม เดิม `voice_stream.py` เปิดไมค์ไม่ได้ก็ตายเงียบ ๆ และ IDE ส่งได้แค่ Ctrl-C ไปที่ shell ของตัวเอง จึงปลดไมค์จากสคริปต์ที่ค้างจาก connection ก่อน หรือจากแอปที่ launcher รันตอนบูตไม่ได้ ตอนนี้ daemon ไล่หาโปรแกรมที่ถือ `/dev/snd/pcmC*c` ผ่าน /proc ส่ง SIGTERM แล้ว SIGKILL ถ้ายังไม่ปล่อยภายใน 1 วินาที ลองเปิดใหม่ได้สูงสุด 6 ครั้ง และฆ่า voice_stream ตัวเก่าที่ค้างอยู่เอง
- **ปุ่มอัดเปิดก่อนที่บอร์ดจะได้ไมค์จริง** daemon ส่ง `#ready` หลังถือไมค์ได้แล้วเท่านั้น IDE รอข้อความนี้ไม่เกิน 15 วินาทีก่อนเปิดปุ่ม และรอให้ script sync เขียน `voice_stream.py` เสร็จก่อนสตาร์ท จึงไม่รันไฟล์ที่ยังเขียนไม่ครบหลังอัปเดต IDE

**Changed**
- ทุกทางที่เริ่มไมค์ล้มเหลว IDE อ่าน 3 บรรทัดท้ายของ `/tmp/voice_stream.log` จากบอร์ดมาแสดงใน toast เช่น "Device or resource busy" พร้อม pid และคำสั่งของโปรแกรมที่ถือไมค์ กรณี ws_shell บนบอร์ดเก่ากว่า 1.3.0 จะบอกเวอร์ชันและให้รีสตาร์ทบอร์ด ข้อความใต้ปุ่มอัดแยก "Microphone unavailable, press Connect Board to retry" ออกจาก "Connect board to record"
- `voice_stream.py` ของ mAI Plus เป็น 1.1.0 IDE sync ให้อัตโนมัติตอน connect ครั้งถัดไป ไม่ต้องรีสตาร์ทบอร์ด

  ตรวจสอบด้วยการไล่โค้ดและ build เท่านั้น ยังไม่ได้ทดสอบบนบอร์ดจริงในรอบนี้ เคสที่ควรลองคือ เปิดหน้าเก็บเสียงเป็นหน้าแรกหลังโหลดเว็บ · รันโค้ดเสียงแล้วเข้าหน้าเก็บเสียงโดยไม่กด Stop · ตั้งแอปเสียงเป็น auto start แล้วเข้าหน้าเก็บเสียงหลังรีสตาร์ท

### 1.2.4 — บล็อกควบคุมไฟบนบอร์ด mAI Plus และหลอด RGB ภายนอก

**Added**
- **บล็อกควบคุมไฟบนบอร์ด** สั่งเปิด/ปิดไฟดวงบนบอร์ด mAI Plus ได้จากโปรแกรมของผู้ใช้ ไฟดวงนี้เป็นอุปกรณ์ชนิด `leds-gpio` ซึ่งไดรเวอร์ของเคอร์เนลเป็นเจ้าของขาสัญญาณ จึงควบคุมผ่าน `/sys/class/leds/led-user/brightness` แทนการเรียก `maix.gpio` โดยตรง generator จะปิด kernel trigger เดิม (ค่าโรงงานคือ `activity`) หนึ่งครั้งก่อนเขียนค่า และบีบค่าที่ผู้ใช้ใส่ให้อยู่ในช่วง 0-255 เสมอ · เป็นไฟติด/ดับตามฮาร์ดแวร์ ไม่ใช่ไฟหรี่ระดับได้

**Fixed**
- **บล็อก RGB LED สร้างโค้ดไม่ได้มาตั้งแต่ต้น** ทั้ง `maixpy3_gpio_rgb` และ `maixpy3_gpio_rgb_hex` มีเพียงนิยามบล็อก ส่วน generator ยังเป็น `TODO` ที่คืนค่าสตริง `'...'` ซึ่งรันไม่ได้ บล็อกทั้งสองจึงถูกปิดไม่ให้แสดงในกล่องเครื่องมือ ตอนนี้ generator สร้างโค้ด Python ที่ใช้งานได้จริงแล้ว และเปิดบล็อกกลับเข้ากล่องเครื่องมือ พร้อมเพิ่มช่องให้ผู้ใช้เลือกขาที่ต่อหลอดแต่ละสีได้เอง (ค่าเริ่มต้น R=IO2, G=IO3, B=IO4)

  หลอดภายนอกสั่งงานแบบติด/ดับต่อสี (ค่าตั้งแต่ 128 ขึ้นไปถือว่าติด) ไม่ได้ไล่ระดับความสว่างด้วย PWM เพราะในชุดขาที่ผู้ใช้ต่อได้ (IO2-IO8) มีเพียง IO7 ที่ต่อกับ PWM ของชิป ส่วนช่อง PWM อื่นถูกใช้โดยพอร์ตคอนโซลและช่อง SD card ไปแล้ว ขณะที่หลอด RGB ต้องใช้สามขาพร้อมกัน

  ทดสอบบนบอร์ดจริง: ไฟบนบอร์ดสั่ง 255/0/128 แล้วอ่านค่ากลับได้ตรงทุกค่า ค่าเกินขอบเขต 999 และ -5 ถูกบีบเป็น 255 และ 0 ตามลำดับ · หลอดภายนอกสั่งสีแล้วอ่านสถานะขาสัญญาณกลับมาตรงทุกครั้ง และใช้สามบล็อกร่วมกันในโปรแกรมเดียวได้โดยไม่สร้างตัวแปรซ้ำ · ยังไม่ได้ทดสอบกับหลอด RGB จริงเพราะไม่มีอุปกรณ์หลอดมาต่อ

### 1.2.3 — บอร์ด mAI Plus ตอบผลของสิ่งที่เพิ่งป้อนเข้าไป ไม่ใช่ของครั้งก่อน

**Fixed**
- **โมเดลบนบอร์ด V2 ตอบผลของการเรียกครั้งก่อนหน้า และการเรียกครั้งแรกได้ค่าว่าง** ทั้งสาม runtime (`voice_runtime`, `classifier_runtime`, `detector_runtime`) สร้างโมเดลด้วย `dual_buff=True` ซึ่งทำ pipelining บน NPU อาการนี้มองไม่เห็นในลูปกล้องที่ประมวลผลต่อเนื่อง เพราะช้าไปหนึ่งเฟรมไม่มีใครสังเกต แต่พังสนิทกับการใช้งานแบบครั้งเดียวจบ เช่น พูดหนึ่งคำแล้วรอผล หรือกดถ่ายรูปแล้วให้ทาย ซึ่งจะได้คำตอบของสิ่งที่ทำครั้งที่แล้ว จากมุมผู้ใช้มันดูเหมือนโมเดลทายมั่วทั้งที่โมเดลถูกต้อง

  วัดบนบอร์ดจริง: เสียง 30 คลิป เปิดโหมดนี้ได้ "ถูก" 29/30 แต่คำตอบตรงกับคลิปก่อนหน้า 29 จาก 29 ครั้งและคลิปแรกความมั่นใจ 0.00 · ปิดแล้วได้ 30/30 · ภาพสลับสองแบบ เปิดได้ผลของภาพก่อนหน้าตลอด ปิดแล้วตรงกับภาพที่ป้อนทุกครั้ง · ตรวจจับวัตถุ เปิดแล้วครั้งแรกไม่เจออะไรทั้งที่ในภาพมีวัตถุ ปิดแล้วเจอตั้งแต่ครั้งแรก

  การปิดโหมดนี้ไม่ได้ทำให้ช้าลง วัดได้ 11.07 ms ต่อครั้ง (90 fps) เทียบกับ 12.96 ms (77 fps) เพราะจุดที่เรียกใช้ล้วนรอผลทันทีอยู่แล้ว ไม่มีงานอื่นให้ทำคาบเกี่ยว

### 1.2.2 — Voice classification บนบอร์ด mAI Plus ใช้งานได้จริง

**Fixed**
- **โมเดลเสียงบนบอร์ด V2 ทายมั่วเหมือนเดาสุ่ม** เกิดจากภาพ spectrogram ที่ใช้ตอนเทรนกับตอนใช้งานไม่ตรงกันสองจุด จุดแรก ฝั่งเทรน (`regen_melspec.py` ของ repo server) คำนวณขาดไปหนึ่งเฟรม ทำให้คอลัมน์สุดท้ายค้างเป็นศูนย์แล้วไปกวนการปรับสเกลของทั้งภาพ จุดที่สอง บอร์ดอัดเสียงตามเลขที่กรอกในบล็อกแทนที่จะอัดตามความยาวที่โมเดลเทรนมา พอไม่ตรงกันเสียงจะถูกบีบตามแกนเวลาจนโมเดลอ่านไม่ออก ตอนนี้ `voice_runtime` ถามความยาวจากตัวโมเดลเองผ่าน `Classifier.input_width()` แล้วตัดช่วงที่ดังที่สุดให้พอดี วัดบนบอร์ดจริง: อัด 3 วินาทีกับโมเดลที่เทรนด้วยคลิป 1 วินาที เดิมได้ 33% (เท่าเดาสุ่มของงาน 3 คลาส) ตอนนี้ได้ 100%
- **ตัวเลื่อนตั้งระดับเสียงในหน้าเก็บข้อมูลไม่มีผล** ตั้งต่ำหรือสูงก็เริ่มอัดทันทีเหมือนกัน เพราะตัวเลื่อนใช้ช่วง 1-255 แต่บอร์ดวัดความดังด้วย `audioop.rms()` ที่มีช่วง 0-32768 ค่าสูงสุดที่ตั้งได้จึงเป็นเพียง 0.78% ของสเกลจริง ต่ำกว่าเสียงห้องทั่วไป ตอนนี้ตัวเลื่อนใช้หน่วยเดียวกับบอร์ด แสดงตัวเลขที่ตั้งไว้ และแสดงระดับเสียงสด ๆ ให้เทียบขณะปรับ แก้ทั้ง `AdbSoundCapture` (V1) และ `WsShellSoundCapture` (V2)

**Added**
- เพิ่มขาที่ใช้กับ Servo บนบอร์ด mAI Plus

### 1.2.1 — Object Detection N==4 fix + plugin board filter + small fixes

**Fixed**
- **YOLO11 Object Detection N==4 crash on MaixCAM.** Trained models with exactly 4 classes raised `Invalid arguments: Tensors get tensor idx error` (`-404232217`) on the second inference call. Verified the bug reproduces only at N=4 across multiple unrelated datasets; N=2/3/5/80 work cleanly. Server now pads the sigmoid output to C=5 with an all-zero channel via ONNX `Concat` (guarded by `num_classes == 4` only); the on-board `detector_runtime` filters the placeholder class so user code is unaffected. Tracked at [ide#1](https://github.com/KidBrightAI/kidbright_MAI_ide/issues/1) / [server#3](https://github.com/KidBrightAI/kidbright_MAI_server/issues/3) pending an upstream MaixCAM fix.
- Object Detection block "get attribute" dropdown — the `class id` row had display label and internal value swapped, so selecting "class id" emitted the literal string `"class_id"` instead of binding the class index.
- Generators ลดจำนวนทศนิยมที่ generate ใน GPIO block + SHT31_uAiP block — generated Python อ่านง่ายขึ้น

**Changed**
- Plugins ประกาศบอร์ดที่รองรับผ่าน field `boards: [...]` ใหม่ใน `index.js` (I2C, SHT31, SHT31_pylibi2c, SHT31_uAiP, iKB1, iKB1_uAiP — ปัจจุบันทั้งหมด `kidbright-mai`). Toolbox จัด section ตามด้วย
- ลบ `plugins/DHT11/` ที่ไม่ได้ใช้งานออก (5 ไฟล์, 122 บรรทัด) — V2-side DHT11 มี implementation ที่ path อื่นอยู่แล้ว

### 1.2.0 — Board image import + capture connection widget + script-sync registry

**Added**
- `BoardImagePicker` component: นำเข้ารูปภาพจากบอร์ดเข้า dataset ของ Image Classification / Object Detection. รองรับ list/grid view, thumbnail lazy-load (ใช้ `.thumbnail/` ของ MaixCAM camera-app), multi-select ข้ามโฟลเดอร์. Default path คือ `/maixapp/share/picture/` (V2) / `/root` (V1).
- `BoardConnectionStatus` widget ใน Image Classification + Object Detection capture pages, สอดคล้องกับ Voice Classification ที่มีอยู่แล้ว. Auto-connect on mount: V2 ผ่าน wss แบบเงียบ, V1 fall back ไปปุ่มเมื่อ WebUSB ต้องการ user gesture.
- IC import dialog: tab "เครื่อง PC" / "บอร์ด". OD import dialog: tab ที่ 4 "BOARD" คู่กับ IMAGE / PASCAL VOC / KidBright AI.
- V1 (`web-adb`) ได้ `readFile()` ที่คืน Blob เพื่อ parity กับ V2 (รองรับ flow import-from-board ของ V1 ด้วย).
- README Troubleshooting section: บันทึกข้อจำกัด firmware ของ CVITEK ที่ทำให้หน้าจอบอร์ดอาจปรากฏข้อความ "open display failed" เมื่อสลับหน้า capture เร็ว ๆ พร้อมวิธีแก้ไข (รีสตาร์ทบอร์ด).

**Changed**
- Script-sync rewrite: เปลี่ยนจาก size-based dedup เป็น hash-driven registry ที่ `/root/.kbmai_scripts.json` บนบอร์ด. ไฟล์จะถูก upload ก็ต่อเมื่อ hash ต่างจากที่ registry บันทึกไว้ (one-shot per version), เขียนแบบ atomic ผ่าน `<dest>.tmp` + `mv`, normalise CRLF → LF ทั้งสองฝั่งก่อน hash. แต่ละบอร์ดประกาศ manifest ผ่าน `managedScripts` ใน `index.js`. `S99ws_shell` (init.d script) อยู่ในระบบแล้ว — Vite glob ขยายให้รับไฟล์ init.d-style.
- `BoardConnectionStatus` แสดงคำแนะนำสั้น ๆ ใต้ปุ่ม Connect Board ชี้ผู้ใช้ V2 ไปรีสตาร์ทบอร์ดเมื่อพบปัญหา display ที่กล่าวข้างต้น.

**Fixed**
- `_uploadBoardScripts` ของ V2 throw `ReferenceError: useWorkspaceStore is not defined` เพราะ import หาย — บั๊กเดิมที่เพิ่งโผล่เพราะ auto-connect ทำให้ใช้งานบ่อยขึ้น.
- Upload icon ค้างที่ "Upload" แทนที่จะเปลี่ยนเป็น "Stop" สำหรับ script ที่รันนาน. Watcher เดิมจับ marker ใน PTY echo ของ command line ทำให้ fire ก่อน script เริ่มทำงานด้วยซ้ำ. Fix แยก marker ผ่าน shell variable expansion เพื่อให้ literal เต็ม ๆ ปรากฏเฉพาะใน output ของ shell ตอน runtime ไม่อยู่ใน command line.

### 1.1.4 — Object Detection annotate quality-of-life + CI release

**Fixed**
- `VueCropRect` resize / move handles tracked the cursor through the same accumulated `e.movementX` drift that 1.1.3 fixed for `VueCrop`. Switched to absolute `clientX/Y` deltas (cached per-tick via `lastClientX/Y`), so handles stop drifting under fast motion.
- `ImageDatasetList`'s window-bound A/D + ArrowLeft/Right shortcut hijacked typing in label inputs (typing "Apple" steered the dataset list instead). Now bails when the event target is an `<input>`, `<textarea>`, or contenteditable surface.

**Changed**
- New `.github/workflows/release.yml`: pushing a `vX.Y.Z` tag now triggers CI to build, deploy to Firebase Hosting, and create the GitHub release automatically. Local `/deploy` flow shrinks to bump → commit → push → tag → push-tag.

### 1.1.3 — Object Detection annotate: rect tracks the cursor

**Fixed**
- `VueCrop` (Object Detection annotate): drawing a new bbox under fast mouse motion left a permanent gap between the cursor and the rect's far corner. Root cause was `doDrag` accumulating `e.movementX` / `e.movementY`; Chrome coalesces `mousemove` events under fast motion so the summed deltas undershoot the cursor's real position. Switched to absolute `e.clientX/Y` -> drawPanel-local on every tick — robust against missed events and sub-pixel deltas. (`VueCropRect`'s resize / move handles still accumulate `movementX` and may show the same drift; tracked as a follow-up.)

### 1.1.2 — project-type label backfill for existing users + SHT31 block

**Added**
- mAi Plus SHT31 sensor block (commit `353ec80`).

**Fixed**
- 1.1.1 fixed `NewModelDialog` so newly-created projects get a real `projectTypeTitle`, but existing users had `projectTypeTitle = null` already persisted in localStorage from before the fix — Pinia's persisted state stuck around so they kept seeing the "ไม่ได้เลือกประเภทโปรเจค" header even after the upgrade. `SidePanel` now falls back to `workspaceStore.extension?.name` (which was always persisted correctly) so returning users see the right title without having to delete + recreate the project.

### 1.1.1 — voice get_rms + project-type label

**Fixed**
- mAI Plus voice `get_rms` block: emitted literal `0` because `voice_runtime.Model` never kept a mic stream around outside of `classify()`. Added a lazy-opening `get_rms()` helper that returns `audioop.rms()` of one period (~23 ms) so threshold-trigger loops work like they do on V1.
- Model designer side panel header always read "ยังไม่ได้เลือกประเภทโปรเจค" even right after picking a model type. `NewModelDialog` was reading `.name` on a Vue `computed()` Ref (auto-unwrap is template-only, plain JS gets `undefined`); switched to `.value.name`.

**Changed**
- `/deploy` slash command (`.claude/commands/deploy.md`) gained a Tag + GitHub release step — every release now annotates a `vX.Y.Z` tag and posts the README's section as a GitHub release body.

### 1.1.0 — mAI Plus: WiFi + voice + auto-sync

**Added**
- mAI Plus (CV181x) WiFi support — scan / status / connect via wpa_cli wrappers in `ws_shell.py` 1.3.0; state auto-syncs on IDE connect; SSID + IP shown in the Header tooltip.
- mAI Plus voice classification end-to-end:
    - Inference: `voice_runtime.py` wraps `maix.nn.Classifier(.mud)` over the CV181x NPU (~1-3 ms forward, ~3000× faster than the numpy fallback).
    - Training-time capture: `WsShellSoundCapture.vue` talks to the on-board `voice_stream.py` daemon through a new generic `tcp_relay` command in ws_shell, replacing the V1-only ADB TCP forwarding.
    - Server (`kidbright_MAI_server`) compiles voice CNN to cvimodel via tpu-mlir with the trainer's actual mean/scale (not the leftover ImageNet defaults) and auto-detects the input W from the dataset wavs.
- mAI Plus board script auto-sync — every IDE connect rewrites `/root/scripts/*.py` plus `ws_shell.py` and `S99ws_shell` from the bundled `boards/kidbright-mai-plus/scripts/`. Outdated boards self-update without `deploy_services.bat`. A toast nags for a board reboot when the new files include something that needs a restart to take effect.

**Fixed**
- Voice capture artifacts (`kbvoice.wav`, `waveform.png`, `mfcc.png`) now write to `/root/` instead of `/` (ws_shell's pty inherits cwd=/ from S99 init, not /root).
- TCP relay chunk parser splits on `#` so coalesced messages like `#process_start#process_stop` aren't dropped.
- `readFile` fails fast on missing files instead of waiting out the 60 s safety timeout.
- `voice_stream.py` uses `SO_REUSEADDR` and exits hard on bind failure (no more silent ephemeral-port fallback).

**Changed**
- File explorer dialog rewrite (cleaner state machine, fewer race conditions).
- mAI Plus voice route in `model-formats/registry.js` is now `Cvimodel` (was `NumpyFp32` — the numpy path was a stopgap before the cvimodel pipeline came online).
- `deploy_services.bat` rewritten as initial-setup-only — the IDE handles ongoing updates.

### 1.0.0

Initial release.

---

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Framework | Vue 3 (Composition API) + Vite |
| UI | Vuetify 3 (Material Design) |
| State Management | Pinia (with localStorage persistence) |
| Routing | Vue Router 4 (file-based via vite-plugin-pages) |
| Visual Programming | Blockly 10 |
| AI Model Designer | BaklavaJS (node-based graph editor) |
| Terminal | xterm.js |
| Browser Inference | TensorFlow.js (Web Worker) |
| Deployment | Firebase Hosting |
| Device Comms | WebUSB/ADB, WebSocket, WebSocket-Shell |

---

## Project Structure

```
workspace_ide/
├── boards/                        # Hardware board definitions
│   ├── kidbright-mai/             #   MaixII board (NCNN, web-adb protocol)
│   │   ├── index.js              #     Board metadata, protocol, block list
│   │   ├── main.py               #     Python code template (##{main}## placeholder)
│   │   ├── toolbox.js            #     Blockly toolbox categories
│   │   ├── workspace.json        #     Default Blockly workspace
│   │   ├── blocks/               #     Block definitions + Python generators
│   │   │   ├── blocks_basic.js   blocks_camera.js   blocks_display.js
│   │   │   ├── blocks_image.js   blocks_gpio.js     blocks_pin.js
│   │   │   ├── blocks_ai.js     blocks_maix_v4.js
│   │   │   ├── generators_basic.js  generators_camera.js  generators_display.js
│   │   │   ├── generators_image.js  generators_gpio.js    generators_pin.js
│   │   │   └── generators_ai.js
│   │   ├── libs/                 #     Python libraries deployed to board
│   │   ├── examples/             #     Example projects (workspace.json per example)
│   │   └── scripts/              #     MJPEG server, RPyC integration
│   │
│   └── kidbright-mai-plus/        #   MaixCAM CV181x board (cvimodel, websocket-shell)
│       ├── (same structure as above)
│       ├── cert.pem / key.pem    #     TLS certificates for wss:// connection
│       └── maix_stream.py        #     Camera streaming service
│
├── extensions/                    # AI/ML pipeline subsystems
│   ├── ImageClassification/
│   │   ├── config.js             #     Extension metadata + instruction pointers
│   │   ├── model-graph.json      #     Default BaklavaJS graph (MobileNet-100)
│   │   ├── classify.worker.js    #     TF.js Web Worker for browser inference
│   │   ├── Components/           #     Capture.vue, Annotate.vue, Train.vue
│   │   ├── Instructions/         #     Step-by-step Thai instructions per stage
│   │   └── Blocks/               #     Blockly blocks + toolbox for browser inference
│   │
│   ├── ObjectDetection/
│   │   ├── config.js             #     Extension metadata
│   │   ├── model-graph.json      #     Default graph (YOLO)
│   │   ├── detection.worker.js   #     TF.js Web Worker with YOLO post-processing
│   │   ├── Utils/yolo.js         #     YOLO head decode, box correction, NMS
│   │   ├── Components/           #     Capture.vue, Annotate.vue (bounding box), Train.vue
│   │   ├── Instructions/
│   │   └── Blocks/
│   │
│   ├── VoiceClassification/
│   │   ├── config.js             #     Extension metadata + duration option (default 3s)
│   │   ├── model-graph.json      #     Custom CNN for MFCC spectrograms
│   │   ├── Components/           #     Capture.vue (audio record), Annotate.vue, Train.vue
│   │   ├── Instructions/
│   │   └── Blocks/
│   │
│   └── HandPose/, BodyPose/, FaceMesh/
│       └── config.js             #     Only a config: the points a model trained in the browser
│                                 #     looks at, and the ImageClassification steps it reuses
│
├── plugins/                       # Hardware sensor/service modules
│   ├── DHT11/                    #     Temperature/humidity sensor
│   ├── I2C/ I2C_uAiP/           #     I2C communication
│   ├── MQTT/                     #     MQTT publish/subscribe
│   ├── NETPIE/                   #     NETPIE IoT platform
│   ├── SHT31/ SHT31_pylibi2c/   #     Temperature/humidity (I2C)
│   └── iKB1/ iKB1_uAiP/         #     iKB1 expansion board
│   # Each plugin contains:
│   #   index.js        - metadata, compatible boards, toolbox XML
│   #   blocks/blocks.js     - Blockly block definitions
│   #   blocks/generators.js - Python code generators
│   #   libs/*.py        - Python libraries for board
│
├── src/                           # Vue application source
│   ├── main.js                   #   Entry point: loads boards/plugins/extensions via import.meta.glob
│   ├── App.vue                   #   Root component -> RouterView
│   │
│   ├── pages/                    #   File-based routing (vite-plugin-pages)
│   │   ├── index.vue             #     Main IDE: Header + Blockly + Footer/Terminal (776 lines)
│   │   ├── ai.vue                #     AI Training: 4-step pipeline UI
│   │   └── [...all].vue          #     404 fallback
│   │
│   ├── components/
│   │   ├── Blockly.vue           #     Blockly workspace wrapper (inject, serialize, toolbox)
│   │   ├── CustomCategory.js     #     Custom toolbox category renderer (SVG icons)
│   │   ├── CustomTrashcan.js     #     Custom trashcan positioning
│   │   ├── BlocklyTheme.js       #     Block color theme definition
│   │   ├── ModelDesigner.vue     #     BaklavaJS graph editor for AI model architecture
│   │   ├── TrainingToolbar.vue   #     Train/Test/Download buttons + Colab URL input
│   │   ├── Header.vue            #     Toolbar: Connect, Upload, FileBrowser, WiFi, AI, Plugins, Project
│   │   ├── Footer.vue            #     Terminal panel (xterm.js) + undo/redo controls
│   │   ├── MessageLog.vue        #     Training log display
│   │   ├── ZoomToFit.js          #     Blockly zoom-to-fit utility
│   │   ├── utils.js              #     updateBlockCategory, getColorIndex, randomId
│   │   ├── InputConnection/      #     16 components: camera/audio capture, MFCC, streaming
│   │   ├── MainPanel/            #     SidePanel.vue (AI training sidebar with step navigation)
│   │   ├── dialog/               #     19 dialog components (project, board, plugin, wifi, etc.)
│   │   ├── charts/               #     AccuracyMatrixChart, LossMatrixChart
│   │   ├── Instructions/         #     Instruction display wrapper
│   │   └── buttons/              #     Reusable button components
│   │
│   ├── blocks/                   #   Core Blockly definitions (always loaded)
│   │   ├── blocks_controls.js    blocks_operators.js    blocks_advanced.js
│   │   ├── blocks_pin.js         blocks_procedures.js   blocks_variables.js
│   │   ├── blocks_text_code.js
│   │   ├── generators_controls.js  generators_operators.js  generators_advanced.js
│   │   ├── generators_pin.js       generators_procedures.js generators_text_code.js
│   │   └── (14 files total)
│   │
│   ├── engine/                   #   Core execution and communication
│   │   ├── board.js              #     Board loading, dynamic script execution, block registration
│   │   ├── storage.js            #     Browser Persistent FileSystem API (800MB quota)
│   │   ├── helper.js             #     Binary protocol: packMessage/unpackMessage, Command enum
│   │   ├── struct.js             #     Binary struct utilities
│   │   ├── SingletonShell.js     #     ADB shell subprocess singleton (stdin/stdout routing)
│   │   ├── WebSocketShell.js     #     Plain WebSocket shell wrapper
│   │   ├── protocols/
│   │   │   ├── web-adb.js        #       WebUSB + @yume-chan/adb: file sync, shell, model upload
│   │   │   ├── websocket.js      #       Framed binary protocol (Command enum): auth, run, output
│   │   │   └── websocket-shell.js #      Raw PTY shell: chunked base64 upload, JSON system cmds
│   │   └── project-strategies/
│   │       ├── BaseProjectStrategy.js
│   │       ├── ImageClassificationStrategy.js   # Dataset: class-folder layout
│   │       ├── ObjectDetectionStrategy.js       # Dataset: Pascal VOC (XML + JPEGImages)
│   │       └── VoiceClassificationStrategy.js   # Dataset: waveform + sound + MFCC folders
│   │
│   ├── services/
│   │   └── ProjectIOService.js   #     Project save/load: ZIP archive with project.json + dataset
│   │
│   ├── store/                    #   Pinia state management
│   │   ├── workspace.js          #     Project state, labels, trainConfig, model, code/block (PERSISTED)
│   │   ├── board.js              #     Connection state, protocol handler routing, upload()
│   │   ├── dataset.js            #     Dataset items, addData, setClass, annotations (PERSISTED)
│   │   ├── plugin.js             #     Installed plugins list (PERSISTED)
│   │   ├── project.js            #     Project metadata
│   │   └── server.js             #     Colab server: trainColab, convertModel, EventSource listener
│   │
│   ├── nodes/                    #   BaklavaJS model graph node definitions
│   │   ├── inputs/               #     default-input.js (epochs, batch_size, learning_rate, train_split)
│   │   ├── layers/               #     conv2d, dense, dropout, flatten, maxpooling2d
│   │   ├── models/               #     image_classification, mobilenet, resnet, yolo, voice_classification
│   │   ├── outputs/              #     classification-output, object-detection-output, default-output
│   │   └── interfaces/           #     Custom Baklava interface types
│   │
│   ├── @core/                    #     Reusable UI components, SCSS mixins, utilities
│   ├── @iconify/                 #     Custom icon build system (build-icons.js)
│   ├── @layouts/                 #     Layout components and styles
│   ├── layouts/                  #     blank.vue, default.vue
│   ├── styles/                   #     Global SCSS, Vuetify variables, Baklava overrides
│   ├── plugins/vuetify/          #     Vuetify config: theme, icons, defaults
│   ├── router/index.js           #     Vue Router setup (auto-generated from pages/)
│   ├── assets/                   #     Images, icons, logos
│   └── png/                      #     Generated block icon graphics (87 files)
│
├── public/                        # Static assets (loader.css, sounds, cursors, SVGs)
├── dist/                          # Production build output (Firebase-deployed)
│
├── index.html                     # HTML entry: <div id="app"> + /src/main.js
├── vite.config.js                 # Build config: Vue, Vuetify, auto-import, path aliases
├── package.json                   # Dependencies + scripts
├── firebase.json                  # Firebase Hosting: dist/, SPA rewrite
├── .firebaserc                    # Firebase project: kidbright-mai
├── Dockerfile                     # node:16.20, npm run dev
└── Knowledge.md / rule.md         # Domain knowledge + AI agent contribution rules
```

---

## Architecture Overview

```
┌────────────────────────────────────────────────────────────┐
│                    Vue 3 SPA (Browser)                      │
│                                                            │
│  ┌────────────┐  ┌────────────┐  ┌───────────────────┐    │
│  │ index.vue  │  │  ai.vue    │  │  [...all].vue     │    │
│  │ (Coding)   │  │ (Training) │  │  (404)            │    │
│  └─────┬──────┘  └─────┬──────┘  └───────────────────┘    │
│        │               │                                    │
│  ┌─────┴───────────────┴────────────────────────────┐      │
│  │              6 Pinia Stores                       │      │
│  │  workspace | board | dataset | plugin |           │      │
│  │  project   | server                              │      │
│  └──────────────────────────────────────────────────┘      │
│                                                            │
│  ┌────────────┐  ┌────────────────┐  ┌──────────────┐     │
│  │  Blockly   │  │  BaklavaJS     │  │   xterm.js   │     │
│  │  (Blocks)  │  │ (Model Graph)  │  │  (Terminal)  │     │
│  └────────────┘  └────────────────┘  └──────────────┘     │
│                                                            │
│  ┌──────────────────────────────────────────────────┐      │
│  │              Engine Layer                         │      │
│  │  board.js | storage.js | helper.js                │      │
│  │  SingletonShell | WebSocketShell                  │      │
│  │  ProjectIOService | ProjectStrategies             │      │
│  └──────────────┬──────────────┬────────────────────┘      │
└─────────────────┼──────────────┼────────────────────────────┘
                  │              │
    ┌─────────────┤              ├─────────────┐
    ▼             ▼              ▼             ▼
┌────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐
│Web-ADB │  │WebSocket │  │WebSocket │  │  Colab   │
│ (USB)  │  │ (Binary) │  │ (Shell)  │  │ Server   │
└───┬────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘
    ▼            ▼              ▼              ▼
┌────────────────────────┐          ┌──────────────┐
│   KidBright Board      │          │ GPU Training │
│   MaixII / MaixCAM     │          │ (Remote)     │
└────────────────────────┘          └──────────────┘
```

---

## Dynamic Module Loading

All boards, extensions, and plugins are loaded dynamically at startup via `import.meta.glob()` in `src/main.js`. Adding a new module requires only placing a folder with the correct structure -- no code changes needed.

**Loading chain:**
```
main.js
  ├── import.meta.glob('boards/*/index.js')         → $boards
  ├── import.meta.glob('extensions/*/config.js')     → $extensions
  ├── import.meta.glob('plugins/*/index.js')         → $plugins
  ├── import.meta.glob('boards/*/main.py', as:'raw') → board.codeTemplate
  ├── import.meta.glob('extensions/*/Components/*.vue')  → extension.components
  ├── import.meta.glob('extensions/*/Instructions/*.vue') → extension.instructions
  └── import.meta.glob('extensions/*/model-graph.json')   → extension.graph
```

An extension may reuse another's steps by naming them in its config
(`components: { Capture: "ImageClassification/Components/Capture.vue" }`,
paths as in `instructions`).

### Types of AI model and the boards that run them

What depends on the type of a project or on the board is read from config
files through `src/engine/extensions.js`, never from ids compared in code:

| Where | Field | Meaning |
|---|---|---|
| `extensions/*/config.js` | `training` | How its models are trained, in the order the Train page offers them: `"colab"` (a CNN on the Colab server), `"browser"` (features and a small classifier in the IDE). A new project starts with the first one its board runs. |
| | `web` | `true` when the simulator runs its models. |
| | `landmark` | What a model trained in the browser looks at: `image`, `hand`, `face` or `body` (`src/engine/landmarks`). |
| | `dataset` | How its data goes into a project file: `images`, `objects` or `voice`. |
| | `blocks` | Which AI blocks of the board's toolbox its programs use: `classify`, `detect` or `voice`. |
| | `order`, `icon`, `title`, `description` | Its place, icon and words in the "Choose a model type" dialog. |
| | `instructionsKey` | Its own words for shared help pages (`instructions.<x>` in the locales). |
| `boards/*/index.js` | `aiModels` | `{ [extension id]: [training methods] }`: the types the board runs by itself, and for each the methods whose models it runs. |

The "Choose a model type" dialog lists every type that runs on the project's
board or on the web, tagged "on the board" and "on the web". A new type of
model is a folder with a `config.js` (and words in the locales); a board that
runs it lists it in `aiModels`. `npm run test:extensions` checks every config
against what the IDE knows.

---

## Blockly System

### Code Generation Pipeline

```
User drags blocks
    ↓
Blockly Workspace (Blockly.vue)
    ↓  Blockly.defineBlocksWithJsonArray()
Block Definitions (blocks_*.js)
    ↓  python.pythonGenerator.forBlock['block_type']
Python Generators (generators_*.js)
    ↓  pythonGenerator.workspaceToCode(workspace)
Generated Python Code
    ↓  board.codeTemplate.replace("##{main}##", code)
Wrapped with board main.py template
    ↓
Upload to board via protocol handler
```

### Block Categories

| Category | Color | Examples |
|----------|-------|---------|
| Basic | #5BA58C | display camera, delay, forever loop |
| AI | #5ba58c | classify image, detect object (YOLO), classify voice |
| Display/Image | #9fa55b | resize, rotate, flip, crop, draw shapes |
| Loops | #56A668 | repeat, while, for, forEach, break |
| Logic | #617E95 | if/else, comparisons, boolean ops |
| Math | #3A4F8B | arithmetic, trig, random, rounding |
| GPIO I/O | #a5745b | RGB LED, servo, buzzer, switch, accelerometer |
| Text | #5ba593 | print, join, length, case change |
| List | #745ba5 | create, repeat, index, sort, split |
| Variables | #a55b80 | set/get variable |
| Functions | #995ba5 | define/call procedures |

Blocks are additive: core blocks (src/blocks/) + board blocks + installed plugin blocks.

---

## AI Training Pipeline

### 4-Step Workflow (ai.vue)

```
Step 1: CAPTURE                     Step 2: ANNOTATE
┌─────────────────────────┐        ┌──────────────────────────┐
│ Camera/Mic input        │        │ Classification: assign   │
│ → datasetStore.addData()│───────>│   class labels           │
│ Stored in browser FS    │        │ Detection: draw bounding │
│ (800MB persistent)      │        │   boxes (VueCrop)        │
└─────────────────────────┘        │ Voice: label audio clips │
                                   └────────────┬─────────────┘
                                                │
Step 4: DEPLOY                      Step 3: TRAIN
┌──────────────────────────┐       ┌──────────────────────────┐
│ GET /convert → board fmt │       │ ModelDesigner → trainConfig│
│ GET /download → model    │<──────│ ZIP dataset → POST /upload│
│ importModelFromBlob()    │       │ POST /train → SSE /listen │
│ Upload to board via      │       │ Real-time: epoch, batch,  │
│ protocol handler         │       │ loss, accuracy charts     │
└──────────────────────────┘       └──────────────────────────┘
```

### Supported AI Models

| Type | Model | Board | FPS | Accuracy | Format |
|------|-------|-------|-----|----------|--------|
| Image Classification | MobileNet (100/75/50/25/10%) | mAI / mAI Plus | -- | Variable | NCNN / cvimodel |
| Image Classification | ResNet-18 | mAI / mAI Plus | -- | Higher | NCNN / cvimodel |
| Object Detection | YOLO v2 slim | mAI / mAI Plus | ~30 | Low | NCNN / cvimodel |
| Object Detection | YOLO 11n | mAI Plus | ~60 | Medium (mAP 39.5) | cvimodel |
| Object Detection | YOLO 11s | mAI Plus | ~20 | High (mAP 47.0) | cvimodel |
| Voice Classification | Custom CNN (MFCC) | mAI / mAI Plus | -- | Variable | NCNN / cvimodel |

Model selection is configured in the BaklavaJS graph editor. Each model node (e.g., `src/nodes/models/yolo.js`) outputs `trainConfig.modelType`.

### trainConfig Flow

```
Frontend (BaklavaJS Graph)                      Backend (Colab)
──────────────────────                          ───────────────
Model Node (yolo.js / mobilenet.js / ...)
  → modelType, objectThreshold, iouThreshold
Input Node (default-input.js)
  → epochs, batch_size, learning_rate, train_split
Output Node (object-detection-output.js / classification-output.js)
  → validateMatrix, saveMethod
              ↓
ModelDesigner.computeGraph()
  → DependencyEngine.runOnce()
  → workspaceStore.trainConfig
              ↓
ProjectIOService.saveProject('upload')
  → Strategy pattern:
    ImageClassification → class-folder layout
    ObjectDetection → Pascal VOC (Annotations/ + JPEGImages/ + ImageSets/)
    VoiceClassification → waveform/ + sound/ + mfcc/ folders
  → project.zip { project.json, dataset.json, dataset/, model/ }
              ↓
POST /upload (FormData: zip + project_id)
POST /train  (JSON: project_id + trainConfig)
                                                training_task():
                                                  read project.json
                                                  route by modelType
                                                  → train with config
                                                convert_model():
                                                  ONNX → model_transform
                                                  → calibration → model_deploy
                                                  → .cvimodel + .mud (MaixCAM)
                                                  → .bin + .param (NCNN/mAI)
              ↓
EventSource /listen (SSE: epoch, batch, metrics)
GET /convert?project_id=X
GET /projects/{id}/output/{model_file}
  → workspaceStore.importModelFromBlob()
  → model stored in browser FS with MD5 hash
  → uploaded to board during code deploy (hash-based cache check)
```

### Colab Server API

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/ping` | Server status + training stage (0-5) |
| EventSource | `/listen` | Real-time SSE: epoch/batch progress, metrics |
| POST | `/upload` | Upload project ZIP (FormData) |
| POST | `/train` | Start training with trainConfig |
| GET | `/convert?project_id=X` | Convert trained model to board format |
| GET | `/projects/{id}/output/{file}` | Download converted model files |
| GET | `/terminate?project_id=X` | Stop training |

**Training Stages:** 0=None, 1=Prepare, 2=Training, 3=Trained, 4=Converting, 5=Ready

### Conversion Details (MaixCAM / mAI Plus)

- **Method B** (2 output nodes): `/model.23/dfl/conv/Conv_output_0` + `/model.23/Sigmoid_output_0`
- **Input size**: 224x320
- **Quantization**: INT8 via tpu-mlir (CVITEK TPU)
- **Tolerance**: yolo11n = `0.9,0.6` / yolo11s = `0.85,0.5`
- **MUD file**: `model_type = yolo11`

---

## Device Communication

### Protocol Comparison

| Aspect | web-adb (USB) | websocket (Binary) | websocket-shell (PTY) |
|--------|--------------|--------------------|-----------------------|
| Board | kidbright-mai | kidbright-mai-plus | kidbright-mai-plus |
| Transport | WebUSB API | ws:// | wss:// (TLS) |
| Library | @yume-chan/adb | Custom binary protocol | Raw PTY |
| Auth | ADB credential store | packMessage(Auth) | None |
| Code Upload | ADB sync file transfer | Binary Command.Run packet | Chunked base64 JSON |
| Model Upload | ADB sync + hash cache | Not implemented | Chunked 256KB + hash cache |
| Terminal | Shell subprocess stdout | Command.Output packets | Raw PTY output |
| File Ops | Full FS (list, upload, delete) | Run only | Upload + shell commands |

### Upload Code Flow (All Protocols)

```
User clicks "Upload Code" (Header)
    ↓
1. Open serial panel (if closed) + wait
2. terminal.reset()
3. pythonGenerator.workspaceToCode(workspace) → Python code
4. board.codeTemplate.replace("##{main}##", code) → wrapped code
5. boardStore.upload(code, writeStartup)
    ↓
6. Protocol handler:
   a. Send Ctrl+C to stop running code
   b. Upload /root/app/run.py (code)
   c. Upload board python modules
   d. Upload installed plugin libs
   e. Upload AI model if needed (hash-based cache)
   f. Kill previous python3 process
   g. Execute: python3 /root/app/run.py
    ↓
7. Output streams to xterm terminal in real-time
```

### Board Python Template

Each board has a `main.py` template with `##{main}##` placeholder:
- **kidbright-mai**: Initializes camera (224x224), registers signal handlers, runs user code
- **kidbright-mai-plus**: Kills maixapp system processes on start, registers atexit to restart launcher on exit, runs user code

---

## Browser-Based Inference (TensorFlow.js)

Extensions include Web Workers for running AI models directly in the browser (used by Blockly blocks in the browser-based toolbox):

```
classify.worker.js (ImageClassification)
detection.worker.js (ObjectDetection)
    ↓ Web Worker (off main thread)
TF.js loaded from CDN
    ↓
Model loaded from memory buffers (ArrayBuffer)
    ↓ Preprocessing
Image normalized (-1 to 1), resized to input shape
    ↓ Inference
model.predict(tensor)
    ↓ Post-processing
Classification: argMax → class index + probabilities
Detection: YOLO decode → box correction → NMS → filtered bboxes
    ↓
Results returned via postMessage
```

---

## State Management

| Store | File | Persisted | Key State |
|-------|------|-----------|-----------|
| workspace | `store/workspace.js` | Yes | project name/id, code, block, currentBoard, labels, trainConfig, model, projectType, extension, graph |
| board | `store/board.js` | No | connected, handler, protocol, wifi status, upload state |
| dataset | `store/dataset.js` | Yes | data[] (images/audio with annotations), project reference |
| plugin | `store/plugin.js` | Yes | installed plugins list |
| project | `store/project.js` | No | project metadata |
| server | `store/server.js` | No | Colab URL, training state, epoch/batch progress, metrics, EventSource |

---

## UI Layout

### Main IDE (index.vue)

```
┌──────────────────────────────────────────────┐
│ Header: [Connect][Upload][Files][WiFi][AI]   │
│         [Plugins] | [New][Open][Save]        │
├──────────────────────────────────────────────┤
│                                              │
│              Blockly Workspace               │
│         (drag-and-drop block editor)         │
│                                              │
├───────────────────────── ↕ resizable ────────┤
│ Footer: xterm.js Terminal (serial monitor)   │
│         [Undo] [Redo]                        │
└──────────────────────────────────────────────┘
```

### AI Training (ai.vue)

```
┌────────────┬─────────────────────────────────┐
│ SidePanel  │                                 │
│            │  Step 1-2: Capture / Annotate   │
│ Step 1:    │    (Extension components)       │
│  Capture   │                                 │
│ Step 2:    │  Step 3: Train                  │
│  Annotate  │    ModelDesigner (BaklavaJS)    │
│ Step 3:    │    TrainingToolbar              │
│  Train     │    MessageLog / Charts          │
│ Step 4:    │                                 │
│  Ready     │  Step 4: Model Ready            │
│            │    Deploy to board button       │
└────────────┴─────────────────────────────────┘
```

---

## Setup & Development

### Prerequisites
- Node.js 16.20+
- Yarn 1.22+ or npm

### Development
```sh
npm install
npm run dev        # Builds icons + starts Vite dev server (--host)
```

### Production Build
```sh
npm run build      # Builds icons + Vite build + copies boards/plugins/extensions to dist/
npm run preview    # Preview build on port 5050
```

### Firebase Deploy
```sh
firebase deploy    # Deploys dist/ to Firebase Hosting (project: kidbright-mai)
```

### Docker
```sh
docker build -t kidbright-mai-ide .
docker run -p 5173:5173 kidbright-mai-ide
```

---

## Recent Changes (2026-04-16~17)

### Web-ADB Connection Fix
- `board.js`: `markRaw()` on all protocol handlers to prevent Vue Proxy wrapping ES2022 private fields in `@yume-chan/adb`
- `SingletonShell.js`: use `this.adb` instead of parameter `adb` for subprocess.shell()
- `board.js`: `isBoardConnected` getter reads reactive `this.connected` instead of non-reactive handler

### Voice Classification
- **Capture UI refactored**: separated recorder (AdbSoundCapture) from playback (WaveFormPlayer), display switching in Capture.vue
- **VoiceCNN model**: IPU-safe 2D CNN (Conv2d + ReLU + MaxPool2d + Flatten + Linear only, no BatchNorm/AdaptiveAvgPool/Dropout)
- **Pre-built model node**: BaklavaJS "Voice CNN (Recommended)" dropdown instead of manual layer wiring
- **MFCC input shape**: fixed from (3,147,13) to (3,13,147) matching actual ImageFolder output
- **MFCC resize**: `transforms.Resize((13,147))` in training + `mfcc_image.resize(147,13)` on board for variable duration support
- **Duration persist**: added `extension` to Pinia persist paths + fixed ComputedRef unwrap in NewModelDialog
- **Per-item duration**: WaveFormPlayer uses each recording's stored duration, not global config
- **Board connection UX**: auto-connect on AI page mount, Connect Board button + status in side panel

### Object Detection
- **YOLO v2 input size**: changed from 416×416 to 224×224 for V831 AWNN compatibility (matching Sipeed official maix_train)
- **convert_model**: added `voice-cnn` to all 3 switch blocks (best_file, model loading, conversion path)

### UI/UX
- Disabled text selection globally (app-like UI)
- Fixed `null.png` error from WaveFormPlayer when no item selected
- Fixed SoundDatasetList delete not clearing v-model selection

## Troubleshooting

### MaixCAM (V2) — ข้อความ "open display failed" ปรากฏบนหน้าจอบอร์ด

**อาการ:** ขณะใช้งานกล้องของบอร์ด V2 ผ่าน IDE ในขั้นตอน Capture ของ Image Classification หรือ Object Detection แล้วสลับระหว่างหน้าต่าง ๆ อย่างต่อเนื่องในเวลาสั้น หน้าจอบอร์ดอาจปรากฏข้อความแสดงข้อผิดพลาด `launcher open display failed please refer to doc's FAQ exit in 10s` และการสตรีมภาพจากกล้องจะหยุดทำงาน

**สาเหตุ:** ข้อจำกัดของ firmware ระดับล่าง (CVITEK `soph_vpss` kernel module) ที่ไม่คืนค่า VPSS video buffer pool โดยสมบูรณ์เมื่อปิดการใช้งานกล้อง สคริปต์ `maix_stream.py` ของผู้ผลิต (พอร์ต 8000) จะหยุดการทำงานของ launcher และเปิดกล้องใหม่ทุกครั้งที่มีการเชื่อมต่อ MJPEG เข้ามา การสลับหน้าอย่างรวดเร็วทำให้รอบของการหยุด-เปิดสะสมขึ้นจนถึงจุดที่ launcher ไม่สามารถเปิดหน้าจอได้สำเร็จ (`_create_vb_pool failed, id -2`)

**วิธีแก้ไข:** กรุณาเริ่มต้นการทำงานของบอร์ดใหม่ (รีสตาร์ท) โดยถอดและเสียบสาย USB หรือกดปุ่มเปิด-ปิดบนตัวบอร์ด

**หมายเหตุ:** การแก้ไขในระดับ IDE ทำได้เพียงการลดความถี่ของรอบดังกล่าว ไม่สามารถแก้ที่ต้นเหตุได้ จึงต้องรอการอัปเดต firmware จากผู้ผลิตในอนาคต

## Contributing

If you are an AI assistant helping to maintain this project, please read `rule.md` in the project root before generating any code.
