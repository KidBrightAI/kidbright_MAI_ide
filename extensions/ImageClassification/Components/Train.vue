<template>
  <div class="w-100 h-100">
    <Splitpanes
      ref="splitpanesRef"
      class="default-theme"
      horizontal
      :style="{ height: selectedMenu==4 ? 'calc(100vh - 64px)' : 'calc(100vh)'}"
    >
      <Pane>
        <TrainingToolbar 
          colab-url="https://colab.research.google.com/drive/1teuNY7eLTSY0BfpuzQyAgT3bn5KpZXn3"
          :methods="methods"
          :method="method"
          :browser-busy="browserBusy"
          :browser-status="browserStatus"
          :can-try="hasLandmarkModel"
          @update:method="setMethod"
          @try="tryOpen = true"
          @train="train"
          @download="download"
        />
        <ModelDesigner ref="modelDesigner" />
      </Pane>        
      <Pane
        :min-size="10"
        :size="30"
        :max-size="80"
      >          
        <!--
          The theme's amber text on its own amber tint is hard to read:
          the icon and the tint say "warning", the words stay dark
        -->
        <VAlert
          v-if="inBrowser && !runsOnBoard"
          type="warning"
          variant="tonal"
          density="compact"
          class="ma-2"
        >
          <span class="text-high-emphasis">{{ $t('train.browser.notOnBoard', { board: workspaceStore.currentBoard?.name }) }}</span>
        </VAlert>
        <VAlert
          v-if="inBrowser && labelsChanged"
          type="warning"
          variant="tonal"
          density="compact"
          class="ma-2"
        >
          <span class="text-high-emphasis">{{ $t('train.browser.labelsChanged') }}</span>
        </VAlert>
        <VTabs v-model="tab">
          <VTab value="Message">
            {{ $t('train.shared.messageLog') }} {{ serverStore.epoch && serverStore.totalEpoch ? `(${serverStore.epoch}/${serverStore.totalEpoch})` : '' }}              
          </VTab>
          <VTab value="Accuracy">
            {{ $t('train.shared.accuracy') }}
          </VTab>
          <VTab value="Loss">
            {{ $t('train.shared.loss') }}
          </VTab>
        </VTabs>
        <div class="h-100">
          <VCard class="h-100">
            <VCardText class="h-100 pa-0">
              <VWindow
                v-model="tab"
                class="h-100"
              >
                <VWindowItem
                  value="Message"
                  class="h-100"
                >
                  <MessageLog />
                </VWindowItem>
                <VWindowItem
                  value="Accuracy"
                  class="h-100 pa-2"
                >                
                  <AccuracyMatrixChart />
                </VWindowItem>
                <VWindowItem
                  value="Loss"
                  class="h-100 pa-2"
                >
                  <LossMatrixChart />
                </VWindowItem>
              </VWindow>
            </VCardText> 
          </VCard>
        </div>
      </Pane>
    </Splitpanes>    
    <TryLandmarkModelDialog v-model:isDialogVisible="tryOpen" />
  </div>
</template>

<script setup>
import { useWorkspaceStore } from '@/store/workspace'
import { useServerStore } from '@/store/server'
import { toast } from "vue3-toastify"
import { useI18n } from "vue-i18n"
import ModelDesigner from "@/components/ModelDesigner.vue"
import TrainingToolbar from "@/components/TrainingToolbar.vue"
import AccuracyMatrixChart from "@/components/charts/AccuracyMatrixChart.vue"
import LossMatrixChart from "@/components/charts/LossMatrixChart.vue"
import MessageLog from "@/components/MessageLog.vue"
import TryLandmarkModelDialog from "@/components/dialog/TryLandmarkModelDialog.vue"

import { Splitpanes, Pane } from 'splitpanes'
import 'splitpanes/dist/splitpanes.css'
import { onMounted } from 'vue'
import { useDatasetStore } from '@/store/dataset'
import { sharedDetector, sharedFeatureCache } from '@/engine/landmarks/detectors'
import { trainLandmarkModel } from '@/engine/landmarks/train-landmark'
import { LandmarkJson } from '@/engine/model-formats'
import { useTrainingMethod } from '@/composables/useTrainingMethod'

const workspaceStore = useWorkspaceStore()
const serverStore = useServerStore()
const datasetStore = useDatasetStore()
const { t } = useI18n()

// The ways the project's extension trains (its config's `training`): in
// the browser, what the model looks at (a hand, the whole picture...) and a
// classifier; on Colab, a CNN. Each landmark model loads once per page
// (shared with the Capture and Annotate steps), and features are cached per
// picture, so a retrain with another classifier, or a picture already
// checked there, is not looked at again. The board may run only some of
// the methods' models (its config's `aiModels`); the others stay in the
// simulator, which the warning above the log says.
const { methods, method, inBrowser, runsOnBoard } = useTrainingMethod()
const browserBusy = ref(false)
const browserStatus = ref('')
const hasLandmarkModel = computed(() => workspaceStore.model?.type === LandmarkJson.typeTag)

