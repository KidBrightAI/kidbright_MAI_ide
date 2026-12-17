<template>
  <div class="model-designer">
    <BaklavaEditor :view-model="baklava" />
    <!-- just under the toolbar above, however many rows the toolbar takes -->
    <div class="model-designer__tools">
      <VTooltip
        v-for="(tool, i) in tools"
        :key="tool.icon"
        location="bottom"
        :text="tool.label"
      >
        <template #activator="{ props }">
          <VBtn
            v-bind="props"
            :class="i === 0 ? 'me-2 ms-4' : 'mx-1'"
            size="small"
            :icon="tool.icon"
            :aria-label="tool.label"
            @click="tool.run"
          />
        </template>
      </VTooltip>
    </div>
  </div>
</template>

<script setup>
import { useWorkspaceStore } from '@/store/workspace'
import { useI18n } from "vue-i18n"
import { BaklavaEditor, useBaklava } from "@baklavajs/renderer-vue"
import { DependencyEngine } from "@baklavajs/engine"
import "@baklavajs/themes/dist/syrup-dark.css"
import { BaklavaInterfaceTypes, NodeInterfaceType } from "@baklavajs/interface-types"
import { modelInput, modelOutput, modelLayer } from '@/nodes/interfaces/interface-types'

import { InputNode } from "@/nodes/inputs/default-input"
import { OutputNode } from "@/nodes/outputs/default-output"
import { ClassificationOutputNode } from "@/nodes/outputs/classification-output"
import { ObjectDetectionOutputNode } from "@/nodes/outputs/object-detection-output"
import { YoloNode } from "@/nodes/models/yolo"
import { VoiceClassifyNode } from "@/nodes/models/voice_classification"
import { MobileNetNode } from "@/nodes/models/mobilenet"
import { ResnetNode } from "@/nodes/models/resnet"
import { ImageClassificationNode } from "@/nodes/models/image_classification"
import { Conv2dNode } from "@/nodes/layers/conv2d"
import { DenseNode } from "@/nodes/layers/dense"
import { FlattenNode } from "@/nodes/layers/flatten"
import { MaxPooling2DNode } from "@/nodes/layers/maxpooling2d"
import { LandmarkInputNode } from "@/nodes/inputs/landmark-input"
import { FeatureClassifierNode } from "@/nodes/models/feature-classifier"
import { currentMethod, TRAINING } from "@/engine/extensions"


const workspaceStore = useWorkspaceStore()
const { t } = useI18n()
const baklava = useBaklava()
const editor = baklava.editor
const engine = new DependencyEngine(editor)
const token = Symbol()

baklava.settings.enableMinimap = false
baklava.settings.toolbar.enabled = false
baklava.settings.sidebar.enabled = false
baklava.settings.contextMenu.enabled = true
baklava.settings.palette.enabled = false
baklava.settings.nodes.defaultWidth = 280


//register interface
const nodeInterfaceTypes = new BaklavaInterfaceTypes(editor, { viewPlugin : baklava })
nodeInterfaceTypes.addTypes([modelInput, modelOutput, modelLayer])

//register custom node
editor.registerNodeType(InputNode, { category: "Input" })
// named after what the project's model looks at when trained in the browser
const looksAt = workspaceStore.extension?.landmark
editor.registerNodeType(LandmarkInputNode, {
  category: "Input",
  ...(looksAt ? { title: t(`designer.node.looksAt.${looksAt}`) } : {}),
})
editor.registerNodeType(OutputNode, { category: "Output" })
editor.registerNodeType(ClassificationOutputNode, { category: "Output" })
editor.registerNodeType(ObjectDetectionOutputNode, { category: "Output" })

//editor.registerNodeType(MobileNetNode, { category: "Model" });
editor.registerNodeType(ImageClassificationNode, { category: "Model" })
editor.registerNodeType(YoloNode, { category: "Model" })
editor.registerNodeType(VoiceClassifyNode, { category: "Model" })
editor.registerNodeType(FeatureClassifierNode, { category: "Model" })

editor.registerNodeType(Conv2dNode, { category: "Layer" })
editor.registerNodeType(DenseNode, { category: "Layer" })
editor.registerNodeType(FlattenNode, { category: "Layer" })
editor.registerNodeType(MaxPooling2DNode, { category: "Layer" })


// Saved graphs carry each node's title in whichever language was active
// when they were saved (baklava persists `title`). Put the current
// language's title back after every load so the designer follows the
// switcher like the rest of the IDE.
const refreshNodeTitles = () => {
  for (const node of editor.graph.nodes) {
    const info = editor.nodeTypes.get(node.type)
    if (info?.title) node.title = info.title
  }
}

//props

const resetToDefault = ()=> {  
  console.log("--- reset graph ---")

  //check props.graph is empty object
  if(Object.keys(workspaceStore.defaultGraph || {}).length !== 0){
    editor.load(workspaceStore.defaultGraph)
    refreshNodeTitles()
  }
}

const computeGraph = async () => {
  let res = await engine.runOnce({ })

  //get last object of Map
  if(res.size === 0){
    return {}
  }
  let modelGraphConfig = Array.from(res.values()).pop()
  
  return modelGraphConfig.get('result')
}

