// All inference for MaixCAM (CV181x) goes through the runtime libraries
// in boards/kidbright-mai-plus/libs/ — classifier_runtime.py wraps
// nn.Classifier(.mud), detector_runtime.py wraps nn.YOLO11(.mud), and
// voice_runtime.py wraps nn.Classifier(.mud) with ALSA capture + numpy
// mel-spec preprocessing.
//
// The classify / yolo / voice result shape matches what kidbright-mai
// emits, so a student's Blockly program runs on either board without
// source edits.

// Sort the names, then quote them. The server numbers classes with
// model_label.sort() on the bare names; sorting the quoted strings put
// "cat 2" before "cat" (a space sorts before the closing quote), so the
// board showed each of those two labels for the other class.
// JSON.stringify also escapes quotes inside a label for Python.
const _labelsList = () =>
  workspaceStore.labels.map(lb => String(lb.label)).sort().map(name => JSON.stringify(name)).join(", ")


// ------------------------------------------------------------- image classify

python.pythonGenerator.forBlock['maix3_nn_classify_load'] = function (block, generator) {
  generator.definitions_['classifier_import'] = 'from classifier_runtime import Classifier'
  generator.definitions_['classifier_init'] = `
_labels = [${_labelsList()}]
_model = Classifier("${workspaceStore.model.hash}", _labels)
_result = None
`
  return 'print("classifier loaded")\n'
}

python.pythonGenerator.forBlock['maix3_nn_classify_classify'] = function (block, generator) {
  const value_image = generator.valueToCode(block, 'image', python.Order.ATOMIC)
  return `_result = _model.classify(${value_image})\n`
}

// The points the last classify found, drawn on a picture: classifier_runtime.py
// on the board, kmv_ai.py in the simulator. An empty input draws nothing.
python.pythonGenerator.forBlock['maix3_nn_classify_draw'] = function (block, generator) {
  const value_image = generator.valueToCode(block, 'image', python.Order.ATOMIC) || 'None'

  return `_model.draw(${value_image})\n`
}

python.pythonGenerator.forBlock['maix3_nn_classify_get_result'] = function (block, generator) {
  const data = block.getFieldValue('data')

  // the voice dropdown value is "class id" with a space (blocks_ai.js); accept both so saved projects keep working
  const key = (data === 'class_id' || data === 'class id') ? 'class_id'
    : (data === 'probability') ? 'probability'
    : 'label'
  block.setOutput(true, key === 'label' ? 'String' : 'Number')
  // The value is a conditional expression, so it must report
  // Order.CONDITIONAL: with ATOMIC, a compare block emitted
  // `_result["label"] if _result else "None" == 'cat'`, which Python
  // reads as `_result["label"] if _result else ("None" == 'cat')` and is
  // true for every label, so an if/elif chain only ever ran its first branch.
  return [`_result["${key}"] if _result else ${key === 'label' ? '"None"' : (key === 'class_id' ? '-1' : '0.0')}`, python.Order.CONDITIONAL]
}


// ---------------------------------------------------------------------- voice
// MaixCAM voice runs on the CV181x NPU via voice_runtime.Model — the
// runtime wraps ALSA record + numpy mel-spec + nn.Classifier forward into
// Model.classify(duration=N). NPU forward is ~1-3 ms vs ~6 s on the
// single-core RISC-V CPU (no BLAS, no SIMD).

python.pythonGenerator.forBlock['maix3_nn_voice_load'] = function (block, generator) {
  generator.definitions_['import_voice_runtime'] = 'import voice_runtime'
  generator.definitions_['voice_init'] = `
_model = voice_runtime.Model("/root/model/${workspaceStore.model.hash}.mud")
_labels = _model.labels
_result = None
`
  return 'print("voice model loaded:", _labels)\n'
}

python.pythonGenerator.forBlock['maix3_nn_voice_get_rms'] = function (block, generator) {
  // voice_runtime.Model.get_rms() lazy-opens the mic on first call and
  // returns audioop.rms() of one period (~23 ms blocking). Scale 0..32768
  // for int16 PCM — matches V1's voice_mfcc.get_rms.
  return ['_model.get_rms()', python.Order.ATOMIC]
}

