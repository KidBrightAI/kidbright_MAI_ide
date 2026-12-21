<script setup>
import Header from '@/components/Header.vue'
import BlocklyComponent from "@/components/Blockly.vue"
import { pythonGenerator } from "blockly/python"
import Footer from "@/components/Footer.vue"
import { useWorkspaceStore } from "@/store/workspace"
import { useBoardStore } from "@/store/board"
import { usePluginStore } from "@/store/plugin"
import { useConfirm } from "@/components/comfirm-dialog"
import { toast } from "vue3-toastify"
import { useI18n } from "vue-i18n"
import { useRouter } from 'vue-router'

import { randomId } from "@/components/utils"

import { onMounted, ref, shallowRef, nextTick, watch, onBeforeUnmount } from "vue"; //Simulator Add {onBeforeUnmount, onBeforeMoun}

import { Splitpanes, Pane } from 'splitpanes'
import 'splitpanes/dist/splitpanes.css'
import 'xterm/css/xterm.css'

import { sleep } from "@/engine/helper"
import { loadPlugin } from "@/engine/board"

import { useDialogs } from "@/composables/useDialogs"
import { useBottomPane } from "@/composables/useBottomPane"
import { useProjectActions } from "@/composables/useProjectActions"

//------- Dialogs --------//
import NewProjectDialog from "@/components/dialog/NewProjectDialog.vue"
import ExampleDialog from "@/components/dialog/ExampleDialog.vue"
import PluginDialog from "@/components/dialog/PluginDialog.vue"
import ConnectWifiDialog from "@/components/dialog/ConnectWifiDialog.vue"
import SavingProjectDialog from "@/components/dialog/SavingProjectDialog.vue"
import SaveProjectDialog from "@/components/dialog/SaveProjectDialog.vue"
import UploadProjectDialog from "@/components/dialog/UploadProjectDialog.vue"
import OpeningProjectDialog from "@/components/dialog/OpeningProjectDialog.vue"
import NewModelDialog from "@/components/dialog/NewModelDialog.vue"
import FileExplorerDialog from "@/components/dialog/FileExplorerDialog.vue"
import SelectBoardDialog from "@/components/dialog/SelectBoardDialog.vue"
import SecureConnectDialog from "@/components/dialog/SecureConnectDialog.vue"
import DeployAsAppDialog from "@/components/dialog/DeployAsAppDialog.vue"

//------- Assets --------//
import RobotPoker from "@/assets/images/png/Mask_Group_12.png"

import SimulatorController from "@/components/SimulatorController.vue"; //Simulator Add
import SimLandmarkOverlay from "@/components/SimLandmarkOverlay.vue"
import { aev } from '../../AE/AEsession.js'; //Simulator Add
import { runSimulatorPython, stopSimulatorPython } from '@/store/simulator' //Simulator Add

//import { logkmv } from "@/components/SimulatorController.vue"; //Simulator Add

const showSimulator = ref(false)//Simulator Add
const isSimDocked = ref(false)//Simulator Add
const simulator = ref(null)//Simulator Add
const bgWebcamVideo = ref(null)//Simulator Add
const isBgWebcamActive = ref(false)//Simulator Add
const showWebcamPreview = ref(false)//Simulator Add
const isWebcamMirrored = ref(false)//Simulator Add
const webcamResolutionText = ref("")//Simulator Add
const webcamPos = ref({ x: 24, y: null })//Simulator Add
let webcamDragOffset = null//Simulator Add
let bgWebcamStream = null//Simulator Add
let bgWebcamStarting = false//Simulator Add

const confirm = useConfirm()
const { t } = useI18n()
const workspaceStore = useWorkspaceStore()
const boardStore = useBoardStore()
const pluginStore = usePluginStore()
const router = useRouter()

const blocklyComp = ref()
const footer = shallowRef()
const splitpanesRef = ref()

const selectedMenu = ref(workspaceStore.currentBoard ? 4 : 0)
const isProjectCreating = ref(false)

const { dialogs } = useDialogs()

//simulator add (start)
let updateImpactTimer;
function generateRandomSessionID(length) {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  let result = ''
  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * characters.length);
    result += characters.charAt(randomIndex);
  }
  return result;
}
setInterval(() => { aev.duration++ }, 1000);


const generateSimCode = () => {
  if (!blocklyComp.value?.workspace) return ""
  try {
    pythonGenerator.STATEMENT_PREFIX = '_kmv_step(%1)\n'
    const code = pythonGenerator.workspaceToCode(blocklyComp.value.workspace)
    pythonGenerator.STATEMENT_PREFIX = ''
    return code
  } catch (e) {
    pythonGenerator.STATEMENT_PREFIX = ''
    console.warn("[Simulator] Error generating sim code with prefix:", e)
    return pythonGenerator.workspaceToCode(blocklyComp.value.workspace)
  }
}

