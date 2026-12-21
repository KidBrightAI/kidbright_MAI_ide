import { currentLocale, localized } from '@/plugins/i18n'
import Blockly from 'blockly'
import "blockly/blocks_compressed.js"
import python, { pythonGenerator } from 'blockly/python'
import "blockly/python_compressed.js"
import { useWorkspaceStore } from '@/store/workspace'
import { useBoardStore } from '@/store/board'
import { blockWords } from '@/engine/extensions'
import { READY_LABELS } from '@/engine/ready-models'

// What an AI block says for the type of model of the open project, in the
// IDE's language, or null for the board's words (blockWords in
// extensions/*/config.js). A block asks when it is made, so the words
// follow the project.
function modelWords(block) {
  const words = blockWords(useWorkspaceStore().projectType, block)

  return words ? localized(words) : null
}

export async function loadBoard(board) {
  // load scripts
  const workspaceStore = useWorkspaceStore()
  let scripts = [...board.blocks || []]
  for (const script of scripts) {
    let scriptUrl = `${board.path}/${script}`
    let scriptResponse = await fetch(scriptUrl)
    if (scriptResponse.ok) {
      let scriptData = await scriptResponse.text()
      try {
        execScript(scriptData, { python, pythonGenerator, Blockly, workspaceStore, modelWords, readyLabels: READY_LABELS })
      } catch (e) {
        console.error(`Error loading script ${scriptUrl}:`, e)
      }
    }
  }
}

export async function loadPlugin(plugins) {
  const boardStore = useBoardStore()
  for (let plugin of plugins) {
    if (!plugin.blockFiles) {
      continue
    }
    for (const blockFilePath of plugin.blockFiles) {
      let blockResponse = await fetch(blockFilePath)
      if (blockResponse.ok) {
        let blockData = await blockResponse.text()
        try {
          execScript(blockData, { python, pythonGenerator, Blockly }, boardStore)
        } catch (e) {
          console.error(`Error loading plugin script ${blockFilePath}:`, e)
        }
      }
    }
  }
}

function execScript(code, context) {
  const keys = Object.keys(context)
  const values = Object.values(context)
  // Create a function with keys as argument names and code as body
  const func = new Function(...keys, code)
  // Execute the function with values
  func(...values)
}

export async function parseExamples(examples) {
  let parsedExamples = []
  for (const example in examples) {
    // readme.<locale>.md wins when the example ships one next to the
    // Thai readme.md; the glob only lists readme.md, so the sibling is
    // fetched by name and a missing file falls back silently.
    let contentResponse = await fetch(example.replace(/readme\.md$/, `readme.${currentLocale()}.md`))
    if (!contentResponse.ok) contentResponse = await fetch(example)
    let contentData = await contentResponse.text()
    let parsedExample = {
      content: contentData,
      block: null,
      code: null,
      name: '',
    }

    // parse from path before readme.md
    let name = example.match(/\/examples\/(.*)\/readme.md/)
    if (name) {
      parsedExample.name = name[1]
    }
    let blockUrl = example.replace('readme.md', 'workspace.json')
    let blockResponse = await fetch(blockUrl)
    if (blockResponse.ok) {
      parsedExample.block = await blockResponse.text()
    }

    let codeUrl = example.replace('readme.md', 'main.py')
    let codeResponse = await fetch(codeUrl)
    if (codeResponse.ok) {
      parsedExample.code = await codeResponse.text()
    }
    parsedExamples.push(parsedExample)
  }

  return parsedExamples
}
