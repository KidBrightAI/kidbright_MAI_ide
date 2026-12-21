<template>
  <div class="display-panel liveview w-100">
    <div class="config-camera-float-button">
      <VBtn
        v-if="captureDevices.length > 1"
        density="comfortable"
        icon="mdi-cached"
        @click="nextCamera"
      />
    </div>
    <div class="video-container">
      <AdbCameraStreaming
        v-if="captureDevice.label === 'ADB'"
        ref="adbCameraStreaming"
        @started="onStarted"
        @stopped="onStoped"
      />
      <WebSocketCameraStreaming
        v-if="captureDevice.label === 'WebSocket'"
        ref="webSocketCameraStreaming"
        @started="onStarted"
        @stopped="onStoped"
      />
      <MjpegCameraStreaming
        v-if="captureDevice.label === 'MJPEG'"
        ref="mjpegCameraStreaming"
        :url="mjpegUrl"
        @started="onStarted"
        @stopped="onStoped"
      />
      <Webcam
        v-show="captureDevice.label === 'WEBCAM'"
        ref="webcam"
        :width="props.width"
        :height="props.height"
        :device-id="captureDevice.id"
        @cameras="onCameras"
        @started="onStarted"
        @stopped="onStoped"
      />
      <LandmarkLivePreview
        v-if="livePoints"
        :kind="props.landmark"
        :frame-source="frameSource"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import Webcam from "./Webcam.vue"
import AdbCameraStreaming from "./AdbCameraStreaming.vue"
import WebSocketCameraStreaming from './WebSocketCameraStreaming.vue'
import MjpegCameraStreaming from './MjpegCameraStreaming.vue'
import LandmarkLivePreview from './LandmarkLivePreview.vue'
import { useBoardStore } from "@/store/board"
import { useWorkspaceStore } from "@/store/workspace"
import { hasPoints } from "@/engine/landmarks/skeleton"

const props = defineProps({
  source: {
    type: String,
    default: "",
  },

  // What a model trained in the browser looks at (the project's
  // extension, `landmark`), or null. When it is points (a hand, a face, a
  // body), the camera view shows them live.
  landmark: {
    type: String,
    default: null,
  },
})
const emit = defineEmits(["started", "stopped", "boardCamera"])
const boardStore = useBoardStore()
const workspaceStore = useWorkspaceStore()

const adbCameraStreaming = ref(null)
const webSocketCameraStreaming = ref(null)
const mjpegCameraStreaming = ref(null)
const webcam = ref(null)
const captureDevices = ref([])
const currentCaptureDeviceIndex = ref(0)

const updateCaptureDevices = () => {
  // `board`: a camera of the board, which needs the board connected
  const devices = []
  if (workspaceStore.currentBoard) {
    if (workspaceStore.currentBoard.protocol === 'web-adb') {
      devices.push({ id: "ADB", label: "ADB", board: true })
    } else if (workspaceStore.currentBoard.protocol === 'websocket') {
      devices.push({ id: "WebSocket", label: "WebSocket", board: true })
    } else if (workspaceStore.currentBoard.camera?.type === 'mjpeg') {
      devices.push({ id: "MJPEG", label: "MJPEG", board: true })
    }
  }

  // This part for webcam can be adjusted based on how they are detected
  if (webcam.value?.cameras.length > 0) {
    webcam.value.cameras.forEach(camera => {
      devices.push({ id: camera.deviceId, label: "WEBCAM" })
    })
  } else {
    devices.push({id: 'WEBCAM_PLACEHOLDER', label: 'WEBCAM'})
  }
  captureDevices.value = devices
  console.log("capture device : ", devices)
}

const mjpegUrl = computed(() => {
  const board = workspaceStore.currentBoard
  if (board && board.camera && board.camera.type === 'mjpeg') {
    if (board.camera.url) return board.camera.url
    if (board.wsUrl && board.camera.port) {
      try {
        // wsUrl is like ws://10.150.36.1:7899
        // We want http://10.150.36.1:8000
        const urlObj = new URL(board.wsUrl)
        return `http://${urlObj.hostname}:${board.camera.port}`
      } catch (e) {
        console.error("Invalid wsUrl", e)
      }
    }
  }
  return ""
})


const onCameras = cameras => {
  console.log("Capture Device Loaded : ", cameras)
  const webcams = cameras.map(camera => ({ id: camera.deviceId, label: "WEBCAM" }))

  // remove all webcam from captureDevices
  captureDevices.value = captureDevices.value.filter(device => device.label !== 'WEBCAM')

  // add new webcams
  captureDevices.value.push(...webcams)
}

const onStarted = stream => {
  emit("started", stream)
}

const onStoped = () => {
  emit("stopped")
}

const nextCamera = () => {
  currentCaptureDeviceIndex.value = (currentCaptureDeviceIndex.value + 1) % captureDevices.value.length
}

const captureDevice = computed(() => {
  if(Array.isArray(captureDevices.value) && captureDevices.value.length > 0){
    return captureDevices.value[currentCaptureDeviceIndex.value]
  }else{
    return {id : null, label : null}
  }
})

watch(() => workspaceStore.currentBoard, () => {
  updateCaptureDevices()
}, { deep: true, immediate: true })

const livePoints = computed(() => hasPoints(props.landmark))

// the component of each camera, by its label in captureDevices
const cameraComponents = {
  ADB: adbCameraStreaming,
  WebSocket: webSocketCameraStreaming,
  MJPEG: mjpegCameraStreaming,
  WEBCAM: webcam,
}

// The element showing the camera in use now (a video or an image), or null
// while it has no picture: what the live points are found on
const frameSource = () => cameraComponents[captureDevice.value.label]?.value?.frameSource?.() ?? null

// Tells the page whether the camera in use is the board's or a webcam on
// this computer, so it connects to the board only when the camera needs it
watch(() => captureDevice.value.board === true, onBoard => {
  emit("boardCamera", onBoard)
}, { immediate: true })


const snap = async () => {
  const deviceLabel = captureDevice.value.label
  if (deviceLabel === "ADB") {
    return await adbCameraStreaming.value.capture()
  } else if (deviceLabel === 'WebSocket') {
    return await webSocketCameraStreaming.value.capture()
  } else if (deviceLabel === "WEBCAM") {
    return await webcam.value.capture()
  } else if (deviceLabel === "MJPEG") {
    return await mjpegCameraStreaming.value.capture()
  }
  
  return null
}

defineExpose({
  snap,
})
</script>

<style lang="scss" scoped>
/* a box of its own, so the live points (LandmarkLivePreview) can cover the camera view */
.video-container {
  position: relative;
  width: 100%;
}
.cam-overlay{
  display: block;
  position: absolute;
  width: 100%;
  height: 100%;
  top: 0;
  left: 0;
}
.config-camera-float-button {
  display: inline;
  position: absolute;
  margin-top: -50px;
  right: 20px;
}

.display-panel {
  border-radius: 8px;
  background-color: #333;
  overflow: hidden;
  margin-top: 15px;
  display: flex;
  .display-image {
    margin: 0;
    canvas {
      min-height: 180px;
      height: 180px;
      width: 100%;
      object-fit: cover;
    }
  }
}
.liveview {
  margin: 2em 1em;
}
</style>