// The model names its classes with the labels it was trained on (in the
// simulator and on the board as well). If labels were added, removed or
// renamed since, say so: the model has to be trained again.
const modelLabels = ref(null)
const readModelLabels = async () => {
  modelLabels.value = null
  if (!hasLandmarkModel.value) return
  try {
    const file = await workspaceStore.$fs.readAsFile(`${workspaceStore.id}/model.json`)
    modelLabels.value = JSON.parse(await file.text()).labels || null
  } catch (e) {
    modelLabels.value = null
  }
}
watch(() => workspaceStore.model?.hash, readModelLabels, { immediate: true })
const labelsChanged = computed(() => {
  if (!modelLabels.value) return false
  const now = workspaceStore.labels.map(l => String(l.label)).sort()

  return JSON.stringify(now) !== JSON.stringify(modelLabels.value)
})
const tryOpen = ref(false)

const tab = ref(0)
const selectedMenu = ref(0)
const modelDesigner = ref(null)
const lossMatrix = ref(null)
const accuracyMatrix = ref(null)

const setMethod = async next => {
  if (modelDesigner.value) await modelDesigner.value.useMethod(next)
}

const log = msg => serverStore.messagesLog.push(`[${new Date().toLocaleString()}]: ${msg}`)
const percent = v => `${Math.round((v || 0) * 100)}%`

const logReport = (out, what) => {
  if (out.skipped.length) log(t('train.browser.skipped', { count: out.skipped.length, what }))
  if (out.unreadable.length) log(t('train.browser.unreadable', { count: out.unreadable.length, error: out.unreadableError }))
  if (out.missing.length) log(t('train.browser.missingClass', { labels: out.missing.join(', ') }))
  if (!out.report) return
  const { train: tr, validation: va } = out.report
  if (!va.total) {
    log(t('train.browser.noValidation', { train: percent(tr.accuracy) }))

    return
  }
  log(t('train.browser.result', { train: percent(tr.accuracy), validation: percent(va.accuracy), correct: va.correct, total: va.total }))
  out.model.labels.forEach((label, i) => {
    const total = va.confusion[i].reduce((a, b) => a + b, 0)
    if (total) log(t('train.browser.perLabel', { label, correct: va.confusion[i][i], total }))
  })
  if (out.model.kind !== 'mlp') {
    serverStore.matric = [{ epoch: 1, max_epoch: 1, label: '', matric: { val_acc: va.accuracy, train_loss: null }, prefix: 'train_' }]
  }
}

const saveBrowserModel = async out => {
  const blob = new Blob([JSON.stringify(out.model)], { type: 'application/json' })
  if (await workspaceStore.importModelFromBlob(LandmarkJson, { primary: blob })) {
    const msg = t('train.browser.saved', { kind: out.model.kind.toUpperCase(), count: out.used })
    log(msg)
    toast.success(msg)
  }
}

// the run itself; trainInBrowser guards it and resets the busy state
const runBrowserTraining = async (config, labels, items) => {
  serverStore.messagesLog = []
  serverStore.matric = []
  tab.value = 'Message'
  const what = t(`train.browser.what.${config.landmark}`)
  try {
    const out = await trainLandmarkModel({
      config,
      items,
      labels,
      detector: sharedDetector(config.landmark),
      cache: sharedFeatureCache,
      getImage: item => datasetStore.getDataAsFile(`${item.id}.${item.ext}`),
      labelOf: item => item.class,
      onStage: stage => {
        browserStatus.value = t(`train.browser.${stage}`, { classifier: String(config.classifier).toUpperCase(), done: 0, total: items.length, what })
        log(browserStatus.value)
      },
      onProgress: ({ done, total }) => {
        browserStatus.value = t('train.browser.extracting', { done, total, what })
      },
      onEpoch: e => {
        serverStore.epoch = e.epoch
        serverStore.totalEpoch = e.epochs
        serverStore.matric = [...serverStore.matric, { epoch: e.epoch, max_epoch: e.epochs, label: '', matric: { val_acc: e.valAcc ?? e.acc, train_loss: e.loss }, prefix: 'train_' }]
      },
    })
    logReport(out, what)
    if (out.model) await saveBrowserModel(out)
    else toast.error(t('train.browser.noLandmarks', { what }))
  } catch (e) {
    console.error('[train] browser training failed', e)
    log(t('train.browser.failed', { error: e.message }))
    toast.error(t('train.browser.failed', { error: e.message }))
  }
}

const trainInBrowser = async () => {
  if (browserBusy.value) return

  // busy before the first await, so a quick second click cannot start another run
  browserBusy.value = true
  try {
    if (modelDesigner.value) await modelDesigner.value.saveGraph()
    const labels = workspaceStore.labels.map(l => String(l.label)).sort()
    const items = datasetStore.data.filter(d => d.class && labels.includes(d.class))
    if (!items.length) {
      toast.error(t('train.browser.noLabels'))

      return
    }
    await runBrowserTraining(workspaceStore.trainConfig, labels, items)
  } finally {
    browserBusy.value = false
    browserStatus.value = ''
  }
}

const train = async () => {
  if (inBrowser.value) return trainInBrowser()
  if (serverStore.isColabConnected) {
    if(modelDesigner.value){
      await modelDesigner.value.saveGraph()
    }
    serverStore.trainColab()
  } else {
    toast.error(t('train.shared.colabNotConnected'))
  }
}

const download = async () => {
  await serverStore.convertModel()
}
</script>
