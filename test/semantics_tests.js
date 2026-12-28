// Behaviour tests: transpile a snippet, run it on known bars, and compare every
// plotted series with hand-computed values.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { transpile } from '../src/transpiler.js';
import { reviewGeneratedCode } from '../src/reviewer.js';

const DAY = 86400000;
const START = Date.UTC(2023, 10, 14); // a Tuesday
const bars = {
  close: [10, 11, 12, 11, 13, 15],
  open: [9, 10, 11, 12, 11, 13],
  high: [11, 12, 13, 13, 14, 16],
  low: [8, 9, 10, 10, 10, 12],
  volume: [1, 2, 3, 4, 5, 6],
  time: [0, 1, 2, 3, 4, 5].map((i) => START + i * DAY),
};
const six = (v) => Array(6).fill(v);

let passed = 0;
let failed = 0;

async function load(body, header = 'indicator("t")') {
  const result = transpile(`//@version=6\n${header}\n${body}\n`);
  assert.ok(result.success, `transpile failed: ${result.error}`);
  const module = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(result.code)}`);
  return { module, result };
}

function check(actual, expected, label) {
  const clean = actual.map((v) => (v === null || Number.isNaN(v) ? null : Number(v)));
  const close = clean.length === expected.length &&
    expected.every((v, i) => (v === null ? clean[i] === null : clean[i] !== null && Math.abs(clean[i] - v) < 1e-9));
  assert.ok(close, `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(clean)}`);
}

async function test(name, fn) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (error) {
    console.log(`FAIL: ${name}\n  ${error.message}`);
    failed++;
  }
}

// name, script, expected plots in order[, declaration]
const series = async (name, body, expected, header) =>
  test(name, async () => {
    const { module } = await load(body, header);
    const plots = Object.values(module.run(bars).plots);
    assert.equal(plots.length, expected.length, 'plot count');
    expected.forEach((values, i) => check(plots[i].data, values, `plot ${i}`));
  });

// --- Variables and history ---------------------------------------------------
await series('var history', 'var int n = 0\nn += 1\nplot(n[1])', [[null, 1, 2, 3, 4, 5]]);
await series('recursive self-reference', 'var float e = na\ne := na(e[1]) ? close : (close + e[1]) / 2\nplot(e)', [[10, 10.5, 11.25, 11.125, 12.0625, 13.53125]]);
await series('non-var recursion', 's = 0.0\ns := nz(s[1]) + 1\nplot(s)', [[1, 2, 3, 4, 5, 6]]);
await series('history of expressions and indicators', 'plot((close - open)[1])\nplot(ta.sma(close, 2)[1])', [[null, 1, 1, 1, -1, 2], [null, null, 10.5, 11.5, 11.5, 12]]);
await series('na arithmetic', 'x = close[1] + 1\nplot(x)\nplot(na(x) ? -1 : x)\nplot(nz(close[1]))', [[null, 11, 12, 13, 12, 14], [-1, 11, 12, 13, 12, 14], [0, 10, 11, 12, 11, 13]]);
await series('not-equal with na is false', 'plot(close[1] != 0 ? 1 : 0)', [[0, 1, 1, 1, 1, 1]]);
await series('boolean operators', 'x = close > open and not (close > 12) or close == 15\nplot(x ? 1 : 0)', [[1, 1, 1, 0, 0, 1]]);

// --- Functions ---------------------------------------------------------------
await series('history is per call site', 'f(src) => src[1]\nplot(f(close))\nplot(f(open))', [[null, 10, 11, 12, 11, 13], [null, 9, 10, 11, 12, 11]]);
await series('var is per call site', 'f(x) =>\n    var s = 0.0\n    s += x\n    s\nplot(f(1))\nplot(f(10))', [[1, 2, 3, 4, 5, 6], [10, 20, 30, 40, 50, 60]]);
await series('indicator state is per call site', 'f(src) => ta.sma(src, 2)\nplot(f(close))\nplot(f(volume))', [[null, 10.5, 11.5, 11.5, 12, 14], [null, 1.5, 2.5, 3.5, 4.5, 5.5]]);
await series('local history in a function', 'f() =>\n    s = 0.0\n    s := nz(s[1]) + close\n    s\nplot(f())', [[10, 21, 33, 44, 57, 72]]);
await series('if and for as return values', 'f(x) =>\n    if x > 11\n        1\n    else\n        0\ng(x) =>\n    for i = 1 to 2\n        x * i\nplot(f(close))\nplot(g(3))', [[0, 0, 1, 0, 1, 1], six(6)]);
await series('tuples', 'f() => [close, open]\n[a, b] = f()\nplot(a - b)', [[1, 1, 1, -1, 2, 2]]);
await series('default and named arguments', 'f(a, b = 2, c = 3) => a * 100 + b * 10 + c\nplot(f(1))\nplot(f(1, c = 9))', [six(123), six(129)]);

// --- Control flow ------------------------------------------------------------
await series('if expression', 'v = if close > 11\n    1\nelse if close > 10\n    2\nelse\n    3\nplot(v)', [[3, 2, 1, 2, 1, 1]]);
await series('switch with and without subject', 'f(x) =>\n    switch x\n        "a" => 1\n        => 2\nv = switch\n    close > 11 =>\n        a = 1\n        a + 1\n    => 0\nplot(f("a"))\nplot(f("b"))\nplot(v)', [six(1), six(2), [0, 0, 2, 0, 2, 2]]);
await series('for: expression, step, downward', 's = for i = 1 to 3\n    i * 2\nt = 0\nfor i = 0 to 10 by 5\n    t += i\nu = 0\nfor i = 3 to 1\n    u := u * 10 + i\nplot(s)\nplot(t)\nplot(u)', [six(6), six(15), six(321)]);
await series('for ... in', 'a = array.from(1, 2, 3)\ns = 0\nfor v in a\n    s += v\nfor [i, v] in a\n    s += i\nplot(s)', [six(9)]);
await series('while with break and continue', 'i = 0\nwhile true\n    i += 1\n    if i < 3\n        continue\n    break\nplot(i)', [six(3)]);
await series('line continuation', 'v = close +\n     open +\n     1\nw = close > open\n     ? 1\n     : 0\nplot(v)\nplot(w)', [[20, 22, 24, 24, 25, 29], [1, 1, 1, 0, 1, 1]]);

// --- Types and collections ---------------------------------------------------
await series('user types', 'type P\n    float x = 0\n    int n = 5\nvar p = P.new()\np.x := p.x + close\nplot(p.x)\nplot(p.n)', [[10, 21, 33, 44, 57, 72], six(5)]);
await series('methods', 'type P\n    float x\nmethod add(P this, float v) =>\n    this.x := this.x + v\n    this.x\nvar p = P.new(0.0)\nplot(p.add(1))', [[1, 2, 3, 4, 5, 6]]);
await series('arrays of objects', 'type P\n    float x\nvar a = array.new<P>()\na.push(P.new(close))\nplot(a.get(a.size() - 1).x)\nplot(array.size(a))', [bars.close, [1, 2, 3, 4, 5, 6]]);
await series('rolling var array', 'var a = array.new_float()\narray.push(a, close)\nif array.size(a) > 3\n    array.shift(a)\nplot(array.avg(a))', [[10, 10.5, 11, 34 / 3, 12, 13]]);
await series('maps', 'var m = map.new<string, float>()\nm.put("a", close)\nmap.put(m, "b", 2)\nplot(m.get("a"))\nplot(m.size())', [bars.close, six(2)]);
await series('matrices', 'm = matrix.new<float>(2, 2, 1)\nmatrix.set(m, 0, 0, close)\nplot(m.get(0, 0) + m.rows())\nx = matrix.new<float>(2, 2, 0)\nx.set(0, 0, 4), x.set(1, 1, 2)\nplot(x.det())\nplot(x.inv().get(0, 0))', [[12, 13, 14, 13, 15, 17], six(8), six(0.25)]);
await series('enums', 'enum E\n    a = "A"\n    b\nx = E.b\nplot(x == E.b and x != E.a ? 1 : 0)', [six(1)]);

// --- Built-ins ---------------------------------------------------------------
await series('moving averages and extremes', 'plot(ta.sma(close, 3))\nplot(ta.wma(close, 2))\nplot(ta.highest(3))\nplot(ta.lowest(low, 2))', [[null, null, 11, 34 / 3, 12, 13], [null, 32 / 3, 35 / 3, 34 / 3, 37 / 3, 43 / 3], [null, null, 13, 13, 14, 16], [null, 8, 9, 10, 10, 10]]);
await series('rsi', 'plot(ta.rsi(close, 2))', [[null, null, 100, 50, 100 - 100 / (1 + 1.25 / 0.25), 100 - 100 / (1 + 1.625 / 0.125)]]);
await series('math', 'plot(math.max(1, 2, 3))\nplot(math.avg(close, open))\nplot(math.round(2.345, 2))\nplot(math.sum(close, 2))\nplot(5 / 2)\nplot(int(5 / 2))', [six(3), [9.5, 10.5, 11.5, 11.5, 12, 14], six(2.35), [null, 21, 23, 23, 24, 28], six(2.5), six(2)]);
await series('strings', 's = str.format("{0}-{1,number,#.##}", "a", 1.256) + str.tostring(2.5, "#.00")\nplot(s == "a-1.262.50" ? 1 : 0)\nplot(str.length(str.upper(s)))', [six(1), six(10)]);
await series('colors', 'c = color.new(#ff0000, 50)\nplot(color.r(c))\nplot(color.t(c))', [six(255), six(50)]);
await series('calendar', 'plot(dayofweek)\nplot(dayofmonth(time))\nplot(year)', [[3, 4, 5, 6, 7, 1], [14, 15, 16, 17, 18, 19], six(2023)]);
await series('barstate', 'plot(barstate.islast ? 1 : 0)\nplot(last_bar_index)', [[0, 0, 0, 0, 0, 1], six(5)]);
await series('Pine v4 names', 'plot(sma(close, 2))\nplot(nz(change(close)))', [[null, 10.5, 11.5, 11.5, 12, 14], [0, 1, 1, -1, 2, 2]]);

// --- Higher timeframes --------------------------------------------------------
await series('request.security same timeframe', 'plot(request.security(syminfo.tickerid, "D", close))', [bars.close]);
await test('request.security higher timeframe appears when the bar completes', async () => {
  const { module } = await load('[h, c] = request.security(syminfo.tickerid, "2D", [high, ta.sma(close, 2)])\nplot(h)\nplot(c)\nplot(request.security(syminfo.tickerid, "2D", close, lookahead = barmerge.lookahead_on))');
  // Two-day buckets counted from the epoch; START is day 19675, an odd day.
  const plots = Object.values(module.run(bars).plots);
  check(plots[0].data, [11, 11, 13, 13, 14, 14], 'high');
  check(plots[1].data, [null, null, 11, 11, 12.5, 12.5], 'sma of 2D closes');
  check(plots[2].data, [10, 12, 12, 13, 13, 15], 'lookahead');
});
await test('request.security recalculates script variables on the higher timeframe', async () => {
  const { module, result } = await load([
    'change = close - open',
    'var int count = 0',
    'count += 1',
    'f(x) => x + change',
    '[a, b] = request.security(syminfo.tickerid, "2D", [change, count])',
    'plot(a)',
    'plot(b)',
    'plot(request.security(syminfo.tickerid, "2D", f(close)))',
  ].join('\n'));
  assert.deepEqual(result.warnings, []);
  // 2D bars: (open 9, close 10), (10, 12), (12, 13), then (13, 15) still forming.
  const plots = Object.values(module.run(bars).plots);
  check(plots[0].data, [1, 1, 2, 2, 1, 1], 'change');
  check(plots[1].data, [1, 1, 2, 2, 3, 3], 'bar count');
  check(plots[2].data, [11, 11, 14, 14, 14, 14], 'function');
});
await test('request.security for another symbol returns na and warns', async () => {
  const { module } = await load('plot(request.security("OTHER:X", "D", close))');
  const result = module.run(bars);
  check(result.plots.plot.data, six(null), 'value');
  assert.match(result.warnings.join(), /OTHER:X/);
});

// --- Strategy -----------------------------------------------------------------
await series('strategy market orders fill at the next open',
  'if bar_index == 1\n    strategy.entry("L", strategy.long)\nif bar_index == 4\n    strategy.close("L")\nplot(strategy.position_size)\nplot(strategy.netprofit)\nplot(strategy.closedtrades)',
  [[0, 0, 1, 1, 1, 0], [0, 0, 0, 0, 0, 2], [0, 0, 0, 0, 0, 1]], 'strategy("s")');
await test('strategy.exit fills stop and limit levels', async () => {
  const { module } = await load(
    'if bar_index == 0\n    strategy.entry("L", strategy.long, qty = 2)\n    strategy.exit("x", "L", stop = 5, limit = 12.5)\nplot(strategy.netprofit)',
    'strategy("s")',
  );
  const result = module.run(bars);
  // Entry at bar 1's open (10); bar 2's high (13) reaches the 12.5 limit.
  check(result.plots.plot.data, [0, 0, 5, 5, 5, 5], 'netprofit');
  assert.equal(result.strategy.closedtrades[0].exit_price, 12.5);
});

// --- Inputs, outputs and runs --------------------------------------------------
await test('inputs can be overridden by title', async () => {
  const { module } = await load('len = input.int(2, "Len")\nsrc = input(close, "Src")\nplot(ta.sma(src, len))');
  check(module.run(bars).plots.plot.data, [null, 10.5, 11.5, 11.5, 12, 14], 'default');
  check(module.run(bars, { inputs: { Len: 1, Src: 'open' } }).plots.plot.data, bars.open, 'override');
});
await test('runs are independent', async () => {
  const { module } = await load('var t = 0.0\nt += close\nplot(t)\nvar l = line.new(0, close, 1, close)\nplot(ta.ema(close, 3))');
  const first = module.run(bars);
  const second = module.run(bars);
  assert.deepEqual(second.plots, first.plots);
  assert.equal(first.drawings.lines.length, 1);
  assert.equal(second.drawings.lines.length, 1);
});
await test('drawings, tables, shapes and alerts are recorded', async () => {
  const { module } = await load([
    'var t = table.new(position.top_right, 1, 1)',
    'if barstate.islast',
    '    lb = label.new(bar_index, high, text = "hi", style = label.style_label_down)',
    '    lb.set_text("bye")',
    '    box.new(left = 0, top = 2, right = 1, bottom = 1)',
    '    t.cell(0, 0, "x", text_color = color.red)',
    'plotshape(close > 14, "up", style = shape.triangleup)',
    'alertcondition(close > 14, "A", "m")',
  ].join('\n'));
  const result = module.run(bars);
  assert.equal(result.drawings.labels[0].text, 'bye');
  assert.equal(result.drawings.labels[0].style, 'label_down');
  assert.equal(result.drawings.boxes[0].top, 2);
  assert.equal(result.drawings.tables[0].cells['0,0'].text_color, '#FF5252');
  assert.deepEqual(result.plotshapes.up.data, [false, false, false, false, false, true]);
  assert.deepEqual(result.alerts, [{ bar: 5, title: 'A', message: 'm' }]);
});

// --- Failure behaviour ---------------------------------------------------------
await test('syntax errors report a position', async () => {
  const result = transpile('x = (1 +\ny = 2');
  assert.equal(result.success, false);
  assert.match(result.error, /line \d+, column \d+/);
});
await test('unsupported built-ins are warned about, not silently dropped', async () => {
  const { result } = await load('plot(ta.nonexistent(close))');
  assert.match(result.warnings.join(), /ta\.nonexistent/);
});
await test('script text cannot reach JavaScript internals', async () => {
  for (const source of ['x = close.constructor', 'x = close.__proto__', 'x = a.prototype']) {
    assert.equal(transpile(source).success, false, source);
  }
  const { module } = await load('plot(str.length("`${globalThis.process.exit(1)}`"))');
  assert.equal(module.run(bars).plots.plot.data[0], 31);
});
await test('a runaway while loop stops with an error', async () => {
  const { module } = await load('while true\n    x = 1\nplot(1)');
  assert.throws(() => module.run(bars), /while loop/);
});

// --- Real scripts ----------------------------------------------------------------
await test('every example converts and runs', async () => {
  const root = new URL('../examples/', import.meta.url);
  const failures = [];
  for (const dir of [root, new URL('community/', root)]) {
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.pine'))) {
      const result = transpile(readFileSync(new URL(file, dir), 'utf8'));
      if (!result.success) {
        failures.push(`${file}: ${result.error}`);
        continue;
      }
      const report = await reviewGeneratedCode(result.code);
      if (!report.ok) failures.push(`${file}: ${report.errors.join('; ')}`);
    }
  }
  assert.deepEqual(failures, []);
});

await test('names that reach JavaScript internals are rejected', async () => {
  for (const body of [
    'x = close.constructor',
    'type T\n    float __proto__\nplot(1)',
    'l = line.new(__proto__ = 1)',
    'prototype = 1',
  ]) {
    const result = transpile(`//@version=6\nindicator("t")\n${body}`);
    assert.equal(result.success, false, body);
    assert.match(result.error, /reserved name/, body);
  }
});