const DISPLAY_CAMERA_BLOCK_TYPES = new Set([
  'maix3_display_camera',
  'display_camera',
  'maix4_display_camera',
  'maix3_camera_capture',
  'camera_capture',
  'maix4_camera_capture',
])

const hasDisplayCameraBlock = (code = "") => {
  const ws = blocklyComp.value?.workspace
  if (ws && typeof ws.getAllBlocks === 'function') {
    const hasBlock = ws.getAllBlocks(false).some(
      block => DISPLAY_CAMERA_BLOCK_TYPES.has(block.type) && (typeof block.isEnabled !== 'function' || block.isEnabled())
    )
    if (hasBlock) return true
  }
  return /\bcamera\.capture\s*\(\s*\)|\bcam\.read\s*\(\s*\)/.test(code)
}

let ideWebcamTargetRes = null

const updateWebcamResolutionLabel = () => {
  if (ideWebcamTargetRes && ideWebcamTargetRes.width > 0 && ideWebcamTargetRes.height > 0) {
    webcamResolutionText.value = `${ideWebcamTargetRes.width}×${ideWebcamTargetRes.height}`
    return
  }
  const v = bgWebcamVideo.value
  if (v && v.videoWidth && v.videoHeight) {
    webcamResolutionText.value = `${v.videoWidth}×${v.videoHeight}`
  }
}

const onWebcamMetadataLoaded = () => {
  updateWebcamResolutionLabel()
}

const onWebcamDragMove = event => {
  if (!webcamDragOffset) return
  const maxX = Math.max(0, window.innerWidth - 260)
  const maxY = Math.max(0, window.innerHeight - 210)
  webcamPos.value = {
    x: Math.min(maxX, Math.max(8, event.clientX - webcamDragOffset.dx)),
    y: Math.min(maxY, Math.max(8, event.clientY - webcamDragOffset.dy)),
  }
}

const onWebcamDragEnd = () => {
  webcamDragOffset = null
  window.removeEventListener('mousemove', onWebcamDragMove)
  window.removeEventListener('mouseup', onWebcamDragEnd)
}

const onWebcamDragStart = event => {
  const card = event.currentTarget?.parentElement
  const rect = card ? card.getBoundingClientRect() : { left: 24, top: window.innerHeight - 230 }
  webcamDragOffset = {
    dx: event.clientX - rect.left,
    dy: event.clientY - rect.top,
  }
  window.addEventListener('mousemove', onWebcamDragMove)
  window.addEventListener('mouseup', onWebcamDragEnd)
}

const setIdeWebcamResolution = async (width, height) => {
  const w = Math.max(16, Math.min(1920, parseInt(width, 10) || 0))
  const h = Math.max(16, Math.min(1080, parseInt(height, 10) || 0))
  if (w <= 0 || h <= 0) return

  // กรองค่าซ้ำ: หากความละเอียดตรงกับค่าปัจจุบันอยู่แล้ว ไม่ต้องสั่ง applyConstraints ซ้ำ (ป้องกันภาพกล้องค้างเมื่ออยู่ในลูป forever)
  if (ideWebcamTargetRes && ideWebcamTargetRes.width === w && ideWebcamTargetRes.height === h) {
    return
  }

  ideWebcamTargetRes = { width: w, height: h }
  if (typeof window !== 'undefined') {
    window.ideWebcamTargetResolution = ideWebcamTargetRes
  }
  updateWebcamResolutionLabel()

  if (bgWebcamStream) {
    const videoTrack = bgWebcamStream.getVideoTracks()[0]
    if (videoTrack && typeof videoTrack.applyConstraints === 'function') {
      try {
        await videoTrack.applyConstraints({
          width: { ideal: w },
          height: { ideal: h },
        })
      } catch (e) {
        console.warn("[IDE Webcam] applyConstraints fallback to canvas scaling:", e)
      }
    }
  }
}

const getIdeWebcamDimensions = () => {
  if (ideWebcamTargetRes && ideWebcamTargetRes.width > 0 && ideWebcamTargetRes.height > 0) {
    return { width: ideWebcamTargetRes.width, height: ideWebcamTargetRes.height }
  }
  const v = bgWebcamVideo.value
  if (v && v.videoWidth > 0 && v.videoHeight > 0) {
    return { width: v.videoWidth, height: v.videoHeight }
  }
  return { width: 240, height: 240 }
}

