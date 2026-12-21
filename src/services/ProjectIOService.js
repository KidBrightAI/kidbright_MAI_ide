import JSZip from "jszip"
import ObjectDetectionStrategy from "@/engine/project-strategies/ObjectDetectionStrategy"
import ImageClassificationStrategy from "@/engine/project-strategies/ImageClassificationStrategy"
import VoiceClassificationStrategy from "@/engine/project-strategies/VoiceClassificationStrategy"
import { loadSimModel, packSimModel, pickByType } from "@/engine/model-formats"
import { DATASET, extensionById, isReadyModel } from "@/engine/extensions"

// How each kind of dataset goes into a project file. A type of model names
// its kind with `dataset` in its extension's config.
const STRATEGIES = {
  [DATASET.IMAGES]: ImageClassificationStrategy,
  [DATASET.OBJECTS]: ObjectDetectionStrategy,
  [DATASET.VOICE]: VoiceClassificationStrategy,
}

export default class ProjectIOService {
  constructor(fs) {
    this.fs = fs
    this.strategies = Object.fromEntries(Object.entries(STRATEGIES).map(([kind, Strategy]) => [kind, new Strategy(fs)]))
  }

  // by the project's type of model (an extension id)
  getStrategy(projectType) {
    const kind = extensionById(projectType)?.dataset

    return kind ? this.strategies[kind] : undefined
  }

  async saveProject(workspaceState, datasetStore, filename, mode = 'download') {
    console.log("saving project via service")
    let zip = new JSZip()

    // Save Project State
    zip.file("project.json", JSON.stringify({
      ...workspaceState,

      // plugin: pluginInstalled // Passed in state? or handled externally? 
      // workspace.js: plugin: usePluginStore().installed
      // We should probably pass the full object necessary or handle it in caller.
      // For now, assume workspaceState contains everything needed OR caller handles modification.
    }))

    // Save Dataset Meta
    zip.file("dataset.json", JSON.stringify({
      project: datasetStore.project,
      datasetType: datasetStore.datasetType,
      data: datasetStore.data,
      baseURL: datasetStore.baseURL,
    }))

    // Delegate to Strategy
    const strategy = this.getStrategy(workspaceState.projectType)
    if (strategy) {
      await strategy.save(zip, datasetStore, workspaceState)
    } else {
      // Fallback for simple projects or error?
      // Old logic didn't break if no type, just didn't save specific dataset files.
      // But it DID loop through datasets.
      // If type is null (e.g. Block mode only), we might still want to save images?
      // Current workspace.js logic:
      // if (projectType == X) ... else if (Y) ...
      // AND THEN loop datasets.
      // But if projectType is NULL, the loops inside if/else don't run.
      // BUT lines 119-155 in original workspace.js save files regardless?
      // Ah, lines 122 check projectType again.
      // So if projectType is null, it loops but does nothing except update progress?
      // No, line 120 gets filename.
      // Line 122 checks.
      // So yes, if projectType is unknown, it pretty much does nothing with files.
    }

    // a ready-made model has no files of the project's own
    if (workspaceState.model && !isReadyModel(workspaceState.model)) {
      try {
        const Format = pickByType(workspaceState.model.type)
        await Format.packInZip(zip, this.fs, workspaceState.id)
      } catch (e) {
        console.warn("Model files not found for saving", e)
      }

      // model.onnx for the KMV simulator, when the project has one
      await packSimModel(zip, this.fs, workspaceState.id)
    }

    // Generate Zip
    let zipBlob = await zip.generateAsync({
      type: "blob",
      compression: "STORE",
    })

    if (mode === 'download') {
      filename = filename.endsWith(".zip") ? filename : filename + ".zip"
      this.downloadBlob(filename, zipBlob)

      return true
    } else {
      return zipBlob
    }
  }

  async loadProjectZip(zipData, workspaceStore, datasetStore) {
    let zip = new JSZip()
    await zip.loadAsync(zipData)

    let projectData = await zip.file("project.json").async("string")
    projectData = JSON.parse(projectData)

    // Clean old data
    try {
      if (projectData.id) await this.fs.removeFolder(projectData.id)
      if (workspaceStore.id) await this.fs.removeFolder(workspaceStore.id)
    } catch (e) {
      console.log("Cleanup error (normal if new)", e)
    }

    // Load Dataset Meta
    let entry = await datasetStore.prepareDataset(projectData.id)
    let datasetData = await zip.file("dataset.json").async("string")
    datasetData = JSON.parse(datasetData)

    // Delegate to Strategy
    const strategy = this.getStrategy(projectData.projectType)
    if (strategy) {
      await strategy.load(zip, projectData, datasetStore, datasetData)
    }

    // Load Model
    if (projectData.model && !isReadyModel(projectData.model)) {
      try {
        const Format = pickByType(projectData.model.type)
        await Format.loadFromZip(zip, projectData.id, this.fs)
      } catch (e) {
        console.warn("Model load from zip failed", e)
      }
      await loadSimModel(zip, projectData.id, this.fs)
    }

    return { projectData, datasetData, entry }
  }

  downloadBlob(filename, data) {
    var a = document.createElement("a")
    document.body.appendChild(a)
    a.style = "display: none"
    let url = window.URL.createObjectURL(data)
    a.href = url
    a.download = filename
    a.click()
    window.URL.revokeObjectURL(url)
    document.body.removeChild(a)
  }
}