const downloadGraph = () => {
  const graph = editor.save()
  const data = JSON.stringify(graph)
  const blob = new Blob([data], { type: "application/json" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = "model-graph.json"
  a.click()
  URL.revokeObjectURL(url)
}

const uploadGraph = () => {
  const input = document.createElement("input")
  input.type = "file"
  input.accept = "application/json"
  input.onchange = event => {
    const file = event.target.files[0]
    const reader = new FileReader()
    reader.onload = e => {
      const data = e.target.result
      const graph = JSON.parse(data)
      editor.load(graph)
      refreshNodeTitles()
    }
    reader.readAsText(file)
  }
  input.click()
}

// Graph events can start several saves at once (replacing the nodes of a
// pipeline fires one per node and connection). Run them one after another,
// so the config of the last graph is the one that stays.
let saving = Promise.resolve()
const saveGraph = () => {
  saving = saving.then(async () => {
    const graph = editor.save()
    workspaceStore.graph = graph
    workspaceStore.trainConfig = await computeGraph()
  }).catch(e => console.error("[designer] saving the graph failed", e))

  return saving
}

// the renderer gives added nodes a position object; keep it reactive when there is one
const placeNode = (node, x, y) => {
  if (node.position) {
    node.position.x = x
    node.position.y = y
  } else {
    node.position = { x, y }
  }
}

// Start the graph of a training method (src/engine/extensions.js): on
// Colab, the extension's default graph (a CNN); in the browser, what the
// model looks at and a classifier.
const useMethod = async method => {
  if (method !== TRAINING.BROWSER) {
    resetToDefault()
    await saveGraph()

    return
  }
  const graph = editor.graph
  for (const node of [...graph.nodes]) graph.removeNode(node)
  const input = new LandmarkInputNode()
  const classifier = new FeatureClassifierNode()
  graph.addNode(input)
  graph.addNode(classifier)
  placeNode(input, 40, 220)
  placeNode(classifier, 420, 140)
  graph.addConnection(input.outputs.result, classifier.inputs.modelInput)
  refreshNodeTitles()
  await saveGraph()
}

const methodInUse = () => currentMethod(workspaceStore.trainConfig, workspaceStore.extension, workspaceStore.currentBoard)

// start again with the graph of the method in use
const resetCurrent = () => useMethod(methodInUse())

// the buttons over the graph; computing the settings only helps developers
const tools = computed(() => [
  { icon: "mdi-refresh", label: t("designer.tools.reset"), run: resetCurrent },
  { icon: "mdi-download", label: t("designer.tools.save"), run: downloadGraph },
  { icon: "mdi-upload", label: t("designer.tools.open"), run: uploadGraph },
  ...(import.meta.env.DEV ? [{ icon: "mdi-graph", label: t("designer.tools.compute"), run: () => testCompute() }] : []),
])

const testCompute = async()=>{
  let res = await computeGraph()
  console.log(res)
}

onMounted(async () => {
  // the saved graph, or a new project's first one: that of the method it
  // starts with (a model type trained only in the browser has no default graph)
  if (Object.keys(workspaceStore.graph || {}).length === 0) {
    await useMethod(methodInUse())
  } else {
    editor.load(workspaceStore.graph)
    refreshNodeTitles()
  }

  // Re-derive trainConfig from the just-loaded graph. Covers the case
  // where a persisted project was reconciled in main.js: the stored
  // trainConfig may predate the current board filter, and we want the
  // value that eventually ships to the training server to match what
  // the student sees in the designer.
  await saveGraph()

  //listen to graph change
  editor.nodeEvents.update.subscribe(token, async (data, node) => {
    await saveGraph()
  })
  editor.graphEvents.addConnection.subscribe(token, async data => {
    await saveGraph()
  })
  editor.graphEvents.removeConnection.subscribe(token, async data => {
    await saveGraph()
  })
  editor.graphEvents.addNode.subscribe(token, async data => {
    await saveGraph()
  })
  editor.graphEvents.removeNode.subscribe(token, async data => {
    await saveGraph()
  })
})

//watch workspaceStore.defaultGraph
watch(() => workspaceStore.defaultGraph, (newVal, oldVal) => {
  if (Object.keys(newVal || {}).length !== 0) {
    editor.load(newVal)
    refreshNodeTitles()
  }
})

defineExpose({
  useMethod,
  downloadGraph,
  uploadGraph,
  computeGraph,
  resetToDefault,
  saveGraph,
})
</script>

<style lang="scss">
$primary-color: #007e4e;
:root {
    // Controls
    --baklava-control-color-primary: #007e4e;    
    --baklava-control-color-foreground: #f0f0f0;    
    --baklava-control-color-disabled-foreground: #aaaaaa;
    --baklava-editor-background-pattern-default: #fcfcfc;
    --baklava-editor-background-pattern-line: #e4e4e4;
    --baklava-editor-background-pattern-black: #dbdbdb;
    --baklava-toolbar-background: #007e4e;
    --baklava-toolbar-foreground: #f0f0f0;
    --baklava-node-title-color-background: #007e4e;
}
.baklava-node-interface[data-interface-type="modelInput"] .__port {
    background-color: rgb(255, 136, 0);
}

.baklava-node-interface[data-interface-type="modelOutput"] .__port {
    background-color: rgb(0, 15, 223);
}
.baklava-connection{
  stroke-width: 7px;
  stroke: #007e4e;
}
.baklava-node-interface .__port {    
    width: 16px;
    height: 16px;
    top: calc(50% - 8px);    
}
.model-designer {
  position: relative;
  height: 100%;

  &__tools {
    position: absolute;
    top: 16px;
    left: 0;
    z-index: 1;
  }
}
</style>
