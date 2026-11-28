"""HAL ของซิม KMV ใน Pyodide

ติดตั้ง mock ของโมดูลบนบอร์ด (maix, v831adc, machine, msa311, servo, os.system, sysfs LED)
ให้โค้ดที่ generator สร้างรันในเบราว์เซอร์ได้ ทุก mock เรียก js.kmv.* ใน src/engine/kmv/hal.js
และอ่านค่าจากแคชทันที ไม่มีการรอ Unity

simulator.js เขียนไฟล์นี้ลง FS ของ Pyodide แล้ว import kmv_hal; kmv_hal.install() ครั้งเดียว
และเรียก kmv_hal.reset() ก่อนรันโปรแกรมทุกครั้ง
"""
import asyncio
import builtins
import json
import os
import re
import sys
from types import ModuleType

try:
    import js
except ImportError:  # รันทดสอบด้วย CPython
    js = None

G = 9.80665

_state = {'installed': False}


def _kmv():
    mod = sys.modules.get('js', js)
    return getattr(mod, 'kmv', None) if mod is not None else None


def _call(name, *args, default=None):
    k = _kmv()
    if k is None:
        return default
    try:
        return getattr(k, name)(*args)
    except Exception:
        return default


def _board():
    b = _call('board', default=1)
    try:
        return 2 if int(b) == 2 else 1
    except Exception:
        return 1


def _display_size():
    raw = _call('display_size', default=None)
    try:
        w, h = json.loads(raw)
        return int(w), int(h)
    except Exception:
        return 240, 240


def _num(v, default=0):
    try:
        return float(v)
    except Exception:
        return default


def _hex(color, default='#ffffff'):
    """สีจาก tuple (r, g, b), image.Color หรือ '#rrggbb' เป็น '#rrggbb'"""
    if color is None:
        return default
    if isinstance(color, str):
        s = color.strip().lower()
        if re.fullmatch(r'#[0-9a-f]{6}', s):
            return s
        return default
    rgb = getattr(color, 'rgb', None)
    if rgb is not None:
        color = rgb
    try:
        r, g, b = [max(0, min(255, int(round(float(c))))) for c in list(color)[:3]]
        return '#%02x%02x%02x' % (r, g, b)
    except Exception:
        return default


# ------------------------------------------------------------------ image

class _Color(tuple):
    """image.Color ของ MaixPy v4 ใช้เป็น tuple (r, g, b)"""

    @staticmethod
    def from_rgb(r, g, b):
        return _Color((int(r), int(g), int(b)))

    @staticmethod
    def from_bgr(b, g, r):
        return _Color((int(r), int(g), int(b)))

    @property
    def rgb(self):
        return tuple(self)


class _Format:
    FMT_RGB888 = 0
    FMT_BGR888 = 1
    FMT_RGBA8888 = 2
    FMT_GRAYSCALE = 3
    FMT_YVU420SP = 4


