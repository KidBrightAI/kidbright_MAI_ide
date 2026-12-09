<script setup>
import { useServerStore } from "@/store/server"
import { computed, onMounted } from "vue"
import { useI18n } from "vue-i18n"

let props = defineProps({
  colabUrl : {
    type: String,
    default: '',
  },

  // Image classification can also train landmarks + a classifier in the
  // browser; that pipeline needs no Colab, so its toolbar is just Train.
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

let emits = defineEmits(['train', 'terminate', 'test', 'download', 'update:pipeline', 'try'])

const inBrowser = computed(() => props.pipelines && props.pipeline === 'landmark')

const { t } = useI18n()
const serverStore = useServerStore()

const serverUrl = ref('')
let currentUrl = ''

const openColab = () => {
  window.open(props.colabUrl, '_blank')
}

//validate the url with port
const validateUrl = url => {
  console.log("Validating url: ", url)
  const regex = new RegExp('^(https?|ftp)://(www\\.)?([a-zA-Z0-9]+)\\.[a-zA-Z]{2,3}(\\.[a-zA-Z]{2})?(:[0-9]+)?(/\\S*)?$')
  
  return regex.test(url)
}

const onColab = async focused => {
  if(!focused) {
    if(serverUrl.value && serverUrl.value !== currentUrl) {
      currentUrl = serverUrl.value 
      await setServerAndConnect(currentUrl)
    }
  }
}
const resolveDownloadMessage = computed(() => {
  if(serverStore.isConverting){
    return t("train.toolbar.converting")
  }else if(serverStore.isDownloading){
    return t("train.toolbar.downloading", { done: serverStore.downloadingFiles, total: serverStore.totalDownloadingFiles })
  }else{
    return t("common.download")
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
  <div>
    <VToolbar      
      class="elevation-0 pa-2"
      color="black"
    >
      <VBtnToggle
        v-if="pipelines"
        :model-value="pipeline"
        mandatory
        color="primary"
        class="me-3"
        density="comfortable"
        :disabled="browserBusy || serverStore.isTraining"
        @update:model-value="$emit('update:pipeline', $event)"
      >
        <VBtn value="cnn">
          {{ $t('train.browser.pipelineCnn') }}
        </VBtn>
        <VBtn value="landmark">
          {{ $t('train.browser.pipelineLandmark') }}
        </VBtn>
      </VBtnToggle>
      <template v-if="inBrowser">
        <VBtn
          rounded
          color="primary"
          variant="flat"
          size="large"
          style="min-width: 140px;"
          :loading="browserBusy"
          @click="$emit('train')"
        >
          {{ $t('train.browser.train') }}
        </VBtn>
        <VBtn
          rounded
          class="ms-2"
          color="primary"
          variant="flat"
          size="large"
          style="min-width: 140px;"
          :disabled="!canTry || browserBusy"
          @click="$emit('try')"
        >
          {{ $t('train.browser.try') }}
        </VBtn>
        <span class="ms-4 text-white text-body-2">{{ browserStatus }}</span>
      </template>
      <template v-else>
        <VBtn 
          variant="flat"
          color="primary"
          size="large"
          style="height: 49px;"
          class="me-0 rounded-0 rounded-s-lg"       
          @click="openColab" 
        >
          {{ $t('common.create') }}
        </VBtn>
        <VTextField 
          v-model="serverUrl"                 
          class="ms-0 colab-url-input"
          color="white"
          :label="$t('train.toolbar.tunnelUrlPlaceholder')"
          hide-details
          variant="solo"
          single-line
          :loading="serverStore.isColabConnecting"
          :disabled="serverStore.isColabConnecting || serverStore.isColabConnected"
          @update:focused="onColab"
          @keyup.enter="setServerAndConnect(serverUrl)"
        />
        <VBtn
          v-if="!serverStore.isTraining"
          rounded
          class="ms-4"
          color="primary"
          variant="flat"
          size="large"
          style="min-width: 140px;"        
          :disabled="!serverStore.isColabConnected"
          @click="$emit('train')"
        >
          {{ $t('train.toolbar.train') }}
        </VBtn>
        <VBtn
          v-if="serverStore.isTraining"
          rounded
          class="ms-2"
          color="error"
          variant="flat"
          size="large"
          style="min-width: 140px;"
          :disabled="!serverStore.isTraining || serverStore.isDownloading || serverStore.isConverting"
          @click="$emit('terminate')"
        >
          {{ $t('train.toolbar.terminate') }}
        </VBtn>
        <VBtn
          rounded
          class="ms-2"
          color="primary"
          variant="flat"
          size="large"
          style="min-width: 140px;"
          :disabled="true"
          @click="$emit('test')"
        >
          {{ $t('train.toolbar.test') }}
        </VBtn>
        <VBtn
          rounded
          class="ms-2"
          color="primary"
          variant="flat"
          size="large"
          style="min-width: 140px;"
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
    </VToolbar>
  </div>  
</template>

<style lang="scss">
.colab-url-input {
  .v-input__control{    
    .v-field{
      border-radius: 0px 7px 7px 0px !important;
    }
  }
}
</style>