const stopBackgroundWebcam = () => {
  if (bgWebcamStream) {
    try {
      bgWebcamStream.getTracks().forEach(track => track.stop())
    } catch (e) {
      console.warn("[IDE Webcam] Error stopping tracks:", e)
    }
    bgWebcamStream = null
    console.log("[IDE Webcam] Background webcam stopped.")
  }
  isBgWebcamActive.value = false
  showWebcamPreview.value = false
  webcamResolutionText.value = ""
  if (bgWebcamVideo.value) {
    bgWebcamVideo.value.srcObject = null
  }
  if (typeof window !== 'undefined') {
    window.ideBackgroundWebcamStream = null
  }
  if (simulator.value && typeof simulator.value.setWebcamStream === 'function') {
    simulator.value.setWebcamStream(null)
  }
}

const startBackgroundWebcam = async (width = null, height = null) => {
  if (width && height) {
    ideWebcamTargetRes = {
      width: Math.max(16, Math.min(1920, parseInt(width, 10) || 240)),
      height: Math.max(16, Math.min(1080, parseInt(height, 10) || 240)),
    }
    if (typeof window !== 'undefined') {
      window.ideWebcamTargetResolution = ideWebcamTargetRes
    }
  }

  if (bgWebcamStream && bgWebcamStream.getTracks().some(t => t.readyState === 'live')) {
    isBgWebcamActive.value = true
    if (width && height) {
      setIdeWebcamResolution(width, height)
    }
    if (simulator.value && typeof simulator.value.setWebcamStream === 'function') {
      simulator.value.setWebcamStream(bgWebcamStream)
    }
    return bgWebcamStream
  }
  if (bgWebcamStarting) return null
  if (!navigator?.mediaDevices?.getUserMedia) {
    console.warn("[IDE Webcam] getUserMedia is not supported in this browser.")
    return null
  }

  bgWebcamStarting = true
  try {
    const videoConstraint = (ideWebcamTargetRes && ideWebcamTargetRes.width > 0 && ideWebcamTargetRes.height > 0)
      ? { width: { ideal: ideWebcamTargetRes.width }, height: { ideal: ideWebcamTargetRes.height } }
      : true
    const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: false })
    if (!showSimulator.value) {
      stream.getTracks().forEach(track => track.stop())
      return null
    }
    bgWebcamStream = stream
    isBgWebcamActive.value = true
    await nextTick()
    if (bgWebcamVideo.value) {
      bgWebcamVideo.value.srcObject = stream
      try {
        await bgWebcamVideo.value.play()
        onWebcamMetadataLoaded()
      } catch (playErr) {
        console.warn("[IDE Webcam] Video autoplay warning:", playErr)
      }
    }
    if (typeof window !== 'undefined') {
      window.ideBackgroundWebcamStream = stream
      window.ideBackgroundWebcamVideo = bgWebcamVideo.value
    }
    if (simulator.value && typeof simulator.value.setWebcamStream === 'function') {
      simulator.value.setWebcamStream(stream)
    }
    console.log("[IDE Webcam] Background webcam started.")
    return stream
  } catch (err) {
    isBgWebcamActive.value = false
    console.warn("[IDE Webcam] Unable to open background webcam:", err)
    return null
  } finally {
    bgWebcamStarting = false
  }
}

const syncBackgroundWebcam = (code = "") => {
  ideWebcamTargetRes = null
  if (typeof window !== 'undefined') {
    window.ideWebcamTargetResolution = null
  }
  if (showSimulator.value && hasDisplayCameraBlock(code)) {
    startBackgroundWebcam()
  } else {
    stopBackgroundWebcam()
  }
}

const openSimulator = async () => {
  const code = generateSimCode()
  if (showSimulator.value === false) {
    showSimulator.value = true
    syncBackgroundWebcam(code)
    await sleep(600)
  } else {
    syncBackgroundWebcam(code)
  }
  if (code) {
    toast.info(t("simulator.uploading"))
    await boardStore.upload_kmv(code)
    toast.success(t("simulator.uploaded"))
  }
}

const closeSimulator = () => {
  showSimulator.value = false
  stopBackgroundWebcam()
  stopSimulatorPython()
}

const toggleSimDock = () => {
  isSimDocked.value = !isSimDocked.value
}
//simulator add (end)

const {
  bottomPaneSize,
  bottomMinPaneSize,
  bottomMaxPaneSize,
  isSerialPanelOpen,
  serialMonitorBridge,
  onResized,
  onSerial,
  mountSerial,
  resetTerminal,
  calculateMinBottomPlaneSize,
} = useBottomPane({
  workspaceStore,
  boardStore,
  splitpanesRef,
  blocklyComp,
  footer,
  selectedMenu,
})

