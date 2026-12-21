/* eslint-disable import/extensions -- Node ESM needs the extension */
// The AI result blocks of both boards, run the way src/engine/board.js runs board scripts (new Function with the generator in scope).
// Run: node --test src/engine/kmv/__tests__/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { READY_LABELS } from '../../ready-models.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')

function loadGenerators(board, labels = ['dog', 'cat']) {
  const code = fs.readFileSync(path.join(ROOT, 'boards', board, 'blocks', 'generators_ai.js'), 'utf8')
  const python = { pythonGenerator: { forBlock: {} }, Order: { ATOMIC: 0, CONDITIONAL: 15 } }
  const workspaceStore = { labels: labels.map(label => ({ label })), model: { hash: 'abc' } }
  // eslint-disable-next-line no-new-func
  new Function('python', 'pythonGenerator', 'Blockly', 'workspaceStore', 'readyLabels', code)(python, python.pythonGenerator, {}, workspaceStore, READY_LABELS)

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

test('the draw block draws on the picture with the loaded model on both boards', () => {
  for (const board of ['kidbright-mai', 'kidbright-mai-plus']) {
    const forBlock = loadGenerators(board)
    assert.equal(forBlock.maix3_nn_classify_draw({}, { valueToCode: () => 'img' }), '_model.draw(img)\n', board)
    assert.equal(forBlock.maix3_nn_classify_draw({}, { valueToCode: () => '' }), '_model.draw(None)\n', `${board}: an empty input draws nothing`)
  }
})

test('labels are in the server class order (Python sort of the bare names) and safely quoted', () => {
  for (const board of ['kidbright-mai', 'kidbright-mai-plus']) {
    const forBlock = loadGenerators(board, ['cat 2', 'Dog', 'cat', 'say "hi"'])
    const gen = { definitions_: {}, valueToCode: () => '' }
    forBlock.maix3_nn_classify_load({ getFieldValue: () => '' }, gen)
    const code = gen.definitions_.classifier_init
    // Python: sorted(['cat 2', 'Dog', 'cat', 'say "hi"']) == ['Dog', 'cat', 'cat 2', 'say "hi"']
    assert.ok(code.includes('_labels = ["Dog", "cat", "cat 2", "say \\"hi\\""]'), `${board}: ${code}`)
  }
})

test('the everyday-object detector names the 80 COCO classes in model order and needs no project model', () => {
  const forBlock = loadGenerators('kidbright-mai-plus', [])
  const gen = { definitions_: {}, valueToCode: () => '' }
  forBlock.maix3_nn_yolo_load_coco({ getFieldValue: () => '' }, gen)
  const code = gen.definitions_.detector_init
  assert.ok(code.includes('_yolo = Detector("coco80", _yolo_labels)'), code)
  const labels = JSON.parse(code.match(/_yolo_labels = (\[.*\])/)[1])
  assert.equal(labels.length, 80)
  assert.deepEqual([labels[0], labels[15], labels[16], labels[79]], ['person', 'cat', 'dog', 'toothbrush'])

  // the project's detector and this one share _yolo and _boxes, so the detect and result blocks work with either
  assert.equal(gen.definitions_.detector_import, 'from detector_runtime import Detector')
})

test('the V831 loads its 20 kinds of everyday objects by name, and the 80 kinds for the simulator', () => {
  const forBlock = loadGenerators('kidbright-mai', [])
  for (const [type, name, count] of [['maix3_nn_yolo_load_voc', 'voc20', 20], ['maix3_nn_yolo_load_coco', 'coco80', 80]]) {
    const gen = { definitions_: {}, valueToCode: () => '' }
    forBlock[type]({ getFieldValue: () => '' }, gen)
    const code = gen.definitions_.detector_init
    assert.ok(code.includes(`_yolo = Detector("${name}", _yolo_labels)`), code)
    const labels = JSON.parse(code.match(/_yolo_labels = (\[.*\])/)[1])
    assert.equal(labels.length, count, type)
    assert.deepEqual(labels, [...READY_LABELS[name]], `${type}: model order`)
    assert.equal(gen.definitions_.detector_import, 'from detector_runtime import Detector')
  }
})

