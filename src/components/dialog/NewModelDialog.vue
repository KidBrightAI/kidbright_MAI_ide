<script setup>
import { useDisplay } from "vuetify"
import { useI18n } from "vue-i18n"
import { localized } from "@/plugins/i18n"
import DialogCloseBtn from "@/components/dialog/DialogCloseBtn.vue"
import { useWorkspaceStore } from "@/store/workspace"
import { TRAINING, boardMethods, trainingMethods, typesFor, webRuns } from "@/engine/extensions"

const emit = defineEmits(['submit'])

const isDialogVisible = defineModel('isDialogVisible', { type: Boolean, default: false })

const { t } = useI18n()
const workspaceStore = useWorkspaceStore()
const extensions = inject('extensions')
const { smAndDown: narrow } = useDisplay()

// the training methods, with the icons of the Train page's toggle (TrainingToolbar)
const METHODS = [
  { key: TRAINING.BROWSER, icon: "mdi-laptop" },
  { key: TRAINING.COLAB, icon: "mdi-cloud-outline" },
]

const board = computed(() => workspaceStore.currentBoard)

// Where the models of a type run, said for this board: all of them, only
// those of one training method (a V831 runs image models trained on Colab,
// not in the browser), or none.
function boardTip(extension, methods) {
  const onBoard = methods.filter(m => boardMethods(board.value, extension).includes(m))
  const name = { board: board.value?.name }
  if (!onBoard.length) return { on: false, tip: t("dialog.newModel.boardOff", name) }
  if (onBoard.length === methods.length) return { on: true, tip: t("dialog.newModel.boardOn", name) }

  return { on: true, tip: t(`dialog.newModel.boardWhen.${onBoard[0]}`, name) }
}

// How a type is trained and where its models run: two small groups of marks
// in the same place on every row, what each means in its tooltip. A mark a
// type does not have stays in its place, faded, so the columns line up.
function factsOf(extension) {
  const methods = trainingMethods(extension)
  const sim = webRuns(extension)

  // a type that comes with its model: both marks faded, and why
  const ready = methods.includes(TRAINING.PRETRAINED)
  const trainTip = (key, on) => (ready ? t("dialog.newModel.trainReady") : t(`dialog.newModel.${on ? "trainOn" : "trainOff"}.${key}`))

  return [
    {
      key: "train",
      label: t("dialog.newModel.trainHeader"),
      marks: METHODS.map(({ key, icon }) => {
        const on = methods.includes(key)

        return { key, icon, on, tip: trainTip(key, on) }
      }),
    },
    {
      key: "runs",
      label: t("dialog.newModel.runsHeader"),
      marks: [
        { key: "board", icon: "mdi-developer-board", ...boardTip(extension, methods) },
        { key: "sim", icon: "mdi-robot-outline", on: sim, tip: t(`dialog.newModel.${sim ? "simOn" : "simOff"}`) },
      ],
    },
  ]
}

// Every type of model this project's board can use, in the extensions' order
const types = computed(() => typesFor(board.value, extensions).map(extension => ({
  extension,
  groups: factsOf(extension),
})))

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
    :width="narrow ? 'auto' : '760'"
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
        <!-- the names of the two groups of marks, over their columns -->
        <div
          v-if="!narrow"
          class="model-types__heads"
          aria-hidden="true"
        >
          <span
            v-for="group in types[0]?.groups || []"
            :key="group.key"
            class="model-types__head"
          >
            {{ group.label }}
          </span>
        </div>
        <VList
          role="radiogroup"
          :aria-label="$t('dialog.newModel.learningType')"
          bg-color="transparent"
          class="model-types pa-0"
        >
          <VListItem
            v-for="{ extension, groups } in types"
            :key="extension.id"
            role="radio"
            :aria-checked="extension.id === selectType"
            :active="extension.id === selectType"
            color="primary"
            rounded="lg"
            class="model-type"
            :class="{ 'model-type--narrow': narrow }"
            @click="selectType = extension.id"
          >
            <template #prepend>
              <VIcon
                :icon="extension.icon || 'mdi-brain'"
                size="28"
              />
            </template>
            <div class="model-type__body">
              <div class="model-type__text">
                <VListItemTitle class="model-type__title">
                  {{ localized(extension.title) }}
                </VListItemTitle>
                <VListItemSubtitle
                  v-if="extension.description"
                  class="model-type__description"
                >
                  {{ localized(extension.description) }}
                </VListItemSubtitle>
              </div>
              <div class="model-type__facts">
                <div
                  v-for="group in groups"
                  :key="group.key"
                  class="model-type__group"
                >
                  <span
                    v-if="narrow"
                    class="model-type__group-name"
                  >
                    {{ group.label }}
                  </span>
                  <VTooltip
                    v-for="mark in group.marks"
                    :key="mark.key"
                    location="top"
                    max-width="300"
                    :text="mark.tip"
                  >
                    <template #activator="{ props: tip }">
                      <span
                        v-bind="tip"
                        class="model-type__mark"
                        :class="{ 'model-type__mark--off': !mark.on }"
                        role="img"
                        :aria-label="mark.tip"
                      >
                        <VIcon
                          :icon="mark.icon"
                          size="18"
                        />
                      </span>
                    </template>
                  </VTooltip>
                </div>
              </div>
            </div>
          </VListItem>
        </VList>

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
// one mark, the space between the marks of a group, and between the groups:
// the column names above use the same sizes, so they sit over their marks
$mark: 30px;
$mark-gap: 4px;
$group-gap: 14px;
$group: 2 * $mark + $mark-gap;

.model-types {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

// over the marks: the list item's end padding (16px) and its border (1px)
.model-types__heads {
  display: flex;
  justify-content: flex-end;
  gap: $group-gap;
  padding-inline-end: 17px;
  margin-block-end: 4px;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
  font-size: 0.75rem;
}

.model-types__head {
  inline-size: $group;
  text-align: center;
}

.model-type {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  padding-block: 10px;

  &.v-list-item--active {
    border-color: rgb(var(--v-theme-primary));
  }

  &__body {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  &__text {
    flex: 1;
    min-inline-size: 0;
  }

  // one line each, so every row is as tall as the others
  &__title {
    font-weight: 600;
  }

  &__description {
    -webkit-line-clamp: 1;
    line-clamp: 1;
  }

  &__facts {
    display: flex;
    flex-shrink: 0;
    gap: $group-gap;
  }

  &__group {
    display: flex;
    align-items: center;
    gap: $mark-gap;
  }

  &__mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    background: rgba(var(--v-theme-primary), 0.12);
    block-size: $mark;
    color: rgb(var(--v-theme-primary));
    inline-size: $mark;

    &--off {
      background: transparent;
      color: rgba(var(--v-theme-on-surface), 0.22);
    }
  }

  // narrow screens: the text may wrap, the marks go under it with their names
  &--narrow {
    .model-type__body {
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }

    .model-type__title {
      white-space: normal;
    }

    .model-type__description {
      -webkit-line-clamp: unset;
      line-clamp: unset;
    }

    .model-type__facts {
      flex-wrap: wrap;
    }
  }

  &__group-name {
    margin-inline-end: 4px;
    color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
    font-size: 0.75rem;
  }
}
</style>
