export default {
  id: "IMAGE_CLASSIFICATION",
  name: "Image Classification",
  title: {
    th: "การแยกแยะรูปภาพ (Image classification)",
    en: "Image classification",
  },
  description: {
    th: "แยกภาพเป็นกลุ่ม เช่น แมวกับหมา",
    en: "Sort pictures into groups, such as cats and dogs",
  },
  icon: "mdi-image-multiple-outline",
  order: 10,
  type: "Classifier",

  // What the IDE needs to know about this type (src/engine/extensions.js):
  // a CNN trained on Colab, or a classifier trained in the browser on the
  // features of the whole picture (MobileNetV2 without its last layer); the
  // simulator runs both, and the boards say which they run themselves.
  training: ["colab", "browser"],
  landmark: "image",
  web: true,
  dataset: "images",
  blocks: "classify",
  instructionsKey: "instructions.image",

  config: {}, // not use yet
  // model: {}, // json of pre-config Model Design, this will register auto by ExtensionManager
  instructions: {
    capture: "ImageClassification/Instructions/CaptureInstruction.vue",
    annotate: "ImageClassification/Instructions/AnnotateInstruction.vue",
    train: "ImageClassification/Instructions/TrainInstruction.vue",
  },

  //components : ['image_classification/components/Capture.vue'] // this will register auto by ExtensionManager
}