class _Image:
    """ภาพในซิม เก็บพื้นหลัง (กล้องหรือสี) กับรายการคำสั่งวาด ไม่มีพิกเซลจริง

    รับได้ทั้ง image.new(size=(w, h), color=(r, g, b)) ของ MaixPy3
    และ image.Image(w, h, fmt) ของ MaixPy v4
    """

    def __init__(self, *args, **kwargs):
        size = kwargs.get('size')
        if size is None and len(args) >= 2 and isinstance(args[0], (int, float)):
            size = (args[0], args[1])
        if size is None and len(args) == 1 and isinstance(args[0], (tuple, list)):
            size = args[0]
        if size is None:
            size = _display_size()
        self._w = int(size[0])
        self._h = int(size[1])
        self.bg = 'color'
        self.color = _hex(kwargs.get('color'), '#000000') if kwargs.get('color') is not None else '#000000'
        self.frame = 0
        self.ops = []

    # ขนาด
    def width(self):
        return self._w

    def height(self):
        return self._h

    @property
    def size(self):
        return (self._w, self._h)

    def _add(self, op, color, thickness, **fields):
        item = {'op': op, 'color': _hex(color), 'thickness': int(_num(thickness, 1))}
        for k, v in fields.items():
            item[k] = v if k == 'text' else _num(v)
        self.ops.append(item)
        return self

    # วาด: ชื่อพารามิเตอร์ตาม generators_image.js ของทั้งสองบอร์ด
    def draw_string(self, x, y, text, color=None, scale=1, thickness=None, **kw):
        return self._add('text', color, thickness if thickness is not None else 1, x=x, y=y, text=str(text), scale=scale)

    def draw_rectangle(self, x1, y1, x2, y2, color=None, thickness=1, **kw):
        """MaixPy3 ใช้มุมสองมุม แปลงเป็น x y w h"""
        x1, y1, x2, y2 = _num(x1), _num(y1), _num(x2), _num(y2)
        return self._add('rect', color, thickness, x=min(x1, x2), y=min(y1, y2), w=abs(x2 - x1), h=abs(y2 - y1))

    def draw_rect(self, x, y, w, h, color=None, thickness=1, **kw):
        return self._add('rect', color, thickness, x=x, y=y, w=w, h=h)

    def draw_line(self, x1, y1, x2, y2, color=None, thickness=1, **kw):
        return self._add('line', color, thickness, x=x1, y=y1, x2=x2, y2=y2)

    def draw_circle(self, x, y, radius, color=None, thickness=1, **kw):
        return self._add('circle', color, thickness, x=x, y=y, r=radius)

    def draw_ellipse(self, x, y, rx, ry, rotate=0, start_angle=0, end_angle=360, color=None, thickness=1, **kw):
        return self._add('ellipse', color, thickness, x=x, y=y, rx=rx, ry=ry, rotate=rotate, a0=start_angle, a1=end_angle)

    def draw_cross(self, x, y, color=None, size=5, thickness=1, **kw):
        return self._add('cross', color, thickness, x=x, y=y, size=size)

    def draw_arrow(self, x0, y0, x1, y1, color=None, thickness=1, **kw):
        return self._add('arrow', color, thickness, x=x0, y=y0, x2=x1, y2=y1)

    def draw_image(self, *args, **kwargs):
        # ยังไม่รองรับใน v1
        return self

    # แปลงภาพ: พื้นหลังกล้องคงเดิม (v1 ไม่ส่งภาพที่ผ่านการแปลง) แต่ขนาดและพิกัดของสิ่งที่วาดตามจริง
    def copy(self, *args, **kwargs):
        other = _Image(size=(self._w, self._h))
        other.bg, other.color, other.frame = self.bg, self.color, self.frame
        other.ops = [dict(op) for op in self.ops]
        return other

    def resize(self, w, h, *args, **kwargs):
        w, h = int(_num(w, self._w)), int(_num(h, self._h))
        other = self.copy()
        sx = w / self._w if self._w else 1
        sy = h / self._h if self._h else 1
        for op in other.ops:
            for k in ('x', 'x2', 'w', 'rx'):
                if k in op:
                    op[k] = op[k] * sx
            for k in ('y', 'y2', 'h', 'ry'):
                if k in op:
                    op[k] = op[k] * sy
            if 'r' in op:
                op['r'] = op['r'] * min(sx, sy)
        other._w, other._h = w, h
        return other

    def crop(self, x, y, w, h, *args, **kwargs):
        x, y, w, h = int(_num(x)), int(_num(y)), int(_num(w, self._w)), int(_num(h, self._h))
        other = self.copy()
        for op in other.ops:
            if 'x' in op:
                op['x'] -= x
            if 'x2' in op:
                op['x2'] -= x
            if 'y' in op:
                op['y'] -= y
            if 'y2' in op:
                op['y2'] -= y
        other._w, other._h = max(1, w), max(1, h)
        return other

    def rotate(self, *args, **kwargs):
        return self.copy()

    def flip(self, *args, **kwargs):
        return self.copy()

    def to_format(self, *args, **kwargs):
        return self

    def save(self, *args, **kwargs):
        return None

    def to_bytes(self, *args, **kwargs):
        return b''

    def _payload(self):
        return {'w': self._w, 'h': self._h, 'bg': self.bg, 'color': self.color, 'frame': self.frame, 'ops': self.ops}

    def __getattr__(self, name):
        # เมธอดอื่นของภาพที่ซิมยังไม่จำลอง ไม่ให้โปรแกรมล่ม
        if name.startswith('__'):
            raise AttributeError(name)
        return lambda *args, **kwargs: self


