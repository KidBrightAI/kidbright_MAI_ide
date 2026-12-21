<script setup>
import { useI18n } from "vue-i18n"
import { kmvVision } from "@/engine/kmv/ai/sim-ai"
import { pointRadius, skeletonLines, visiblePoints } from "@/engine/landmarks/skeleton"

// The points the simulator's AI found, drawn over the IDE camera picture in
// the simulator's webcam window, with what the model answered: the coding
// page of the old KidBright AI showed the camera with the hand (face, body)
// skeleton next to the blocks. It draws what the program's own model saw
// (VisionRuntime.landmarkView), so it never looks for points itself, and it
// only draws while the program keeps asking the model.
const props = defineProps({
  // the <video> of the IDE camera, which the simulator and its AI use
  video: {
    type: Object,
    default: null,
  },

  // the window shows the picture mirrored
  mirrored: {
    type: Boolean,
    default: false,
  },
})

// a program began to use a hand, face or body model: the page shows the window
const emit = defineEmits(["started"])

// an answer older than this means the program stopped asking the model
const STALE_MS = 1500

const { t } = useI18n()

const canvas = ref(null)
const answer = ref(null)

let alive = true
let running = false
let shownAt = null

const chip = computed(() => {
  const a = answer.value
  if (!a) return null
  if (!a.points) return { color: "grey-darken-1", text: t("landmark.looking", { what: t(`train.browser.what.${a.kind}`) }) }

  return { color: "success", text: `${a.result.label} ${Math.round(a.result.probability * 100)}%` }
})

// lines and points as on the Capture page (LandmarkLivePreview)
function drawPoints(ctx, view, k, dx, dy) {
  // at least one canvas pixel: the 478 points of a face in a small window
  const r = Math.max(1, pointRadius(view.kind, view.w, view.h) * k)
  ctx.strokeStyle = "#00e676"
  ctx.lineWidth = r * 0.6
  ctx.lineCap = "round"
  for (const [[x1, y1], [x2, y2]] of skeletonLines(view.kind, view.points)) {
    ctx.beginPath()
    ctx.moveTo(dx + x1 * k, dy + y1 * k)
    ctx.lineTo(dx + x2 * k, dy + y2 * k)
    ctx.stroke()
  }
  ctx.fillStyle = "#ff1744"
  for (const [x, y] of visiblePoints(view.points)) {
    ctx.beginPath()
    ctx.arc(dx + x * k, dy + y * k, r, 0, Math.PI * 2)
    ctx.fill()
  }
}

// over the video as it is shown (object-fit: contain)
function draw(view) {
  const cv = canvas.value
  if (!cv) return
  const dpr = window.devicePixelRatio || 1
  const cw = Math.round(cv.clientWidth * dpr)
  const ch = Math.round(cv.clientHeight * dpr)
  if (cv.width !== cw || cv.height !== ch) {
    cv.width = cw
    cv.height = ch
  }
  const ctx = cv.getContext("2d")
  ctx.clearRect(0, 0, cw, ch)
  if (!view || !view.points || !view.w || !view.h || !cw || !ch) return
  const k = Math.min(cw / view.w, ch / view.h)
  drawPoints(ctx, view, k, (cw - view.w * k) / 2, (ch - view.h * k) / 2)
}

function tick() {
  if (!alive) return
  const view = kmvVision.landmarkView()
  const fresh = view && props.video && Date.now() - view.at < STALE_MS ? view : null
  if (fresh && !running) emit("started")
  running = Boolean(fresh)

  // the chip changes with each answer, not with each frame
  if ((fresh && fresh.at) !== shownAt) {
    shownAt = fresh && fresh.at
    answer.value = fresh
  }
  draw(fresh)
  requestAnimationFrame(tick)
}

onMounted(() => requestAnimationFrame(tick))

onBeforeUnmount(() => {
  alive = false
})
</script>

<template>
  <div class="sim-landmarks">
    <canvas
      ref="canvas"
      class="sim-landmarks__canvas"
      :style="{ transform: mirrored ? 'scaleX(-1)' : 'none' }"
    />
    <VChip
      v-if="chip"
      class="sim-landmarks__chip"
      :color="chip.color"
      variant="flat"
      size="x-small"
    >
      {{ chip.text }}
    </VChip>
  </div>
</template>

<style scoped>
/* covers the video of the webcam window (src/pages/index.vue) */
.sim-landmarks {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.sim-landmarks__canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.sim-landmarks__chip {
  position: absolute;
  top: 6px;
  left: 6px;
  max-width: calc(100% - 12px);
}
</style>
