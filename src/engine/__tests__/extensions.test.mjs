/* eslint-disable import/extensions -- Node ESM needs the extension */
// The types of AI model and the boards are config files: these tests read
// the real ones, so a typo in a config fails here and not in front of a class.
// Run: npm run test:extensions
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  BLOCKS, DATASET, READY_MODEL, TRAINING,
  blockWords, boardHasBlocks, boardRuns, currentMethod, defaultMethod, extensionById, isReadyModel, landmarkFor,
  readyModel, registerExtensions, trainingMethodOf, trainingMethods, typesFor, whereItRuns,
} from '../extensions.js'
import { LANDMARK_KINDS } from '../landmarks/detectors.js'
import { hasPoints } from '../landmarks/skeleton.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

async function loadConfigs(dir, file) {
  const out = []
  for (const name of fs.readdirSync(path.join(ROOT, dir)).sort()) {
    const p = path.join(ROOT, dir, name, file)
    if (fs.existsSync(p)) out.push({ folder: name, config: (await import(pathToFileURL(p).href)).default })
  }

  return out
}

const extensions = await loadConfigs('extensions', 'config.js')
const boards = await loadConfigs('boards', 'index.js')
const byId = Object.fromEntries(extensions.map(e => [e.config.id, e.config]))
const board = id => boards.find(b => b.config.id === id).config
const V831 = board('kidbright-mai')
const PLUS = board('kidbright-mai-plus')

function localeHas(lang, key) {
  const [ns, ...rest] = key.split('.')
  const file = path.join(ROOT, 'src/locales', lang, `${ns}.json`)
  let node = JSON.parse(fs.readFileSync(file, 'utf8'))
  for (const part of rest) node = node?.[part]

  return node !== undefined
}

function checkNames(where, config) {
  for (const method of trainingMethods(config)) assert.ok(Object.values(TRAINING).includes(method), `${where}: training "${method}"`)

  // a type that comes with its model names it, and has nothing to train or collect
  const ready = trainingMethods(config).includes(TRAINING.PRETRAINED)
  assert.equal(Boolean(config.pretrained), ready, `${where}: pretrained goes with training ["pretrained"]`)
  if (ready) assert.deepEqual(trainingMethods(config), [TRAINING.PRETRAINED], `${where}: a ready model is not trained too`)
  else assert.ok(Object.values(DATASET).includes(config.dataset), `${where}: dataset "${config.dataset}"`)
  assert.ok(Object.values(BLOCKS).includes(config.blocks), `${where}: blocks "${config.blocks}"`)
  assert.equal(typeof config.web, 'boolean', `${where}: web`)
  assert.ok(Number.isFinite(config.order), `${where}: order`)
  if (trainingMethods(config).includes(TRAINING.BROWSER)) {
    assert.ok(LANDMARK_KINDS.includes(config.landmark), `${where}: landmark "${config.landmark}"`)
  }
}

function checkWords(where, config) {
  assert.ok(config.title?.th && config.title?.en, `${where}: title in both languages`)
  assert.ok(config.description?.th && config.description?.en, `${where}: description in both languages`)
  if (!config.instructionsKey) return
  for (const lang of ['th', 'en']) assert.ok(localeHas(lang, config.instructionsKey), `${where}: ${config.instructionsKey} in ${lang}`)
}

function checkFiles(where, config) {
  for (const [name, file] of Object.entries({ ...config.components, ...config.instructions })) {
    if (typeof file === 'string') assert.ok(fs.existsSync(path.join(ROOT, 'extensions', file)), `${where}: ${name} ${file}`)
  }
}

test('every extension config names things the IDE knows', () => {
  assert.ok(extensions.length >= 6)
  const ids = extensions.map(e => e.config.id)
  assert.equal(new Set(ids).size, ids.length, 'ids are unique')
  for (const { folder, config } of extensions) {
    const where = `extensions/${folder}/config.js`
    checkNames(where, config)
    checkWords(where, config)
    checkFiles(where, config)
  }
})

