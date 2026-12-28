# PineScript to JavaScript Compiler

A production-grade transpiler that converts TradingView PineScript (v5/v6) into clean, runnable JavaScript. Built for developers who need to take their Pine indicators, strategies, and analysis tools and run them outside of TradingView -- in Node.js, in a browser, or anywhere JavaScript runs.

Scripts execute bar by bar as they do on TradingView, and anything the converter cannot reproduce is reported as a warning.

## Try It Online

Paste your PineScript and convert it right in your browser — nothing is uploaded, the transpiler runs client-side:

**https://meridianalgo.github.io/Pine-A-Script/**

(Published automatically from `web/index.html` by the GitHub Pages workflow. Enable it once under repo Settings → Pages → Source: GitHub Actions.)

## What It Does

- Converts PineScript v5/v6 (and common v4 names) into a standalone ESM module with no dependencies
- Runs the script once per bar, with history (`x[n]`), `var`, and per-call-site state inside functions
- Supports user types, methods, enums, arrays, maps, matrices, and `if` / `for` / `switch` as values
- Records plots, shapes, drawings, tables, alerts and strategy trades as plain data
- Emulates the strategy broker: market, limit and stop orders, and stop-loss / take-profit exits
- Warns about everything it cannot reproduce instead of silently returning wrong numbers

## Getting Started

Node.js 18 or newer is required. There is nothing to install.

```bash
node src/cli.js path/to/script.pine path/to/output.js
npm run convert:all        # every file in examples/, written to converted/
npm test
```

After converting, the CLI loads the output, runs it on 300 sample bars, and prints any errors and warnings. Use `--no-review` to skip this, or `--no-review-import` to skip only the execution step.

A converted script is a program. The review runs it in a restricted context with a time limit, but Node's `vm` is not a security sandbox, and `run()` in your own code has no restrictions at all. Read scripts from people you do not trust before running them.

## Adding Examples Locally

```bash
npm run local              # then open http://localhost:3210
```

Paste a script, name it and press **Save to examples**, or add several `.pine` files at once. Each is saved to `examples/` and converted into `converted/`. `npm test` runs every example, so fix or remove one that fails to convert before committing it.

`examples/community/` holds several hundred openly licensed scripts from other authors (see its `SOURCES.md`). They are conversion tests: `npm test` runs them, but their JavaScript is not committed.

## Running Converted Output

```javascript
import { run } from './my_indicator.js';

const result = run(
  { open, high, low, close, volume, time },   // equal-length arrays; time in ms
  { inputs: { 'Fast Length': 8, Source: 'hl2' }, symbol: 'NASDAQ:AAPL' },
);

result.plots;       // { title: { data: [one value per bar], ... } }
result.plotshapes;  // { title: { data: [booleans], ... } }
result.drawings;    // { lines, boxes, labels, tables, linefills, polylines }
result.alerts;      // [{ bar, title, message }]
result.strategy;    // trades and equity, or null for indicators
result.warnings;    // things that could not be reproduced on this run
```

Only `close` is required. Inputs are overridden by their title. Other options:

| Option | Meaning |
|--------|---------|
| `timeframe` | Chart timeframe such as `"15"` or `"D"`. Inferred from bar spacing if omitted. |
| `syminfo` | Overrides for `syminfo.*`, such as `mintick`, `type` or `timezone`. |
| `now` | Value of `timenow`. Defaults to the last bar's time. |

Each call to `run` starts from a clean state.

## How It Works

```
src/
  lexer.js             Source -> tokens, including indentation blocks
  parser.js            Tokens -> AST; syntax errors report line and column
  generator.js         AST -> JavaScript: scope, history and state analysis, then emission
  signatures.js        Built-in parameter names, for resolving named arguments
  runtime.js           Bar loop, series, ta, math, str, color, time, request.security, plots
  runtime-objects.js   Arrays, maps, matrices, drawings, tables, user types
  runtime-strategy.js  strategy.* broker emulator
  transpiler.js        Entry point
  cli.js, reviewer.js  Command line and post-conversion check
web/                   Browser converter (deployed to GitHub Pages)
```

