// Post-conversion check: run the generated code on sample bars, and report that
// result together with the converter's own warnings.

import vm from 'node:vm';

// Deterministic random walk, so a review gives the same answer every time.
function sampleBars(count = 300) {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const data = { open: [], high: [], low: [], close: [], volume: [], time: [] };
  let price = 100;
  for (let i = 0; i < count; i++) {
    const open = price;
    price = Math.max(5, open + (random() - 0.5) * 4);
    data.open.push(open);
    data.high.push(Math.max(open, price) + random());
    data.low.push(Math.min(open, price) - random());
    data.close.push(price);
    data.volume.push(1000 + random() * 5000);
    data.time.push(1700000000000 + i * 300000);
  }
  return data;
}

// The code is derived from someone else's script, so it runs in a separate V8
// context with no Node globals, no code generation from strings, and a time
// limit. This limits what a converter bug could expose; it is not a sandbox.
function runSample(code, timeout) {
  const source = `'use strict';
${code.replace(/^export .*$/gm, '')}
;(() => {
  try {
    const result = run(${JSON.stringify(sampleBars())});
    return JSON.stringify({ plots: Object.keys(result.plots).length, shapes: Object.keys(result.plotshapes).length, warnings: result.warnings });
  } catch (error) {
    return JSON.stringify({ error: String(error?.message ?? error) });
  }
})()`;
  return JSON.parse(vm.runInNewContext(source, Object.create(null), {
    timeout,
    microtaskMode: 'afterEvaluate',
    contextCodeGeneration: { strings: false, wasm: false },
  }));
}

export async function reviewGeneratedCode(code, { executeImport = true, warnings = [], timeout = 10000 } = {}) {
  const report = { ok: true, errors: [], warnings: [...warnings], notes: [], suggestions: [], confidence: 0 };

  if (executeImport) {
    try {
      const result = runSample(code, timeout);
      if (result.error !== undefined) throw new Error(result.error);
      for (const warning of result.warnings) if (!report.warnings.includes(warning)) report.warnings.push(warning);
      report.notes.push(`Ran 300 sample bars: ${result.plots} plot(s), ${result.shapes} shape(s).`);
    } catch (error) {
      report.ok = false;
      report.errors.push(`Execution error: ${error?.message || error}`);
    }
  } else {
    report.notes.push('Execution check skipped.');
  }

  report.confidence = report.ok ? Math.max(0, 100 - report.warnings.length * 5) : 0;
  return report;
}

export function formatReviewReport(report) {
  const out = [`Review Result: ${report.ok ? 'PASS' : 'FAIL'} (confidence: ${report.confidence}/100)`];
  for (const [title, list] of [['Errors', report.errors], ['Warnings', report.warnings], ['Notes', report.notes]]) {
    if (list.length) out.push('', `${title}:`, ...list.map((item) => `  - ${item}`));
  }
  return out.join('\n');
}
