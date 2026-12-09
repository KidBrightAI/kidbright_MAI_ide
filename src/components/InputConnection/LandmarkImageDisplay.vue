<script setup>
import { useI18n } from "vue-i18n"
import ImageDisplay from "./ImageDisplay.vue"
import { useDatasetStore } from "@/store/dataset"
import { lookAtDatasetImage } from "@/engine/landmarks/detectors"
import { pointRadius, skeletonLines, visiblePoints } from "@/engine/landmarks/skeleton"

// A dataset picture with the points found in it, for the Capture and
// Annotate steps when the model designer uses landmarks: the picture
// fills the box with object-fit: contain, so the SVG over it uses
// preserveAspectRatio meet and the points land on the picture. The chip
// says whether the picture can be used to train the landmark model.
const props = defineProps({
  id: {
    type: String,
    required: true,
  },

  // hand, face or body: the Landmarks node of the model designer
  kind: {
    type: String,
    required: true,
  },
})

const { t } = useI18n()
const datasetStore = useDatasetStore()

const EMPTY = { status: 'loading', w: 0, h: 0, points: null, error: '' }
const state = ref({ ...EMPTY })
let request = 0

const look = async () => {
  const mine = ++request
  state.value = { ...EMPTY }
  try {
    const image = await datasetStore.getDataAsFile(`${props.id}.${datasetStore.getExt(props.id)}`)
    const res = await lookAtDatasetImage({ kind: props.kind, id: props.id, image })
    if (mine !== request) return
    state.value = { status: res.points ? 'found' : 'missing', w: res.w, h: res.h, points: res.points, error: '' }
  } catch (e) {
    if (mine !== request) return
    state.value = { ...EMPTY, status: 'failed', error: e.message }
  }
}

watch(() => [props.id, props.kind], look, { immediate: true })

const what = computed(() => t(`train.browser.what.${props.kind}`))

const message = computed(() => {
  const { status, error } = state.value
  if (status === 'found') return t(`landmark.found.${props.kind}`)
  if (status === 'missing') return t('landmark.missing', { what: what.value })
  if (status === 'failed') return t('landmark.failed', { error })

  return t('landmark.looking', { what: what.value })
})

const chipColor = computed(() => ({ found: 'success', missing: 'warning', failed: 'error' })[state.value.status] || 'grey')
const lines = computed(() => skeletonLines(props.kind, state.value.points))
const dots = computed(() => visiblePoints(state.value.points))
const radius = computed(() => pointRadius(props.kind, state.value.w, state.value.h))
</script>

<template>
  <div class="landmark-view">
    <ImageDisplay
      :id="props.id"
      height="100%"
      style="width: 100%; height: 100%; object-fit: contain;"
    />
    <svg
      v-if="state.points"
      class="landmark-overlay__svg"
      :viewBox="`0 0 ${state.w} ${state.h}`"
      preserveAspectRatio="xMidYMid meet"
    >
      <line
        v-for="(l, i) in lines"
        :key="`l${i}`"
        :x1="l[0][0]"
        :y1="l[0][1]"
        :x2="l[1][0]"
        :y2="l[1][1]"
        :stroke-width="radius * 0.6"
      />
      <circle
        v-for="(p, i) in dots"
        :key="`p${i}`"
        :cx="p[0]"
        :cy="p[1]"
        :r="radius"
      />
    </svg>
    <VChip
      class="landmark-overlay__chip"
      :color="chipColor"
      variant="flat"
      size="small"
    >
      {{ message }}
    </VChip>
  </div>
</template>

<style scoped>
/* fills the view panel (position: relative) without growing it, like
   the plain ImageDisplay with max-height: 100% does */
.landmark-view {
  position: absolute;
  inset: 0;
}

.landmark-overlay__svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.landmark-overlay__svg line {
  stroke: #00e676;
  stroke-linecap: round;
}

.landmark-overlay__svg circle {
  fill: #ff1744;
}

.landmark-overlay__chip {
  position: absolute;
  top: 8px;
  left: 8px;
}
</style>
