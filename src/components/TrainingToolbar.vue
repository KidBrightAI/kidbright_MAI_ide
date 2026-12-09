<script setup>
import { useServerStore } from "@/store/server"
import { computed, onMounted } from "vue"
import { useI18n } from "vue-i18n"

let props = defineProps({
  colabUrl : {
    type: String,
    default: '',
  },

  // Image classification can also train in the browser (no Colab): the
  // toolbar then starts with the choice of training method.
  pipelines: {
    type: Boolean,
    default: false,
  },
  pipeline: {
    type: String,
    default: 'cnn',
  },
  browserBusy: {
    type: Boolean,
    default: false,
  },
  browserStatus: {
    type: String,
    default: '',
  },
  canTry: {
    type: Boolean,
    default: false,
  },
})

let emits = defineEmits(['train', 'terminate', 'download', 'update:pipeline', 'try'])

// the pipeline is "landmark" for everything trained in the browser,
// whole pictures included (see src/nodes/inputs/landmark-input.js)
const inBrowser = computed(() => props.pipelines && props.pipeline === 'landmark')

const { t } = useI18n()
const serverStore = useServerStore()

const serverUrl = ref('')
let currentUrl = ''

const openColab = () => {
  window.open(props.colabUrl, '_blank')
}

// connect when the field loses focus with a new URL in it
const onColab = async focused => {
  if (!focused && serverUrl.value && serverUrl.value !== currentUrl) {
    currentUrl = serverUrl.value
    await setServerAndConnect(currentUrl)
  }
}
const resolveDownloadMessage = computed(() => {
  if(serverStore.isConverting){
    return t("train.toolbar.converting")
  }else if(serverStore.isDownloading){
    return t("train.toolbar.downloading", { done: serverStore.downloadingFiles, total: serverStore.totalDownloadingFiles })
  }else{
    return t("train.toolbar.downloadModel")
  }
})

const setServerAndConnect = async url => {
  serverStore.serverUrl = url
  console.log("Set colab url: ", url)
  await serverStore.connectColab()
}
onMounted(() => {
  serverUrl.value = serverStore.serverUrl
})
</script>

<template>
  <div class="training-toolbar">
    <VBtnToggle
      v-if="pipelines"
      :model-value="pipeline"
      mandatory
      rounded="pill"
      color="primary"
      density="comfortable"
      class="training-toolbar__method"
      :disabled="browserBusy || serverStore.isTraining"
      @update:model-value="$emit('update:pipeline', $event)"
    >
      <VTooltip
        location="bottom"
        max-width="320"
        :text="$t('train.method.browserHint')"
      >
        <template #activator="{ props: tip }">
          <VBtn
            v-bind="tip"
            value="landmark"
            class="text-none"
            prepend-icon="mdi-laptop"
          >
            {{ $t('train.method.browser') }}
          </VBtn>
        </template>
      </VTooltip>
      <VTooltip
        location="bottom"
        max-width="320"
        :text="$t('train.method.colabHint')"
      >
        <template #activator="{ props: tip }">
          <VBtn
            v-bind="tip"
            value="cnn"
            class="text-none"
            prepend-icon="mdi-cloud-outline"
          >
            {{ $t('train.method.colab') }}
          </VBtn>
        </template>
      </VTooltip>
    </VBtnToggle>

    <div
      v-if="inBrowser"
      class="training-toolbar__status"
      aria-live="polite"
    >
      {{ browserStatus }}
    </div>
    <div
      v-else
      class="training-toolbar__colab"
    >
      <VBtn
        variant="flat"
        color="primary"
        size="large"
        class="text-none training-toolbar__open"
        prepend-icon="mdi-open-in-new"
        @click="openColab"
      >
        {{ $t('train.toolbar.openColab') }}
      </VBtn>
      <VTextField
        v-model="serverUrl"
        class="training-toolbar__url"
        :label="$t('train.toolbar.tunnelUrlPlaceholder')"
        hide-details
        variant="solo"
        single-line
        density="comfortable"
        :loading="serverStore.isColabConnecting"
        :disabled="serverStore.isColabConnecting"
        :readonly="serverStore.isColabConnected"
        :append-inner-icon="serverStore.isColabConnected ? 'mdi-check-circle' : undefined"
        @update:focused="onColab"
        @keyup.enter="setServerAndConnect(serverUrl)"
      />
    </div>

    <div class="training-toolbar__actions">
      <template v-if="inBrowser">
        <VBtn
          rounded="pill"
          color="primary"
          variant="flat"
          size="large"
          class="text-none"
          prepend-icon="mdi-play"
          :loading="browserBusy"
          @click="$emit('train')"
        >
          {{ $t('train.toolbar.train') }}
        </VBtn>
        <VBtn
          rounded="pill"
          color="white"
          variant="outlined"
          size="large"
          class="text-none"
          prepend-icon="mdi-camera-outline"
          :disabled="!canTry || browserBusy"
          @click="$emit('try')"
        >
          {{ $t('train.browser.try') }}
        </VBtn>
      </template>
      <template v-else>
        <VBtn
          v-if="!serverStore.isTraining"
          rounded="pill"
          color="primary"
          variant="flat"
          size="large"
          class="text-none"
          prepend-icon="mdi-play"
          :disabled="!serverStore.isColabConnected"
          @click="$emit('train')"
        >
          {{ $t('train.toolbar.train') }}
        </VBtn>
        <VBtn
          v-else
          rounded="pill"
          color="error"
          variant="flat"
          size="large"
          class="text-none"
          prepend-icon="mdi-stop"
          :disabled="serverStore.isDownloading || serverStore.isConverting"
          @click="$emit('terminate')"
        >
          {{ $t('train.toolbar.terminate') }}
        </VBtn>
        <VBtn
          rounded="pill"
          color="white"
          variant="outlined"
          size="large"
          class="text-none"
          :prepend-icon="serverStore.isDownloading || serverStore.isConverting ? undefined : 'mdi-download'"
          :disabled="!serverStore.isTrainingSuccess || serverStore.isDownloading || serverStore.isConverting"
          @click="$emit('download')"
        >
          <VProgressCircular
            v-if="serverStore.isDownloading || serverStore.isConverting"
            :indeterminate="serverStore.isConverting"
            color="white"
            size="20"
            class="me-2"
            :model-value="serverStore.downloadProgress"
          />
          {{ resolveDownloadMessage }}
        </VBtn>
      </template>
    </div>
  </div>
</template>

<style lang="scss">
.training-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  background: #000;
  color: #fff;

  &__status {
    flex: 1 1 160px;
    min-width: 0;
    font-size: 0.875rem;
    color: rgba(255, 255, 255, 80%);
  }

  // the tunnel URL takes whatever room is left
  &__colab {
    display: flex;
    flex: 1 1 360px;
    min-width: 260px;
  }

  &__open.v-btn {
    border-radius: 24px 0 0 24px;
  }

  &__url {
    flex: 1 1 auto;

    .v-field {
      border-radius: 0 24px 24px 0 !important;
    }

    .v-field__append-inner .v-icon {
      color: rgb(var(--v-theme-success));
      opacity: 1;
    }
  }

  &__actions {
    display: flex;
    gap: 8px;
    margin-inline-start: auto;
  }
}
</style>
