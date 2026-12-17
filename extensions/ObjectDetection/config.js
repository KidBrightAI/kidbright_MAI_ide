export default {
  id: "OBJECT_DETECTION",
  name: "Object Detection",
  title: {
    th: "การตรวจจับวัตถุ (Object detection)",
    en: "Object detection",
  },
  description: {
    th: "หาว่าสิ่งของแต่ละอย่างอยู่ตรงไหนในภาพ",
    en: "Find where each thing is in a picture",
  },
  icon: "mdi-image-search-outline",
  order: 20,
  type: "Detector",

  // What the IDE needs to know about this type (src/engine/extensions.js)
  training: ["colab"],
  web: true,
  dataset: "objects",
  blocks: "detect",

  config: {}, // not use yet
  // model: {}, // json of pre-config Model Design, this will register auto by ExtensionManager
  instructions: {
    capture: "ObjectDetection/Instructions/CaptureInstruction.vue",
    annotate: "ObjectDetection/Instructions/AnnotateInstruction.vue",
    train: "ObjectDetection/Instructions/TrainInstruction.vue",
  },
}
