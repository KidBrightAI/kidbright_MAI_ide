import {
  defineNode,
  IntegerInterface,
  SelectInterface,
  NodeInterface,
} from "baklavajs"

import { setType } from "@baklavajs/interface-types"
import { modelInput } from "../interfaces/interface-types"
import { t } from "@/plugins/i18n"

// Landmarks found in each labelled image (MediaPipe in the browser,
// MaixPy's models on the board) become the features of the classifier.
// Only hands for now; body and face come with their models.
export const LANDMARKS = [
  { text: t("designer.option.hand"), value: "hand" },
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