The three runtime files are copied into every converted script, so the output runs on its own. That is why each runtime installer must stay self-contained.

Each call site of a stateful function (`ta.ema`, `var`, `x[n]`) keeps its own state, so calling a function twice gives two independent series.

`request.security` resamples the chart's bars to the requested timeframe. A higher-timeframe value appears when its bar closes (use `lookahead = barmerge.lookahead_on` for the opposite). If the expression reads your own variables, the whole script is run again on the higher-timeframe bars.

## Limitations

These need data or a platform that a converted script does not have. Each produces a warning.

- Other symbols: `request.security` returns `na`.
- Lower timeframes: `request.security_lower_tf` returns one sample per chart bar.
- `request.financial`, `request.footprint`, `request.economic` and similar return `na`.
- `ticker.heikinashi`, `ticker.renko` and other chart types return the chart symbol.
- `import`ed TradingView libraries are not downloaded; calls into them return `na`.
- Built-ins that are not implemented are treated as `na`.

The strategy emulator works on bars, not ticks: it does not model intrabar price paths, commission, slippage or margin. Check its results against TradingView before relying on them. All history is treated as confirmed, so `barstate.isrealtime` is always false.

## Example PineScript

Here is a script that exercises most of the transpiler's capabilities. Save it as `test_script.pine` and convert it:

```pine
//@version=5
indicator("Test Script", overlay=true)

// Inputs
fastLen = input.int(10, "Fast Length")
slowLen = input.int(20, "Slow Length")
src = input.source(close, "Source")

// Moving average calculations
fastMA = ta.sma(src, fastLen)
slowMA = ta.sma(src, slowLen)

// Track the last crossover bar using persistent state
var float lastCross = na
if ta.crossover(fastMA, slowMA)
    lastCross := bar_index
else if ta.crossunder(fastMA, slowMA)
    lastCross := bar_index

// Pull in higher timeframe data
higherTF = input.timeframe("60", "Higher TF")
[st, dir] = request.security(syminfo.tickerid, higherTF, ta.supertrend(3, 10))

// Plot the moving averages
plot(fastMA, "Fast MA", color=color.blue)
plot(slowMA, "Slow MA", color=color.orange)
plotshape(ta.crossover(fastMA, slowMA), "Crossover", style=shape.triangleup, location=location.belowbar, color=color.lime)
plotshape(ta.crossunder(fastMA, slowMA), "Crossunder", style=shape.triangledown, location=location.abovebar, color=color.red)

// Display current values in a table
var table infoTable = table.new(position.top_right, 2, 2, bgcolor=color.new(color.black, 80))
if barstate.islastconfirmedhistory
    table.cell(infoTable, 0, 0, "Fast MA", text_color=color.white)
    table.cell(infoTable, 0, 1, "Slow MA", text_color=color.white)
    table.cell(infoTable, 1, 0, str.tostring(fastMA, "#.##"), text_color=color.aqua)
    table.cell(infoTable, 1, 1, str.tostring(slowMA, "#.##"), text_color=color.fuchsia)

// Set up alerts
alertcondition(ta.crossover(fastMA, slowMA), "MA Crossover", "Fast crossed above slow")
alertcondition(ta.crossunder(fastMA, slowMA), "MA Crossunder", "Fast crossed below slow")
```

Convert it:

```bash
node src/cli.js test_script.pine test_script.js
```

Then run it bar-by-bar over your OHLCV data:

```javascript
import { run } from './test_script.js';

const result = run({ open, high, low, close, volume, time });
// result.plots['Fast MA'].data  -> full per-bar series
// result.plotshapes['Crossover'].data -> per-bar booleans
// result.alerts -> alertcondition() hits with their bar index
```

## Contributing

See `CONTRIBUTING.md` for guidelines.

## License

MIT. See `LICENSE`.

---

Built by MeridianAlgo. Documentation and test suite created with AI assistance.
