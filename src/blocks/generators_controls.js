// Python for the shared control blocks. main.js runs this file with python
// (blockly/python) and pythonGenerator; Blockly 10 finds a block's code in
// pythonGenerator.forBlock, so the old Blockly.Python[...] form left these
// blocks without code ("does not know how to generate code"), among them
// while_loop, which the boards' examples use.
// (the loader also passes a parameter named Order, which is not python.Order)
const forBlock = python.pythonGenerator.forBlock
const order = python.Order

forBlock['controls_wait'] = function (block, generator) {
  generator.definitions_['from_time_import_sleep'] = 'from time import sleep'

  var value_time = generator.valueToCode(block, 'time', order.ATOMIC)

  return `sleep(${value_time})\n`
}

forBlock['controls_forever'] = function (block, generator) {
  var statements_block = generator.statementToCode(block, 'block')

  return `while True:\n${statements_block || "  pass"}`
}

forBlock['controls_on_start'] = function (block, generator) {
  var statements_block = generator.statementToCode(block, 'block')
  const line = statements_block.split(/\r\n|\r|\n/)

  return line.map(a => a.substring(2)).join("\n") + "\n"
}

forBlock['controls_forever_no_connect'] = function (block, generator) {
  var statements_block = generator.statementToCode(block, 'block')

  return `while True:\n${statements_block || "  pass"}\n`
}

forBlock['while_loop'] = function (block, generator) {
  var value_condition = generator.valueToCode(block, 'condition', order.ATOMIC) || 'True'
  var statements_DO = generator.statementToCode(block, 'DO')

  return `while ${value_condition}:\n${statements_DO || '  pass\n'}`
}
