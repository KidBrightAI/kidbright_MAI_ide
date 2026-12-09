import {
  defineNode,
  IntegerInterface,
  NumberInterface,
  SelectInterface,
  NodeInterface,
} from "baklavajs"

import { setType } from "@baklavajs/interface-types"
import { modelInput } from "../interfaces/interface-types"
import { t } from "@/plugins/i18n"

// The classifier on top of the landmarks, trained in the browser
// (src/engine/classifiers). Each setting names the classifier it belongs to.
export const CLASSIFIERS = [
  { text: t("designer.option.knn"), value: "knn" },
  { text: t("designer.option.svc"), value: "svc" },
  { text: t("designer.option.mlp"), value: "mlp" },
]

const METRICS = [
  { text: t("designer.option.euclidean"), value: "euclidean" },
  { text: t("designer.option.cosine"), value: "cosine" },
]

export const FeatureClassifierNode = defineNode({
  type: "FeatureClassifier",
  title: t("designer.node.featureClassifier"),
  inputs: {
    modelInput: () => new NodeInterface(t("designer.field.modelInput")).use(setType, modelInput),
    classifier: () => new SelectInterface(t("designer.field.classifier"), "knn", CLASSIFIERS).setPort(false),
    k: () => new IntegerInterface(t("designer.field.knnK"), 3, 1, 25).setPort(false),
    metric: () => new SelectInterface(t("designer.field.knnMetric"), "euclidean", METRICS).setPort(false),
    C: () => new NumberInterface(t("designer.field.svcC"), 1, 0.01, 100).setPort(false),
    hidden: () => new IntegerInterface(t("designer.field.mlpHidden"), 64, 4, 256).setPort(false),
    epochs: () => new IntegerInterface(t("designer.field.mlpEpochs"), 100, 10, 1000).setPort(false),
    learning_rate: () => new NumberInterface(t("designer.field.mlpLearningRate"), 0.01, 0.0001, 0.1).setPort(false),
  },
  calculate({ modelInput: input, classifier, k, metric, C, hidden, epochs, learning_rate }) {
    return {
      result: {
        ...input,
        classifier,
        k,
        metric,
        C,
        hidden,
        epochs,
        learning_rate,
      },
    }
  },
})