test('every board lists only types and methods that exist', () => {
  for (const { folder, config } of boards) {
    for (const [id, methods] of Object.entries(config.aiModels || {})) {
      assert.ok(byId[id], `boards/${folder}: unknown type ${id}`)
      for (const method of methods) {
        assert.ok(trainingMethods(byId[id]).includes(method), `boards/${folder}: ${id} is not trained "${method}"`)
      }
    }
  }
})

test('the model designer names the box for every kind a type looks at', () => {
  for (const { config } of extensions) {
    if (!config.landmark) continue
    for (const lang of ['th', 'en']) assert.ok(localeHas(lang, `designer.node.looksAt.${config.landmark}`), `${config.id} in ${lang}`)
  }
})

test('the new-model list follows the board', () => {
  const all = extensions.map(e => e.config)
  const plus = typesFor(PLUS, all).map(e => e.id)
  const v831 = typesFor(V831, all).map(e => e.id)

  // in the extensions' order: the ready-made detector after detection, then the pose types
  assert.deepEqual(plus, ['IMAGE_CLASSIFICATION', 'OBJECT_DETECTION', 'EVERYDAY_OBJECTS', 'HAND_POSE', 'BODY_POSE', 'FACE_MESH', 'VOICE_CLASSIFICATION'])

  // the V831 offers the pose types and the 80 kinds of everyday objects for
  // the simulator, and its board runs the 20 kinds; mAI Plus has no 20 kinds
  assert.deepEqual(v831, ['IMAGE_CLASSIFICATION', 'OBJECT_DETECTION', 'EVERYDAY_OBJECTS_20', 'EVERYDAY_OBJECTS', 'HAND_POSE', 'BODY_POSE', 'FACE_MESH', 'VOICE_CLASSIFICATION'])
  assert.deepEqual(whereItRuns(byId.EVERYDAY_OBJECTS, PLUS), { board: true, web: true })
  assert.deepEqual(whereItRuns(byId.EVERYDAY_OBJECTS, V831), { board: false, web: true })
  assert.deepEqual(whereItRuns(byId.EVERYDAY_OBJECTS_20, V831), { board: true, web: true })
  assert.equal(boardHasBlocks(PLUS, byId.EVERYDAY_OBJECTS_20), false)

  assert.deepEqual(whereItRuns(byId.HAND_POSE, PLUS), { board: true, web: true })
  assert.deepEqual(whereItRuns(byId.HAND_POSE, V831), { board: false, web: true })
  assert.deepEqual(whereItRuns(byId.VOICE_CLASSIFICATION, V831), { board: true, web: false })

  // a type that runs nowhere on a board is not offered
  const nowhere = { id: 'NOWHERE', order: 1, web: false }
  assert.deepEqual(typesFor(V831, [nowhere, byId.HAND_POSE]).map(e => e.id), ['HAND_POSE'])
})

test('a new project starts with a method its board runs', () => {
  assert.equal(defaultMethod(byId.IMAGE_CLASSIFICATION, PLUS), TRAINING.COLAB)
  assert.equal(defaultMethod(byId.IMAGE_CLASSIFICATION, V831), TRAINING.COLAB)
  assert.equal(defaultMethod(byId.HAND_POSE, PLUS), TRAINING.BROWSER)
  assert.equal(defaultMethod(byId.HAND_POSE, V831), TRAINING.BROWSER, 'the only method, for the simulator')
  const onlyColab = { aiModels: { X: ['colab'] } }
  assert.equal(defaultMethod({ id: 'X', training: ['browser', 'colab'] }, onlyColab), TRAINING.COLAB, 'the first one the board runs')
  assert.equal(defaultMethod({ id: 'X', training: ['browser', 'colab'] }, V831), TRAINING.BROWSER, 'none runs on the board: the first')
  assert.equal(defaultMethod({ id: 'X' }, V831), TRAINING.COLAB, 'no training field: Colab')

  assert.equal(boardRuns(V831, byId.IMAGE_CLASSIFICATION, TRAINING.BROWSER), false)
  assert.equal(boardRuns(PLUS, 'IMAGE_CLASSIFICATION', TRAINING.BROWSER), true)
  assert.equal(boardRuns(null, byId.HAND_POSE), false)
})