await test('names starting with __ are ordinary names', async () => {
  const { module } = await load('__a = close\n__b(x) => x + 1\nplot(__b(__a))');
  check(module.run(bars).plots.plot.data, bars.close.map((v) => v + 1), 'value');
});

await test('a signed number on its own line is not a continuation', async () => {
  const { module } = await load('f(x) =>\n    if x > 11\n        -1  // sell\n    else if x < 11\n        +1\n    else\n        0\nplot(f(close))\nv = close\n     - 1\nplot(v)');
  const plots = Object.values(module.run(bars).plots);
  check(plots[0].data, bars.close.map((v) => (v > 11 ? -1 : v < 11 ? 1 : 0)), 'branches');
  check(plots[1].data, bars.close.map((v) => v - 1), 'wrapped expression');
});

await test('multiline strings keep their line breaks and line numbers', async () => {
  const { module } = await load('s = """a "q"\n// not a comment\n  b"""\nplot(str.length(s))');
  check(module.run(bars).plots.plot.data, bars.close.map(() => 'a "q"\n// not a comment\n  b'.length), 'length');
  const broken = transpile('//@version=6\nindicator("t")\ns = \'\'\'x\ny\'\'\'\nz = (');
  assert.match(broken.error, /line 5/);
});

await test('namespaces stay reachable when a parameter shares their name', async () => {
  const { module, result } = await load('f(string timeframe) => timeframe.in_seconds(timeframe)\nplot(f("5"))');
  assert.deepEqual(result.warnings, []);
  check(module.run(bars).plots.plot.data, bars.close.map(() => 300), 'seconds');
});

