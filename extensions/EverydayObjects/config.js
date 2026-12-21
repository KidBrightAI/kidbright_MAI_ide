// Everyday objects, 80 kinds: YOLO11n on the 80 COCO classes (people, cups,
// cats ...), a model that comes ready, so there is nothing to collect or
// train. On mAI Plus the board runs /root/models/yolo11n.mud, which MaixPy
// ships; the simulator runs the same model (src/static/ml/models/yolo11n.onnx).
// The V831 cannot run YOLO11, so there it runs in the simulator only; its
// board runs the 20 kinds of EverydayObjects20.
// Choosing this type gives the project the model and its AI blocks at once
// (src/composables/useProjectActions.js).
export default {
  id: "EVERYDAY_OBJECTS",
  name: "Everyday Objects",
  title: {
    th: "การตรวจจับสิ่งของทั่วไป 80 ชนิด (Everyday objects)",
    en: "Everyday object detection, 80 kinds",
  },
  description: {
    th: "หาสิ่งของในภาพ เช่น คน แก้ว แมว",
    en: "Find things in a picture, such as people, cups and cats",
  },
  icon: "mdi-cube-scan",
  order: 25,
  type: "Detector",

  // What the IDE needs to know about this type (src/engine/extensions.js):
  // the model it comes with, by the name its blocks load it with
  // (maix3_nn_yolo_load_coco, detector_runtime.py, PRETRAINED in sim-ai.js)
  training: ["pretrained"],
  pretrained: "coco80",
  web: true,
  blocks: "everydayObjects",
}
