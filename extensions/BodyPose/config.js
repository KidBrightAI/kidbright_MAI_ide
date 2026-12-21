// Body pose: the 17 points of a person's body in each picture, and a
// classifier trained on them in the browser. YOLO11n-pose finds the points,
// in the IDE, in the simulator and, as MaixPy's yolo11n_pose.mud, on mAI
// Plus (boards/kidbright-mai-plus/libs/classifier_runtime.py).
export default {
  id: "BODY_POSE",
  name: "Body Pose",
  title: {
    th: "การแยกแยะท่าทางร่างกาย (Body pose)",
    en: "Body pose classification",
  },
  description: {
    th: "จำท่าทางของร่างกาย เช่น ยกมือ ยืน นั่ง",
    en: "Recognise body poses, such as hands up, standing or sitting",
  },
  icon: "mdi-human-handsup",
  order: 40,
  type: "Classifier",

  // What the IDE needs to know about this type (src/engine/extensions.js)
  training: ["browser"],
  landmark: "body",
  web: true,
  dataset: "images",
  blocks: "classify",

  // what its load, classify and draw blocks say, not the words for image
  // classification (src/engine/extensions.js)
  blockWords: {
    load: {
      th: "โหลดโมเดลท่าทางร่างกาย",
      en: "load body pose model",
    },
    classify: {
      th: "จำแนกท่าทางร่างกายในภาพ %1",
      en: "classify body pose in %1",
    },
    draw: {
      th: "วาดจุดร่างกายลงบนภาพ %1",
      en: "draw the body points on %1",
    },
  },
  instructionsKey: "instructions.body",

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
