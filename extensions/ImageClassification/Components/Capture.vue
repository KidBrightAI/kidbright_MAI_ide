<template>
  <div class="w-100 h-100">
    <div class="d-flex w-100 h-100 outer-wrap">
      <Splitpanes
        class="default-theme"
        style="width: 100%;"
      >
        <Pane size="80">
          <div class="d-flex flex-column h-100">
            <div class="d-flex flex-fill aling-center justify-center view-panel">
              <ImageDisplay
                v-if="current.length && !landmarkKind"
                :id="current.slice(-1).pop()"
                height="100%"
                style="max-height: 100%; max-width: 100%; object-fit: contain;"
              />
              <LandmarkImageDisplay
                v-if="current.length && landmarkKind"
                :id="current.slice(-1).pop()"
                :kind="landmarkKind"
              />
              <p
                v-if="!current.length"
                class="d-flex align-center justify-center text-white"
              >
                {{ $t('capture.shared.noImageSelected') }}
              </p>
              <DatasetCounter
                :current="
                  current.length ? datasetStore.positionOf(current.slice(-1).pop()) + 1 : null
                "
                :suffix="$t('capture.shared.counter.image')"
              />
            </div>
            <ImageDatasetList
              v-model="current"
              :multiple="true"
              :show-info="true"
            />
          </div>
        </Pane>
        <Pane
          class="d-flex justify-center"
          size="20"
        >
          <div class="side-panel">
            <BoardConnectionStatus :auto-connect="boardCamera" />
            <div class="capture-cluster">
              <ImageCapture
                ref="camera"
                source=""
                :landmark="landmarkKind"
                @started="(_) => (cameraReady = true)"
                @stopped="(_) => (cameraReady = false)"
                @board-camera="(onBoard) => (boardCamera = onBoard)"
              />
              <div class="d-flex align-center justify-center flex-wrap">
                <img
                  class="mt-2 op-btn"
                  :class="[
                    { 'op-btn-disable': !cameraReady },
                  ]"
                  src="@/assets/images/png/Group198.png"
                  height="96"
                  @click.prevent
                  @click="snapAndSave"
                >
                <img
                  class="mt-2 op-btn"
                  src="@/assets/images/png/Group199.png"
                  height="96"
                  @click.prevent="showImportDialog = true"
                >
              </div>
            </div>
          </div>
        </Pane>
      </Splitpanes>
    </div>
    <ImportImageClassifiy v-model:isDialogVisible="showImportDialog" />
  </div>
</template>

<script setup>
import { Splitpanes, Pane } from 'splitpanes'
import 'splitpanes/dist/splitpanes.css'
import { randomId } from "@/components/utils"
import ImportImageClassifiy from "@/components/dialog/ImportImageClassify.vue"
import ImageCapture from "@/components/InputConnection/ImageCapture.vue"
import ImageDisplay from "@/components/InputConnection/ImageDisplay.vue"
import LandmarkImageDisplay from "@/components/InputConnection/LandmarkImageDisplay.vue"
import ImageDatasetList from "@/components/InputConnection/ImageDatasetList.vue"
import DatasetCounter from "@/components/InputConnection/DatasetCounter.vue"
import BoardConnectionStatus from "@/components/BoardConnectionStatus.vue"

import { useDatasetStore } from '@/store/dataset'
import { useTrainingMethod } from '@/composables/useTrainingMethod'

const datasetStore = useDatasetStore()

// When the model is trained in the browser, show what it finds (a hand, a
// face, a body, as the project's extension says): live on the camera before
// taking the picture, and in each picture taken
const { landmark: landmarkKind } = useTrainingMethod()

const current = ref([])
const cameraReady = ref(false)
const camera = ref({})

// The board's camera needs the board; a webcam on this computer does not
const boardCamera = ref(true)
const showImportDialog = ref(false)

const snapAndSave = async () => {
  let { image, width, height } = await camera.value.snap()
  let data = {
    id : randomId(12),
    image: image,
    width: width,
    height: height,
    annotate: [],
    class: null,
    ext: "jpg",
  }
  await datasetStore.addData(data)
  current.value = [data.id]
}
</script>

<style lang="scss" scoped>
$primary-color: #007e4e;

.op-btn {
  transition: opacity 0.3s ease-in;
  cursor: pointer;
  margin: 0 0.5em;
  &:hover {
    opacity: 0.7;
  }
}
.op-btn-disable {
  pointer-events: none;
  -webkit-filter: grayscale(100%); /* Safari 6.0 - 9.0 */
  filter: grayscale(100%);
}
.side-panel {
  padding: 15px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  .capture-cluster {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
  }
  .next {
    height: 50px;
    background: #ffffff 0% 0% no-repeat padding-box;
    border-radius: 38px;
    display: flex;
    justify-content: center;
    align-items: center;
    position: relative;
    margin-top: 15px;

    span {
      color: $primary-color;
      font-size: 1.5rem;
      font-weight: 800;
      &.ico {
        position: absolute;
        top: 7px;
        right: 18px;
      }
    }
  }
}
.outer-wrap {
  overflow: hidden;
}
.main-panel {
  width: calc(100% - 300px);
}
.view-panel {
  background-color: #333;
  position: relative;
  img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }
  .view-img-desc {
    color: #fff;
  }
}
</style>