python.pythonGenerator.forBlock['maix3_nn_voice_classify'] = function (block, generator) {
  const number_duration = block.getFieldValue('duration')
  return `_result = _model.classify(duration=${number_duration})\n`
}

python.pythonGenerator.forBlock['maix3_nn_voice_get_result'] = function (block, generator) {
  const data = block.getFieldValue('data')

  // the voice dropdown value is "class id" with a space (blocks_ai.js); accept both so saved projects keep working
  const key = (data === 'class_id' || data === 'class id') ? 'class_id'
    : (data === 'probability') ? 'probability'
    : 'label'
  block.setOutput(true, key === 'label' ? 'String' : 'Number')
  // Conditional expression: Order.CONDITIONAL, see maix3_nn_classify_get_result.
  return [`_result["${key}"] if _result else ${key === 'label' ? '"None"' : (key === 'class_id' ? '-1' : '0.0')}`, python.Order.CONDITIONAL]
}


// --------------------------------------------------------------- object detect

python.pythonGenerator.forBlock['maix3_nn_yolo_load'] = function (block, generator) {
  generator.definitions_['detector_import'] = 'from detector_runtime import Detector'
  generator.definitions_['detector_init'] = `
_yolo_labels = [${_labelsList()}]
_yolo = Detector("${workspaceStore.model.hash}", _yolo_labels)
_boxes = []
`
  return 'print("yolo loaded")\n'
}

// Everyday objects, no training: the 80 COCO classes of YOLO11n in Ultralytics order.
// The board runs /root/models/yolo11n.mud (shipped with MaixPy), the simulator
// src/static/ml/models/yolo11n.onnx, the same model; detector_runtime.py and the
// simulator know it by the name "coco80" instead of a project model hash.
const COCO_LABELS = [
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
]

python.pythonGenerator.forBlock['maix3_nn_yolo_load_coco'] = function (block, generator) {
  generator.definitions_['detector_import'] = 'from detector_runtime import Detector'
  generator.definitions_['detector_init'] = `
_yolo_labels = [${COCO_LABELS.map(name => JSON.stringify(name)).join(', ')}]
_yolo = Detector("coco80", _yolo_labels)
_boxes = []
`
  return 'print("yolo loaded")\n'
}

python.pythonGenerator.forBlock['maix3_nn_yolo_detect'] = function (block, generator) {
  const value_image = generator.valueToCode(block, 'image', python.Order.ATOMIC)
  const number_nms = block.getFieldValue('nms')
  const number_threshold = block.getFieldValue('threshold')
  return `_boxes = _yolo.detect(${value_image}, conf=${number_threshold}, iou=${number_nms})\n`
}

python.pythonGenerator.forBlock['maix3_nn_yolo_get_result_array'] = function (block, generator) {
  return ['_boxes', python.Order.NONE]
}

python.pythonGenerator.forBlock['maix3_nn_yolo_get_count'] = function (block, generator) {
  return ['len(_boxes)', python.Order.ATOMIC]
}

python.pythonGenerator.forBlock['maix3_nn_yolo_get'] = function (block, generator) {
  const data = block.getFieldValue('data')
  const value_obj = generator.valueToCode(block, 'obj', python.Order.ATOMIC)

  const stringKeys = { label: `${value_obj}.label` }
  const numberExprs = {
    x1: `${value_obj}.x`,
    y1: `${value_obj}.y`,
    x2: `(${value_obj}.x + ${value_obj}.w)`,
    y2: `(${value_obj}.y + ${value_obj}.h)`,
    width: `${value_obj}.w`,
    height: `${value_obj}.h`,
    class_id: `${value_obj}.class_id`,
    probability: `${value_obj}.score`,
  }

  if (data in stringKeys) {
    block.setOutput(true, 'String')
    return [stringKeys[data], python.Order.ATOMIC]
  }
  if (data in numberExprs) {
    block.setOutput(true, 'Number')
    return [numberExprs[data], python.Order.ATOMIC]
  }
  return ['0', python.Order.ATOMIC]
}
