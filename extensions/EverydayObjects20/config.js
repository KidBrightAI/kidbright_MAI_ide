// Everyday objects, 20 kinds: YOLOv2 (slim_yolo_v2) on the 20 Pascal VOC
// classes (people, cats, cars ...), the model Sipeed's MaixPy3 docs give for
// the V831's NPU. It comes ready, so there is nothing to collect or train.
// - board: the IDE fetches the model where Sipeed's docs point and sends it
//   with the program (readyModels in boards/kidbright-mai/index.js)
// - simulator: only the int8 file for the NPU is published, which the browser
//   cannot run, so the simulator runs YOLO11n and keeps the same 20 kinds
//   under the same names (PRETRAINED in src/engine/kmv/ai/sim-ai.js): it may
//   find a little more than the board does
export default {
  id: "EVERYDAY_OBJECTS_20",
  name: "Everyday Objects 20",
  title: {
    th: "การตรวจจับสิ่งของทั่วไป 20 ชนิด (Everyday objects)",
    en: "Everyday object detection, 20 kinds",
  },
  description: {
    th: "หาสิ่งของในภาพ เช่น คน แมว รถ",
    en: "Find things in a picture, such as people, cats and cars",
  },
  icon: "mdi-cube-scan",
  order: 24,
  type: "Detector",

  // the model it comes with, by the name its blocks load it with
  // (maix3_nn_yolo_load_voc, detector_runtime.py, PRETRAINED in sim-ai.js)
  training: ["pretrained"],
  pretrained: "voc20",
  web: true,
  blocks: "everydayObjects20",
}
