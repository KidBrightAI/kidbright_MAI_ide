import ModelFormat from "./base"

/**
 * Landmark classifier trained in the browser — single file:
 *   model.json   (feature spec, labels, scaler and KNN / SVC / MLP parameters; hash source)
 *
 * Written by src/engine/classifiers in the model designer, not by the
 * Colab server, so there is nothing to download. On the board it is
 * /root/model/<hash>.json, which classifier_runtime.py on mAI Plus picks
 * up: the landmark model itself (hand_landmarks.mud) comes with MaixPy.
 */
export default class LandmarkJson extends ModelFormat {
  static id = "landmark-json"
  static files = [
    { role: "primary", ext: "json", serverFilename: null },
  ]
}
