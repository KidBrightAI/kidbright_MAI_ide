/* eslint-disable import/extensions -- Node ESM needs the extension */
// The AI result blocks of both boards, run the way src/engine/board.js runs board scripts (new Function with the generator in scope).
// Run: node --test src/engine/kmv/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')

function loadGenerators(board) {
  const code = fs.readFileSync(path.join(ROOT, 'boards', board, 'blocks', 'generators_ai.js'), 'utf8')
  const python = { pythonGenerator: { forBlock: {} }, Order: { ATOMIC: 0, CONDITIONAL: 15 } }
  const workspaceStore = { labels: [{ label: 'dog' }, { label: 'cat' }], model: { hash: 'abc' } }
  // eslint-disable-next-line no-new-func
  new Function('python', 'pythonGenerator', 'Blockly', 'workspaceStore', code)(python, python.pythonGenerator, {}, workspaceStore)

  return python.pythonGenerator.forBlock
}

function valueOf(forBlock, type, data) {
  const block = { getFieldValue: () => data, setOutput() {} }

  return forBlock[type](block, { valueToCode: () => 'img' })[0]
}

test('"class id" (the value in blocks_ai.js) reads the class number on both boards', () => {
  const v831 = loadGenerators('kidbright-mai')
  assert.equal(valueOf(v831, 'maix3_nn_classify_get_result', 'class id'), '_result["class_id"] if _result else -1')
  assert.equal(valueOf(v831, 'maix3_nn_voice_get_result', 'class id'), '_result["index"]')
  assert.equal(valueOf(v831, 'maix3_nn_classify_get_result', 'label'), '_result["label"] if _result else "None"')

  const plus = loadGenerators('kidbright-mai-plus')
  assert.equal(valueOf(plus, 'maix3_nn_classify_get_result', 'class_id'), '_result["class_id"] if _result else -1')
  assert.equal(valueOf(plus, 'maix3_nn_voice_get_result', 'class id'), '_result["class_id"] if _result else -1')
  assert.equal(valueOf(plus, 'maix3_nn_voice_get_result', 'probability'), '_result["probability"] if _result else 0.0')
})
