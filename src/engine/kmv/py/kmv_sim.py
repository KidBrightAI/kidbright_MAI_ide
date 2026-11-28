"""เตรียมโค้ด Python ของผู้ใช้ให้รันในซิม KMV แล้วรัน

Pyodide รันบน main thread เดียวกับ Unity ถ้า sleep จริงหรือวนลูปไม่คืนเวลา หน้าเว็บจะค้างและกดหยุดไม่ได้
ตัวแปลงนี้แก้ AST ของโค้ดแทนการแทนข้อความแบบเดิม:

- sleep(), time.sleep(), time.sleep_ms() ในที่ที่ await ได้ กลายเป็น await _kmv_sleep(วินาที)
- ฟังก์ชันที่มี sleep หรือลูป และฟังก์ชันที่เรียกฟังก์ชันพวกนี้ กลายเป็น async def และทุกจุดที่เรียกได้ await
  ของเดิมใส่ await ใน def ธรรมดาจึงเป็น SyntaxError ทุกครั้งที่บล็อกฟังก์ชันมี sleep หรือลูป
- ต้นรอบลูป while และ for ได้ await _kmv_tick() ตรวจปุ่มหยุดและคืนเวลาให้เบราว์เซอร์
- ฟังก์ชันที่ async ไม่ได้ (ถูกใช้เป็นค่า เช่น callback, ถูกเรียกใน lambda หรือ comprehension, เป็น generator,
  มีชื่อซ้ำ, เป็นเมธอด) คงเป็นฟังก์ชันธรรมดา sleep ข้างในไม่รอ (_kmv_sleep_sync) และลูปตรวจปุ่มหยุดอย่างเดียว

เลขบรรทัดของโค้ดเดิมคงอยู่ ข้อผิดพลาดจึงชี้บรรทัดเดียวกับที่ผู้ใช้เห็นในโค้ดที่ Blockly สร้าง
"""
import ast
import inspect

# ตัวหารเป็นวินาที
SLEEP_SCALE = {'sleep': None, 'sleep_ms': 1000, 'sleep_us': 1000000}
TIME_MODULES = ('time', 'utime')


def _sleep_names(tree):
    """ชื่อโมดูลเวลา (รวม alias) และชื่อฟังก์ชัน sleep ที่ import มาตรง ๆ"""
    modules = set(TIME_MODULES)
    funcs = {}
    defined = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for a in node.names:
                if a.name in TIME_MODULES:
                    modules.add(a.asname or a.name)
        elif isinstance(node, ast.ImportFrom) and node.module in TIME_MODULES + ('maix',):
            for a in node.names:
                if a.name in SLEEP_SCALE:
                    funcs[a.asname or a.name] = a.name
                elif a.name == 'time':
                    modules.add(a.asname or 'time')
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            defined.add(node.name)
    # ซิมเดิมแปลง sleep( ทุกที่แม้ไม่ได้ import จึงยังถือว่า sleep คือ time.sleep ถ้าผู้ใช้ไม่ได้นิยามเอง
    if 'sleep' not in defined:
        funcs.setdefault('sleep', 'sleep')
    return modules, funcs


def _sleep_kind(call, modules, funcs):
    f = call.func
    if isinstance(f, ast.Attribute) and f.attr in SLEEP_SCALE and isinstance(f.value, ast.Name) and f.value.id in modules:
        return f.attr
    if isinstance(f, ast.Name) and f.id in funcs:
        return funcs[f.id]
    return None


class _Func:
    def __init__(self, node, in_class):
        self.node = node
        self.name = node.name
        self.native = isinstance(node, ast.AsyncFunctionDef)
        self.plain = not in_class and not node.decorator_list
        self.generator = False
        self.sleeps = False
        self.loops = False


