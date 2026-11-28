<template>
  <div class="game-container">
    <iframe
      ref="frameRef"
      width="100%"
      height="100%"
      scrolling="no"
      border="0"
      src="/src/static/KMV/index.html"
      frameborder="0"
      allow="camera"
      @load="onIframeLoaded"
    />
    <slot :instance="{ frame: frameRef }" />
  </div>
</template>

<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { kmvBridge } from '@/engine/kmv/bridge'
import { boardNumberFromId } from '@/engine/kmv/pins'
import { useWorkspaceStore } from '@/store/workspace'

// สร้าง iframe ของ KMV แล้วต่อเข้ากับ kmvBridge ข้อความทั้งหมดผ่าน src/engine/kmv/bridge.js
const frameRef = ref(null)
const workspaceStore = useWorkspaceStore()
const { locale } = useI18n()

// เลขบอร์ดจากโปรเจคที่เปิดอยู่ ไม่ใช่ค่าที่จำไว้ตอนสร้างโปรเจคล่าสุด
const boardNumber = () => {
  const id = workspaceStore.currentBoard?.id
  if (id) return boardNumberFromId(id)
  try {
    return Number(localStorage.getItem('kmv_board_type')) === 2 ? 2 : 1
  } catch (e) {
    return 1
  }
}

const sendConfig = () => {
  kmvBridge.configure({ board: boardNumber(), lang: locale.value === 'en' ? 'en' : 'th' })
}

const onIframeLoaded = () => {
  const frame = frameRef.value
  if (!frame?.contentWindow) return
  kmvBridge.attach(frame)
  sendConfig()
}

watch(() => workspaceStore.currentBoard?.id, sendConfig)
watch(locale, sendConfig)

onBeforeUnmount(() => {
  kmvBridge.detach()
})
</script>

<style scoped>
.game-container {
  width: 100%;
  height: 100%;
  position: relative;
}
</style>
