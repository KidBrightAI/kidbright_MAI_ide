<script setup>
import { useDisplay } from "vuetify"
import { localized } from "@/plugins/i18n"
import DialogCloseBtn from "@/components/dialog/DialogCloseBtn.vue"
import { useWorkspaceStore } from "@/store/workspace"
import { typesFor, whereItRuns } from "@/engine/extensions"

const emit = defineEmits(['submit'])

const isDialogVisible = defineModel('isDialogVisible', { type: Boolean, default: false })

const workspaceStore = useWorkspaceStore()
const extensions = inject('extensions')

// Every type of model this project's board can use, in the extensions'
// order, each tagged with where its models run: on the board (the board's
// aiModels) and on the web, in the simulator (the extension's web).
const board = computed(() => workspaceStore.currentBoard)
const types = computed(() => typesFor(board.value, extensions).map(extension => ({
  extension,
  where: whereItRuns(extension, board.value),
})))

// Each tag keeps its place, so a missing one shows as a gap in its column.
// On a narrow screen they go under the description instead of beside it.
const TAGS = [
  { key: "board", icon: "mdi-developer-board", color: "primary", text: "dialog.newModel.onBoard" },
  { key: "web", icon: "mdi-web", color: "info", text: "dialog.newModel.onWeb" },
]
const { smAndDown: narrow } = useDisplay()

const selectType = ref(null)
watch(types, list => {
  if (!list.some(item => item.extension.id === selectType.value)) selectType.value = list[0]?.extension.id ?? null
}, { immediate: true })
const selectedExtension = computed(() => extensions.find(el => el.id === selectType.value))
const options = computed(() => selectedExtension.value?.options || {})

const resetForm = () => {
  isDialogVisible.value = false
}

const onFormSubmit = () => {
  const extension = selectedExtension.value
  if (!extension) return
  emit('submit', {
    projectType: extension.id,
    projectTypeTitle: extension.name,
    lastUpdate: new Date(),
    extension,
    model: null,
    dataset: [],
    labels: [],
  })
}
</script>

<template>
  <VDialog
    v-model="isDialogVisible"
    :width="$vuetify.display.smAndDown ? 'auto' : '680'"
    scrollable
  >
    <VCard class="pa-sm-3 pa-3 bg-background">
      <DialogCloseBtn
        variant="text"
        size="small"
        @click="resetForm"
      />
      <VCardItem>
        <VCardTitle class="text-h5 text-wrap pe-8">
          {{ $t('dialog.newModel.title') }}
        </VCardTitle>
      </VCardItem>
      <VCardText class="pt-1">
        <VList
          role="radiogroup"
          :aria-label="$t('dialog.newModel.learningType')"
          bg-color="transparent"
          class="model-types pa-0"
        >
          <VListItem
            v-for="{ extension, where } in types"
            :key="extension.id"
            role="radio"
            :aria-checked="extension.id === selectType"
            :active="extension.id === selectType"
            color="primary"
            rounded="lg"
            class="model-type"
            @click="selectType = extension.id"
          >
            <template #prepend>
              <VIcon
                :icon="extension.icon || 'mdi-brain'"
                size="28"
              />
            </template>
            <VListItemTitle class="model-type__title">
              {{ localized(extension.title) }}
            </VListItemTitle>
            <VListItemSubtitle
              v-if="extension.description"
              class="model-type__description"
            >
              {{ localized(extension.description) }}
            </VListItemSubtitle>
            <div
              v-if="narrow"
              class="model-type__where mt-2"
            >
              <VChip
                v-for="tag in TAGS"
                :key="tag.key"
                size="small"
                label
                :color="tag.color"
                :prepend-icon="tag.icon"
                :class="{ 'model-type__tag--absent': !where[tag.key] }"
                :aria-hidden="!where[tag.key]"
              >
                {{ $t(tag.text) }}
              </VChip>
            </div>
            <template
              v-if="!narrow"
              #append
            >
              <div class="model-type__where ms-3">
                <VChip
                  v-for="tag in TAGS"
                  :key="tag.key"
                  size="small"
                  label
                  :color="tag.color"
                  :prepend-icon="tag.icon"
                  :class="{ 'model-type__tag--absent': !where[tag.key] }"
                  :aria-hidden="!where[tag.key]"
                >
                  {{ $t(tag.text) }}
                </VChip>
              </div>
            </template>
          </VListItem>
        </VList>

        <div class="model-types__legend text-body-2 mt-3">
          <span>
            <VIcon
              icon="mdi-developer-board"
              size="16"
              color="primary"
            />
            {{ $t('dialog.newModel.onBoardHint', { board: board?.name }) }}
          </span>
          <span>
            <VIcon
              icon="mdi-web"
              size="16"
              color="info"
            />
            {{ $t('dialog.newModel.onWebHint') }}
          </span>
        </div>

        <VRow
          v-if="Object.keys(options).length"
          class="mt-2"
        >
          <VCol
            v-for="configName in Object.keys(options)"
            :key="configName"
            cols="12"
          >
            <VSelect
              v-if="options[configName].type == 'select'"
              v-model="options[configName].value"
              :items="options[configName].options"
              :label="localized(options[configName].title)"
            />
            <VTextField
              v-else-if="options[configName].type == 'text'"
              v-model="options[configName].value"
              :label="localized(options[configName].title)"
            />
            <VTextField
              v-else-if="options[configName].type == 'number'"
              v-model.number="options[configName].value"
              :label="localized(options[configName].title)"
              type="number"
            />
          </VCol>
        </VRow>
      </VCardText>
      <VCardActions class="justify-center pb-3">
        <VBtn
          color="primary"
          variant="flat"
          class="text-none px-6"
          :disabled="!selectedExtension"
          @click="onFormSubmit"
        >
          {{ $t('dialog.newModel.select') }}
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>

<style lang="scss" scoped>
.model-types {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.model-type {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  padding-block: 10px;

  &.v-list-item--active {
    border-color: rgb(var(--v-theme-primary));
  }

  &__title {
    font-weight: 600;
    white-space: normal;
  }

  &__description {
    white-space: normal;
    -webkit-line-clamp: unset;
    line-clamp: unset;
  }

  &__where {
    display: flex;
    gap: 4px;
  }

  &__tag--absent {
    visibility: hidden;
  }
}

.model-types__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 20px;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
</style>