class _Scan(ast.NodeVisitor):
    """เก็บฟังก์ชันทุกตัว จุดที่เรียกฟังก์ชันตามชื่อ และชื่อที่ถูกใช้เป็นค่า"""

    def __init__(self, modules, funcs):
        self.modules = modules
        self.funcs = funcs
        self.by_name = {}
        self.by_node = {}
        self.sites = {}
        self.values = set()
        # แต่ละชั้น: ฟังก์ชันที่ครอบอยู่ (None = ระดับบนสุด), await ได้ไหม, อยู่ในตัว class ไหม
        self.stack = [(None, True, False)]

    def _push(self, func, can_await, in_class=False):
        self.stack.append((func, can_await, in_class))

    def _pop(self):
        self.stack.pop()

    def visit_FunctionDef(self, node):
        outer, _, in_class = self.stack[-1]
        info = _Func(node, in_class)
        self.by_name.setdefault(node.name, []).append(info)
        self.by_node[node] = info
        # decorator และค่าเริ่มต้นของอาร์กิวเมนต์รันในขอบเขตที่ครอบ ไม่ await ตรงนั้น
        self._push(outer, False)
        for d in node.decorator_list:
            self.visit(d)
        self.visit(node.args)
        if node.returns is not None:
            self.visit(node.returns)
        self._pop()
        self._push(info, True)
        for stmt in node.body:
            self.visit(stmt)
        self._pop()

    visit_AsyncFunctionDef = visit_FunctionDef

    def _no_await(self, node):
        self._push(self.stack[-1][0], False)
        self.generic_visit(node)
        self._pop()

    visit_Lambda = _no_await
    visit_GeneratorExp = _no_await
    visit_ListComp = _no_await
    visit_SetComp = _no_await
    visit_DictComp = _no_await

    def visit_ClassDef(self, node):
        self._push(self.stack[-1][0], False, True)
        self.generic_visit(node)
        self._pop()

    def visit_Yield(self, node):
        func = self.stack[-1][0]
        if func is not None:
            func.generator = True
        self.generic_visit(node)

    visit_YieldFrom = visit_Yield

    def visit_While(self, node):
        func = self.stack[-1][0]
        if func is not None:
            func.loops = True
        self.generic_visit(node)

    visit_For = visit_While

    def visit_Call(self, node):
        func, can_await, _ = self.stack[-1]
        if _sleep_kind(node, self.modules, self.funcs):
            if func is not None:
                func.sleeps = True
        elif isinstance(node.func, ast.Name):
            self.sites.setdefault(node.func.id, []).append((func, can_await))
            for a in node.args:
                self.visit(a)
            for k in node.keywords:
                self.visit(k)
            return
        self.generic_visit(node)

    def visit_Name(self, node):
        if isinstance(node.ctx, ast.Load):
            self.values.add(node.id)


def _async_functions(scan):
    """ฟังก์ชันที่ต้องเป็น async: มี sleep หรือลูป หรือเรียกฟังก์ชันที่เป็น async
    ถ้ามีจุดเรียกที่ await ไม่ได้ ฟังก์ชันนั้นเป็น async ไม่ได้และคงเป็นฟังก์ชันธรรมดา"""
    bad = set()
    for name, infos in scan.by_name.items():
        for info in infos:
            if info.native:
                continue
            if len(infos) > 1 or not info.plain or info.generator or name in scan.values:
                bad.add(info)
    chosen = {
        info for infos in scan.by_name.values() for info in infos
        if not info.native and info not in bad and (info.sleeps or info.loops)
    }
    changed = True
    while changed:
        changed = False
        for info in list(chosen):
            for caller, can_await in scan.sites.get(info.name, []):
                if not can_await or caller in bad:
                    chosen.discard(info)
                    bad.add(info)
                    changed = True
                    break
                if caller is not None and not caller.native and caller not in chosen:
                    chosen.add(caller)
                    changed = True
    return chosen


def _helper_call(name, args, node, awaited):
    call = ast.copy_location(ast.Call(func=ast.Name(id=name, ctx=ast.Load()), args=args, keywords=[]), node)
    return ast.copy_location(ast.Await(value=call), node) if awaited else call


