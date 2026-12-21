export default {
  id: "kidbright-mai-plus",
  name: "KidBright uAI plus",
  description: {
    th: "บอร์ดสมองกลเพื่อการเรียนรู้ปัญญาประดิษฐ์",
    en: "A microcontroller board for learning artificial intelligence",
  },
  wsUrl: "ws://10.155.55.1:7899",
  wsShell: "wss://10.155.55.1:5050",
  pictureDir: "/maixapp/share/picture/",
  camera: {
    type: "mjpeg",
    port: 8000,
  },
  image: "images/board.png",
  protocol: "websocket-shell",
  version: "1.0.0",
  chip: "RISC-V",
  firmware: [],
  usb: [
    {
      vendorId: 0x18d1,
      productId: 0x0002,
    },
  ],
  // Scripts the IDE manages on this board. Each entry's content is
  // shipped in `boards/kidbright-mai-plus/scripts/<name>` (auto-loaded
  // via Vite glob) and synced once-per-version via the registry at
  // /root/.kbmai_scripts.json on the board. Hash drives the actual
  // change detection (auto-derived from bundled file content), so a
  // forgotten version bump won't silently leave a fix unapplied.
  // `version` is for human-readable logging/toasts only.
  managedScripts: [
    { name: "ws_shell.py",     version: "1.3.0", dest: "/root/ws_shell.py",             needsReboot: true  },
    { name: "maix_stream.py",  version: "1.1.0", dest: "/root/maix_stream.py",          needsReboot: true  },
    { name: "voice_stream.py", version: "1.1.0", dest: "/root/scripts/voice_stream.py", needsReboot: false },
    { name: "S99ws_shell",     version: "1.0.0", dest: "/etc/init.d/S99ws_shell",       needsReboot: true  },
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
  // (src/engine/extensions.js). The new-model dialog tags these "on the
  // board"; the others run only in the simulator, when their extension says
  // so. Models trained in the browser (model.json) look with MaixPy's own
  // models in /root/models (libs/classifier_runtime.py): hand_landmarks.mud
  // needs MaixPy 4.9.3 or later, yolov8n_face.mud + face_landmarks.mud 4.10.0.
  aiModels: {
    IMAGE_CLASSIFICATION: ["colab", "browser"],
    OBJECT_DETECTION: ["colab"],
    VOICE_CLASSIFICATION: ["colab"],
    HAND_POSE: ["browser"],
    BODY_POSE: ["browser"],
    FACE_MESH: ["browser"],

    // YOLO11n on the 80 COCO classes, /root/models/yolo11n.mud from MaixPy
    EVERYDAY_OBJECTS: ["pretrained"],
  },

  // the kinds of AI blocks this board's toolbox has (toolbox.js, AI_BLOCKS)
  aiBlocks: ["detect", "classify", "voice", "everydayObjects"],

  // MaixCAM support matrix (what this board has been tested with):
  //   Image   — all MobileNet alphas + ResNet-18 run through the CV181x
  //             MLIR→cvimodel pipeline; default = mobilenet-100.
  //   YOLO    — yolo11n / yolo11s (slim_yolo_v2 uses AWNN which CV181x
  //             doesn't run).
  //   Voice   — voice-cnn only (resnet18 path not validated here).
  modelDefaults: {
    IMAGE_CLASSIFICATION: {
      ImageClassification: { modelType: "mobilenet-100" },
    },
    OBJECT_DETECTION: {
      YOLO: { modelType: "yolo11n" },
    },
    VOICE_CLASSIFICATION: {
      CNNVoice: { modelType: "voice-cnn" },
    },
  },
  modelOptions: {
    IMAGE_CLASSIFICATION: {
      ImageClassification: {
        modelType: ["mobilenet-100", "mobilenet-75", "mobilenet-50", "mobilenet-25", "mobilenet-10", "resnet18"],
      },
    },
    OBJECT_DETECTION: {
      YOLO: { modelType: ["yolo11n", "yolo11s"] },
    },
    VOICE_CLASSIFICATION: {
      CNNVoice: { modelType: ["voice-cnn"] },
    },
  },
}