await test('methods accept enum and na receivers', async () => {
  const { module } = await load('enum E\n    a = "A"\nmethod label_(E e) => str.length(e)\ntype T\n    float v\nmethod val(T t) => na(t) ? -1 : t.v\nvar T t = na\nx = E.a\nplot(x.label_())\nplot(t.val())');
  const plots = Object.values(module.run(bars).plots);
  check(plots[0].data, bars.close.map(() => 1), 'enum');
  check(plots[1].data, bars.close.map(() => -1), 'na object');
});

await test('negative array indexes, named table arguments, na timestamps and volume indexes', async () => {
  const { module, result } = await load([
    'a = array.from(1, 2, 3)',
    'plot(a.get(-1))',
    'var t = table.new(position.top_right, 3, 1)',
    'table.merge_cells(table_id = t, start_column = 0, start_row = 0, end_column = 2, end_row = 0)',
    'table.clear(table_id = t, start_column = 1, start_row = 0)',
    'plot(timestamp("UTC", na, 1, 1, 0, 0))',
    'plot(ta.pvi)',
    'plot(ta.sum(close, 2))',
  ].join('\n'));
  assert.deepEqual(result.warnings, []);
  const out = module.run(bars);
  const plots = Object.values(out.plots);
  check(plots[0].data, bars.close.map(() => 3), 'last element');
  assert.equal(out.drawings.tables[0].cells['0,0'].endColumn, 2);
  assert.ok(plots[1].data.every((v) => v === null || Number.isNaN(v)));
  assert.equal(plots[2].data[0], 1);
  assert.equal(plots[3].data[1], bars.close[0] + bars.close[1]);
});

