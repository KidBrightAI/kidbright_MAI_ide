"""Run the Pyodide mocks under CPython with a fake js.kmv and code shaped like the board generators.

Run: python3 src/engine/kmv/__tests__/test_kmv_hal.py
"""
import asyncio
import json
import os
import sys
import types
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'py'))


class FakeKmv:
    """Records every call; answers like src/engine/kmv/hal.js would."""

    def __init__(self):
        self.calls = []
        self.board_no = 1
        self.pins = {}
        self.adc = 1500
        self.imu = {'ax': 0, 'ay': 0, 'az': 9.8, 'gx': 0, 'gy': 0, 'gz': 0, 'temp': 25}
        self.tap = False
        self.frame = 0

    def _rec(self, name, *args):
        self.calls.append((name,) + args)

    def board(self):
        return self.board_no

    def display_size(self):
        return json.dumps([240, 240])

    def pin_mode(self, pin, mode):
        self._rec('pin_mode', pin, mode)

    def write_pin(self, pin, value):
        self._rec('write_pin', pin, value)
        self.pins[pin] = value

    def read_pin(self, pin):
        self._rec('read_pin', pin)
        return self.pins.get(pin, 1 if self.board_no == 1 else 0)

    def servo(self, pin, angle):
        self._rec('servo', pin, angle)

    def led(self, on):
        self._rec('led', on)

    def buzzer(self, freq, ms):
        self._rec('buzzer', freq, ms)

    def read_buttons_adc(self):
        return self.adc

    def read_imu(self):
        return json.dumps(self.imu)

    def read_tap(self):
        t, self.tap = self.tap, False
        return t

    def camera_open(self, w, h):
        self._rec('camera_open', w, h)

    def camera_read(self):
        self.frame += 1
        return self.frame

    def camera_close(self):
        self._rec('camera_close')

    def display_show(self, payload):
        self.calls.append(('display_show', json.loads(payload)))


fake = FakeKmv()
js = types.ModuleType('js')
js.kmv = fake
js._kmv_sim_running = True
sys.modules['js'] = js

import kmv_hal  # noqa: E402
import kmv_ai  # noqa: E402

kmv_hal.install()
kmv_ai.install()


def run(code, board=1):
    fake.calls.clear()
    fake.board_no = board
    kmv_hal.reset()
    scope = {}
    exec(code, scope)
    return scope


def shown():
    return [c[1] for c in fake.calls if c[0] == 'display_show']


class GpioTest(unittest.TestCase):
    def test_v831_write_and_read_keep_the_active_low_inversion(self):
        fake.pins.clear()
        scope = run(
            'from maix import gpio\n'
            '_gpio_14 = gpio.gpio(14, "H", 1)\n'
            '_gpio_14.set_value(1)\n'
            '_gpio_13 = gpio.gpio(13, "H", 1, line_mode = 2)\n'
            'idle = (1 - (_gpio_13.get_value()))\n'
        )
        self.assertIn(('pin_mode', '14', 'out'), fake.calls)
        self.assertIn(('write_pin', '14', 1), fake.calls)
        self.assertIn(('pin_mode', '13', 'in'), fake.calls)
        self.assertEqual(scope['idle'], 0, 'an unconnected V831 input reads 1, the block shows 0')
        fake.pins['13'] = 0
        self.assertEqual(eval('(1 - (_gpio_13.get_value()))', scope), 1)

    def test_maixcam_gpio_uses_chip_names(self):
        fake.pins.clear()
        scope = run(
            'from maix import gpio\n'
            "_gpio_A23 = gpio.GPIO('A23',gpio.Mode.OUT)\n"
            '_gpio_A23.value(1)\n'
            "_gpio_A27 = gpio.GPIO('A27',gpio.Mode.IN)\n"
            'v = _gpio_A27.value()\n',
            board=2,
        )
        self.assertIn(('pin_mode', 'A23', 'out'), fake.calls)
        self.assertIn(('write_pin', 'A23', 1), fake.calls)
        self.assertIn(('pin_mode', 'A27', 'in'), fake.calls)
        self.assertEqual(scope['v'], 0)

    def test_rgb_led_on_three_pins(self):
        run(
            'from maix import gpio\n'
            "_gpio_A23 = gpio.GPIO('A23',gpio.Mode.OUT)\n"
            "_gpio_A27 = gpio.GPIO('A27',gpio.Mode.OUT)\n"
            "_gpio_A25 = gpio.GPIO('A25',gpio.Mode.OUT)\n"
            '_gpio_A23.value(1 if int(200) >= 128 else 0)\n'
            '_gpio_A27.value(1 if int(10) >= 128 else 0)\n'
            '_gpio_A25.value(1)\n',
            board=2,
        )
        writes = [c for c in fake.calls if c[0] == 'write_pin']
        self.assertEqual(writes, [('write_pin', 'A23', 1), ('write_pin', 'A27', 0), ('write_pin', 'A25', 1)])