class _Rewrite(ast.NodeTransformer):
    def __init__(self, scan, chosen):
        self.scan = scan
        self.chosen = chosen
        self.async_names = {info.name for info in chosen}
        self.stack = [True]

    def _function(self, node, is_async):
        self.stack.append(False)
        node.decorator_list = [self.visit(d) for d in node.decorator_list]
        node.args = self.visit(node.args)
        if node.returns is not None:
            node.returns = self.visit(node.returns)
        self.stack[-1] = is_async
        node.body = self._statements(node.body)
        self.stack.pop()
        return node

    def visit_FunctionDef(self, node):
        info = self.scan.by_node.get(node)
        is_async = info in self.chosen
        node = self._function(node, is_async)
        if not is_async:
            return node
        fields = {f: getattr(node, f) for f in node._fields}
        return ast.copy_location(ast.AsyncFunctionDef(**fields), node)

    def visit_AsyncFunctionDef(self, node):
        return self._function(node, True)

    def _statements(self, body):
        out = []
        for stmt in body:
            r = self.visit(stmt)
            if isinstance(r, list):
                out.extend(r)
            elif r is not None:
                out.append(r)
        return out

    def _no_await(self, node):
        self.stack.append(False)
        node = self.generic_visit(node)
        self.stack.pop()
        return node

    visit_Lambda = _no_await
    visit_GeneratorExp = _no_await
    visit_ListComp = _no_await
    visit_SetComp = _no_await
    visit_DictComp = _no_await
    visit_ClassDef = _no_await

    def visit_While(self, node):
        node = self.generic_visit(node)
        can_await = self.stack[-1]
        tick = _helper_call('_kmv_tick' if can_await else '_kmv_check', [], node, can_await)
        node.body.insert(0, ast.copy_location(ast.Expr(value=tick), node))
        return node

    visit_For = visit_While

    def visit_Call(self, node):
        node = self.generic_visit(node)
        can_await = self.stack[-1]
        kind = _sleep_kind(node, self.scan.modules, self.scan.funcs)
        if kind:
            arg = node.args[0] if node.args else ast.copy_location(ast.Constant(value=0), node)
            scale = SLEEP_SCALE[kind]
            if scale:
                arg = ast.copy_location(ast.BinOp(left=arg, op=ast.Div(), right=ast.Constant(value=scale)), node)
            return _helper_call('_kmv_sleep' if can_await else '_kmv_sleep_sync', [arg], node, can_await)
        if can_await and isinstance(node.func, ast.Name) and node.func.id in self.async_names:
            return ast.copy_location(ast.Await(value=node), node)
        return node


def prepare(source, filename='<kmv>'):
    """แปลงโค้ดเป็น AST ที่พร้อมรันในซิม และคืนชื่อฟังก์ชันที่กลายเป็น async ไว้ตรวจ"""
    tree = ast.parse(source, filename=filename)
    modules, funcs = _sleep_names(tree)
    scan = _Scan(modules, funcs)
    scan.visit(tree)
    chosen = _async_functions(scan)
    tree = _Rewrite(scan, chosen).visit(tree)
    ast.fix_missing_locations(tree)
    return tree, sorted(info.name for info in chosen)


def compile_for_sim(source, filename='<kmv>'):
    tree, _ = prepare(source, filename)
    return compile(tree, filename, 'exec', flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT, dont_inherit=True)


def _helpers():
    import asyncio
    import sys
    import kmv_hal
    names = {
        'asyncio': asyncio,
        'sys': sys,
        '_kmv_sleep': kmv_hal._kmv_sleep,
        '_kmv_sleep_sync': kmv_hal._kmv_sleep_sync,
        '_kmv_tick': kmv_hal._kmv_tick,
        '_kmv_check': kmv_hal._kmv_check,
        '_kmv_step': kmv_hal._kmv_step,
    }
    try:
        from machine import Pin
        names['Pin'] = Pin
    except Exception:
        pass
    return names


async def run(source, g, filename='<kmv>', linger=0.5):
    """รันโค้ดผู้ใช้ใน namespace g จบเงียบ ๆ เมื่อผู้ใช้กดหยุด (KeyboardInterrupt)
    โปรแกรมที่จบเอง (ไม่มีลูป) จะค้างจอไว้ linger วินาทีก่อนซิมล้างจอ เหมือนซิมเดิม"""
    import kmv_hal
    code = compile_for_sim(source, filename)
    g.setdefault('__name__', '__main__')
    for name, value in _helpers().items():
        g.setdefault(name, value)
    try:
        if code.co_flags & inspect.CO_COROUTINE:
            await eval(code, g)
        else:
            exec(code, g)
        if linger:
            await kmv_hal._kmv_sleep(linger)
    except KeyboardInterrupt:
        pass
