"""kmv_sim under CPython: Blockly-shaped programs with sleep and loops inside functions must run, stop and keep line numbers.

Run: python3 src/engine/kmv/__tests__/test_kmv_sim.py
"""
import ast
import asyncio
import os
import sys
import traceback
import types
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'py'))

js = types.ModuleType('js')
js._kmv_sim_running = True
js.kmv = None
HIGHLIGHTS = []
js.highlightBlockInIDE = HIGHLIGHTS.append
sys.modules['js'] = js

import kmv_hal  # noqa: E402
import kmv_sim  # noqa: E402

kmv_hal.install()

SLEPT = []


async def fake_sleep(secs):
    SLEPT.append(round(float(secs), 3))
    if not kmv_hal._running():
        raise KeyboardInterrupt('SIM_STOPPED')


# kmv_sim reads kmv_hal._kmv_sleep when a run starts, so the tests never really wait
kmv_hal._kmv_sleep = fake_sleep


def stop_now():
    js._kmv_sim_running = False


def run(code, **extra):
    SLEPT.clear()
    HIGHLIGHTS.clear()
    js._kmv_sim_running = True
    g = dict(extra)
    try:
        asyncio.run(kmv_sim.run(code, g, linger=0))
    finally:
        js._kmv_sim_running = True
    return g


def async_names(code):
    return kmv_sim.prepare(code)[1]


def rewritten(code):
    return ast.unparse(kmv_sim.prepare(code)[0])


class FunctionsTest(unittest.TestCase):
    def test_function_with_sleep_becomes_async_and_every_call_waits(self):
        code = (
            'import time\n'
            'count = 0\n'
            'def blink():\n'
            '  global count\n'
            '  count = count + 1\n'
            '  time.sleep(1)\n'
            'blink()\n'
            'blink()\n'
        )
        self.assertEqual(async_names(code), ['blink'])
        g = run(code)
        self.assertEqual(g['count'], 2)
        self.assertEqual(SLEPT, [1.0, 1.0])

    def test_loop_with_sleep_inside_a_function_no_longer_raises_syntax_error(self):
        # the shape that failed before: CodeToSim put await inside a plain def
        code = (
            'from time import sleep\n'
            'n = 0\n'
            'def count_up():\n'
            '  global n\n'
            '  for i in range(3):\n'
            '    n = n + 1\n'
            '    sleep(0.1)\n'
            'count_up()\n'
        )
        g = run(code)
        self.assertEqual(g['n'], 3)
        self.assertEqual(SLEPT, [0.1, 0.1, 0.1])

    def test_callers_of_async_functions_become_async_and_keep_return_values(self):
        code = (
            'def wait_and_double(x):\n'
            '  sleep(0.2)\n'
            '  return x * 2\n'
            'def plus_one(x):\n'
            '  return wait_and_double(x) + 1\n'
            'def unrelated(x):\n'
            '  return x - 1\n'
            'result = plus_one(5) + unrelated(1)\n'
            'if plus_one(1) == 3:\n'
            '  ok = True\n'
        )
        self.assertEqual(async_names(code), ['plus_one', 'wait_and_double'])
        g = run(code)
        self.assertEqual(g['result'], 11)
        self.assertTrue(g['ok'])

    def test_recursion(self):
        code = (
            'def countdown(n):\n'
            '  if n == 0:\n'
            '    return 0\n'
            '  sleep(0.01)\n'
            '  return 1 + countdown(n - 1)\n'
            'steps = countdown(4)\n'
        )
        self.assertEqual(run(code)['steps'], 4)
        self.assertEqual(len(SLEPT), 4)

    def test_function_used_as_a_value_stays_plain_and_its_sleep_does_not_wait(self):
        code = (
            'import time\n'
            'hits = []\n'
            'def on_event(v):\n'
            '  hits.append(v)\n'
            '  time.sleep(1)\n'
            'handlers = [on_event]\n'
            'for h in handlers:\n'
            '  h(5)\n'
        )
        self.assertEqual(async_names(code), [])
        self.assertIn('_kmv_sleep_sync(1)', rewritten(code))
        g = run(code)
        self.assertEqual(g['hits'], [5])
        self.assertEqual(SLEPT, [])

    def test_calls_inside_lambda_or_comprehension_keep_the_function_plain(self):
        code = (
            'def slow(v):\n'
            '  for _ in range(2):\n'
            '    pass\n'
            '  return -v\n'
            'a = sorted([3, 1, 2], key=lambda v: slow(v))\n'
            'b = [slow(i) for i in range(3)]\n'
        )
        self.assertEqual(async_names(code), [])
        g = run(code)
        self.assertEqual(g['a'], [3, 2, 1])
        self.assertEqual(g['b'], [0, -1, -2])

    def test_generator_helper_from_blockly_stays_a_generator(self):
        # controls_for with a variable step generates this helper
        code = (
            'def upRange(start, stop, step):\n'
            '  while start <= stop:\n'
            '    yield start\n'
            '    start += abs(step)\n'
            'total = 0\n'
            'for i in upRange(1, 5, 2):\n'
            '  total = total + i\n'
        )
        self.assertEqual(async_names(code), [])
        self.assertIn('_kmv_check()', rewritten(code))
        self.assertEqual(run(code)['total'], 9)

    def test_user_written_async_def_is_left_alone(self):
        code = (
            'import asyncio\n'
            'async def seven():\n'
            '  await asyncio.sleep(0)\n'
            '  return 7\n'
            'v = await seven()\n'
        )
        self.assertEqual(async_names(code), [])
        self.assertEqual(run(code)['v'], 7)

    def test_duplicate_names_and_methods_stay_plain(self):
        code = (
            'def f():\n'
            '  return 1\n'
            'def f():\n'
            '  sleep(1)\n'
            '  return 2\n'
            'class Blinker:\n'
            '  def go(self):\n'
            '    sleep(1)\n'
            '    return 3\n'
            'r = f() + Blinker().go()\n'
        )
        self.assertEqual(async_names(code), [])
        self.assertEqual(run(code)['r'], 5)