SWITCH_V831 = (
    'from v831adc import v83x_ADC\n'
    '__adc_key = v83x_ADC()\n'
    'def _keyADC_isKeyPressed(key):\n'
    '  adc_val = __adc_key.value()\n'
    '  if adc_val < 300 and key == "S1":\n'
    '    return True\n'
    '  if adc_val > 300 and adc_val < 1000 and key == "S2":\n'
    '    return True\n'
    '  return False\n'
    's1 = _keyADC_isKeyPressed("S1")\n'
    's2 = _keyADC_isKeyPressed("S2")\n'
)


class SwitchTest(unittest.TestCase):
    def test_adc_values_follow_the_generator_thresholds(self):
        for adc, expect in ((100, (True, False)), (500, (False, True)), (1500, (False, False))):
            fake.adc = adc
            scope = run(SWITCH_V831)
            self.assertEqual((scope['s1'], scope['s2']), expect)
            scope = run(SWITCH_V831.replace('from v831adc import v83x_ADC\n__adc_key = v83x_ADC()',
                                            'from maix import adc\n__adc_key = adc.ADC(0, adc.RES_BIT_12)')
                        .replace('__adc_key.value()', '__adc_key.read()'), board=2)
            self.assertEqual((scope['s1'], scope['s2']), expect)
        fake.adc = 1500


class DevicesTest(unittest.TestCase):
    def test_v831_buzzer_reads_frequency_and_duration(self):
        run("import os\nos.system('speaker-test -t sine -f 4000 -l 1 > /dev/null & sleep 0.5 && kill -9 $!')\n")
        self.assertEqual(fake.calls, [('buzzer', 4000.0, 500.0)])

    def test_maixcam_buzzer_plays_the_beep_file(self):
        run('from maix import audio\nplayer = audio.Player("/root/beep_mid.wav")\nplayer.play()\n', board=2)
        self.assertEqual(fake.calls, [('buzzer', 1000, 300)])

    def test_maixcam_board_led_via_sysfs(self):
        run(
            'open("/sys/class/leds/led-user/trigger", "w").write("none")\n'
            'def _board_led_set(v):\n'
            '  v = int(v)\n'
            '  v = 0 if v < 0 else (255 if v > 255 else v)\n'
            '  with open("/sys/class/leds/led-user/brightness", "w") as f:\n'
            '    f.write(str(v))\n'
            '_board_led_set(255)\n'
            '_board_led_set(0)\n',
            board=2,
        )
        self.assertEqual(fake.calls, [('led', True), ('led', False)])

    def test_servo_passes_the_generator_value_through(self):
        run('from servo import V831Servo\n_servo_6 = V831Servo(6)\n_servo_6.set_angle(90)\n')
        self.assertEqual(fake.calls, [('pin_mode', '6', 'servo'), ('servo', '6', 90.0)])
        run('from servo import C906Servo\n_servo_2 = C906Servo(2)\n_servo_2.set_angle(45)\n', board=2)
        self.assertEqual(fake.calls[-1], ('servo', '2', 45.0))

    def test_maixcam_imu_in_g_with_xy_flipped_back_by_the_generator(self):
        fake.imu = {'ax': 2.0, 'ay': -1.0, 'az': 9.80665, 'gx': 10.0, 'gy': -5.0, 'gz': 3.0, 'temp': 30.0}
        scope = run(
            'from maix.ext_dev import imu\n'
            '_imu = imu.IMU("qmi8658", mode=imu.Mode.DUAL,\n'
            'acc_scale=imu.AccScale.ACC_SCALE_2G,\n'
            'acc_odr=imu.AccOdr.ACC_ODR_8000,\n'
            'gyro_scale=imu.GyroScale.GYRO_SCALE_16DPS,\n'
            'gyro_odr=imu.GyroOdr.GYRO_ODR_8000)\n'
            'ax = round(((_imu.read()[0]*10) * -1),3)\n'
            'az = round(((_imu.read()[2]*10)),3)\n'
            'gx = round(((_imu.read()[3]) * -1),3)\n'
            'gz = round((_imu.read()[5]),3)\n'
            't = _imu.read()[6]\n',
            board=2,
        )
        self.assertAlmostEqual(scope['ax'], 2.039, places=3)
        self.assertEqual(scope['az'], 10.0, 'the old mock returned 98 here')
        self.assertEqual((scope['gx'], scope['gz'], scope['t']), (10.0, 3.0, 30.0))
        fake.imu = {'ax': 0, 'ay': 0, 'az': 9.8, 'gx': 0, 'gy': 0, 'gz': 0, 'temp': 25}

    def test_v831_msa311_acceleration_and_tap(self):
        fake.imu = {'ax': 1.5, 'ay': 0, 'az': 9.8, 'gx': 0, 'gy': 0, 'gz': 0, 'temp': 25}
        fake.tap = True
        scope = run(
            'import msa311\nfrom maix import i2c\n'
            '_i2c_msa311 = i2c.I2C("/dev/i2c-1", 0x62)\n'
            '_msa311 = msa311.MSA311(_i2c_msa311)\n'
            '_msa311.enable_tap_detection()\n'
            'x = _msa311.acceleration[0]\nz = _msa311.acceleration[2]\n'
            'tap1 = _msa311.tapped\ntap2 = _msa311.tapped\n'
        )
        self.assertEqual((scope['x'], scope['z'], scope['tap1'], scope['tap2']), (1.5, 9.8, True, False))
        fake.imu = dict(fake.imu, ax=0)


