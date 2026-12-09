/**
 * model.onnx (fp32) that the server exports before converting to ncnn or
 * cvimodel. The KMV simulator runs it in the browser; it never goes to the
 * board, so it is not part of any ModelFormat's `files`.
 *
 * It lives next to the board model as `${projectId}/model.onnx` in browser
 * FS and as `model/model.onnx` in the project zip. Projects converted before
 * this file existed simply have no simulator model, and the simulator falls
 * back to its fixed answers.
 */

export const SIM_EXT = "onnx"
export const SIM_SERVER_FILENAME = "model.onnx"

const SUPPORTED_PROJECT_TYPES = new Set(["IMAGE_CLASSIFICATION", "OBJECT_DETECTION"])

export function simModelSupported(projectType) {
  return SUPPORTED_PROJECT_TYPES.has(projectType)
}

export function simModelPath(projectId) {
  return `${projectId}/model.${SIM_EXT}`
}

/** GET output/model.onnx from the training server; null when it is not there. */
export async function downloadSimModel(axios, serverUrl, projectId, onProgress) {
  try {
    const resp = await axios.get(
      `${serverUrl}/projects/${projectId}/output/${SIM_SERVER_FILENAME}`,
      { responseType: "blob", onDownloadProgress: onProgress },
    )

    return resp.data || null
  } catch (e) {
    return null
  }
}

export async function saveSimModel(fs, projectId, blob) {
  await fs.writeFile(simModelPath(projectId), new Blob([blob]))
}

export async function removeSimModel(fs, projectId) {
  try {
    await fs.removeFile(simModelPath(projectId))
  } catch (e) {
    // not there
  }
}

/** File from browser FS, or null when the project has no simulator model. */
export async function readSimModel(fs, projectId) {
  try {
    if (!(await fs.exists(simModelPath(projectId)))) return null

    return await fs.readAsFile(simModelPath(projectId))
  } catch (e) {
    return null
  }
}

/** Adds model/model.onnx to the zip when the project has one. */
export async function packSimModel(zip, fs, projectId) {
  const file = await readSimModel(fs, projectId)
  if (!file) return false

  // ArrayBuffer rather than the File itself, so JSZip needs no FileReader
  zip.folder("model").file(`model.${SIM_EXT}`, await file.arrayBuffer())

  return true
}

/** Restores model/model.onnx from the zip, or removes a stale one left in FS. */
export async function loadSimModel(zip, projectId, fs) {
  const entry = zip.folder("model").file(`model.${SIM_EXT}`)
  if (!entry) {
    await removeSimModel(fs, projectId)

    return false
  }
  await saveSimModel(fs, projectId, await entry.async("arraybuffer"))

  return true
}