def _blank_image(*args, **kwargs):
    return _Image(*args, **kwargs)


def _camera_image(w, h):
    img = _Image(size=(w, h))
    img.bg = 'camera'
    img.frame = int(_call('camera_read', default=0) or 0)
    return img


def _show(img=None, *args, **kwargs):
    if isinstance(img, _Image):
        payload = img._payload()
    else:
        w, h = _display_size()
        payload = {'w': w, 'h': h, 'bg': 'color', 'color': '#000000', 'frame': 0, 'ops': []}
    _call('display_show', json.dumps(payload))


# ------------------------------------------------------------------ camera

class _Camera:
    """camera.Camera(w, h) ของ MaixPy v4 และโมดูล camera ของ MaixPy3 (capture, config, close)"""

    def __init__(self, *args, **kwargs):
        dw, dh = _display_size()
        w = args[0] if len(args) > 0 else kwargs.get('width', dw)
        h = args[1] if len(args) > 1 else kwargs.get('height', dh)
        self.w, self.h = int(_num(w, dw)), int(_num(h, dh))
        self._opened = False
        if args or 'width' in kwargs:
            self._open()

    def _open(self):
        self._opened = True
        _call('camera_open', self.w, self.h)

    def read(self, *args, **kwargs):
        if not self._opened:
            self._open()
        return _camera_image(self.w, self.h)

    def capture(self, *args, **kwargs):
        return self.read()

    def width(self, *args, **kwargs):
        return self.w

    def height(self, *args, **kwargs):
        return self.h

    def close(self, *args, **kwargs):
        self._opened = False
        _call('camera_close')

    def config(self, *args, **kwargs):
        size = kwargs.get('size', args[0] if args else None)
        if isinstance(size, (tuple, list)) and len(size) >= 2:
            self.w, self.h = int(_num(size[0], self.w)), int(_num(size[1], self.h))
            self._open()

    @property
    def camera(self):
        return self

    Camera = None  # ตั้งค่าหลังประกาศคลาส

    def __getattr__(self, name):
        if name.startswith('__'):
            raise AttributeError(name)
        return lambda *args, **kwargs: None


_Camera.Camera = _Camera


class _Display:
    """display.Display() ของ MaixPy v4 และโมดูล display ของ MaixPy3"""

    def __init__(self, *args, **kwargs):
        pass

    def show(self, img=None, *args, **kwargs):
        _show(img)

    def width(self, *args, **kwargs):
        return _display_size()[0]

    def height(self, *args, **kwargs):
        return _display_size()[1]

    def fill(self, color=None, *args, **kwargs):
        img = _Image(color=color)
        _show(img)

    def config(self, *args, **kwargs):
        return None

    def as_image(self, *args, **kwargs):
        return _Image()

    def __getattr__(self, name):
        if name.startswith('__'):
            raise AttributeError(name)
        return lambda *args, **kwargs: None


_Display.Display = _Display
_Display.display = _Display


# ------------------------------------------------------------------ gpio, adc, audio

