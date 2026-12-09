import {
  defineNode,
  IntegerInterface,
  SelectInterface,
  NodeInterface,
} from "baklavajs"

import { setType } from "@baklavajs/interface-types"
import { modelInput } from "../interfaces/interface-types"
import { t } from "@/plugins/i18n"

// Landmarks found in each labelled image become the features of the
// classifier. In the browser: MediaPipe for hands and faces, YOLO11n-pose
// for bodies; on mAI Plus: MaixPy's models of the same families.
// "Whole image" is transfer learning: the 1280 features of an ImageNet
// MobileNetV2 without its last layer (mobilenet_v2_no_top.mud on mAI Plus).
export const LANDMARKS = [
  { text: t("designer.option.hand"), value: "hand" },
  { text: t("designer.option.face"), value: "face" },
  { text: t("designer.option.body"), value: "body" },
  { text: t("designer.option.image"), value: "image" },
]

export const LandmarkInputNode = defineNode({
  type: "LandmarkInput",
  title: t("designer.node.landmarkInput"),
  inputs: {
    landmark: () => new SelectInterface(t("designer.field.landmark"), "hand", LANDMARKS).setPort(false),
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
