import {
  defineNode,
  IntegerInterface,
  NumberInterface,
  SelectInterface,
  NodeInterface,
} from "baklavajs"

import { reactive } from "vue"
import { setType } from "@baklavajs/interface-types"
import { modelInput } from "../interfaces/interface-types"
import { t } from "@/plugins/i18n"

// The classifier on top of the features, trained in the browser
// (src/engine/classifiers). The node shows only the settings of the
// classifier that is picked; all of them stay in the saved graph.
export const CLASSIFIERS = [
  { text: t("designer.option.knn"), value: "knn" },
  { text: t("designer.option.svc"), value: "svc" },
  { text: t("designer.option.mlp"), value: "mlp" },
]

const METRICS = [
  { text: t("designer.option.euclidean"), value: "euclidean" },
  { text: t("designer.option.cosine"), value: "cosine" },
]

export const SETTINGS_OF = Object.freeze({
  knn: ["k", "metric"],
  svc: ["C"],
  mlp: ["hidden", "epochs", "learning_rate"],
})

const ALL_SETTINGS = Object.values(SETTINGS_OF).flat()
const SHOW_SETTINGS = Symbol("showSettings")

// Through Vue's proxy of each field, so the node redraws: the renderer
// filters out hidden fields in a computed that reads them reactively.
export function showSettingsOf(node, kind) {
  const keep = SETTINGS_OF[kind] || []
  for (const name of ALL_SETTINGS) {
    const field = node.inputs[name]
    if (field) reactive(field).hidden = !keep.includes(name)
  }
}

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

  // A saved graph sets the classifier through the same value event when it
  // loads. The token must not be the node: Baklava keys listeners by token,
  // and the node already listens with itself to save the graph on changes.
  onCreate() {
    showSettingsOf(this, this.inputs.classifier.value)
    this.inputs.classifier.events.setValue.subscribe(SHOW_SETTINGS, kind => showSettingsOf(this, kind))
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