class _GPIO:
    """gpio.gpio(14, "H", 1, line_mode=2) ของ V831 และ gpio.GPIO('A23', gpio.Mode.OUT) ของ MaixCAM"""

    OUT = 1
    IN = 0
    Mode = type('Mode', (), {'IN': 0, 'OUT': 1})
    Pull = type('Pull', (), {'PULL_NONE': 0, 'PULL_UP': 1, 'PULL_DOWN': 2})

    def __init__(self, *args, **kwargs):
        pin = args[0] if args else kwargs.get('pin', kwargs.get('line', 14))
        self.pin = str(pin)
        mode = 'out'
        if 'line_mode' in kwargs:
            mode = 'in' if int(_num(kwargs['line_mode'], 1)) == 2 else 'out'
        elif len(args) > 1 and not isinstance(args[1], str):
            mode = 'in' if int(_num(args[1], 1)) == 0 else 'out'
        elif 'mode' in kwargs:
            mode = 'in' if int(_num(kwargs['mode'], 1)) == 0 else 'out'
        self.mode = mode
        _call('pin_mode', self.pin, mode)

    def set_value(self, value):
        _call('write_pin', self.pin, 1 if _truthy(value) else 0)

    def get_value(self):
        return int(_call('read_pin', self.pin, default=0) or 0)

    def value(self, *args):
        if args:
            self.set_value(args[0])
            return None
        return self.get_value()

    def on(self):
        self.set_value(1)

    def off(self):
        self.set_value(0)

    def high(self):
        self.set_value(1)

    def low(self):
        self.set_value(0)

    def release(self, *args, **kwargs):
        return None


def _truthy(v):
    if isinstance(v, str):
        return v.strip().lower() in ('1', 'true', 'on', 'high')
    try:
        return bool(int(v))
    except Exception:
        return bool(v)


class _ADC:
    """adc.ADC(0, adc.RES_BIT_12) ของ MaixCAM สวิตช์ S1 S2 ต่อ ADC ช่อง 0"""

    RES_BIT_8 = 8
    RES_BIT_10 = 10
    RES_BIT_12 = 12
    ATTN_11DB = 3
    WIDTH_12BIT = 3

    def __init__(self, *args, **kwargs):
        self.channel = args[0] if args else 0

    def read(self, *args, **kwargs):
        return int(_call('read_buttons_adc', default=1500) or 1500)

    def value(self, *args, **kwargs):
        return self.read()

    def read_vol(self, *args, **kwargs):
        return self.read() * 1.8 / 4095

    def atten(self, *args, **kwargs):
        return None

    def width(self, *args, **kwargs):
        return None


_ADC.ADC = _ADC


class _V83xADC:
    """v831adc.v83x_ADC() ของ V831"""

    def __init__(self, *args, **kwargs):
        pass

    def value(self, *args, **kwargs):
        return int(_call('read_buttons_adc', default=1500) or 1500)


class _Player:
    """audio.Player("/root/beep_mid.wav") ของ MaixCAM ไฟล์ beep ยาวราว 0.3 วินาที (ยังไม่ได้วัดความถี่จริง)"""

    def __init__(self, *args, **kwargs):
        pass

    def play(self, *args, **kwargs):
        _call('buzzer', 1000, 300)

    def stop(self, *args, **kwargs):
        _call('buzzer', 0, 0)

    def __getattr__(self, name):
        if name.startswith('__'):
            raise AttributeError(name)
        return lambda *args, **kwargs: None


class _I2C:
    def __init__(self, *args, **kwargs):
        pass

    def __getattr__(self, name):
        if name.startswith('__'):
            raise AttributeError(name)
        return lambda *args, **kwargs: None


def _imu_raw():
    try:
        return json.loads(_call('read_imu', default='{}') or '{}')
    except Exception:
        return {}


