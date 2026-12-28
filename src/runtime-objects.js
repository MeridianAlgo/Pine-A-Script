// Runtime for Pine's reference types: arrays, maps, matrices, drawings, tables,
// user-defined types, and method-call dispatch.
//
// Like createRuntime(), installObjects() is inlined into converted scripts and
// must not reference anything outside its own body.

export function installObjects($) {
  const isNa = $.na;

  // --- Arrays ---------------------------------------------------------------

  // Negative indexes count back from the end, as in Pine v6.
  const check = (a, i) => {
    const j = i < 0 ? a.length + i : i;
    if (!(j >= -a.length && j < a.length)) throw new Error(`Array index ${i} is out of bounds, size is ${a.length}`);
    return Math.floor(j < 0 ? j + a.length : j);
  };
  const numbers = (a) => a.filter((v) => !isNa(v)).map(Number);
  const ascending = (a) => numbers(a).sort((x, y) => x - y);
  const sum = (a) => numbers(a).reduce((t, v) => t + v, 0);
  const avg = (a) => { const v = numbers(a); return v.length ? sum(v) / v.length : NaN; };
  const variance = (a, biased = true) => {
    const v = numbers(a);
    const m = avg(v);
    return v.length ? v.reduce((t, x) => t + (x - m) ** 2, 0) / (v.length - (biased ? 0 : 1)) : NaN;
  };
  const filled = (size = 0, value = NaN) => new Array(size).fill(value);
  const compare = (order) => (x, y) => {
    const r = isNa(x) ? 1 : isNa(y) ? -1 : x < y ? -1 : x > y ? 1 : 0;
    return order === 'descending' ? -r : r;
  };
  const search = (a, v) => {
    let lo = 0, hi = a.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (a[mid] === v) return { found: mid, lo };
      if (a[mid] < v) lo = mid + 1; else hi = mid - 1;
    }
    return { found: -1, lo };
  };
  const nth = (a, order) => ascending(a)[order];

  const array = {
    new: filled,
    from: (...items) => items,
    size: (a) => a.length,
    // An na index (e.g. from a higher timeframe with no bar yet) reads as na.
    get: (a, i) => (isNa(i) ? NaN : a[check(a, i)]),
    set: (a, i, v) => { a[check(a, i)] = v; },
    push: (a, v) => { a.push(v); },
    unshift: (a, v) => { a.unshift(v); },
    insert: (a, i, v) => { a.splice(i < 0 ? a.length + i : i, 0, v); },
    pop: (a) => { check(a, a.length - 1); return a.pop(); },
    shift: (a) => { check(a, 0); return a.shift(); },
    remove: (a, i) => a.splice(check(a, i), 1)[0],
    clear: (a) => { a.length = 0; },
    first: (a) => a[check(a, 0)],
    last: (a) => a[check(a, a.length - 1)],
    copy: (a) => a.slice(),
    slice: (a, from, to) => a.slice(from, to),
    concat: (a, b) => { a.push(...b); return a; },
    fill: (a, v, from = 0, to) => { a.fill(v, from, to ?? a.length); },
    join: (a, sep = ',') => a.map((v) => (typeof v === 'number' ? $.str.tostring(v) : v)).join(sep),
    reverse: (a) => { a.reverse(); },
    sort: (a, order) => { a.sort(compare(order)); },
    sort_indices: (a, order) => a.map((_, i) => i).sort((i, j) => compare(order)(a[i], a[j])),
    includes: (a, v) => a.includes(v),
    indexof: (a, v) => a.indexOf(v),
    lastindexof: (a, v) => a.lastIndexOf(v),
    binary_search: (a, v) => search(a, v).found,
    binary_search_leftmost: (a, v) => { const r = search(a, v); return r.found >= 0 ? r.found : r.lo - 1; },
    binary_search_rightmost: (a, v) => { const r = search(a, v); return r.found >= 0 ? r.found : r.lo; },
    sum,
    avg,
    min: (a, n = 0) => nth(a, n) ?? NaN,
    max: (a, n = 0) => { const o = ascending(a); return o[o.length - 1 - n] ?? NaN; },
    range: (a) => { const o = ascending(a); return o[o.length - 1] - o[0]; },
    median: (a) => {
      const o = ascending(a);
      const mid = o.length >> 1;
      return !o.length ? NaN : o.length % 2 ? o[mid] : (o[mid - 1] + o[mid]) / 2;
    },
    mode: (a) => {
      let best = NaN, count = 0;
      for (const v of ascending(a)) {
        const c = a.filter((x) => x === v).length;
        if (c > count) { best = v; count = c; }
      }
      return best;
    },
    variance,
    stdev: (a, biased = true) => Math.sqrt(variance(a, biased)),
    covariance: (a, b, biased = true) => {
      const ma = avg(a), mb = avg(b);
      return a.reduce((t, v, i) => t + (v - ma) * (b[i] - mb), 0) / (a.length - (biased ? 0 : 1));
    },
    standardize: (a) => {
      const m = avg(a), s = Math.sqrt(variance(a));
      return a.map((v) => (s ? (v - m) / s : 1));
    },
    abs: (a) => a.map(Math.abs),
    every: (a) => a.every((v) => v && !isNa(v)),
    some: (a) => a.some((v) => v && !isNa(v)),
    percentrank: (a, i) => ((numbers(a).filter((v) => v <= a[i]).length - 1) / (a.length - 1)) * 100,
    percentile_nearest_rank: (a, pct) => ascending(a)[Math.max(Math.ceil((pct / 100) * a.length) - 1, 0)],
    percentile_linear_interpolation: (a, pct) => {
      const o = ascending(a);
      const pos = Math.min(Math.max((pct / 100) * o.length - 0.5, 0), o.length - 1);
      const lo = Math.floor(pos);
      return o[lo] + (o[Math.min(lo + 1, o.length - 1)] - o[lo]) * (pos - lo);
    },
  };
  for (const type of ['float', 'int', 'string', 'color', 'line', 'label', 'box', 'table', 'linefill']) {
    array[`new_${type}`] = filled;
  }
  array.new_bool = (size, value = false) => filled(size, value);
  $.array = array;

  // --- Maps -----------------------------------------------------------------

  $.map = {
    new: () => new Map(),
    get: (m, k) => (m.has(k) ? m.get(k) : NaN),
    put: (m, k, v) => { const old = m.has(k) ? m.get(k) : NaN; m.set(k, v); return old; },
    remove: (m, k) => { const old = m.has(k) ? m.get(k) : NaN; m.delete(k); return old; },
    contains: (m, k) => m.has(k),
    keys: (m) => [...m.keys()],
    values: (m) => [...m.values()],
    size: (m) => m.size,
    clear: (m) => { m.clear(); },
    copy: (m) => new Map(m),
    put_all: (m, other) => { for (const [k, v] of other) m.set(k, v); },
  };

  // --- Matrices -------------------------------------------------------------

  const make = (rows) => ({ __kind: 'matrix', d: rows });
  const build = (r, c, f) => make(Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => f(i, j))));
  const rows = (m) => m.d.length;
  const cols = (m) => m.d[0]?.length ?? 0;
  const flat = (m) => m.d.flat();
  const cell = (m, i, j) => {
    if (!(i >= 0 && i < rows(m) && j >= 0 && j < cols(m))) {
      throw new Error(`Matrix index [${i}, ${j}] is out of bounds`);
    }
  };
  // Gauss-Jordan elimination; returns { det, inverse }.
  const eliminate = (m) => {
    const n = rows(m);
    if (n !== cols(m)) return { det: NaN, inverse: NaN };
    const a = m.d.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
    let det = 1;
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
      if (Math.abs(a[p][c]) < 1e-12) return { det: 0, inverse: NaN };
      if (p !== c) { [a[p], a[c]] = [a[c], a[p]]; det = -det; }
      det *= a[c][c];
      const lead = a[c][c];
      a[c] = a[c].map((v) => v / lead);
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = a[r][c];
        a[r] = a[r].map((v, k) => v - f * a[c][k]);
      }
    }
    return { det, inverse: make(a.map((r) => r.slice(n))) };
  };
  // Jacobi rotations; exact for symmetric matrices.
  const eigen = (m) => {
    const n = rows(m);
    const a = m.d.map((r) => r.slice());
    const v = build(n, n, (i, j) => (i === j ? 1 : 0)).d;
    for (let sweep = 0; sweep < 100; sweep++) {
      let off = 0;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] ** 2;
      if (off < 1e-20) break;
      for (let p = 0; p < n; p++) {
        for (let q = p + 1; q < n; q++) {
          if (Math.abs(a[p][q]) < 1e-15) continue;
          const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
          const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
          const c = 1 / Math.sqrt(t * t + 1), s = t * c;
          for (const g of [a, v]) {
            for (let k = 0; k < n; k++) {
              const x = g[k][p], y = g[k][q];
              g[k][p] = c * x - s * y;
              g[k][q] = s * x + c * y;
            }
          }
          for (let k = 0; k < n; k++) {
            const x = a[p][k], y = a[q][k];
            a[p][k] = c * x - s * y;
            a[q][k] = s * x + c * y;
          }
        }
      }
    }
    const order = a.map((_, i) => i).sort((i, j) => a[j][j] - a[i][i]);
    return { values: order.map((i) => a[i][i]), vectors: build(n, n, (r, c) => v[r][order[c]]) };
  };
  const zip = (a, b, f) =>
    build(rows(a), cols(a), (i, j) => f(a.d[i][j], typeof b === 'number' ? b : b.d[i][j]));

  $.matrix = {
    new: (r = 0, c = 0, v = NaN) => build(r, c, () => v),
    get: (m, i, j) => { cell(m, i, j); return m.d[i][j]; },
    set: (m, i, j, v) => { cell(m, i, j); m.d[i][j] = v; },
    rows,
    columns: cols,
    elements_count: (m) => rows(m) * cols(m),
    row: (m, i) => m.d[check(m.d, i)].slice(),
    col: (m, j) => (rows(m) ? m.d.map((r) => r[check(r, j)]) : []),
    add_row: (m, i = rows(m), values) => { m.d.splice(i, 0, values ? values.slice() : filled(cols(m))); },
    add_col: (m, j = cols(m), values) => {
      if (!rows(m)) { m.d = (values ?? []).map((v) => [v]); return; }
      m.d.forEach((r, i) => r.splice(j, 0, values ? values[i] : NaN));
    },
    remove_row: (m, i = rows(m) - 1) => m.d.splice(i, 1)[0],
    remove_col: (m, j = cols(m) - 1) => m.d.map((r) => r.splice(j, 1)[0]),
    swap_rows: (m, i, j) => { const a = check(m.d, i), b = check(m.d, j); [m.d[a], m.d[b]] = [m.d[b], m.d[a]]; },
    swap_columns: (m, i, j) => { for (const r of m.d) { const a = check(r, i), b = check(r, j); [r[a], r[b]] = [r[b], r[a]]; } },
    fill: (m, v, fromRow = 0, toRow = rows(m), fromCol = 0, toCol = cols(m)) => {
      for (let i = fromRow; i < toRow; i++) for (let j = fromCol; j < toCol; j++) m.d[i][j] = v;
    },
    copy: (m) => make(m.d.map((r) => r.slice())),
    submatrix: (m, fromRow = 0, toRow = rows(m), fromCol = 0, toCol = cols(m)) =>
      make(m.d.slice(fromRow, toRow).map((r) => r.slice(fromCol, toCol))),
    reshape: (m, r, c) => { const f = flat(m); m.d = build(r, c, (i, j) => f[i * c + j]).d; },
    reverse: (m) => { m.d.reverse().forEach((r) => r.reverse()); },
    sort: (m, column = 0, order) => { m.d.sort((a, b) => compare(order)(a[column], b[column])); },
    concat: (a, b) => { a.d.push(...b.d.map((r) => r.slice())); return a; },
    sum: (a, b) => (b === undefined ? sum(flat(a)) : zip(a, b, (x, y) => x + y)),
    diff: (a, b) => zip(a, b, (x, y) => x - y),
    avg: (m) => avg(flat(m)),
    min: (m) => array.min(flat(m)),
    max: (m) => array.max(flat(m)),
    median: (m) => array.median(flat(m)),
    mode: (m) => array.mode(flat(m)),
    transpose: (m) => build(cols(m), rows(m), (i, j) => m.d[j][i]),
    mult: (a, b) => {
      if (typeof b === 'number') return zip(a, b, (x, y) => x * y);
      if (Array.isArray(b)) return a.d.map((r) => r.reduce((t, v, k) => t + v * b[k], 0));
      return build(rows(a), cols(b), (i, j) => a.d[i].reduce((t, v, k) => t + v * b.d[k][j], 0));
    },
    det: (m) => eliminate(m).det,
    inv: (m) => eliminate(m).inverse,
    trace: (m) => m.d.reduce((t, r, i) => t + (r[i] ?? 0), 0),
    eigenvalues: (m) => eigen(m).values,
    eigenvectors: (m) => eigen(m).vectors,
  };

  // --- Drawings and tables --------------------------------------------------

  // Named arguments to drawing functions arrive as one trailing marker object.
  class Named { constructor(values) { Object.assign(this, values); } }
  $.named = (values) => new Named(values);
  const resolve = (args, signature) => {
    const named = args[args.length - 1] instanceof Named ? args.pop() : {};
    const out = {};
    signature.forEach((name, i) => { out[name] = args[i] !== undefined ? args[i] : named[name]; });
    return Object.assign(out, named);
  };

  const store = {};
  const create = (kind, props) => {
    const list = store[kind];
    const object = { __kind: kind, ...props };
    list.push(object);
    // Pine discards the oldest drawings beyond the script's limit.
    const limit = $.out.indicator?.[`max_${kind === 'box' ? 'boxe' : kind}s_count`] ?? 500;
    if (list.length > limit) list.shift();
    return object;
  };
  const drawing = (kind) => {
    store[kind] = [];
    const lib = {
      delete: (o) => {
        const i = store[kind].indexOf(o);
        if (i >= 0) store[kind].splice(i, 1);
      },
      copy: (o) => (isNa(o) ? o : create(kind, { ...o })),
    };
    Object.defineProperty(lib, 'all', { get: () => store[kind].slice(), enumerable: true });
    return lib;
  };
  // set_foo / get_foo for each property.
  const accessors = (lib, props) => {
    for (const p of props) {
      lib[`set_${p}`] = (o, v) => { if (!isNa(o)) o[p] = v; };
      lib[`get_${p}`] = (o) => (isNa(o) ? NaN : o[p]);
    }
  };
  const setMany = (lib, name, props) => {
    lib[name] = (o, ...values) => {
      if (isNa(o)) return;
      props.forEach((p, i) => { o[p] = values[i]; });
    };
  };
  const isPoint = (v) => v?.__kind === 'point';
  const x = (point, xloc) => (xloc === 'bar_time' ? point.time : point.index);

  const line = drawing('line');
  line.new = (...args) => {
    const point = isPoint(args[0]);
    const p = resolve(args, point
      ? ['first_point', 'second_point', 'xloc', 'extend', 'color', 'style', 'width']
      : ['x1', 'y1', 'x2', 'y2', 'xloc', 'extend', 'color', 'style', 'width']);
    if (p.first_point) {
      Object.assign(p, { x1: x(p.first_point, p.xloc), y1: p.first_point.price, x2: x(p.second_point, p.xloc), y2: p.second_point.price });
      delete p.first_point;
      delete p.second_point;
    }
    return create('line', p);
  };
  accessors(line, ['x1', 'y1', 'x2', 'y2', 'color', 'width', 'style', 'extend', 'xloc']);
  setMany(line, 'set_xy1', ['x1', 'y1']);
  setMany(line, 'set_xy2', ['x2', 'y2']);
  line.set_first_point = (o, p) => { o.x1 = x(p, o.xloc); o.y1 = p.price; };
  line.set_second_point = (o, p) => { o.x2 = x(p, o.xloc); o.y2 = p.price; };
  line.get_price = (o, at) => (isNa(o) ? NaN : o.y1 + ((o.y2 - o.y1) * (at - o.x1)) / (o.x2 - o.x1));
  Object.assign(line, {
    style_solid: 'solid', style_dashed: 'dashed', style_dotted: 'dotted',
    style_arrow_left: 'arrow_left', style_arrow_right: 'arrow_right', style_arrow_both: 'arrow_both',
  });
  $.line = line;

  const box = drawing('box');
  const boxProps = ['left', 'top', 'right', 'bottom', 'border_color', 'border_width', 'border_style', 'extend', 'xloc', 'bgcolor',
    'text', 'text_size', 'text_color', 'text_halign', 'text_valign', 'text_wrap', 'text_font_family', 'text_formatting'];
  box.new = (...args) => {
    const point = isPoint(args[0]);
    const p = resolve(args, point ? ['top_left', 'bottom_right', ...boxProps.slice(4)] : boxProps);
    if (p.top_left) {
      Object.assign(p, { left: x(p.top_left, p.xloc), top: p.top_left.price, right: x(p.bottom_right, p.xloc), bottom: p.bottom_right.price });
      delete p.top_left;
      delete p.bottom_right;
    }
    return create('box', p);
  };
  accessors(box, boxProps);
  setMany(box, 'set_lefttop', ['left', 'top']);
  setMany(box, 'set_rightbottom', ['right', 'bottom']);
  box.set_top_left_point = (o, p) => { o.left = x(p, o.xloc); o.top = p.price; };
  box.set_bottom_right_point = (o, p) => { o.right = x(p, o.xloc); o.bottom = p.price; };
  $.box = box;

  const label = drawing('label');
  const labelProps = ['x', 'y', 'text', 'xloc', 'yloc', 'color', 'style', 'textcolor', 'size', 'textalign', 'tooltip', 'text_font_family', 'text_formatting'];
  label.new = (...args) => {
    const point = isPoint(args[0]);
    const p = resolve(args, point ? ['point', ...labelProps.slice(2)] : labelProps);
    if (p.point) {
      Object.assign(p, { x: x(p.point, p.xloc), y: p.point.price });
      delete p.point;
    }
    return create('label', p);
  };
  accessors(label, labelProps);
  setMany(label, 'set_xy', ['x', 'y']);
  label.set_point = (o, p) => { o.x = x(p, o.xloc); o.y = p.price; };
  for (const s of ['none', 'label_up', 'label_down', 'label_left', 'label_right', 'label_center', 'label_lower_left',
    'label_lower_right', 'label_upper_left', 'label_upper_right', 'xcross', 'cross', 'triangleup', 'triangledown',
    'flag', 'circle', 'arrowup', 'arrowdown', 'square', 'diamond', 'text_outline']) {
    label[`style_${s}`] = s;
  }
  $.label = label;

  const linefill = drawing('linefill');
  linefill.new = (line1, line2, color) => create('linefill', { line1, line2, color });
  linefill.set_color = (o, color) => { if (!isNa(o)) o.color = color; };
  linefill.get_line1 = (o) => o.line1;
  linefill.get_line2 = (o) => o.line2;
  $.linefill = linefill;

  const polyline = drawing('polyline');
  polyline.new = (...args) => {
    const p = resolve(args, ['points', 'curved', 'closed', 'xloc', 'line_color', 'fill_color', 'line_style', 'line_width']);
    p.points = [...p.points];
    return create('polyline', p);
  };
  $.polyline = polyline;

  const table = drawing('table');
  table.new = (...args) => {
    const p = resolve(args, ['position', 'columns', 'rows', 'bgcolor', 'frame_color', 'frame_width', 'border_color', 'border_width']);
    return create('table', { ...p, cells: {} });
  };
  const cellProps = ['text', 'width', 'height', 'text_color', 'text_halign', 'text_valign', 'text_size', 'bgcolor', 'tooltip', 'text_font_family', 'text_formatting'];
  const at = (t, column, row) => t.cells[`${column},${row}`] ?? (t.cells[`${column},${row}`] = { column, row });
  table.cell = (...args) => {
    const p = resolve(args, ['table_id', 'column', 'row', ...cellProps]);
    const { table_id: t } = p;
    delete p.table_id;
    if (isNa(t)) return;
    Object.assign(at(t, p.column, p.row), p);
  };
  for (const p of cellProps) {
    table[`cell_set_${p}`] = (t, column, row, v) => { if (!isNa(t)) at(t, column, row)[p] = v; };
  }
  accessors(table, ['position', 'bgcolor', 'frame_color', 'frame_width', 'border_color', 'border_width']);
  table.clear = (t, fromColumn, fromRow, toColumn = fromColumn, toRow = fromRow) => {
    if (isNa(t)) return;
    for (const [key, c] of Object.entries(t.cells)) {
      if (c.column >= fromColumn && c.column <= toColumn && c.row >= fromRow && c.row <= toRow) delete t.cells[key];
    }
  };
  table.merge_cells = (t, startColumn, startRow, endColumn, endRow) => {
    if (!isNa(t)) Object.assign(at(t, startColumn, startRow), { endColumn, endRow });
  };
  // These read plain positional arguments, so place named ones first.
  for (const [name, signature] of [
    ['clear', ['table_id', 'start_column', 'start_row', 'end_column', 'end_row']],
    ['merge_cells', ['table_id', 'start_column', 'start_row', 'end_column', 'end_row']],
  ]) {
    const positional = table[name];
    table[name] = (...args) => {
      const p = resolve(args, signature);
      return positional(...signature.map((key) => p[key]));
    };
  }
  // Everything else takes plain positional arguments. Named ones are rare and are
  // written in parameter order, so they are passed through in source order.
  const resolvesNames = new Set(['new', 'cell', 'clear', 'merge_cells']);
  for (const lib of [$.line, $.box, $.label, $.linefill, $.polyline, table]) {
    for (const [name, fn] of Object.entries(lib ?? {})) {
      if (typeof fn !== 'function' || resolvesNames.has(name)) continue;
      lib[name] = (...args) => fn(...(args[args.length - 1] instanceof Named
        ? [...args.slice(0, -1), ...Object.values(args[args.length - 1])] : args));
    }
  }
  $.table = table;

  const point = {
    new: (time, index, price) => ({ __kind: 'point', time, index, price }),
    from_index: (index, price) => ({ __kind: 'point', time: NaN, index, price }),
    from_time: (time, price) => ({ __kind: 'point', time, index: NaN, price }),
    now: (price = $.close) => ({ __kind: 'point', time: $.time, index: $.bar, price }),
    copy: (p) => ({ ...p }),
  };
  $.chart = {
    point, bg_color: '#FFFFFF', fg_color: '#131722', left_visible_bar_time: 0, right_visible_bar_time: 0,
    is_standard: true, is_heikinashi: false, is_renko: false,
  };
  $.point = point;

  $.resetHooks.push(() => {
    for (const list of Object.values(store)) list.length = 0;
    $.out.drawings = store;
  });
  // Hand back a snapshot so a later run does not clear an earlier result.
  const run = $.run;
  $.run = (...args) => {
    const result = run(...args);
    result.drawings = Object.fromEntries(Object.entries(store).map(([k, v]) => [`${k === 'box' ? 'boxe' : k}s`, v.slice()]));
    return result;
  };

  // --- User-defined types and methods ---------------------------------------

  $.copy = (o) => (isNa(o) ? o : { ...o });

  const kindOf = (o) =>
    Array.isArray(o) ? 'array' : o instanceof Map ? 'map' : o?.__kind ?? o?.__type ?? typeof o;
  const matches = (o, type) => {
    if (type === null) return true;
    const kind = kindOf(o);
    if (type.endsWith('[]')) return kind === 'array';
    const base = type.split('<')[0].replace(/^chart\./, '');
    if (base === 'float' || base === 'int') return kind === 'number';
    if (base === 'bool') return kind === 'boolean';
    if (base === 'color') return kind === 'string';
    return kind === base;
  };

  // `receiver.name(...)`: a user method whose first parameter fits, else the
  // built-in function of the receiver's type.
  $.method = (receiver, name, candidates, args) => {
    if (candidates) {
      for (const [type, fn] of candidates) if (matches(receiver, type)) return fn(receiver, ...args);
      // Pine allows calling a method on na; the method receives it.
      if (isNa(receiver)) return candidates[0][1](receiver, ...args);
    }
    const kind = kindOf(receiver);
    const lib = kind === 'string' || kind === 'number' || kind === 'boolean' ? $.str : $[kind];
    if (lib && Object.hasOwn(lib, name) && typeof lib[name] === 'function') return lib[name](receiver, ...args);
    if (name === 'copy') return $.copy(receiver);
    // Deleting or styling an na drawing does nothing in Pine.
    if (isNa(receiver) && /^(delete|set_)/.test(name)) return NaN;
    throw new Error(`Cannot call method "${name}" on ${isNa(receiver) ? 'na' : kind}`);
  };
}
