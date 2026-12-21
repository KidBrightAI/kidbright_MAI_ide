export default {
  id: "kidbright-mai",
  name: "KidBright uAI",
  description: {
    th: "บอร์ดสมองกลเพื่อการเรียนรู้ปัญญาประดิษฐ์",
    en: "A microcontroller board for learning artificial intelligence",
  },
  image: "images/board.png",
  protocol: "web-adb",
  pictureDir: "/root",
  version: "1.0.0",
  chip: "MaixII",
  firmware: [],
  usb: [
    {
      vendorId: 0x18d1,
      productId: 0x0002,
    },
  ],
  // Scripts the IDE manages on this board. V1 has no boot-critical
  // scripts (mjpg/voice_stream are spawned on-demand), so needsReboot
  // is false everywhere — new copies take effect on the next session.
  // Hash-driven change detection; see V2 metadata for the design note.
  managedScripts: [
    { name: "mjpg.py",         version: "1.0.0", dest: "/root/scripts/mjpg.py",         needsReboot: false },
    { name: "voice_stream.py", version: "1.0.0", dest: "/root/scripts/voice_stream.py", needsReboot: false },
  ],
  blocks: [
    "blocks/blocks_basic.js",
    "blocks/blocks_camera.js",
    "blocks/blocks_display.js",
    "blocks/blocks_image.js",
    "blocks/blocks_gpio.js",
    "blocks/blocks_ai.js",
    "blocks/generators_basic.js",
    "blocks/generators_image.js",
    "blocks/generators_camera.js",
    "blocks/generators_display.js",
    "blocks/generators_gpio.js",
    "blocks/generators_ai.js",
  ],
  autoCompletion: {},

  // The types of AI model (extension ids, extensions/*/config.js) this board
  // runs by itself, each with the training methods whose models it runs
  // (src/engine/extensions.js). MaixPy3 on the V831 has no hand, face or body
  // models and no ImageNet features, so a model trained in the browser
  // (model.json) runs only in the simulator: hand pose, body pose and face
  // mesh projects are tagged "on the web" only. So are the 80 kinds of
  // everyday objects (YOLO11n, which the V831's NPU cannot run); the board
  // runs the 20 kinds.
  aiModels: {
    IMAGE_CLASSIFICATION: ["colab"],
    OBJECT_DETECTION: ["colab"],
    VOICE_CLASSIFICATION: ["colab"],
    EVERYDAY_OBJECTS_20: ["pretrained"],
  },

  // the kinds of AI blocks this board's toolbox has (toolbox.js, AI_BLOCKS)
  aiBlocks: ["detect", "classify", "voice", "everydayObjects", "everydayObjects20"],

  // Ready-made models the board does not have: the IDE fetches each file,
  // checks its size and SHA-256, and writes it to /root/model with the
  // program when the board does not have a file of that size yet
  // (src/engine/protocols/base.js). voc20 is YOLOv2 on the 20 VOC classes
  // for the V831's NPU, the 20-class model Sipeed's MaixPy3 docs link
  // (wiki.sipeed.com, MaixPy3 YOLO page, 2022-03-29), fetched from its
  // author's repository at a fixed commit. That repository states no
  // license: ask its author before a release.
  readyModels: {
    voc20: [
      {
        name: "voc20.param",
        url: "https://raw.githubusercontent.com/Abandon-ht/MaixII-Dock_model/860662fd50e05db7200c686f6172e8c17fecbb3e/nn_yolo2/yolo2_20class_awnn.param",
        size: 3441,
        sha256: "6d2a10480cb81fc523202b49fab9ba968e563153bd52a643aae5b79170c42229",
      },
      {
        name: "voc20.bin",
        url: "https://raw.githubusercontent.com/Abandon-ht/MaixII-Dock_model/860662fd50e05db7200c686f6172e8c17fecbb3e/nn_yolo2/yolo2_20class_awnn.bin",
        size: 11866984,
        sha256: "e2c118bec0cea976d00e771a6ef0b0eba98faf07c80c7b0d0e31272bb23291cc",
      },
    ],
  },

  // V831 support matrix (what this board has been tested with):
  //   Image   — ResNet-18 (default) runs end-to-end at ~16.5 fps on the AWNN
  //             NPU: all regular Conv + ReLU, zero DepthwiseConv, so every
  //             layer stays on NPU. MobileNet variants are available but
  //             slow (~1.8 fps) because V831 AWNN falls back to CPU for
  //             ConvolutionDepthWise regardless of activation type —
  //             measured 2026-04-19 with dog_cat_classify, 224×224 input.
  //   YOLO    — only slim_yolo_v2 (YOLO11 needs CV181x MLIR, not AWNN).
  //   Voice   — only voice-cnn (runs CPU numpy fp32; int8 collapses).
  modelDefaults: {
    IMAGE_CLASSIFICATION: {
      ImageClassification: { modelType: "resnet18" },
    },
    OBJECT_DETECTION: {
      YOLO: { modelType: "slim_yolo_v2" },
    },
    VOICE_CLASSIFICATION: {
      CNNVoice: { modelType: "voice-cnn" },
    },
  },
  modelOptions: {
    IMAGE_CLASSIFICATION: {
      ImageClassification: {
        // resnet18 first — it's the default and the only one that hits NPU speed.
        // mobilenet-* are kept for the size/accuracy tradeoff but run ~1.8 fps.
        modelType: ["resnet18", "mobilenet-100", "mobilenet-75", "mobilenet-50", "mobilenet-25", "mobilenet-10"],
      },
    },
    OBJECT_DETECTION: {
      YOLO: { modelType: ["slim_yolo_v2"] },
    },
    VOICE_CLASSIFICATION: {
      CNNVoice: { modelType: ["voice-cnn"] },
    },
  },
}
