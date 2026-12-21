// Hand pose: the 21 points of the hand in each picture, and a classifier
// trained on them in the browser. MediaPipe finds the points in the IDE and
// in the simulator; on mAI Plus, MaixPy's hand_landmarks.mud does
// (boards/kidbright-mai-plus/libs/classifier_runtime.py).
export default {
  id: "HAND_POSE",
  name: "Hand Pose",
  title: {
    th: "การแยกแยะท่ามือ (Hand pose)",
    en: "Hand pose classification",
  },
  description: {
    th: "จำท่ามือ เช่น ค้อน กรรไกร กระดาษ",
    en: "Recognise hand signs, such as rock, paper and scissors",
  },
  icon: "mdi-hand-back-right-outline",
  order: 30,
  type: "Classifier",

  // What the IDE needs to know about this type (src/engine/extensions.js)
  training: ["browser"],
  landmark: "hand",
  web: true,
  dataset: "images",
  blocks: "classify",

  // what its load, classify and draw blocks say, not the words for image
  // classification (src/engine/extensions.js)
  blockWords: {
    load: {
      th: "โหลดโมเดลท่ามือ",
      en: "load hand pose model",
    },
    classify: {
      th: "จำแนกท่ามือในภาพ %1",
      en: "classify hand pose in %1",
    },
    draw: {
      th: "วาดจุดมือลงบนภาพ %1",
      en: "draw the hand points on %1",
    },
  },
  instructionsKey: "instructions.hand",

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
