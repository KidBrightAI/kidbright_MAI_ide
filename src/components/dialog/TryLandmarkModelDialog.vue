<script setup>
import { useI18n } from "vue-i18n"
import { useWorkspaceStore } from "@/store/workspace"
import { modelLandmark, predictImage } from "@/engine/landmarks/predict-image"
import { sharedDetector } from "@/engine/landmarks/detectors"
import { pointRadius, skeletonLines, visiblePoints } from "@/engine/landmarks/skeleton"

// Try the landmark model from the designer before sending it to the board:
// live from the webcam, or on a picture chosen from the computer.
const isDialogVisible = defineModel('isDialogVisible', { type: Boolean, default: false })

const { t } = useI18n()
const workspaceStore = useWorkspaceStore()

const canvas = ref(null)
const status = ref('')
const label = ref('')
const cameraOn = ref(false)
const starting = ref(false)

const NOTHING = { points: null, result: null, w: 0, h: 0 }

let model = null
let preparing = Promise.resolve()
let video = null
let stream = null
let looping = false
let busy = false
let last = NOTHING

// Opening the window, starting the camera, choosing a picture and closing
// each begin a new view. Work that finishes after its view has ended is
// dropped, so a camera that was slow to start never runs in a closed
// window and a late answer never lands on another picture.
let view = 0

const what = () => t(`train.browser.what.${modelLandmark(model)}`)

function show(res) {
  last = res
  if (!res.result) {
    label.value = t('dialog.tryModel.notFound', { what: what() })

    return
  }
  label.value = t('dialog.tryModel.result', { label: res.result.label, percent: Math.round(res.result.probability * 100) })
}

// lines and points as in the Capture step's LandmarkImageDisplay
function drawSkeleton(ctx, kind, k, r) {
  ctx.strokeStyle = '#00e676'
  ctx.lineWidth = r * 0.6
  ctx.lineCap = 'round'
  for (const [[x1, y1], [x2, y2]] of skeletonLines(kind, last.points)) {
    ctx.beginPath()
    ctx.moveTo(x1 * k, y1 * k)
    ctx.lineTo(x2 * k, y2 * k)
    ctx.stroke()
  }
  ctx.fillStyle = '#ff1744'
  for (const [x, y] of visiblePoints(last.points)) {
    ctx.beginPath()
    ctx.arc(x * k, y * k, r, 0, Math.PI * 2)
    ctx.fill()
  }
}

function draw(source, w, h) {
  const cv = canvas.value
  if (!cv) return
  const scale = Math.min(640 / w, 480 / h, 1)
  cv.width = Math.round(w * scale)
  cv.height = Math.round(h * scale)
  const ctx = cv.getContext('2d')
  ctx.drawImage(source, 0, 0, cv.width, cv.height)
  if (!last.points || !last.w) return
  const kind = modelLandmark(model)
  drawSkeleton(ctx, kind, cv.width / last.w, pointRadius(kind, cv.width, cv.height))
}

async function detectOnce(bitmap, mine) {
  const w = bitmap.width
  const h = bitmap.height
  const res = await predictImage({ detector: sharedDetector(modelLandmark(model)), model, image: bitmap })
  if (mine === view) show({ ...res, w, h })
}

function loop(mine) {
  if (!looping || mine !== view) return
  if (video && video.videoWidth) {
    draw(video, video.videoWidth, video.videoHeight)
    if (!busy) {
      busy = true
      createImageBitmap(video)
        .then(bitmap => detectOnce(bitmap, mine))
        .catch(e => console.warn('[try model]', e))
        .finally(() => {
          busy = false
        })
    }
  }
  requestAnimationFrame(() => loop(mine))
}

// ends the current view: stops the camera and anything still starting
function stopCamera() {
  view++
  looping = false
  cameraOn.value = false
  starting.value = false
  if (stream) stream.getTracks().forEach(tr => tr.stop())
  stream = null
  video = null
}

async function loadModel() {
  const file = await workspaceStore.$fs.readAsFile(`${workspaceStore.id}/model.json`)
  model = JSON.parse(await file.text())
}

// the model file and its landmark detector, once per opening
async function prepare() {
  await loadModel()
  await sharedDetector(modelLandmark(model)).init(modelLandmark(model))
}

// the stream for this view, or null when it could not start or the view ended
async function openStream(mine) {
  let s
  try {
    await preparing
  } catch (e) {
    if (mine === view) status.value = t('dialog.tryModel.failed', { error: e.message })

    return null
  }
  if (mine !== view) return null
  try {
    s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
  } catch (e) {
    if (mine === view) status.value = t('dialog.tryModel.noCamera')

    return null
  }
  if (mine === view) return s
  s.getTracks().forEach(tr => tr.stop())

  return null
}

async function startCamera() {
  stopCamera()
  const mine = view
  starting.value = true
  status.value = t('dialog.tryModel.loading')
  const s = await openStream(mine)
  if (mine !== view) return
  starting.value = false
  if (!s) return
  stream = s
  video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = s
  try {
    await video.play()
  } catch (e) {
    if (mine === view) status.value = t('dialog.tryModel.noCamera')

    return
  }
  if (mine !== view) return
  cameraOn.value = true
  status.value = ''
  looping = true
  loop(mine)
}

async function tryPicture(file) {
  stopCamera()
  const mine = view
  status.value = t('dialog.tryModel.loading')
  try {
    await preparing
    const shown = await createImageBitmap(file)
    if (mine !== view) return
    last = NOTHING
    label.value = ''
    draw(shown, shown.width, shown.height)
    await detectOnce(await createImageBitmap(file), mine)
    if (mine !== view) return
    draw(shown, shown.width, shown.height)
    status.value = ''
  } catch (e) {
    if (mine === view) status.value = t('dialog.tryModel.failed', { error: e.message })
  }
}

function chooseImage() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.onchange = () => {
    const file = input.files && input.files[0]
    if (file) tryPicture(file)
  }
  input.click()
}

watch(isDialogVisible, open => {
  stopCamera()
  if (!open) return
  last = NOTHING
  label.value = ''
  preparing = prepare()
  startCamera()
})

onBeforeUnmount(stopCamera)
</script>

<template>
  <VDialog
    v-model="isDialogVisible"
    width="700px"
  >
    <VCard>
      <VToolbar density="compact">
        <VToolbarTitle>{{ $t('dialog.tryModel.title') }}</VToolbarTitle>
        <VSpacer />
        <VBtn
          icon
          density="compact"
          @click="isDialogVisible = false"
        >
          <VIcon>mdi-close</VIcon>
        </VBtn>
      </VToolbar>
      <VCardText class="text-center">
        <canvas
          ref="canvas"
          style="max-width: 100%; background: #222;"
        />
        <div class="text-h5 mt-3">
          {{ label }}
        </div>
        <div class="text-body-2 text-medium-emphasis">
          {{ status }}
        </div>
      </VCardText>
      <VCardActions>
        <VBtn
          variant="tonal"
          prepend-icon="mdi-camera"
          :disabled="cameraOn || starting"
          @click="startCamera"
        >
          {{ $t('dialog.tryModel.camera') }}
        </VBtn>
        <VBtn
          variant="tonal"
          prepend-icon="mdi-image"
          @click="chooseImage"
        >
          {{ $t('dialog.tryModel.image') }}
        </VBtn>
        <VSpacer />
      </VCardActions>
    </VCard>
  </VDialog>
</template>