test('the method in use comes from the designer, else from where the project starts', () => {
  assert.equal(trainingMethodOf({}), null)
  assert.equal(trainingMethodOf(null), null)
  assert.equal(trainingMethodOf({ method: 'browser', landmark: 'hand' }), TRAINING.BROWSER)
  assert.equal(trainingMethodOf({ pipeline: 'landmark', landmark: 'face' }), TRAINING.BROWSER, 'saved before methods had names')
  assert.equal(trainingMethodOf({ modelType: 'resnet18' }), TRAINING.COLAB)

  assert.equal(currentMethod({}, byId.HAND_POSE, V831), TRAINING.BROWSER)
  assert.equal(currentMethod({ modelType: 'mobilenet-100' }, byId.IMAGE_CLASSIFICATION, PLUS), TRAINING.COLAB)

  assert.equal(landmarkFor(byId.HAND_POSE, TRAINING.BROWSER), 'hand')
  assert.equal(landmarkFor(byId.IMAGE_CLASSIFICATION, TRAINING.BROWSER), 'image')
  assert.equal(landmarkFor(byId.IMAGE_CLASSIFICATION, TRAINING.COLAB), null)
})

// The blocks of a board whose words a type of model may replace (words in
// boards/*/blocks/blocks_ai.js), each with the number of its inputs: the
// file run with just enough of Blockly to define them.
function wordedBlocks(folder) {
  const code = fs.readFileSync(path.join(ROOT, 'boards', folder, 'blocks', 'blocks_ai.js'), 'utf8')
  const made = []
  const Blockly = {
    Blocks: new Proxy({}, {
      set(_, type, definition) {
        made.push({ type, definition })

        return true
      },
    }),
    defineBlocksWithJsonArray() {},
  }
  let asked = null
  // eslint-disable-next-line no-new-func -- the IDE loads it the same way (src/engine/board.js)
  new Function('Blockly', 'modelWords', code)(Blockly, words => {
    asked = words

    return null
  })
  const out = {}
  for (const { definition } of made) {
    let json = null
    definition.init.call({ jsonInit: j => { json = j } })
    out[asked] = (json.args0 || []).length
  }

  return out
}

test('the words a type gives its blocks fit the blocks of every board', () => {
  const blocksOf = Object.fromEntries(boards.map(b => [b.folder, wordedBlocks(b.folder)]))
  for (const [folder, worded] of Object.entries(blocksOf)) {
    assert.deepEqual(worded, { load: 0, classify: 1, draw: 1 }, `boards/${folder}: the classify blocks take words`)
  }
  let typesWithWords = 0
  for (const { folder, config } of extensions) {
    if (!config.blockWords) continue
    typesWithWords++
    for (const [block, words] of Object.entries(config.blockWords)) {
      const where = `extensions/${folder}/config.js blockWords.${block}`
      for (const [board, worded] of Object.entries(blocksOf)) {
        assert.ok(block in worded, `${where}: no such block on ${board}`)
        for (const lang of ['th', 'en']) {
          assert.ok(words[lang]?.trim(), `${where}: ${lang}`)

          // each input of the block once, as %1, %2 ...
          const inputs = (words[lang].match(/%\d/g) || []).sort()
          assert.deepEqual(inputs, Array.from({ length: worded[block] }, (_, i) => `%${i + 1}`), `${where}.${lang} on ${board}`)
        }
      }
    }
  }
  assert.equal(typesWithWords, 3, 'hand pose, body pose and face mesh')
})

test('the types whose model finds points say what their draw block draws', () => {
  const withPoints = extensions.filter(({ config }) => hasPoints(config.landmark))
  assert.deepEqual(withPoints.map(e => e.config.id).sort(), ['BODY_POSE', 'FACE_MESH', 'HAND_POSE'])
  for (const { folder, config } of withPoints) assert.ok(config.blockWords?.draw, `extensions/${folder}/config.js: blockWords.draw`)
})