await test('v4 input types and ticker.modify convert without noise', async () => {
  const { module, result } = await load('a = input(3, type = input.integer)\nb = input(2.5, type = float)\nt = ticker.modify(session = session.regular, tickerid = syminfo.tickerid)\nplot(a + b)');
  assert.deepEqual(result.warnings, ['line 5: ticker.modify returns the chart symbol']);
  check(module.run(bars).plots.plot.data, bars.close.map(() => 5.5), 'sum');
});

await test('drawing calls accept every argument by name', async () => {
  const { module } = await load([
    'var t = table.new(position = position.top_right, columns = 1, rows = 1)',
    'table.cell(table_id = t, column = 0, row = 0, text = "hi")',
    'var l = line.new(x1 = 0, y1 = 1, x2 = 1, y2 = 2)',
    'line.set_x2(id = l, x = 9)',
    'plot(line.get_x2(id = l))',
  ].join('\n'));
  const out = module.run(bars);
  assert.equal(out.drawings.tables[0].cells['0,0'].text, 'hi');
  check(out.plots.plot.data, bars.close.map(() => 9), 'x2');
});

await test('built-in lookups cannot reach inherited JavaScript members', async () => {
  const run = async (body) => {
    const { module, result } = await load(body);
    return { warnings: result.warnings, out: module.run(bars) };
  };
  const input = await run('plot(input.int(7, "toString"))');
  check(input.out.plots.plot.data, [7, 7, 7, 7, 7, 7], 'input title');
  assert.match((await run('x = math.valueOf()\ny = strategy.valueOf\nplot(1)')).warnings.join(), /math\.valueOf.*strategy\.valueOf/);
  await assert.rejects(run('a = array.from(1)\nx = a.valueOf()'), /Cannot call method/);
  await assert.rejects(run('m = matrix.new<float>(1, 1, 0)\nx = matrix.col(m, "constructor")'), /out of bounds/);
  await assert.rejects(run('m = matrix.new<float>(1, 1, 0)\nx = matrix.row(m, "constructor")'), /out of bounds/);
});

await test('review runs generated code without Node access or eval, and with a time limit', async () => {
  const module = (body) => `function run() {\n${body}\n}\nexport { run };\nexport default run;\n`;
  const review = (body) => reviewGeneratedCode(module(body), { timeout: 500 });
  const env = await review('return { plots: {}, plotshapes: {}, warnings: [typeof process + typeof require] };');
  assert.deepEqual(env.warnings, ['undefinedundefined']);
  assert.match((await review('return Function("return 1")();')).errors.join(), /Code generation from strings/);
  assert.match((await review('for (;;) {}')).errors.join(), /timed out/);
});

console.log('='.repeat(60));
console.log(`Results: ${passed} passed, ${failed} failed out of ${passed + failed} tests`);
if (failed > 0) process.exit(1);
