// The models that some types of model come with (`pretrained` in
// extensions/*/config.js), by the name their blocks load them with on the
// board and in the simulator, and the names of the things each one finds, in
// the model's class order. Board scripts get these as `readyLabels`
// (src/engine/board.js); the simulator maps its model's classes to them
// (PRETRAINED in src/engine/kmv/ai/sim-ai.js).
export const READY_LABELS = Object.freeze({
  // YOLO11n on the 80 COCO classes: /root/models/yolo11n.mud on mAI Plus,
  // src/static/ml/models/yolo11n.onnx in the simulator
  coco80: Object.freeze([
    "person",
    "bicycle",
    "car",
    "motorcycle",
    "airplane",
    "bus",
    "train",
    "truck",
    "boat",
    "traffic light",
    "fire hydrant",
    "stop sign",
    "parking meter",
    "bench",
    "bird",
    "cat",
    "dog",
    "horse",
    "sheep",
    "cow",
    "elephant",
    "bear",
    "zebra",
    "giraffe",
    "backpack",
    "umbrella",
    "handbag",
    "tie",
    "suitcase",
    "frisbee",
    "skis",
    "snowboard",
    "sports ball",
    "kite",
    "baseball bat",
    "baseball glove",
    "skateboard",
    "surfboard",
    "tennis racket",
    "bottle",
    "wine glass",
    "cup",
    "fork",
    "knife",
    "spoon",
    "bowl",
    "banana",
    "apple",
    "sandwich",
    "orange",
    "broccoli",
    "carrot",
    "hot dog",
    "pizza",
    "donut",
    "cake",
    "chair",
    "couch",
    "potted plant",
    "bed",
    "dining table",
    "toilet",
    "tv",
    "laptop",
    "mouse",
    "remote",
    "keyboard",
    "cell phone",
    "microwave",
    "oven",
    "toaster",
    "sink",
    "refrigerator",
    "book",
    "clock",
    "vase",
    "scissors",
    "teddy bear",
    "hair drier",
    "toothbrush",
  ]),

  // YOLOv2 (slim_yolo_v2) on the 20 Pascal VOC classes for the V831's NPU,
  // the model Sipeed's MaixPy3 docs give for the MaixII-Dock (readyModels in
  // boards/kidbright-mai/index.js); its labels.txt, in this order
  voc20: Object.freeze([
    "aeroplane",
    "bicycle",
    "bird",
    "boat",
    "bottle",
    "bus",
    "car",
    "cat",
    "chair",
    "cow",
    "diningtable",
    "dog",
    "horse",
    "motorbike",
    "person",
    "pottedplant",
    "sheep",
    "sofa",
    "train",
    "tvmonitor",
  ]),
})

// The COCO names of the VOC classes that COCO calls something else
const COCO_NAME_OF_VOC = Object.freeze({
  aeroplane: "airplane",
  diningtable: "dining table",
  motorbike: "motorcycle",
  pottedplant: "potted plant",
  sofa: "couch",
  tvmonitor: "tv",
})

// For each voc20 class, in its order, the coco80 class of the same thing:
// the simulator runs YOLO11n (coco80) in place of the V831's voc20 model,
// which is published only as an int8 file for the NPU
export const VOC20_IN_COCO80 = Object.freeze(READY_LABELS.voc20.map(name => READY_LABELS.coco80.indexOf(COCO_NAME_OF_VOC[name] || name)))

async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer)

  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("")
}

// One file of a ready-made model a board does not have (readyModels in
// boards/*/index.js), fetched where it is published and refused unless it
// is the file the config names: its size and SHA-256
export async function fetchReadyFile(file, fetchImpl = fetch) {
  const response = await fetchImpl(file.url)
  if (!response.ok) throw new Error(`${file.url}: HTTP ${response.status}`)
  const buffer = await response.arrayBuffer()
  if (buffer.byteLength !== file.size) throw new Error(`${file.name}: ${buffer.byteLength} bytes, expected ${file.size}`)
  if (file.sha256 && (await sha256Hex(buffer)) !== file.sha256) throw new Error(`${file.name}: SHA-256 differs`)

  return new Blob([buffer])
}
