<script setup>
import { Translation as I18nT } from 'vue-i18n'
import { useInstructionText } from '@/composables/useInstructionText'
import { useTrainingMethod } from '@/composables/useTrainingMethod'

// shared by the extensions that classify pictures; each has its own words
const say = useInstructionText('instructions.image')

// the steps follow the training method in use (instructions.<x>.train.<method>)
const { method } = useTrainingMethod()
const steps = computed(() => ['step1', 'step2', 'step3'].map(step => say(`train.${method.value}.${step}`)))
</script>

<template>
  <div class="hint">
    <div class="main-hint txt">
      <p class="p-color font-weight-bold">
        {{ $t(say('train.title')) }}<br>{{ $t(say('train.subtitle')) }}
      </p>
      <p>{{ $t(say('train.intro')) }}</p>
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
