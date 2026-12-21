<script setup>
import { useI18n } from "vue-i18n"
import { bestObject } from "@/engine/landmarks/detector"
import { sharedDetector } from "@/engine/landmarks/detectors"
import { pointRadius, skeletonLines, visiblePoints } from "@/engine/landmarks/skeleton"

// The camera's live picture with the points found in it, over the camera
// view of the Capture step: the student sees whether the hand (face, body)
// is found before taking the picture. It asks the detector that the
// dataset pictures and training use, so what it finds here is what
// training will find in the picture taken. The whole frame is shown, as
// it is saved. Hidden while the camera has no picture yet, so the
// camera's own "connecting" state shows instead.
const props = defineProps({
  // hand, face or body (the project's extension, `landmark`)
  kind: {
    type: String,
    required: true,
  },

  // returns the element (video or img) showing the camera now, or null
  frameSource: {
    type: Function,
    required: true,
  },
})

// one picture at a time to the detector, at most this often
const DETECT_EVERY_MS = 100

// after the detector failed (it could not load, say offline), before trying again
const RETRY_AFTER_MS = 3000

const { t } = useI18n()

const canvas = ref(null)
const showing = ref(false)
const status = ref("looking")
const error = ref("")

let alive = true
let busy = false
let nextDetect = 0
let found = null

// the frame at full size, for the detector
const grab = document.createElement("canvas")

const what = computed(() => t(`train.browser.what.${props.kind}`))

const message = computed(() => {
  if (status.value === "found") return t(`landmark.found.${props.kind}`)
  if (status.value === "failed") return t("landmark.liveFailed", { what: what.value, error: error.value })

  return t("landmark.looking", { what: what.value })
})

const chipColor = computed(() => ({ found: "success", failed: "error" })[status.value] || "grey-darken-1")

const frameSize = el => (el.videoWidth ? [el.videoWidth, el.videoHeight] : [el.naturalWidth, el.naturalHeight])

function detect(el, w, h) {
  busy = true
  nextDetect = performance.now() + DETECT_EVERY_MS
  const kind = props.kind
  const detector = sharedDetector(kind)
  grab.width = w
  grab.height = h
  grab.getContext("2d").drawImage(el, 0, 0, w, h)
  createImageBitmap(grab)
    .then(async bitmap => {
      // which landmarks to find: the shared hand and face detectors are the
      // same kind of detector, set to its task here (loaded once)
      await detector.init(kind)

      return detector.detect(bitmap)
    })
    .then(res => {
      if (!alive || kind !== props.kind) return
      const best = bestObject(res)
      found = best ? { points: best.points, w: res.w, h: res.h } : null
      status.value = best ? "found" : "looking"
    })
    .catch(e => {
      if (!alive) return
      found = null
      status.value = "failed"
      error.value = e.message
      nextDetect = performance.now() + RETRY_AFTER_MS
    })
    .finally(() => {
      busy = false
    })
}

// lines and points as on the dataset pictures (LandmarkImageDisplay)
function drawPoints(ctx, k, dx, dy) {
  const r = pointRadius(props.kind, found.w, found.h) * k
  ctx.strokeStyle = "#00e676"
  ctx.lineWidth = r * 0.6
  ctx.lineCap = "round"
  for (const [[x1, y1], [x2, y2]] of skeletonLines(props.kind, found.points)) {
    ctx.beginPath()
    ctx.moveTo(dx + x1 * k, dy + y1 * k)
    ctx.lineTo(dx + x2 * k, dy + y2 * k)
    ctx.stroke()
  }
  ctx.fillStyle = "#ff1744"
  for (const [x, y] of visiblePoints(found.points)) {
    ctx.beginPath()
    ctx.arc(dx + x * k, dy + y * k, r, 0, Math.PI * 2)
    ctx.fill()
  }
}

function draw(el, w, h) {
  const cv = canvas.value
  const dpr = window.devicePixelRatio || 1
  const cw = Math.round(cv.clientWidth * dpr)
  const ch = Math.round(cv.clientHeight * dpr)
  if (!cw || !ch) return
  if (cv.width !== cw || cv.height !== ch) {
    cv.width = cw
    cv.height = ch
  }
  const ctx = cv.getContext("2d")
  const k = Math.min(cw / w, ch / h)
  const dx = (cw - w * k) / 2
  const dy = (ch - h * k) / 2
  ctx.fillStyle = "#000"
  ctx.fillRect(0, 0, cw, ch)
  ctx.drawImage(el, dx, dy, w * k, h * k)

  // the detector saw the frame at the same size (grab), so its points scale the same way
  if (found && found.w === w && found.h === h) drawPoints(ctx, k, dx, dy)
}

function tick() {
  if (!alive) return
  const el = props.frameSource()
  showing.value = Boolean(el)
  if (el && canvas.value) {
    const [w, h] = frameSize(el)
    if (w && h) {
      draw(el, w, h)
      if (!busy && performance.now() >= nextDetect) detect(el, w, h)
    }
  }
  requestAnimationFrame(tick)
}

watch(() => props.kind, () => {
  found = null
  status.value = "looking"
})

onMounted(() => requestAnimationFrame(tick))

onBeforeUnmount(() => {
  alive = false
})
</script>

<template>
  <div
    v-show="showing"
    class="landmark-live"
  >
    <canvas
      ref="canvas"
      class="landmark-live__canvas"
    />
    <VChip
      class="landmark-live__chip"
      :color="chipColor"
      variant="flat"
      size="x-small"
    >
      {{ message }}
    </VChip>
  </div>
</template>

<style scoped>
/* covers the camera view of ImageCapture (.video-container) */
.landmark-live {
  position: absolute;
  inset: 0;
  background: #000;
}

.landmark-live__canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.landmark-live__chip {
  position: absolute;
  top: 6px;
  left: 6px;
  max-width: calc(100% - 12px);
}
</style>
