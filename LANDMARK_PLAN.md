# แผนเทรนโมเดล landmark ใน Model Designer

Branch `feat/landmark-browser-training` (แตกจาก `feat/kmv-protocol-v1` เพราะซิมต้องใช้ vision worker) ทำให้หน้า Train ของงานจำแนกภาพเลือกได้ว่าจะใช้โมเดล CNN ที่เทรนบน Colab เหมือนเดิม หรือใช้ landmark กับตัวจำแนก (KNN, SVC, MLP) ที่เทรนในเบราว์เซอร์ทันทีโดยไม่ต้องต่อ Colab เริ่มจากมือก่อน ร่างกายและหน้าตามมา

## สิ่งที่ตัดสินใจ

- **ไม่สร้างชนิดโปรเจคใหม่** ใช้ภาพและ label ชุดเดิมของงานจำแนกภาพ แล้วเลือกวิธีใน Designer: โหนด "Landmarks" (มือ, ร่างกาย, หน้า) ต่อกับโหนด "Classifier" (KNN, SVC, MLP พร้อมค่าตั้ง) ผลของกราฟมี `pipeline: 'landmark'` หน้า Train จึงรู้ว่าต้องเทรนในเบราว์เซอร์
- **บล็อกเดิมใช้ต่อได้** โค้ดที่ generator สร้างยังเป็น `Classifier("<hash>", _labels)` บนบอร์ด `classifier_runtime.py` ของ MaixCAM เลือกทาง landmark เองเมื่อเจอ `/root/model/<hash>.json` ส่วนในซิม `vision.js` เลือกตามชนิดโมเดล
- **โมเดล landmark บนบอร์ดมาจาก MaixPy** (`/root/models/hand_landmarks.mud` ต้อง firmware 4.9.3 ขึ้นไป, `face_landmarks.mud` ต้อง MaixPy 4.10.0 ขึ้นไป, `yolo11n_pose.mud`) เราเทรนแค่ตัวจำแนก Sipeed เองก็ทำจำแนกท่ามือแบบนี้ด้วย LinearSVC บนบอร์ด
- **ฝั่งเบราว์เซอร์ใช้ MediaPipe ต้นฉบับ** (tasks-vision จาก jsDelivr แบบเดียวกับ Pyodide และ onnxruntime-web) ซึ่งเป็นต้นทางของโมเดลมือและหน้าใน MaixPy จุดจึงเป็นชุดเดียวกัน ไม่เพิ่ม dependency ใน `package.json`
- **ไฟล์โมเดล** เป็น `model.json` (ชนิด landmark, สเปกของ feature, labels, พารามิเตอร์ตัวจำแนก) เก็บเหมือนโมเดลอื่น: `${projectId}/model.json` ใน FS, `model/model.json` ใน zip และ `/root/model/<hash>.json` บนบอร์ด
- **V831 ไม่มีโมเดล landmark** ทั้งใน MaixPy3 และ MaixHub จึงเทรนและใช้ในซิมได้ แต่ส่งลงบอร์ด V831 ไม่ได้ หน้า Train บอกไว้ตั้งแต่ก่อนเทรน

## Feature และตัวจำแนก

Feature ต้องคำนวณเหมือนกันทุกตัวในเบราว์เซอร์ (JavaScript) และบนบอร์ดกับซิม (Python) จึงมีเทสต์เทียบผลสองภาษาด้วย fixture ชุดเดียวกัน

- มือ (`hand21`): 21 จุดแบบ 2 มิติ ลบตำแหน่งข้อมือ หารด้วยระยะที่ไกลที่สุดจากข้อมือ แล้วกลับแกน x ให้มือซ้ายและขวาหันทางเดียวกันด้วยทิศของข้อนิ้วชี้กับข้อนิ้วก้อย ได้ 40 ค่า (Sipeed หารด้วยขนาดภาพ ผลจึงเปลี่ยนตามระยะห่างจากกล้อง)
- KNN: ค่า k, ระยะแบบ Euclidean หรือ cosine บน feature ที่ standardize แล้ว ความน่าจะเป็นคือสัดส่วนเสียงโหวต
- SVC: LinearSVC แบบ one-vs-rest, squared hinge, แก้ด้วย dual coordinate descent แบบ liblinear (ตัวเดียวกับ scikit-learn) ความน่าจะเป็นคือ softmax ของค่า decision
- MLP: hidden layer เดียวแบบ ReLU, softmax, Adam, หยุดเมื่อ validation loss ไม่ดีขึ้น
- ทุกตัวเทรนซ้ำได้ผลเดิมด้วย seed

