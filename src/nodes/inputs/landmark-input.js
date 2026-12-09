import {
  defineNode,
  IntegerInterface,
  NodeInterface,
} from "baklavajs"

import { setType } from "@baklavajs/interface-types"
import { modelInput } from "../interfaces/interface-types"
import { contextExtension } from "@/engine/board-node-options"
import { TRAINING } from "@/engine/extensions"
import { t } from "@/plugins/i18n"

// The input of a classifier trained in the browser. What the model looks at
// in each labelled picture is not a setting here: it is the `landmark` of
// the project's extension (extensions/*/config.js), one of
// - "image": the whole picture, as the 1280 features of an ImageNet
//   MobileNetV2 without its last layer (transfer learning;
//   mobilenet_v2_no_top.mud on mAI Plus)
// - "hand", "face", "body": the points MediaPipe (hands, faces) or
//   YOLO11n-pose (bodies) find, and MaixPy's models of the same families on
//   mAI Plus
// The model designer names the box after it (designer.node.looksAt).
export const LandmarkInputNode = defineNode({
  type: "LandmarkInput",
  title: t("designer.node.landmarkInput"),
  inputs: {
    train_split: () => new IntegerInterface(t("designer.field.trainSplit"), 80, 50, 100).setPort(false),
  },
  outputs: {
    result: () => new NodeInterface(t("designer.field.modelInput")).use(setType, modelInput),
  },
  calculate({ train_split }) {
    return {
      result: {
        method: TRAINING.BROWSER,
        landmark: contextExtension()?.landmark ?? null,
        train_split,
      },
    }
  },
})