class DisplayTest(unittest.TestCase):
    def test_v831_display_camera_block(self):
        run('from maix import camera\nfrom maix import display\ndisplay.show(camera.capture())\n')
        self.assertEqual(fake.calls[0], ('camera_open', 240, 240))
        frame = shown()[0]
        self.assertEqual((frame['bg'], frame['w'], frame['h'], frame['ops']), ('camera', 240, 240, []))
        self.assertGreater(frame['frame'], 0)

    def test_v831_fill_colour_and_text_blocks(self):
        run('from maix import display, image\n'
            'display.show(image.new(size = (240, 240),color = (255, 0, 0), mode = "RGB"))\n'
            '_display_text_image = image.new(size = (240, 240), color = (0, 0, 0), mode = "RGB")\n'
            '_display_text_image.draw_string(10, 20, str("hi"), scale=2, color=(255, 255, 255))\n'
            'display.show(_display_text_image)\n')
        fill, text = shown()
        self.assertEqual((fill['bg'], fill['color'], fill['ops']), ('color', '#ff0000', []))
        self.assertEqual(text['color'], '#000000')
        self.assertEqual(text['ops'], [{'op': 'text', 'color': '#ffffff', 'thickness': 1, 'x': 10.0, 'y': 20.0, 'text': 'hi', 'scale': 2.0}])

    def test_maixcam_camera_with_boxes_and_label(self):
        run('from maix import camera, display, image\n'
            'disp = display.Display()\n'
            'cam = camera.Camera(640, 480)\n'
            'img = cam.read()\n'
            'img.draw_rect(10, 20, 30, 40, color=image.Color.from_rgb(0, 255, 0), thickness=2)\n'
            'img.draw_string(5, 5, str("cat"), scale=1, thickness=1, color=image.Color.from_rgb(255, 255, 0))\n'
            'img.draw_cross(50, 60, color=image.Color.from_rgb(255, 0, 0), size=8, thickness=1)\n'
            'img.draw_arrow(1, 2, 3, 4, color=image.Color.from_rgb(0, 0, 255), thickness=3)\n'
            'img.draw_ellipse(100, 100, 30, 20, 0, 0, 360, color=image.Color.from_rgb(9, 9, 9), thickness=-1)\n'
            'disp.show(img)\n', board=2)
        self.assertEqual(fake.calls[0], ('camera_open', 640, 480))
        frame = shown()[0]
        self.assertEqual((frame['bg'], frame['w'], frame['h']), ('camera', 640, 480))
        self.assertEqual([op['op'] for op in frame['ops']], ['rect', 'text', 'cross', 'arrow', 'ellipse'])
        self.assertEqual(frame['ops'][0], {'op': 'rect', 'color': '#00ff00', 'thickness': 2, 'x': 10.0, 'y': 20.0, 'w': 30.0, 'h': 40.0})
        self.assertEqual(frame['ops'][2]['size'], 8.0)
        self.assertEqual(frame['ops'][3], {'op': 'arrow', 'color': '#0000ff', 'thickness': 3, 'x': 1.0, 'y': 2.0, 'x2': 3.0, 'y2': 4.0})

    def test_maixcam_fill_block_sends_a_full_filled_rect(self):
        run('from maix import display, image\n'
            'disp = display.Display()\n'
            '_tmp_img = image.Image(disp.width(), disp.height())\n'
            '_tmp_img.draw_rect(0, 0, disp.width(), disp.height(), color=image.Color.from_rgb(0, 0, 255), thickness=-1)\n'
            'disp.show(_tmp_img)\n', board=2)
        op = shown()[0]['ops'][0]
        self.assertEqual((op['op'], op['w'], op['h'], op['thickness'], op['color']), ('rect', 240.0, 240.0, -1, '#0000ff'))

    def test_v831_rectangle_uses_two_corners(self):
        run('from maix import image\nimg = image.new(size=(240, 240), color=(0, 0, 0), mode="RGB")\n'
            'img.draw_rectangle(50, 80, 10, 20, color=(255, 0, 0), thickness=1)\n'
            'from maix import display\ndisplay.show(img)\n')
        op = shown()[0]['ops'][0]
        self.assertEqual((op['x'], op['y'], op['w'], op['h']), (10.0, 20.0, 40.0, 60.0))

    def test_copy_and_resize_keep_the_drawing(self):
        run('from maix import image, display\n'
            'a = image.new(size=(240, 240), color=(1, 2, 3))\n'
            'a.draw_rect(20, 40, 60, 80, color=(255, 255, 255))\n'
            'b = a.copy()\n'
            'b.draw_line(0, 0, 10, 10, color=(0, 0, 0))\n'
            'c = a.resize(120, 120)\n'
            'display.show(a)\ndisplay.show(c)\n')
        a, c = shown()
        self.assertEqual(len(a['ops']), 1, 'copy() must not share the op list')
        self.assertEqual((c['w'], c['ops'][0]['x'], c['ops'][0]['w']), (120, 10.0, 30.0))

    def test_camera_close_and_display_size(self):
        scope = run('from maix import camera, display\n'
                    'disp = display.Display()\n'
                    'cam = camera.Camera(disp.width(), disp.height())\n'
                    'w = cam.width()\n'
                    'cam.close()\n', board=2)
        self.assertEqual(scope['w'], 240)
        self.assertEqual(fake.calls, [('camera_open', 240, 240), ('camera_close',)])

    def test_v831_camera_resolution_block(self):
        run('from maix import camera\ncamera.camera.config(size=(int(320), int(240)))\nimg = camera.capture()\n')
        self.assertEqual(fake.calls[0], ('camera_open', 320, 240))


