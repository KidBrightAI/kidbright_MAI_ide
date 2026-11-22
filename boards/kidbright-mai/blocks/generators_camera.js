python.pythonGenerator.forBlock['maix3_camera_width'] = function(block, generator) {
  generator.definitions_['from_maix_import_camera'] = 'from maix import camera'
  var code = 'camera.width()'
  
  return [code, python.Order.ATOMIC]
}

python.pythonGenerator.forBlock['maix3_camera_height'] = function(block, generator) {
  generator.definitions_['from_maix_import_camera'] = 'from maix import camera'
  var code = 'camera.height()'
  
  return [code, python.Order.ATOMIC]
}

python.pythonGenerator.forBlock['maix3_camera_resolution'] = function(block, generator) {
  generator.definitions_['from_maix_import_camera'] = 'from maix import camera'
  var value_width = generator.valueToCode(block, 'width', python.Order.ATOMIC) || '240'
  var value_height = generator.valueToCode(block, 'height', python.Order.ATOMIC) || '240'
  
  return `try:\n  import js\n  if hasattr(js, 'writePinToKMV'):\n    js.writePinToKMV('CAMERA_RESOLUTION', '1,%s,%s' % (str(int(${value_width})), str(int(${value_height}))))\nexcept Exception:\n  pass\ncamera.camera.config(size=(int(${value_width}), int(${value_height})))\n`
}

python.pythonGenerator.forBlock['maix3_camera_capture'] = function(block, generator) {
  generator.definitions_['from_maix_import_camera'] = 'from maix import camera'
  var code = 'camera.capture()'
  
  return [code, python.Order.NONE]
}

python.pythonGenerator.forBlock['maix3_camera_close'] = function(block, generator) {
  generator.definitions_['from_maix_import_camera'] = 'from maix import camera'
  
  return "try:\n  import js\n  if hasattr(js, 'writePinToKMV'):\n    js.writePinToKMV('CAMERA_CLOSE', '1')\n    js.writePinToKMV('DISPLAY_CAMERA', '0')\nexcept Exception:\n  pass\ncamera.close()\n"
}
