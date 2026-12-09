import {
  defineNode,
  IntegerInterface,
  SelectInterface,
  NodeInterface,
} from "baklavajs"

import { setType } from "@baklavajs/interface-types"
import { modelInput } from "../interfaces/interface-types"
import { t } from "@/plugins/i18n"

// What the model looks at in each labelled picture, for the classifier
// that trains in the browser:
// - the whole picture: the 1280 features of an ImageNet MobileNetV2 without
//   its last layer (transfer learning; mobilenet_v2_no_top.mud on mAI Plus)
// - a hand, a face or a body: the points MediaPipe (hands, faces) or
//   YOLO11n-pose (bodies) find, and MaixPy's models of the same families
//   on mAI Plus
// The whole picture comes first: it suits most image classification projects.
export const LANDMARKS = [
  { text: t("designer.option.image"), value: "image" },
  { text: t("designer.option.hand"), value: "hand" },
  { text: t("designer.option.face"), value: "face" },
  { text: t("designer.option.body"), value: "body" },
]

export const LandmarkInputNode = defineNode({
  type: "LandmarkInput",
  title: t("designer.node.landmarkInput"),
  inputs: {
    landmark: () => new SelectInterface(t("designer.field.landmark"), "image", LANDMARKS).setPort(false),
    train_split: () => new IntegerInterface(t("designer.field.trainSplit"), 80, 50, 100).setPort(false),
  },
  outputs: {
    result: () => new NodeInterface(t("designer.field.modelInput")).use(setType, modelInput),
  },
  calculate({ landmark, train_split }) {
    return {
      result: {
        pipeline: "landmark",
        landmark,
        train_split,
      },
    }
  },
})