class _IMU:
    """imu.IMU("qmi8658", ...) ของ MaixCAM

    read() คืน [ax, ay, az, gx, gy, gz, temp] เป็น g, องศาต่อวินาที, °C
    generator คูณความเร่งด้วย 10 และกลับเครื่องหมายแกน x y เอง (generators_gpio.js ของ kidbright-mai-plus)
    ค่าจาก Unity เป็นแกนของบอร์ด หน่วย m/s² จึงกลับเครื่องหมายไว้ล่วงหน้าให้ผลตรงกับแกนของบอร์ด
    """

    Mode = type('Mode', (), {'ACC_ONLY': 0, 'GYRO_ONLY': 1, 'DUAL': 2})
    AccScale = type('AccScale', (), {'ACC_SCALE_2G': 0, 'ACC_SCALE_4G': 1, 'ACC_SCALE_8G': 2, 'ACC_SCALE_16G': 3})
    AccOdr = type('AccOdr', (), {'ACC_ODR_8000': 0})
    GyroScale = type('GyroScale', (), {'GYRO_SCALE_16DPS': 0})
    GyroOdr = type('GyroOdr', (), {'GYRO_ODR_8000': 0})

    def __init__(self, *args, **kwargs):
        pass

    def read(self, *args, **kwargs):
        m = _imu_raw()
        ax, ay, az = _num(m.get('ax'), 0.0), _num(m.get('ay'), 0.0), _num(m.get('az'), G)
        gx, gy, gz = _num(m.get('gx'), 0.0), _num(m.get('gy'), 0.0), _num(m.get('gz'), 0.0)
        return [-ax / G, -ay / G, az / G, -gx, -gy, gz, _num(m.get('temp'), 25.0)]


class _MSA311:
    """msa311.MSA311(i2c) ของ V831 acceleration เป็น m/s² และ tapped อ่านแล้วล้าง"""

    def __init__(self, *args, **kwargs):
        pass

    @property
    def acceleration(self):
        m = _imu_raw()
        return (_num(m.get('ax'), 0.0), _num(m.get('ay'), 0.0), _num(m.get('az'), G))

    @property
    def tapped(self):
        return bool(_call('read_tap', default=False))

    def enable_tap_detection(self, *args, **kwargs):
        return None

    def __getattr__(self, name):
        if name.startswith('__'):
            raise AttributeError(name)
        return lambda *args, **kwargs: None


class _Servo:
    """V831Servo(6) และ C906Servo(2) ส่งค่าขาตามที่ generator ใส่ ให้ pins.js แปลงตามบอร์ด"""

    def __init__(self, pin, *args, **kwargs):
        self.pin = str(pin)
        _call('pin_mode', self.pin, 'servo')

    def set_angle(self, angle):
        _call('servo', self.pin, _num(angle))

    def __getattr__(self, name):
        if name.startswith('__'):
            raise AttributeError(name)
        return lambda *args, **kwargs: None


class _MachinePin:
    """machine.Pin สำหรับบล็อก pin_* (ยังไม่ได้โหลดใน toolbox)"""

    IN = 0
    OUT = 1
    PULL_UP = 1
    PULL_DOWN = 2

    def __init__(self, pin, mode=None, *args, **kwargs):
        self.pin = str(pin)
        if mode is not None:
            _call('pin_mode', self.pin, 'in' if mode == 0 else 'out')

    def value(self, *args):
        if args:
            _call('write_pin', self.pin, 1 if _truthy(args[0]) else 0)
            return None
        return int(_call('read_pin', self.pin, default=0) or 0)

    def on(self):
        self.value(1)

    def off(self):
        self.value(0)

    def high(self):
        self.value(1)

    def low(self):
        self.value(0)


class _MachinePWM:
    def __init__(self, pin, *args, **kwargs):
        self.pin = getattr(pin, 'pin', str(pin))

    def __getattr__(self, name):
        if name.startswith('__'):
            raise AttributeError(name)
        return lambda *args, **kwargs: None


# ------------------------------------------------------------------ os.system, sysfs LED, signal