class AiTest(unittest.TestCase):
    def test_classifier_detector_and_voice_keys_for_both_boards(self):
        scope = run(
            'from classifier_runtime import Classifier\n'
            '_labels = ["cat", "dog"]\n_model = Classifier("hash", _labels)\n'
            '_result = _model.classify(None)\n'
            'label = _result["label"] if _result else "None"\n'
            'from detector_runtime import Detector\n'
            '_yolo = Detector("hash", ["bird"])\n_boxes = _yolo.detect(None, conf=0.5, iou=0.45)\n'
            'b = _boxes[0]\nbox = (b.x, b.y, b.w, b.h, b.class_id, b.score, b.label)\n'
            'import voice_cpu_infer\n_v = voice_cpu_infer.Model("/root/model/x.npz")\n_r = _v.classify(duration=1)\n'
            'v831 = (_r["label"], _r["index"], _r["prob"])\n'
            'import voice_runtime\n_v2 = voice_runtime.Model("/root/model/x.mud")\n_r2 = _v2.classify(duration=1)\n'
            'plus = (_r2["label"], _r2["class_id"], _r2["probability"], _v2.get_rms())\n'
        )
        self.assertEqual(scope['label'], 'cat')
        self.assertEqual(scope['box'], (20, 20, 60, 60, 0, 0.95, 'bird'))
        self.assertEqual(scope['v831'], ('Sound_1', 0, 0.96))
        self.assertEqual(scope['plus'], ('Sound_1', 0, 0.96, 512))