const {
  createdProject,
  newProjectConfirm,
  openProject,
  saveProject,
  deleteProject,
  selectProjectType,
  onExampleOpen,
  onAiOpen,
} = useProjectActions({
  workspaceStore,
  confirm,
  router,
  blocklyComp,
  dialogs,
  selectedMenu,
  onResized,
})

//=====================================================================//
//========================= Board Selection =========================//
//=====================================================================//

const onBoardSelected = async board => {
  if (isProjectCreating.value) return
  isProjectCreating.value = true
  try {
    const project = {
      name: `${board.name} project`,
      id: `${board.id}_${randomId()}`,
      projectType: null,
      projectTypeTitle: "",
      lastUpdate: new Date(),
      extension: null,
      model: null,
      dataset: [],
      labels: [],
      board: board.id,
    }
    await createdProject(project)
  } catch (error) {
    console.error("Error creating project from board selection:", error)
    toast.error(t("page.home.createProjectFailed"))
  } finally {
    isProjectCreating.value = false
  }
}

const openSelectBoardDialog = () => {
  if (workspaceStore.currentBoard) {
    newProjectConfirm()
  } else {
    dialogs.value.selectBoard = true
  }
}

//=====================================================================//
//========================= Blockly Actions =========================//
//=====================================================================//

const undo = () => blocklyComp.value?.undo()
const redo = () => blocklyComp.value?.redo()

const download = async event => {
  // On boards that support packaged Maix apps (MaixCAM), Ctrl+click on
  // the upload button opens the Deploy-as-App dialog instead of the
  // ad-hoc /root/app/run.py upload. V831 keeps Ctrl+click as
  // "writeStartup" — its init.d-based auto-start is the only thing
  // that modifier was ever meaningful for.
  if (event?.ctrlKey && workspaceStore.currentBoard?.appTemplate) {
    dialogs.value.deployAsApp = true
    return
  }

  if (!isSerialPanelOpen.value) {
    await onSerial()
    await sleep(1000)
  }
  resetTerminal()

  const code = pythonGenerator.workspaceToCode(blocklyComp.value.workspace)
  const isWriteStartupScriptNeeded = event?.ctrlKey
  if (isWriteStartupScriptNeeded) {
    toast.info(t("page.home.writingStartupScript"))
  }

  const res = await boardStore.upload(code, isWriteStartupScriptNeeded)
  toast[res ? 'success' : 'error'](res ? t("page.home.uploadSuccess") : t("page.home.uploadFailed"))
}

const onStop = async () => {
  try {
    await boardStore.stopProgram()
    toast.info(t("page.home.programStopped"))
  } catch (e) {
    console.error("stopProgram failed", e)
    toast.error(t("page.home.stopFailed", { error: e?.message || e }))
  }
}

//=====================================================================//
//===================== Deploy as App (V2 only) ======================//
//=====================================================================//

/**
 * Renders the user's project into a Maix App folder under
 * /maixapp/apps/<id>/ on the board. Uses the static template that
 * ships under boards/kidbright-mai-plus/app_template/ (loaded into
 * `currentBoard.appTemplate` by main.js) and the live Blockly code as
 * run.py. The template's main.py spawns run.py and watches the
 * touchscreen for an exit-zone tap.
 */
const onDeployAsApp = async submitted => {
  const board = workspaceStore.currentBoard
  const tpl = board?.appTemplate
  if (!tpl) {
    toast.error(t("page.home.deployUnsupported"))
    return
  }

  const code = pythonGenerator.workspaceToCode(blocklyComp.value.workspace)
  // Deploy uses a different wrapper than Run: board.codeTemplate calls
  // kill_system_app() which would tear down the launcher (our parent
  // process) — fine for Run, fatal for Deploy. The board ships a
  // run_template.py with just signal handlers + ##{main}## hole.
  const runTemplate = tpl["run_template.py"] || board.codeTemplate || "##{main}##"
  const wrapped = runTemplate.replace("##{main}##", code)

  // Render app.yaml from the template by string-substituting {{key}}.
  const yamlTpl = tpl["app.yaml.tpl"] || ""
  const yamlText = yamlTpl
    .replaceAll("{{id}}",      submitted.id)
    .replaceAll("{{name}}",    submitted.name)
    .replaceAll("{{version}}", submitted.version || "1.0.0")
    .replaceAll("{{author}}",  submitted.author || "kidbright")
    .replaceAll("{{desc}}",    submitted.desc || "")

  // Resolve the icon: user upload wins, else the bundled default PNG.
  let iconBytes
  if (submitted.iconFile) {
    iconBytes = await submitted.iconFile.arrayBuffer()
  } else {
    const url = tpl["app.png"]
    iconBytes = await (await fetch(url)).arrayBuffer()
  }

  const files = [
    { name: "app.yaml", content: yamlText },
    { name: "main.py",  content: tpl["main.py"] || "" },
    { name: "run.py",   content: wrapped },
    { name: "app.png",  content: iconBytes },
  ]

  // The submit button's spinner + label "กำลังติดตั้ง..." already tells
  // the user we got the click. uploadModelIfNeeded / writeFile emit
  // their own progress toasts, so a top-level info toast here just
  // adds noise — let the final success/error toast be the only banner.
  try {
    const ok = await boardStore.deployAsApp({
      appId: submitted.id,
      autoStart: !!submitted.autoStart,
      files,
    })
    if (ok) {
      toast.success(t("page.home.deploySuccess", { name: submitted.name || submitted.id }))
      dialogs.value.deployAsApp = false
    } else {
      toast.error(t("page.home.deployFailed"))
    }
  } catch (e) {
    console.error("deployAsApp failed", e)
    toast.error(t("page.home.deployError", { error: e?.message || e }))
  }
}

