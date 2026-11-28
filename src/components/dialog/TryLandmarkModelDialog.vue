<script setup>
import { useI18n } from "vue-i18n"
import { useWorkspaceStore } from "@/store/workspace"
import { modelLandmark, predictImage } from "@/engine/landmarks/predict-image"

const props = defineProps({
  // (kind) => detector, so the dialog reuses the Train page's loaded models
  detectorFor: {
    type: Function,
    required: true,
  },
})

// Try the landmark model from the designer before sending it to the board:
// live from the webcam, or on a picture chosen from the computer.
const isDialogVisible = defineModel('isDialogVisible', { type: Boolean, default: false })

const { t } = useI18n()
const workspaceStore = useWorkspaceStore()

const canvas = ref(null)
const status = ref('')
const label = ref('')
const cameraOn = ref(false)

let model = null
let video = null
let stream = null
let looping = false
let busy = false
let last = { points: null, result: null, w: 0, h: 0 }

const what = () => t(`train.browser.what.${modelLandmark(model)}`)

async function loadModel() {
  const file = await workspaceStore.$fs.readAsFile(`${workspaceStore.id}/model.json`)
  model = JSON.parse(await file.text())
}

function show(res) {
  last = res
  if (!res.result) {
    label.value = t('dialog.tryModel.notFound', { what: what() })

    return
  }
  label.value = t('dialog.tryModel.result', { label: res.result.label, percent: Math.round(res.result.probability * 100) })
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
  const k = cv.width / last.w
  ctx.fillStyle = '#00e676'
  for (const [x, y] of last.points) {
    if (x < 0 || y < 0) continue
    ctx.beginPath()
    ctx.arc(x * k, y * k, model && modelLandmark(model) === 'face' ? 1.5 : 4, 0, Math.PI * 2)
    ctx.fill()
  }
}

async function detectOnce(bitmap) {
  const w = bitmap.width
  const h = bitmap.height
  const res = await predictImage({ detector: props.detectorFor(modelLandmark(model)), model, image: bitmap })
  show({ ...res, w, h })
}

function loop() {
  if (!looping) return
  if (video && video.videoWidth) {
    draw(video, video.videoWidth, video.videoHeight)
    if (!busy) {
      busy = true
      createImageBitmap(video)
        .then(detectOnce)
        .catch(e => console.warn('[try model]', e))
        .finally(() => {
          busy = false
        })
    }
  }
  requestAnimationFrame(loop)
}

function stopCamera() {
  looping = false
  cameraOn.value = false
  if (stream) stream.getTracks().forEach(tr => tr.stop())
  stream = null
  video = null
}

async function startCamera() {
  stopCamera()
  status.value = t('dialog.tryModel.loading')
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
  } catch (e) {
    status.value = t('dialog.tryModel.noCamera')

    return
  }
  video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = stream
  await video.play()
  cameraOn.value = true
  status.value = ''
  looping = true
  loop()
}

async function chooseImage() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.onchange = async () => {
    const file = input.files && input.files[0]
    if (!file) return
    stopCamera()
    status.value = t('dialog.tryModel.loading')
    const shown = await createImageBitmap(file)
    last = { points: null, result: null, w: 0, h: 0 }
    draw(shown, shown.width, shown.height)
    await detectOnce(await createImageBitmap(file))
    draw(shown, shown.width, shown.height)
    status.value = ''
  }
  input.click()
}

watch(isDialogVisible, async open => {
  if (!open) {
    stopCamera()

    return
  }
  label.value = ''
  status.value = t('dialog.tryModel.loading')
  try {
    await loadModel()
    await props.detectorFor(modelLandmark(model)).init(modelLandmark(model))
    await startCamera()
  } catch (e) {
    status.value = t('dialog.tryModel.failed', { error: e.message })
  }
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
          :disabled="cameraOn"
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