class LiveModelTest(unittest.TestCase):
    """With a model.onnx in the project, results come from js.kmv.ai_* in the shape of each board's runtime."""

    def setUp(self):
        self.answers = {'status': 'ready', 'classify': '', 'detect': '[]'}
        self.asked = []
        fake.ai_status = lambda: self.answers['status']
        fake.ai_load = lambda labels: self.asked.append(('load', json.loads(labels))) or self.answers['status']
        fake.ai_classify = lambda: self.answers['classify']
        fake.ai_detect = lambda conf, iou, w, h: self.asked.append(('detect', conf, iou, w, h)) or self.answers['detect']

    def tearDown(self):
        for name in ('ai_status', 'ai_load', 'ai_classify', 'ai_detect'):
            delattr(fake, name)

    def test_classify_result_and_the_empty_answer_of_each_board(self):
        code = (
            'from classifier_runtime import Classifier\n'
            '_model = Classifier("hash", ["cat", "dog"])\n'
            '_result = _model.classify(None)\n'
        )
        self.assertIsNone(run(code, board=1)['_result'], 'V831 before the first result')
        self.assertEqual(run(code, board=2)['_result'], {'label': 'None', 'class_id': -1, 'probability': 0.0})
        self.assertIn(('load', ['cat', 'dog']), self.asked)
        self.answers['classify'] = json.dumps({'label': 'dog', 'class_id': 1, 'probability': 0.87})
        self.assertEqual(run(code, board=2)['_result'], {'label': 'dog', 'class_id': 1, 'probability': 0.87})

    def test_detect_passes_thresholds_and_image_size(self):
        self.answers['detect'] = json.dumps([{'x': 10, 'y': 20, 'w': 30, 'h': 40, 'class_id': 0, 'score': 0.9, 'label': 'bird'}])
        scope = run(
            'from maix import camera\nfrom detector_runtime import Detector\n'
            'img = camera.capture()\n'
            '_yolo = Detector("hash", ["bird"])\n'
            '_boxes = _yolo.detect(img, conf=0.4, iou=0.3)\n'
            'b = _boxes[0]\nbox = (b.x, b.y, b.w, b.h, b.class_id, b.score, b.label)\n',
            board=1,
        )
        self.assertEqual(scope['box'], (10.0, 20.0, 30.0, 40.0, 0, 0.9, 'bird'))
        self.assertEqual([a for a in self.asked if a[0] == 'detect'], [('detect', 0.4, 0.3, 240, 240)])

    def test_loading_gives_no_boxes_and_missing_model_falls_back(self):
        code = 'from detector_runtime import Detector\n_boxes = Detector("h", ["bird"]).detect(None)\nn = len(_boxes)\n'
        self.answers['status'] = 'loading'
        self.assertEqual(run(code)['n'], 0)
        self.answers['status'] = 'missing'
        self.assertEqual(run(code)['n'], 1, 'no model.onnx: the fixed box of the old simulator')


class RunControlTest(unittest.TestCase):
    def test_sleep_stops_when_the_simulator_stops(self):
        js._kmv_sim_running = True
        asyncio.run(kmv_hal._kmv_sleep(0.01))
        js._kmv_sim_running = False
        with self.assertRaises(KeyboardInterrupt):
            asyncio.run(kmv_hal._kmv_sleep(1))
        with self.assertRaises(KeyboardInterrupt):
            kmv_hal._kmv_step('block-id')
        js._kmv_sim_running = True


if __name__ == '__main__':
    unittest.main(verbosity=2)