test('a block says what the type of the project has it say', () => {
  registerExtensions(extensions.map(e => e.config))
  assert.equal(blockWords('HAND_POSE', 'load'), byId.HAND_POSE.blockWords.load)

  // a project keeps a copy of its type's config from the day it was made
  assert.equal(blockWords({ id: 'BODY_POSE', blocks: 'classify' }, 'classify'), byId.BODY_POSE.blockWords.classify)
  assert.equal(blockWords('IMAGE_CLASSIFICATION', 'load'), null, "image classification keeps the board's words")
  assert.equal(blockWords('HAND_POSE', 'detect'), null)
  assert.equal(blockWords(null, 'load'), null)
  registerExtensions([])
})

test('every board lists the AI blocks its toolbox has', () => {
  for (const { folder, config } of boards) {
    const toolbox = fs.readFileSync(path.join(ROOT, 'boards', folder, 'toolbox.js'), 'utf8')
    const kinds = [...toolbox.matchAll(/\[BLOCKS\.([A-Z0-9_]+)\]:/g)].map(m => BLOCKS[m[1]])
    assert.deepEqual([...config.aiBlocks].sort(), kinds.sort(), `boards/${folder}: aiBlocks and AI_BLOCKS in toolbox.js`)
  }
})

test('a type that comes with its model gives it to the project, and there is nothing to send or save', () => {
  const everyday = byId.EVERYDAY_OBJECTS
  assert.deepEqual(readyModel(everyday), { name: 'coco80', type: READY_MODEL, hash: 'coco80' })
  assert.equal(isReadyModel(readyModel(everyday)), true)
  assert.equal(readyModel(byId.OBJECT_DETECTION), null, 'a trained type starts without a model')
  assert.equal(isReadyModel({ name: 'model', type: 'json', hash: 'abc' }), false)
  assert.equal(isReadyModel(null), false)

  // its name is the one its blocks load it by on the board and in the simulator
  const generators = fs.readFileSync(path.join(ROOT, 'boards/kidbright-mai-plus/blocks/generators_ai.js'), 'utf8')
  assert.ok(generators.includes(`Detector("${everyday.pretrained}", _yolo_labels)`))
  assert.ok(fs.readFileSync(path.join(ROOT, 'boards/kidbright-mai-plus/libs/detector_runtime.py'), 'utf8').includes(`"${everyday.pretrained}"`))
  assert.deepEqual(readyModel(byId.EVERYDAY_OBJECTS_20), { name: 'voc20', type: READY_MODEL, hash: 'voc20' })
  assert.ok(fs.readFileSync(path.join(ROOT, 'boards/kidbright-mai/libs/detector_runtime.py'), 'utf8').includes('"voc20"'))
})

test('a board sends the files of a ready-made model it does not have, named for its runtime', () => {
  // the V831 gets the 20 kinds from where they are published; MaixPy on mAI Plus has its model
  const files = V831.readyModels.voc20
  assert.deepEqual(files.map(f => f.name).sort(), ['voc20.bin', 'voc20.param'], 'detector_runtime.py opens /root/model/<name>.param and .bin')
  for (const f of files) {
    assert.match(f.url, /^https:\/\/raw\.githubusercontent\.com\/Abandon-ht\/MaixII-Dock_model\/[0-9a-f]{40}\//, `${f.name}: a fixed commit`)
    assert.ok(Number.isInteger(f.size) && f.size > 0, `${f.name}: size`)
    assert.match(f.sha256, /^[0-9a-f]{64}$/, `${f.name}: sha256`)
  }
  assert.equal(PLUS.readyModels, undefined)

  // every ready model a board runs is either on the board (no entry) or sent with the program
  for (const { folder, config } of boards) {
    for (const name of Object.keys(config.readyModels || {})) {
      const type = extensions.find(e => e.config.pretrained === name)?.config
      assert.ok(type && boardRuns(config, type, TRAINING.PRETRAINED), `boards/${folder}: readyModels.${name} is a model its board runs`)
    }
  }
})

test('code finds a type by its id', () => {
  registerExtensions(extensions.map(e => e.config))
  assert.equal(extensionById('FACE_MESH').landmark, 'face')
  assert.equal(extensionById('NOPE'), null)
  registerExtensions([])
  assert.equal(extensionById('FACE_MESH'), null)
})
