// Post-conversion check: load the generated module, run it on sample bars, and
// report that result together with the converter's own warnings.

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

export async function reviewGeneratedCode(code, { executeImport = true, warnings = [] } = {}) {
  const report = { ok: true, errors: [], warnings: [...warnings], notes: [], suggestions: [], confidence: 0 };

  if (executeImport) {
    let stage = 'load';
    try {
      const module = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(code)}`);
      stage = 'run';
      const result = module.run(sampleBars());
      for (const warning of result.warnings) if (!report.warnings.includes(warning)) report.warnings.push(warning);
      const count = (group) => Object.keys(result[group]).length;
      report.notes.push(`Ran 300 sample bars: ${count('plots')} plot(s), ${count('plotshapes')} shape(s).`);
    } catch (error) {
      report.ok = false;
      report.errors.push(`${stage === 'load' ? 'Module load' : 'Execution'} error: ${error?.message || error}`);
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