//=====================================================================//
//========================== Plugin Events ==========================//
//=====================================================================//

const onInstallPlugin = async plugin => {
  plugin.installing = true
  setTimeout(async () => {
    pluginStore.installed.push(plugin)
    await loadPlugin(pluginStore.installed)
    plugin.installing = false
    toast.success(t("page.home.pluginInstalled"))
    if (selectedMenu.value === 4) {
      blocklyComp.value.reload()
    }
  }, 1000)
}

const onUninstallPlugin = async plugin => {
  plugin.installing = true
  setTimeout(() => {
    const index = pluginStore.installed.findIndex(item => item.name === plugin.name)
    if (index > -1) {
      pluginStore.installed.splice(index, 1)
    }
    plugin.installing = false
    toast.success(t("page.home.pluginUninstalled"))
    if (selectedMenu.value === 4) {
      blocklyComp.value.reload()
    }
  }, 1000)
}

//=====================================================================//
//========================= Lifecycle Hooks =========================//
//=====================================================================//

const addChangeListener = () => {
  if (blocklyComp.value?.workspace) {
    blocklyComp.value.workspace.addChangeListener(() => {
      if (blocklyComp.value) {
        workspaceStore.block = blocklyComp.value.getSerializedWorkspace()
      }
    })
  }
}

onMounted(() => {
  if (workspaceStore.currentBoard) {
    setTimeout(mountSerial, 1000)
  }
  if (selectedMenu.value === 4) {
    addChangeListener()
  }

  //simulator add (start)
  // ฟังก์ชันที่ปุ่มใน Unity KMV เรียกมายัง Vue IDE
  window.runBlocklyFromSim = async () => {
    const code = generateSimCode()
    syncBackgroundWebcam(code)
    if (!code) return
    await boardStore.upload_kmv(code)
  }
  window.stopBlocklyFromSim = () => {
    stopBackgroundWebcam()
    stopSimulatorPython()
  }
  window.isIdeBackgroundWebcamActive = () => Boolean(
    bgWebcamStream && bgWebcamStream.getTracks().some(t => t.readyState === 'live')
  )
  window.startIdeBackgroundWebcam = (w, h) => startBackgroundWebcam(w, h)
  window.stopIdeBackgroundWebcam = () => stopBackgroundWebcam()
  window.setIdeWebcamResolution = (w, h) => setIdeWebcamResolution(w, h)
  window.getIdeWebcamDimensions = () => getIdeWebcamDimensions()

  // รองรับการส่งข้อความผ่าน postMessage จาก Iframe KMV
  const onSimMessage = event => {
    if (event.data?.action === 'KMV_RUN_CODE') {
      if (typeof window.runBlocklyFromSim === 'function') {
        window.runBlocklyFromSim()
      }
    } else if (event.data?.action === 'KMV_STOP_CODE') {
      if (typeof window.stopBlocklyFromSim === 'function') {
        window.stopBlocklyFromSim()
      }
    }
  }
  window.addEventListener('message', onSimMessage)
  window._kmv_onSimMessage = onSimMessage

})

onBeforeUnmount(() => {
  onWebcamDragEnd()
  stopBackgroundWebcam()
  if (typeof window !== 'undefined') {
    if (window._kmv_onSimMessage) {
      window.removeEventListener('message', window._kmv_onSimMessage)
      delete window._kmv_onSimMessage
    }
    delete window.runBlocklyFromSim
    delete window.stopBlocklyFromSim
    delete window.isIdeBackgroundWebcamActive
    delete window.startIdeBackgroundWebcam
    delete window.stopIdeBackgroundWebcam
    delete window.setIdeWebcamResolution
    delete window.getIdeWebcamDimensions
    delete window.ideWebcamTargetResolution
    delete window.ideBackgroundWebcamStream
    delete window.ideBackgroundWebcamVideo
    stopSimulatorPython()
  }
})
// Simulator Add (end)