_SPEAKER_FREQ = re.compile(r'-f\s+(\d+(?:\.\d+)?)')
_SPEAKER_SLEEP = re.compile(r'sleep\s+(\d+(?:\.\d+)?)')


def _system(cmd):
    """buzzer ของ V831: speaker-test -t sine -f 4000 -l 1 > /dev/null & sleep N && kill -9 $!"""
    s = str(cmd)
    if 'speaker-test' in s:
        f = _SPEAKER_FREQ.search(s)
        t = _SPEAKER_SLEEP.search(s)
        freq = float(f.group(1)) if f else 4000.0
        ms = float(t.group(1)) * 1000 if t else 0.0
        _call('buzzer', freq, ms)
    return 0


class _SysfsFile:
    def __init__(self, path, mode='r'):
        self.path = path

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def write(self, s):
        if self.path.endswith('/brightness'):
            try:
                level = int(float(str(s).strip() or '0'))
            except Exception:
                level = 0
            _call('led', level > 0)
        return len(str(s))

    def read(self, *args):
        return '0'

    def close(self):
        return None


class _Popen:
    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def __iter__(self):
        return iter([])

    def read(self, *args):
        return ''

    def close(self):
        return None


def _install_os():
    os.system = _system
    os.popen = lambda *args, **kwargs: _Popen()
    real_open = builtins.open

    def _open(path, mode='r', *args, **kwargs):
        if '/sys/class/leds' in str(path):
            return _SysfsFile(str(path), mode)
        return real_open(path, mode, *args, **kwargs)

    builtins.open = _open
    try:
        import signal
        signal.signal = lambda *args, **kwargs: None
        if not hasattr(signal, 'SIGINT'):
            signal.SIGINT = 2
        if not hasattr(signal, 'SIGTERM'):
            signal.SIGTERM = 15
    except Exception:
        pass


# ------------------------------------------------------------------ modules

def _module(name, **attrs):
    m = ModuleType(name)
    for k, v in attrs.items():
        setattr(m, k, v)
    return m


def _install_modules():
    camera = _Camera()          # MaixPy3: from maix import camera; camera.capture()
    display = _Display()        # MaixPy3: from maix import display; display.show(img)

    image = _module(
        'maix.image',
        Image=_Image,
        new=_blank_image,
        open=_blank_image,
        load=_blank_image,
        Color=_Color,
        Format=_Format,
        COLOR_WHITE=_Color((255, 255, 255)),
        COLOR_BLACK=_Color((0, 0, 0)),
        COLOR_RED=_Color((255, 0, 0)),
        COLOR_GREEN=_Color((0, 255, 0)),
        COLOR_BLUE=_Color((0, 0, 255)),
        COLOR_YELLOW=_Color((255, 255, 0)),
        COLOR_PURPLE=_Color((143, 0, 255)),
        COLOR_ORANGE=_Color((255, 127, 0)),
        COLOR_GRAY=_Color((127, 127, 127)),
    )
    gpio = _module('maix.gpio', gpio=_GPIO, GPIO=_GPIO, Mode=_GPIO.Mode, Pull=_GPIO.Pull, OUT=1, IN=0)
    adc = _module('maix.adc', ADC=_ADC, RES_BIT_8=8, RES_BIT_10=10, RES_BIT_12=12)
    audio = _module('maix.audio', Player=_Player)
    i2c = _module('maix.i2c', I2C=_I2C)
    imu = _module('maix.ext_dev.imu', IMU=_IMU, Mode=_IMU.Mode, AccScale=_IMU.AccScale, AccOdr=_IMU.AccOdr,
                  GyroScale=_IMU.GyroScale, GyroOdr=_IMU.GyroOdr)
    ext_dev = _module('maix.ext_dev', imu=imu)
    maix = _module('maix', camera=camera, Camera=_Camera, display=display, Display=_Display, image=image,
                   gpio=gpio, GPIO=_GPIO, adc=adc, ADC=_ADC, audio=audio, i2c=i2c, ext_dev=ext_dev)
    maix.__path__ = []

    machine = _module('machine', Pin=_MachinePin, PWM=_MachinePWM, ADC=_ADC, lightsleep=lambda *a, **k: None,
                      deepsleep=lambda *a, **k: None, reset_cause=lambda: 0, DEEPSLEEP_RESET=1)

    sys.modules.update({
        'maix': maix,
        'maix.camera': camera,
        'maix.display': display,
        'maix.image': image,
        'maix.gpio': gpio,
        'maix.adc': adc,
        'maix.audio': audio,
        'maix.i2c': i2c,
        'maix.ext_dev': ext_dev,
        'maix.ext_dev.imu': imu,
        'v831adc': _module('v831adc', v83x_ADC=_V83xADC),
        'machine': machine,
        'msa311': _module('msa311', MSA311=_MSA311),
        'servo': _module('servo', V831Servo=_Servo, C906Servo=_Servo),
    })


