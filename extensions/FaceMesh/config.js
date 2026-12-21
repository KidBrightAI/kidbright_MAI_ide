// Face mesh: the 478 points of the face in each picture (97 of them around
// the mouth, eyes and brows feed the classifier), and a classifier trained
// on them in the browser. MediaPipe finds the points in the IDE and in the
// simulator; on mAI Plus, MaixPy's yolov8n_face.mud and face_landmarks.mud
// do (boards/kidbright-mai-plus/libs/classifier_runtime.py).
export default {
  id: "FACE_MESH",
  name: "Face Mesh",
  title: {
    th: "การแยกแยะสีหน้า (Face mesh)",
    en: "Facial expression classification",
  },
  description: {
    th: "จำสีหน้า เช่น ยิ้ม อ้าปาก หลับตา",
    en: "Recognise facial expressions, such as smiling, mouth open or eyes closed",
  },
  icon: "mdi-face-recognition",
  order: 50,
  type: "Classifier",

  // What the IDE needs to know about this type (src/engine/extensions.js)
  training: ["browser"],
  landmark: "face",
  web: true,
  dataset: "images",
  blocks: "classify",

  // what its load, classify and draw blocks say, not the words for image
  // classification (src/engine/extensions.js)
  blockWords: {
    load: {
      th: "โหลดโมเดลสีหน้า",
      en: "load facial expression model",
    },
    classify: {
      th: "จำแนกสีหน้าในภาพ %1",
      en: "classify facial expression in %1",
    },
    draw: {
      th: "วาดจุดบนใบหน้าลงบนภาพ %1",
      en: "draw the face points on %1",
    },
  },
  instructionsKey: "instructions.face",

  // the capture, annotate and train steps of image classification
  components: {
    Capture: "ImageClassification/Components/Capture.vue",
    Annotate: "ImageClassification/Components/Annotate.vue",
    Train: "ImageClassification/Components/Train.vue",
  },
  instructions: {
    capture: "ImageClassification/Instructions/CaptureInstruction.vue",
    annotate: "ImageClassification/Instructions/AnnotateInstruction.vue",
    train: "ImageClassification/Instructions/TrainInstruction.vue",
  },
}
