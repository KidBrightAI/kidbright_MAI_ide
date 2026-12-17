export default {
  id: "VOICE_CLASSIFICATION",
  name: "Voice Classification",
  title: {
    th: "Time series: การแยกแยะเสียง (Voice Classification)",
    en: "Time series: voice classification",
  },
  description: {
    th: "แยกเสียงพูดหรือเสียงต่าง ๆ ออกจากกัน",
    en: "Tell spoken words or other sounds apart",
  },
  icon: "mdi-microphone-outline",
  order: 60,
  type: "Classifier",

  // What the IDE needs to know about this type (src/engine/extensions.js).
  // The simulator has no microphone yet, so its models run only on boards.
  training: ["colab"],
  web: false,
  dataset: "voice",
  blocks: "voice",

  options: {
    durations : {
      title: {
        th: "ระยะเวลาอัดเสียง (วินาที)",
        en: "Duration (seconds)",
      },
      type: 'number',
      value: 3,
    },
  }, // not use yet
  // model: {}, // json of pre-config Model Design, this will register auto by ExtensionManager
  instructions: {
    capture: "VoiceClassification/Instructions/CaptureInstruction.vue",
    annotate: "VoiceClassification/Instructions/AnnotateInstruction.vue",
    train: "VoiceClassification/Instructions/TrainInstruction.vue",
  },

  //components : ['image_classification/components/Capture.vue'] // this will register auto by ExtensionManager
}
  