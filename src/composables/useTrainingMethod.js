import { computed } from "vue"
import { useWorkspaceStore } from "@/store/workspace"
import { boardRuns, currentMethod, landmarkFor, trainingMethods, TRAINING } from "@/engine/extensions"

// How the open project trains its model, and what follows from it, read
// from its extension's config and its board's (see src/engine/extensions.js).
// The Capture and Annotate steps use it before the Train page has ever made
// a designer config: a new project starts with its default method.
export function useTrainingMethod() {
  const workspaceStore = useWorkspaceStore()

  const methods = computed(() => trainingMethods(workspaceStore.extension))
  const method = computed(() => currentMethod(workspaceStore.trainConfig, workspaceStore.extension, workspaceStore.currentBoard))
  const inBrowser = computed(() => method.value === TRAINING.BROWSER)

  // what a model trained in the browser looks at, or null
  const landmark = computed(() => landmarkFor(workspaceStore.extension, method.value))

  // whether the project's board runs the models of this method itself
  const runsOnBoard = computed(() => boardRuns(workspaceStore.currentBoard, workspaceStore.extension, method.value))

  return { methods, method, inBrowser, landmark, runsOnBoard }
}