class LoopsAndStopTest(unittest.TestCase):
    def test_stop_ends_the_program_at_the_next_loop_round(self):
        code = (
            'n = 0\n'
            'while True:\n'
            '  n = n + 1\n'
            '  if n == 3:\n'
            '    stop_now()\n'
            'after = True\n'
        )
        g = run(code, stop_now=stop_now)
        self.assertEqual(g['n'], 3)
        self.assertNotIn('after', g, 'nothing after the loop runs once the user pressed stop')

    def test_stop_inside_a_sleeping_function(self):
        code = (
            'def wait():\n'
            '  sleep(1)\n'
            'wait()\n'
            'stop_now()\n'
            'wait()\n'
            'after = True\n'
        )
        g = run(code, stop_now=stop_now)
        self.assertEqual(SLEPT, [1.0, 1.0])
        self.assertNotIn('after', g)

    def test_sleep_ms_and_aliases_are_converted_to_seconds(self):
        code = (
            'import utime as ut\n'
            'from time import sleep_ms as wait_ms\n'
            'ut.sleep_ms(250)\n'
            'wait_ms(500)\n'
            'ut.sleep_us(10)\n'
        )
        out = rewritten(code)
        self.assertIn('await _kmv_sleep(250 / 1000)', out)
        self.assertIn('await _kmv_sleep(500 / 1000)', out)
        self.assertIn('await _kmv_sleep(10 / 1000000)', out)

    def test_every_loop_round_yields_and_else_blocks_are_kept(self):
        code = (
            'for i in range(2):\n'
            '  x = i\n'
            'else:\n'
            '  done = True\n'
            'k = 0\n'
            'while k < 2:\n'
            '  k = k + 1\n'
        )
        out = rewritten(code)
        self.assertEqual(out.count('await _kmv_tick()'), 2)
        g = run(code)
        self.assertTrue(g['done'])
        self.assertEqual(g['k'], 2)

    def test_a_user_function_named_sleep_is_not_replaced(self):
        code = (
            'slept = []\n'
            'def sleep(s):\n'
            '  slept.append(s)\n'
            'sleep(3)\n'
        )
        self.assertEqual(run(code)['slept'], [3])
        self.assertEqual(SLEPT, [])


class ProgramTest(unittest.TestCase):
    def test_blockly_shaped_program_with_statement_prefix(self):
        code = (
            'import time\n'
            'from maix import gpio\n'
            'led = 0\n'
            '\n'
            'def toggle():\n'
            '  global led\n'
            "  _kmv_step('b2')\n"
            '  led = 1 - led\n'
            "  _kmv_step('b3')\n"
            '  time.sleep(0.5)\n'
            '\n'
            "_kmv_step('b1')\n"
            'for count in range(2):\n'
            "  _kmv_step('b4')\n"
            '  toggle()\n'
        )
        g = run(code)
        self.assertEqual(g['led'], 0)
        self.assertEqual(SLEPT, [0.5, 0.5])
        self.assertEqual(HIGHLIGHTS, ['b1', 'b4', 'b2', 'b3', 'b4', 'b2', 'b3'])

    def test_errors_point_at_the_line_the_user_wrote(self):
        code = (
            'def boom():\n'
            '  sleep(0.1)\n'
            '  x = 1\n'
            '  return x / 0\n'
            'boom()\n'
        )
        # assertRaises drops the traceback, so catch it here
        try:
            run(code)
        except ZeroDivisionError as e:
            frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == '<kmv>']
        else:
            self.fail('ZeroDivisionError expected')
        self.assertEqual([(f.name, f.lineno) for f in frames], [('<module>', 5), ('boom', 4)])

    def test_program_without_await_runs_and_helpers_are_there(self):
        g = run('x = 1 + 1\npin_class = Pin\n')
        self.assertEqual(g['x'], 2)
        self.assertIs(g['pin_class'], sys.modules['machine'].Pin)

    def test_syntax_errors_in_user_code_are_reported(self):
        with self.assertRaises(SyntaxError):
            run('def broken(:\n  pass\n')


if __name__ == '__main__':
    unittest.main(verbosity=2)