watch(selectedMenu, val => {
  calculateMinBottomPlaneSize()
  if (val === 4) {
    nextTick(() => {
      onResized()
      addChangeListener()
    })
  }
})
</script>

<template>
  <VLayout class="rounded rounded-md main-bg">
    <VMain
      class="d-flex align-center justify-center"
      style="min-height: 310px; height: calc(100vh);"
    >
      <Splitpanes
        ref="splitpanesRef"
        class="default-theme"
        horizontal
        :style="{ height: selectedMenu==4 ? 'calc(100vh - 100px)' : 'calc(100vh)'}"
        @resized="onResized"
        @ready="onResized"
      >
        <Pane
          v-if="workspaceStore.currentBoard"
          :size="100 - bottomPaneSize"
        >
          <div class="w-100 h-100">
            <Header
              @download="download"
              @stop="onStop"
              @newProject="newProjectConfirm"
              @openProject="openProject"
              @saveProject="dialogs.saveProject = true"
              @deleteProject="deleteProject"
              @connectBoard="serialMonitorBridge"
              @disconnectBoard="boardStore.deviceDisconnect"
              @connectWifi="dialogs.connectWifi = true"
              @fileBrowser="dialogs.fileExplorer = true"
              @terminal="onSerial"
              @restartBoard="boardStore.rebootBoard"
              @newModel="onAiOpen"
              @plugin="dialogs.plugin = true"
              @openKMV="openSimulator"
            />
            <BlocklyComponent ref="blocklyComp" />
          </div>
        </Pane>
        <Pane
          v-else
          :size="100 - bottomPaneSize"
        >
          <div
            class="d-flex flex-column align-center justify-center"
            style="height: calc(100vh);"
          >
            <img
              style="margin-top: 100px"
              width="400"
              :src="RobotPoker"
            >
            <VBtn
              class="mt-10"
              color="primary"
              @click="openSelectBoardDialog"
            >
              {{ $t('page.home.newProject') }}
            </VBtn>
          </div>
        </Pane>
        <Pane
          :min-size="bottomMinPaneSize"
          :size="bottomPaneSize"
          :max-size="bottomMaxPaneSize"
        >
          <Footer
            ref="footer"
            @undo="undo"
            @redo="redo"
            @download="download"
            @terminal="onSerial"
          />
        </Pane>
      </Splitpanes>
      <!-- Simulator Add (start)-->
      <div
        v-if="showSimulator"
        :style="isSimDocked ? {
          position: 'fixed',
          right: '24px',
          top: '115px',
          width: '540px',
          height: '460px',
          zIndex: 9999,
          boxShadow: '0 12px 36px rgba(0,0,0,0.5)',
          border: '2px solid #00b0ff',
          borderRadius: '12px',
          background: '#1a1d24',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
        } : {
          position: 'fixed',
          top: '50%',
          left: '50%',
          width: '82%',
          height: '82%',
          transform: 'translate(-50%, -50%)',
          zIndex: 9999,
          boxShadow: '0 16px 48px rgba(0,0,0,0.65)',
          border: '2px solid #3f4450',
          borderRadius: '14px',
          background: '#1a1d24',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
        }"
      >
        <!-- Titlebar with Dock/Undock and Close -->
        <div
          style="
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 16px;
            background: #252830;
            color: #ffffff;
            font-weight: 600;
            font-size: 13px;
            border-bottom: 1px solid rgba(255,255,255,0.12);
            user-select: none;
          "
        >
          <div style="display: flex; align-items: center; gap: 8px;">
            <span>{{ $t('simulator.title') }}</span>
            <span
              style="
                font-size: 11px;
                color: #00e5ff;
                background: rgba(0,229,255,0.12);
                padding: 2px 8px;
                border-radius: 10px;
                font-weight: 500;
              "
            >
              {{ isSimDocked ? $t('simulator.dockedMode') : $t('simulator.fullscreenMode') }}
            </span>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <button
              v-if="isBgWebcamActive"
              :style="{
                background: showWebcamPreview ? 'rgba(0, 230, 118, 0.2)' : 'rgba(255,255,255,0.12)',
                border: showWebcamPreview ? '1px solid #00e676' : '1px solid rgba(255,255,255,0.15)',
                color: showWebcamPreview ? '#00e676' : '#ffffff',
                padding: '4px 10px',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                transition: 'all 0.15s'
              }"
              title="แสดง/ซ่อนหน้าต่าง Webcam บน IDE"
              @click="showWebcamPreview = !showWebcamPreview"
            >
              <span>📷 Webcam</span>
            </button>
            <button
              style="
                background: rgba(255,255,255,0.12);
                border: 1px solid rgba(255,255,255,0.15);
                color: #ffffff;
                padding: 4px 10px;
                border-radius: 6px;
                cursor: pointer;
                font-size: 12px;
                display: flex;
                align-items: center;
                gap: 5px;
                transition: background 0.15s;
              "
              :title="isSimDocked ? $t('simulator.undockHint') : $t('simulator.dockHint')"
              @click="toggleSimDock"
            >
              <span>{{ isSimDocked ? $t('simulator.undock') : $t('simulator.dock') }}</span>
            </button>
            <button
              style="
                background: #dc3545;
                border: none;
                color: #ffffff;
                padding: 4px 10px;
                border-radius: 6px;
                cursor: pointer;
                font-size: 12px;
                font-weight: bold;
                transition: background 0.15s;
              "
              :title="$t('simulator.closeWindow')"
              @click="closeSimulator"
            >
              ✕
            </button>
          </div>
        </div>
        <simulator-controller
          style="width: 100%; height: 100%; background-color: black"
          ref="simulator"
          :showController="false"
          :captureKey="false"
          v-slot="instance"
          >

        </simulator-controller>
      </div>
      <!-- Floating Webcam Preview Window on IDE (keeps <video> live offscreen when hidden so KMV never freezes) -->
      <div
        :style="(isBgWebcamActive && showWebcamPreview) ? {
          position: 'fixed',
          left: webcamPos.x + 'px',
          top: webcamPos.y !== null ? (webcamPos.y + 'px') : 'auto',
          bottom: webcamPos.y === null ? '24px' : 'auto',
          width: '260px',
          zIndex: 10000,
          background: '#1a1d24',
          border: '2px solid #00e676',
          borderRadius: '10px',
          boxShadow: '0 10px 28px rgba(0,0,0,0.55)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          userSelect: 'none'
        } : {
          position: 'fixed',
          width: '2px',
          height: '2px',
          opacity: 0.01,
          pointerEvents: 'none',
          left: '0px',
          top: '0px',
          zIndex: -1,
          overflow: 'hidden'
        }"
      >
        <div
          style="
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 6px 10px;
            background: #252830;
            color: #ffffff;
            font-size: 12px;
            font-weight: 600;
            cursor: move;
            border-bottom: 1px solid rgba(255,255,255,0.1);
          "
          title="ลากเพื่อย้ายตำแหน่งหน้าต่าง Webcam"
          @mousedown="onWebcamDragStart"
        >
          <div style="display: flex; align-items: center; gap: 6px;">
            <span style="width: 8px; height: 8px; border-radius: 50%; background: #00e676; display: inline-block;" />
            <span>IDE Webcam</span>
            <span
              v-if="webcamResolutionText"
              style="font-size: 10px; color: #9ecbff; font-weight: 400;"
            >
              ({{ webcamResolutionText }})
            </span>
          </div>
          <div
            style="display: flex; align-items: center; gap: 4px;"
            @mousedown.stop
          >
            <button
              style="
                background: rgba(255,255,255,0.12);
                border: none;
                color: #ffffff;
                padding: 2px 6px;
                border-radius: 4px;
                cursor: pointer;
                font-size: 11px;
              "
              title="กลับด้านภาพซ้าย-ขวา (เฉพาะพรีวิวบน IDE)"
              @click="isWebcamMirrored = !isWebcamMirrored"
            >
              ↔
            </button>
            <button
              style="
                background: rgba(255,255,255,0.12);
                border: none;
                color: #ffffff;
                padding: 2px 6px;
                border-radius: 4px;
                cursor: pointer;
                font-size: 11px;
              "
              title="ซ่อนพรีวิว (กล้องยังคงส่งภาพเข้า KMV เบื้องหลัง)"
              @click="showWebcamPreview = false"
            >
              —
            </button>
          </div>
        </div>
        <!-- the hand, face or body points the simulator's AI found, over the picture -->
        <div style="position: relative;">
          <video
            ref="bgWebcamVideo"
            autoplay
            playsinline
            muted
            :style="{
              width: '100%',
              height: 'auto',
              maxHeight: '195px',
              display: 'block',
              background: '#000000',
              objectFit: 'contain',
              transform: isWebcamMirrored ? 'scaleX(-1)' : 'none'
            }"
            @loadedmetadata="onWebcamMetadataLoaded"
          />
          <SimLandmarkOverlay
            :video="bgWebcamVideo"
            :mirrored="isWebcamMirrored"
            @started="showWebcamPreview = true"
          />
        </div>
      </div>
      <!-- Simulator Add (end)-->
    </VMain>
  </VLayout>

  <!-- Dialogs -->
  <SavingProjectDialog />
  <SaveProjectDialog
    v-model:isDialogVisible="dialogs.saveProject"
    @submit="saveProject"
  />
  <UploadProjectDialog />
  <OpeningProjectDialog />
  <ConnectWifiDialog v-model:isDialogVisible="dialogs.connectWifi" />
  <NewProjectDialog
    v-model:isDialogVisible="dialogs.newProject"
    @submit="createdProject"
  />
  <ExampleDialog
    v-model:isDialogVisible="dialogs.example"
    @loadExample="onExampleOpen"
  />
  <PluginDialog
    v-model:isDialogVisible="dialogs.plugin"
    @installPlugin="onInstallPlugin"
    @uninstallPlugin="onUninstallPlugin"
  />
  <NewModelDialog
    v-model:isDialogVisible="dialogs.newModel"
    @submit="selectProjectType"
  />
  <FileExplorerDialog v-model:isDialogVisible="dialogs.fileExplorer" />
  <SelectBoardDialog
    v-model:isDialogVisible="dialogs.selectBoard"
    @board-selected="onBoardSelected"
  />
  <SecureConnectDialog />
  <DeployAsAppDialog
    v-model:isDialogVisible="dialogs.deployAsApp"
    @submit="onDeployAsApp"
  />