def install():
    """ติดตั้ง mock ครั้งเดียวต่อ Pyodide"""
    if _state['installed']:
        return
    _install_os()
    _install_modules()
    _state['installed'] = True


def reset():
    """เรียกก่อนรันโปรแกรมทุกครั้ง โมดูล camera ของ MaixPy3 เก็บขนาดกล้องข้ามรอบได้ จึงตั้งใหม่"""
    camera = sys.modules.get('maix.camera')
    if isinstance(camera, _Camera):
        camera.w, camera.h = _display_size()
        camera._opened = False


# ------------------------------------------------------------------ run control (CodeToSim เรียก)

def _running():
    mod = sys.modules.get('js', js)
    return bool(getattr(mod, '_kmv_sim_running', True)) if mod is not None else True


async def _kmv_sleep(secs):
    try:
        total = float(secs)
    except Exception:
        total = 0.0
    elapsed = 0.0
    step = 0.05
    while elapsed < total:
        if not _running():
            raise KeyboardInterrupt('SIM_STOPPED')
        chunk = min(step, total - elapsed)
        await asyncio.sleep(chunk)
        elapsed += chunk
    if not _running():
        raise KeyboardInterrupt('SIM_STOPPED')


def _kmv_step(block_id):
    if not _running():
        raise KeyboardInterrupt('SIM_STOPPED')
    mod = sys.modules.get('js', js)
    highlight = getattr(mod, 'highlightBlockInIDE', None) if mod is not None else None
    if highlight is not None:
        try:
            highlight(str(block_id))
        except Exception:
            pass
    if not _running():
        raise KeyboardInterrupt('SIM_STOPPED')


async def _kmv_tick():
    """ต้นรอบลูป: หยุดเมื่อผู้ใช้กดหยุด และคืนเวลาให้เบราว์เซอร์วาด Unity กับรับปุ่ม 5 ms ต่อรอบเท่าซิมเดิม"""
    if not _running():
        raise KeyboardInterrupt('SIM_STOPPED')
    await asyncio.sleep(0.005)


def _kmv_check():
    """ลูปในฟังก์ชันที่เป็น async ไม่ได้ (generator, callback) ตรวจปุ่มหยุดได้อย่างเดียว"""
    if not _running():
        raise KeyboardInterrupt('SIM_STOPPED')


def _kmv_sleep_sync(secs):
    """sleep ในฟังก์ชันที่เป็น async ไม่ได้ ซิมรอจริงไม่ได้เพราะหน้าเว็บจะค้าง จึงข้ามไปและเตือนครั้งเดียว"""
    if not _running():
        raise KeyboardInterrupt('SIM_STOPPED')
    if not _state.get('warned_sync_sleep'):
        _state['warned_sync_sleep'] = True
        print('[KMV] sleep() inside a callback, lambda or generator does not wait in the simulator')
