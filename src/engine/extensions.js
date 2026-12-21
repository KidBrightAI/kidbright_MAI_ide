// What the IDE knows about each type of AI model (extensions/*/config.js)
// and about the boards that run them (boards/*/index.js). Code that depends
// on the type of a project or on the board asks here, so a new type or a
// new board is a matter of config files, not of ids compared in code.
//
// The fields of an extension's config.js that this file reads:
// - training: how its models are trained, in the order the Train page
//   offers them (TRAINING). A new project starts with the first one its
//   board runs. Without it: on Colab. A type that comes with its model
//   says pretrained, and is not trained.
// - pretrained: the name of the model a type comes with (readyModel below),
//   the name its blocks load it by on the board and in the simulator.
// - web: true when the simulator in the IDE runs its models.
// - landmark: what a model trained in the browser looks at, one of
//   LANDMARK_KINDS in src/engine/landmarks/detectors.js.
// - dataset: how its pictures or sounds go into a project file (DATASET);
//   none for a type that comes with its model.
// - blocks: which AI blocks of the board's toolbox its programs use (BLOCKS).
// - blockWords: what some of those blocks say for this type, in place of the
//   board's words: { [block]: { th, en } } (blockWords below).
// - order: its place in the list of model types (lowest first).
// And of a board's index.js:
// - aiModels: { [extension id]: [training methods] }, the types of model
//   the board runs by itself and, for each, the methods whose models it runs.
// - aiBlocks: the kinds of AI blocks its toolbox has (BLOCKS); a type whose
//   blocks it does not have is not offered on it, even in the simulator.
// - readyModels: { [pretrained name]: [files] }, the files of a model a type
//   comes with that the board does not have: the IDE fetches them from where
//   they are published and sends them with the program
//   (src/engine/protocols/base.js). A board without the entry has the model.

export const TRAINING = Object.freeze({
  BROWSER: 'browser', // features and a small classifier, trained in the IDE
  COLAB: 'colab', // a CNN trained on the Colab server
  PRETRAINED: 'pretrained', // nothing to train: the type comes with its model
})

export const DATASET = Object.freeze({
  IMAGES: 'images', // pictures with one label each
  OBJECTS: 'objects', // pictures with labelled boxes
  VOICE: 'voice', // recorded sounds with one label each
})

export const BLOCKS = Object.freeze({
  CLASSIFY: 'classify',
  DETECT: 'detect',
  EVERYDAY_OBJECTS: 'everydayObjects', // the detect blocks with the ready-made detector (80 COCO classes)
  EVERYDAY_OBJECTS_20: 'everydayObjects20', // the same with the V831's ready-made detector (20 VOC classes)
  VOICE: 'voice',
})

const registry = new Map()

// main.js hands over every extension it loaded
export function registerExtensions(list) {
  registry.clear()
  for (const extension of list || []) registry.set(extension.id, extension)
}

export function extensionById(id) {
  return registry.get(id) || null
}

function idOf(extension) {
  return typeof extension === 'string' ? extension : extension?.id
}

export function trainingMethods(extension) {
  const methods = extension?.training

  return Array.isArray(methods) && methods.length ? methods : [TRAINING.COLAB]
}

// the training methods whose models this board runs for this type
export function boardMethods(board, extension) {
  const listed = board?.aiModels?.[idOf(extension)]

  return Array.isArray(listed) ? listed : []
}

// whether the board runs models of this type (of this method, when given)
export function boardRuns(board, extension, method) {
  const methods = boardMethods(board, extension)

  return method ? methods.includes(method) : methods.length > 0
}

export function webRuns(extension) {
  return extension?.web === true
}

// where the models of this type can run for a project on this board
export function whereItRuns(extension, board) {
  return { board: boardRuns(board, extension), web: webRuns(extension) }
}

// whether the board's toolbox has the AI blocks of this type
export function boardHasBlocks(board, extension) {
  return !Array.isArray(board?.aiBlocks) || board.aiBlocks.includes(extension?.blocks)
}

// The types a project on this board can choose, in their order. A type
// whose models run neither on this board nor on the web is left out, and
// so is one whose blocks the board's toolbox does not have.
export function typesFor(board, extensions) {
  return (extensions || [])
    .filter(extension => {
      const where = whereItRuns(extension, board)

      return (where.board || where.web) && boardHasBlocks(board, extension)
    })
    .sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER))
}

// how a new project of this type on this board starts training
export function defaultMethod(extension, board) {
  const methods = trainingMethods(extension)

  return methods.find(method => boardRuns(board, extension, method)) || methods[0]
}

// The method of a model designer config, or null when the designer has not
// made one yet. Configs saved before the method had a name say
// pipeline "landmark" for the browser.
export function trainingMethodOf(trainConfig) {
  if (!trainConfig || !Object.keys(trainConfig).length) return null
  if (trainConfig.method) return trainConfig.method

  return trainConfig.pipeline === 'landmark' ? TRAINING.BROWSER : TRAINING.COLAB
}

// the method in use: the designer's, else where a new project starts
export function currentMethod(trainConfig, extension, board) {
  return trainingMethodOf(trainConfig) || defaultMethod(extension, board)
}

// what a model trained in the browser looks at; null for the other methods
export function landmarkFor(extension, method) {
  return method === TRAINING.BROWSER ? extension?.landmark || null : null
}

// What one of the AI blocks says for this type ({ th, en }), or null when
// the block keeps the board's words: a hand pose project loads the hand pose
// model, not the image classification one. Looked up by id, because a
// project keeps a copy of its type's config from the day it was made.
export function blockWords(extension, block) {
  return extensionById(idOf(extension))?.blockWords?.[block] || null
}

// The model a type comes with, as the project keeps it (workspace model),
// or null for a type that is trained. Nothing to save with the project:
// the board has it (MaixPy's own models) or the IDE sends it with the
// program (a board's readyModels), and the simulator has its own copy.
export const READY_MODEL = 'pretrained'

export function readyModel(extension) {
  const name = extension?.pretrained

  return name ? { name, type: READY_MODEL, hash: name } : null
}

export function isReadyModel(model) {
  return model?.type === READY_MODEL
}