</template>

<route lang="yaml">
meta:
  layout: blank
</route>

<style lang="scss">
.main-bg {
  background-color: #eeeeee;
}
.left-panel {
  padding-top: 8px;
  padding-left: 5px;
  padding-right: 5px;
  overflow-y: auto;
  height: 100%;

  .l-title {
    color: #06754b;
    font-size: 35px;
    text-align: center;
  }
  .btn-base {
    width: 55px;
    height: 55px;
    background-position: 50%;
    background-size: cover;
    cursor: pointer;
  }
  .header-left-bar{
    z-index: 1;
    position: relative;
    display: block;
    background: #007e4e;
    width: 100%;
    padding: 10px 15px;
  }
  .left-bottom-content{
    position: relative;
    background-color: #fff7d6;
    border-top-left-radius: 24px;
    border-top-right-radius: 24px;
    margin: 10px 8px;
    flex-direction: column;
    align-items: flex-start;
    padding: 0;
    height: calc(100% - 145px);
    overflow: hidden;

    .proj-name {
      display: flex;
      align-items: center;
      margin-bottom: 0px;
      color: #eeeeee;
      font-size: 18px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .proj-type {
      color: #ffff78;
      font-size: 14px;
      margin-bottom: 0.5em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .step {
      display: flex;
      flex-wrap: wrap;
      margin: 10px 0;
      padding: 0 20px;
      width: 100%;
      height: 246px;

      li {
        flex: 1 0 50%;
        padding: 5px;
        opacity: 1;
        filter: sepia(1);
        cursor: pointer;
        transition: opacity 0.3s ease-in, filter 0.3s ease-in;

        &.inactive {
          opacity: 0.7;
          filter: sepia(1) !important;
          cursor: unset !important;
        }

        &.current {
          filter: sepia(0) !important;
        }

        &:hover {
          filter: sepia(0.5);
        }

        img {
          width: 100%;
        }
      }
    }
    .hint {
      width: calc(100% - 20px);
      height: 100%;
      margin: 0 10px 10px;
      text-align: left;
      display: flex;
      justify-content: space-between;
      flex-direction: column;
      position: relative;
      background: #fff;
      border-radius: 20px;
      overflow-y: auto;

      &::after {
        content: "";
        position: absolute;
        top: 20px;
        left: 40px;
        width: 75px;
        height: 114px;
        background: url("@/assets/images/png/light-bulb.png") center no-repeat;
        background-size: 75px 114px;
        opacity: 0.5;
      }

      .main-hint {
        padding: 1em;
        z-index: 1;
      }

      .btn-desc {
        margin-bottom: 10px;

        li {
          display: flex;
          align-items: center;
          margin-bottom: 5px;
          height: 23px;
          margin-left: -7px;
        }

        span {
          width: 32px;
          display: flex;
          justify-content: center;
          margin-right: 5px;
        }
      }

      p {
        font-size: 0.8rem;

        img {
          height: 30px;
        }
      }
    }

    .mascot {
      width: 100%;
      text-align: center;
      img {
        width: 150px;
      }
    }
  }

  .menu-starter {
    display: flex;
    justify-content: center;
    > div {
      margin: 5px;
    }
  }

}

ul {
  list-style: none;
  padding: 0;
}

.op-btn {
  transition: opacity 0.3s ease-in;
  cursor: pointer;

  &:hover {
    opacity: 0.7;
  }
}
</style>
