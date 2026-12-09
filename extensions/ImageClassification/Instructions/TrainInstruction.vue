<script setup>
import { Translation as I18nT } from 'vue-i18n'
import { useWorkspaceStore } from '@/store/workspace'

const workspaceStore = useWorkspaceStore()

// The steps follow the training method picked in the toolbar of the Train
// page: in the browser (pipeline "landmark", whole pictures included) or on Colab.
const method = computed(() => (workspaceStore.trainConfig?.pipeline === 'landmark' ? 'browser' : 'colab'))
const steps = computed(() => ['step1', 'step2', 'step3'].map(step => `instructions.image.train.${method.value}.${step}`))
</script>

<template>
  <div class="hint">
    <div class="main-hint txt">
      <p class="p-color font-weight-bold">
        {{ $t('instructions.image.train.title') }}<br>{{ $t('instructions.image.train.subtitle') }}
      </p>
      <p>{{ $t('instructions.image.train.intro') }}</p>
      <p
        v-for="keypath in steps"
        :key="keypath"
      >
        <br>
        <I18nT
          :keypath="keypath"
          scope="global"
        >
          <template #train>
            <span class="p-color">{{ $t('instructions.labels.train') }}</span>
          </template>
          <template #try>
            <span class="p-color">{{ $t('instructions.labels.try') }}</span>
          </template>
          <template #create>
            <span class="p-color">{{ $t('instructions.labels.create') }}</span>
          </template>
          <template #download>
            <span class="p-color">{{ $t('instructions.labels.download') }}</span>
          </template>
        </I18nT>
      </p>
    </div>
    <div class="mascot">
      <img
        src="@/assets/images/png/Mask_Group_11.png"
        alt=""
        srcset=""
      >
    </div>
  </div>
</template>