## ขั้นตอน

| ขั้น | งาน | สถานะ |
|---|---|---|
| 1 | ตัวจำแนก KNN, SVC, MLP ใน JavaScript พร้อมเทสต์ | เสร็จ 2026-11-28 |
| 2 | `landmark_classifier.py` สำหรับบอร์ด ทำนายตรงกับ JavaScript | เสร็จ 2026-11-28 |
| 3 | feature ของมือ JavaScript และ Python ตรงกัน | เสร็จ 2026-11-28 |
| 4 | MediaPipe มือใน worker และสกัด feature จากภาพในชุดข้อมูล | เสร็จ 2026-11-28 |
| 5 | โหนดใน Designer, เทรนในหน้า Train, เก็บ `model.json`, ข้อความสองภาษา | เสร็จ 2026-11-28 |
| 6 | `classifier_runtime.py` ของ MaixCAM ใช้ทาง landmark | เสร็จ 2026-11-28 (ทดสอบด้วย maix ปลอม ยังไม่ได้ลองบนบอร์ด) |
| 7 | ซิม KMV ใช้โมเดล landmark กับบล็อก classify เดิม | เสร็จ 2026-11-28 |
| 8 | ร่างกายและหน้า | รอเลือกโมเดลร่างกายในเบราว์เซอร์ |

## ผลทดสอบ (2026-11-28)

- เทสต์อัตโนมัติ: `npm run test:ml` (node 14 ข้อ, python 6 ข้อ) และ `npm run test:kmv` ยังผ่านครบ (node 55 ข้อ, python 41 ข้อ)
- JavaScript กับ Python: feature ตรงกันทุกบิต ผลทำนายตรงกันทั้ง class และ label ความน่าจะเป็นตรงถึงทศนิยม 12 ตำแหน่ง
- `classifier_runtime.py` ของ MaixCAM ทดสอบกับ `maix.nn` ปลอม ได้ผลตรงกับ IDE ทุกตัวจำแนก
- ใน Chrome ใช้ภาพทดสอบของ MediaPipe เอง (thumb_up, pointing_up, victory, fist จาก storage.googleapis.com/mediapipe-assets) ทำเป็น 48 ภาพด้วยการกลับซ้ายขวา หมุน และย่อ:
  - MediaPipe มือโหลดครั้งแรก 3.8 วินาที แล้วภาพละราว 60 ms เจอมือครบทุกภาพ ภาพว่างไม่เจอ
  - หน้า Train: กดสลับเป็นจุดสำคัญ, เทรน KNN และ MLP ได้ในราว 1 วินาที, ทายภาพที่กันไว้ถูก 8/8, ขึ้น Model Ready และมี `model.json` ใน storage
  - ซิม: โค้ดของบล็อก classify เดิมตอบ thumb_up ตอนภาพกล้องเป็นยกนิ้ว แล้วเปลี่ยนเป็น victory ทันทีที่ภาพเปลี่ยน
  - ภาพทั้ง 48 ภาพมาจาก 4 ภาพต้นฉบับ ผลนี้ยืนยันว่าทั้งเส้นทางทำงาน ยังไม่ใช่ความแม่นยำกับมือคนอื่น
  - หลังทดสอบคืนสถานะโปรเจคใน IDE ที่ localhost แล้ว (เอาชนิด AI ออก ลบภาพ ลบโมเดล)
- `vite build` ผ่าน worker ของการเทรนออกมาเป็นไฟล์เดียว

ยังไม่ได้ทดสอบ: บนบอร์ด mAI Plus จริง (บอร์ดไม่ได้ต่ออยู่) รวมถึงรุ่น MaixPy ที่มี `hand_landmarks.mud`, การเก็บภาพจากกล้องจริงแล้วเทรน และมือของหลายคน

## คำถามที่ต้องตอบ

- ร่างกายบนบอร์ดเป็น YOLO11-pose (COCO 17 จุด) ฝั่งเบราว์เซอร์ใช้ YOLO11n-pose แบบ ONNX จะตรงที่สุด แต่ Ultralytics เป็น AGPL-3.0 ส่วน MoveNet (Apache-2.0, ระบบเดิมใช้) ให้จุดชุดเดียวกันแต่เป็นคนละโมเดล
- บอร์ด mAI Plus ที่แจกใช้ MaixPy รุ่นไหน หน้าต้องการ 4.10.0 ขึ้นไป
- โปรเจค V831 ควรซ่อนทาง landmark ไปเลย หรือให้ใช้ในซิมได้อย่างเดียว
