<script setup>
import { Translation as I18nT } from 'vue-i18n'
import { useInstructionText } from '@/composables/useInstructionText'

// shared by the extensions that classify pictures; each has its own words
const say = useInstructionText('instructions.image')
</script>

<template>
  <div class="hint">
    <div class="main-hint txt">
      <p class="p-color font-weight-bold">
        {{ $t(say('annotate.title')) }}
      </p>
      <p>{{ $t(say('annotate.intro')) }}</p>
      <p>
        <br>
        <I18nT
          :keypath="say('annotate.step1')"
          scope="global"
        >
          <template #button>
            <img
              src="@/assets/images/png/Group_97.png"
              alt=""
              srcset=""
            >
          </template>
        </I18nT>
      </p>
      <p>
        <br>
        <I18nT
          :keypath="say('annotate.step2')"
          scope="global"
        >
          <template #button>
            <img
              src="@/assets/images/png/interface-2.png"
              alt=""
              srcset=""
            >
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
