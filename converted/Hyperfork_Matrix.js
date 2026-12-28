// Generated from PineScript by Pine-A-Script. Do not edit; re-run the converter.

function createRuntime() {
  const $ = { bar: 0, bars: null, out: null, options: {}, mintick: 0.01 };

  const isNa = (v) => v === null || v === undefined || v !== v;
  $.na = isNa;
  $.nz = (v, replacement = 0) => (isNa(v) ? replacement : v);
  $.ne = (a, b) => a !== b && a === a && b === b;
  $.bool = (v) => !isNa(v) && Boolean(v);
  $.tuple = (v) => (Array.isArray(v) ? v : []);
  $.loopStep = (from, to, by) => (to >= from ? 1 : -1) * (Math.abs(by) || 1);
  $.iterate = (c) => (c?.__kind === 'matrix' ? c.d : c);
  $.entries = (c) => (c instanceof Map ? c.entries() : $.iterate(c).entries());

  // --- History and call-site state ------------------------------------------

  // One value per bar; bars without a write carry the previous value forward.
  class History {
    constructor() { this.data = []; }
    set(value) {
      const data = this.data;
      if (data.length > $.bar) {
        data[$.bar] = value;
      } else {
        const last = data.length ? data[data.length - 1] : NaN;
        while (data.length < $.bar) data.push(last);
        data.push(value);
      }
      return value;
    }
    at(bar) {
      if (!(bar >= 0)) return NaN;
      const data = this.data;
      if (bar < data.length) return data[bar];
      return data.length ? data[data.length - 1] : NaN;
    }
    // `x[n]`, where `current` is the variable's value right now.
    past(current, n) {
      return n === 0 ? current : this.at($.bar - n);
    }
  }

  // A `var` variable: persists across bars and keeps its own history.
  class Cell extends History {
    constructor() { super(); this.v = NaN; this.ready = false; }
    set(value) {
      this.v = value;
      this.ready = true;
      return super.set(value);
    }
  }

  // State for one instance of a function body. Each call site in the source gets
  // its own child, so two calls to the same function never share history.
  class Context {
    constructor(path = '') { this.path = path; this.slots = []; }
    // `key` identifies a call site, and matches across instances of a script.
    state(id) { return this.slots[id] ?? (this.slots[id] = { key: `${this.path}.${id}` }); }
    hist(id) { return this.slots[id] ?? (this.slots[id] = new History()); }
    cell(id) { return this.slots[id] ?? (this.slots[id] = new Cell()); }
    child(id) { return this.slots[id] ?? (this.slots[id] = new Context(`${this.path}.${id}`)); }
    // `expr[n]` for an arbitrary expression.
    past(id, value, n) {
      const h = this.hist(id);
      h.set(value);
      return h.past(value, n);
    }
  }

  // `close[n]` and friends.
  $.series = (name, n) => {
    const i = $.bar - n;
    return i >= 0 && i <= $.bar ? $.bars[name][i] : NaN;
  };

  // --- Indicator building blocks --------------------------------------------

  // Per-bar buffer of an indicator's input. A second call on the same bar (a
  // loop) replaces that bar's value instead of adding one.
  const push = (s, key, value) => {
    const b = s[key] ?? (s[key] = { bar: -1, data: [] });
    if (b.bar === $.bar) b.data[b.data.length - 1] = value;
    else { b.data.push(value); b.bar = $.bar; }
    return b.data;
  };
  const back = (data, n) => (n >= 0 && n < data.length ? data[data.length - 1 - n] : NaN);

  // The last `length` non-na values, oldest first, or null if not available yet.
  const window_ = (data, length) => {
    if (!(length >= 1)) return null;
    const out = [];
    for (let i = data.length - 1; i >= 0 && out.length < length; i--) {
      if (!isNa(data[i])) out.push(+data[i]);
    }
    return out.length < Math.floor(length) ? null : out.reverse();
  };
  const take = (s, src, length, key = 'w') => window_(push(s, key, src), length);
  const total = (w) => { let t = 0; for (const v of w) t += v; return t; };
  const mean = (w) => total(w) / w.length;
  const sub = (s, key) => s[key] ?? (s[key] = {});

  // Recursive filters: `compute` receives the previous bar's result.
  const recur = (s, compute) => {
    if (s.bar !== $.bar) { s.prev = s.cur === undefined ? NaN : s.cur; s.bar = $.bar; }
    return (s.cur = compute(s.prev));
  };

  const variance = (w, biased = true) => {
    const m = mean(w);
    let t = 0;
    for (const v of w) t += (v - m) * (v - m);
    return t / (w.length - (biased ? 0 : 1));
  };
  const sorted = (w) => [...w].sort((a, b) => a - b);
  const interpolate = (s, pct) => {
    // Pine's percentile_linear_interpolation positions.
    const pos = Math.min(Math.max((pct / 100) * s.length - 0.5, 0), s.length - 1);
    const lo = Math.floor(pos);
    return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (pos - lo);
  };

  // --- ta.* (first argument is always the call site's state) -----------------

  const ta = {};
  ta.sma = (s, src, len) => { const w = take(s, src, len); return w ? mean(w) : NaN; };
  ta.ema = (s, src, len) => {
    const alpha = 2 / (len + 1);
    return recur(s, (prev) => (isNa(src) ? prev : isNa(prev) ? +src : alpha * src + (1 - alpha) * prev));
  };
  ta.rma = (s, src, len) => {
    const w = take(s, src, len);
    return recur(s, (prev) => {
      if (isNa(prev)) return w ? mean(w) : NaN;
      return isNa(src) ? prev : (prev * (len - 1) + src) / len;
    });
  };
  ta.wma = (s, src, len) => {
    const w = take(s, src, len);
    if (!w) return NaN;
    let num = 0;
    for (let i = 0; i < w.length; i++) num += w[i] * (i + 1);
    return num / ((w.length * (w.length + 1)) / 2);
  };
  ta.vwma = (s, src, len) => ta.sma(sub(s, 'a'), src * $.volume, len) / ta.sma(sub(s, 'b'), $.volume, len);
  ta.swma = (s, src) => {
    const d = push(s, 'w', src);
    return (back(d, 3) + 2 * back(d, 2) + 2 * back(d, 1) + back(d, 0)) / 6;
  };
  ta.hma = (s, src, len) => {
    const raw = 2 * ta.wma(sub(s, 'h'), src, Math.floor(len / 2)) - ta.wma(sub(s, 'f'), src, len);
    return ta.wma(sub(s, 'o'), raw, Math.floor(Math.sqrt(len)));
  };
  ta.alma = (s, src, len, offset = 0.85, sigma = 6, floor = false) => {
    const w = take(s, src, len);
    if (!w) return NaN;
    let m = offset * (len - 1);
    if (floor) m = Math.floor(m);
    const d = len / sigma;
    let norm = 0;
    let acc = 0;
    for (let i = 0; i < w.length; i++) {
      const weight = Math.exp(-((i - m) ** 2) / (2 * d * d));
      norm += weight;
      acc += weight * w[i];
    }
    return acc / norm;
  };
  ta.linreg = (s, src, len, offset = 0) => {
    const w = take(s, src, len);
    if (!w) return NaN;
    const n = w.length;
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    for (let i = 0; i < n; i++) { sx += i; sy += w[i]; sxy += i * w[i]; sxx += i * i; }
    const slope = n === 1 ? 0 : (n * sxy - sx * sy) / (n * sxx - sx * sx);
    return (sy - slope * sx) / n + slope * (n - 1 - offset);
  };

  ta.variance = (s, src, len, biased = true) => { const w = take(s, src, len); return w ? variance(w, biased) : NaN; };
  ta.stdev = (s, src, len, biased = true) => Math.sqrt(ta.variance(s, src, len, biased));
  ta.dev = (s, src, len) => {
    const w = take(s, src, len);
    if (!w) return NaN;
    const m = mean(w);
    return mean(w.map((v) => Math.abs(v - m)));
  };
  ta.median = (s, src, len) => {
    const w = take(s, src, len);
    if (!w) return NaN;
    const o = sorted(w);
    const mid = o.length >> 1;
    return o.length % 2 ? o[mid] : (o[mid - 1] + o[mid]) / 2;
  };
  ta.mode = (s, src, len) => {
    const w = take(s, src, len);
    if (!w) return NaN;
    let best = NaN;
    let count = 0;
    for (const v of sorted(w)) {
      const c = w.filter((x) => x === v).length;
      if (c > count) { best = v; count = c; }
    }
    return best;
  };
  ta.range = (s, src, len) => { const w = take(s, src, len); return w ? Math.max(...w) - Math.min(...w) : NaN; };
  ta.percentrank = (s, src, len) => {
    const d = push(s, 'w', src);
    if (d.length <= len) return NaN;
    let count = 0;
    for (let i = 1; i <= len; i++) if (back(d, i) <= src) count++;
    return (count / len) * 100;
  };
  ta.percentile_nearest_rank = (s, src, len, pct) => {
    const w = take(s, src, len);
    return w ? sorted(w)[Math.max(Math.ceil((pct / 100) * w.length) - 1, 0)] : NaN;
  };
  ta.percentile_linear_interpolation = (s, src, len, pct) => {
    const w = take(s, src, len);
    return w ? interpolate(sorted(w), pct) : NaN;
  };
  ta.correlation = (s, a, b, len) => {
    const x = push(s, 'x', a);
    const y = push(s, 'y', b);
    if (x.length < len) return NaN;
    const wx = x.slice(-len);
    const wy = y.slice(-len);
    const mx = mean(wx);
    const my = mean(wy);
    let num = 0, dx = 0, dy = 0;
    for (let i = 0; i < wx.length; i++) {
      num += (wx[i] - mx) * (wy[i] - my);
      dx += (wx[i] - mx) ** 2;
      dy += (wy[i] - my) ** 2;
    }
    return num / Math.sqrt(dx * dy);
  };

  // highest(source, length) / highest(length)
  const extreme = (s, args, defaultSeries, better) => {
    const [src = $[defaultSeries], len] = args.length === 1 ? [undefined, args[0]] : args;
    const d = push(s, 'w', src);
    if (!(len >= 1) || d.length < len) return { value: NaN, offset: NaN };
    let value = NaN;
    let offset = 0;
    for (let i = 0; i < len; i++) {
      const v = back(d, i);
      if (!isNa(v) && (isNa(value) || better(v, value))) { value = +v; offset = i; }
    }
    return { value, offset: offset === 0 ? 0 : -offset };
  };
  ta.highest = (s, ...args) => extreme(s, args, 'high', (a, b) => a > b).value;
  ta.lowest = (s, ...args) => extreme(s, args, 'low', (a, b) => a < b).value;
  ta.highestbars = (s, ...args) => extreme(s, args, 'high', (a, b) => a > b).offset;
  ta.lowestbars = (s, ...args) => extreme(s, args, 'low', (a, b) => a < b).offset;
  ta.max = (s, src) => recur(s, (prev) => (isNa(prev) ? +src : isNa(src) ? prev : Math.max(prev, src)));
  ta.min = (s, src) => recur(s, (prev) => (isNa(prev) ? +src : isNa(src) ? prev : Math.min(prev, src)));

  ta.change = (s, src, len = 1) => {
    const d = push(s, 'w', src);
    const old = back(d, len);
    if (typeof src === 'boolean') return d.length > len && old !== src;
    return src - old;
  };
  ta.mom = (s, src, len) => src - back(push(s, 'w', src), len);
  ta.roc = (s, src, len) => { const old = back(push(s, 'w', src), len); return (100 * (src - old)) / old; };
  ta.rising = (s, src, len) => {
    const d = push(s, 'w', src);
    if (d.length <= len) return false;
    for (let i = 1; i <= len; i++) if (!(src > back(d, i))) return false;
    return true;
  };
  ta.falling = (s, src, len) => {
    const d = push(s, 'w', src);
    if (d.length <= len) return false;
    for (let i = 1; i <= len; i++) if (!(src < back(d, i))) return false;
    return true;
  };

  const pair = (s, a, b) => {
    const x = push(s, 'x', a);
    const y = push(s, 'y', b);
    return { up: a > b && back(x, 1) <= back(y, 1), down: a < b && back(x, 1) >= back(y, 1) };
  };
  ta.crossover = (s, a, b) => pair(s, a, b).up;
  ta.crossunder = (s, a, b) => pair(s, a, b).down;
  ta.cross = (s, a, b) => { const p = pair(s, a, b); return p.up || p.down; };

  ta.cum = (s, src) => recur(s, (prev) => $.nz(prev) + $.nz(+src));
  ta.barssince = (s, cond) => recur(s, (prev) => (cond && !isNa(cond) ? 0 : prev + 1));
  ta.valuewhen = (s, cond, src, occurrence) => {
    const hits = s.hits ?? (s.hits = []);
    if (hits.length && hits[hits.length - 1].bar === $.bar) hits.pop();
    if (cond && !isNa(cond)) hits.push({ bar: $.bar, value: src });
    const hit = hits[hits.length - 1 - occurrence];
    return hit ? hit.value : NaN;
  };

  ta.tr = (s, handleNa = false) => {
    const prevClose = $.series('close', 1);
    if (isNa(prevClose)) return handleNa ? $.high - $.low : NaN;
    return Math.max($.high - $.low, Math.abs($.high - prevClose), Math.abs($.low - prevClose));
  };
  ta.atr = (s, len) => ta.rma(s, ta.tr(null, true), len);

  ta.rsi = (s, src, len) => {
    const change = src - back(push(s, 'src', src), 1);
    const up = ta.rma(sub(s, 'u'), Math.max(change, 0), len);
    const down = ta.rma(sub(s, 'd'), Math.max(-change, 0), len);
    if (isNa(up) || isNa(down)) return NaN;
    return down === 0 ? 100 : up === 0 ? 0 : 100 - 100 / (1 + up / down);
  };
  ta.macd = (s, src, fast, slow, signal) => {
    const line = ta.ema(sub(s, 'f'), src, fast) - ta.ema(sub(s, 's'), src, slow);
    const sig = ta.ema(sub(s, 'g'), line, signal);
    return [line, sig, line - sig];
  };
  ta.bb = (s, src, len, mult) => {
    const basis = ta.sma(sub(s, 'm'), src, len);
    const dev = mult * ta.stdev(sub(s, 'd'), src, len);
    return [basis, basis + dev, basis - dev];
  };
  ta.bbw = (s, src, len, mult) => { const [m, u, l] = ta.bb(s, src, len, mult); return (u - l) / m; };
  ta.kc = (s, src, len, mult, useTrueRange = true) => {
    const basis = ta.ema(sub(s, 'm'), src, len);
    const range = useTrueRange ? ta.tr(null, true) : $.high - $.low;
    const dev = mult * ta.ema(sub(s, 'r'), range, len);
    return [basis, basis + dev, basis - dev];
  };
  ta.kcw = (s, src, len, mult, useTrueRange = true) => {
    const [m, u, l] = ta.kc(s, src, len, mult, useTrueRange);
    return (u - l) / m;
  };
  ta.stoch = (s, src, high, low, len) => {
    const hh = ta.highest(sub(s, 'h'), high, len);
    const ll = ta.lowest(sub(s, 'l'), low, len);
    return (100 * (src - ll)) / (hh - ll);
  };
  ta.wpr = (s, len) => {
    const hh = ta.highest(sub(s, 'h'), $.high, len);
    const ll = ta.lowest(sub(s, 'l'), $.low, len);
    return (100 * ($.close - hh)) / (hh - ll);
  };
  ta.cci = (s, src, len) => (src - ta.sma(sub(s, 'm'), src, len)) / (0.015 * ta.dev(sub(s, 'd'), src, len));
  ta.cmo = (s, src, len) => {
    const change = src - back(push(s, 'src', src), 1);
    const up = math.sum(sub(s, 'u'), Math.max(change, 0), len);
    const down = math.sum(sub(s, 'd'), Math.max(-change, 0), len);
    return (100 * (up - down)) / (up + down);
  };
  ta.cog = (s, src, len) => {
    const w = take(s, src, len);
    if (!w) return NaN;
    let num = 0;
    for (let i = 0; i < w.length; i++) num += w[w.length - 1 - i] * (i + 1);
    return -num / total(w);
  };
  ta.mfi = (s, src, len) => {
    const change = src - back(push(s, 'src', src), 1);
    const up = math.sum(sub(s, 'u'), $.volume * (change <= 0 ? 0 : src), len);
    const down = math.sum(sub(s, 'd'), $.volume * (change >= 0 ? 0 : src), len);
    return 100 - 100 / (1 + up / down);
  };
  ta.tsi = (s, src, short, long) => {
    const change = src - back(push(s, 'src', src), 1);
    const num = ta.ema(sub(s, 'a'), ta.ema(sub(s, 'b'), change, long), short);
    const den = ta.ema(sub(s, 'c'), ta.ema(sub(s, 'd'), Math.abs(change), long), short);
    return num / den;
  };
  ta.dmi = (s, diLength, adxSmoothing) => {
    const up = $.high - $.series('high', 1);
    const down = $.series('low', 1) - $.low;
    const plusDM = isNa(up) ? NaN : up > down && up > 0 ? up : 0;
    const minusDM = isNa(down) ? NaN : down > up && down > 0 ? down : 0;
    const range = ta.rma(sub(s, 't'), ta.tr(null, false), diLength);
    const plus = $.fixnan(sub(s, 'fp'), (100 * ta.rma(sub(s, 'p'), plusDM, diLength)) / range);
    const minus = $.fixnan(sub(s, 'fm'), (100 * ta.rma(sub(s, 'm'), minusDM, diLength)) / range);
    const sum = plus + minus;
    const adx = 100 * ta.rma(sub(s, 'x'), Math.abs(plus - minus) / (sum === 0 ? 1 : sum), adxSmoothing);
    return [plus, minus, adx];
  };
  ta.supertrend = (s, factor, atrPeriod) => {
    const atr = ta.atr(sub(s, 'atr'), atrPeriod);
    const prevClose = $.series('close', 1);
    const state = recur(sub(s, 'st'), (prev) => {
      const p = isNa(prev) ? { upper: NaN, lower: NaN, atr: NaN, value: NaN } : prev;
      let upper = $.hl2 + factor * atr;
      let lower = $.hl2 - factor * atr;
      lower = lower > $.nz(p.lower) || prevClose < $.nz(p.lower) ? lower : $.nz(p.lower);
      upper = upper < $.nz(p.upper) || prevClose > $.nz(p.upper) ? upper : $.nz(p.upper);
      let direction;
      if (isNa(p.atr)) direction = 1;
      else if (p.value === p.upper) direction = $.close > upper ? -1 : 1;
      else direction = $.close < lower ? 1 : -1;
      return { upper, lower, atr, direction, value: direction === -1 ? lower : upper };
    });
    return isNa(atr) ? [NaN, state.direction] : [state.value, state.direction];
  };
  ta.sar = (s, start, inc, max) => {
    const state = recur(s, (prev) => {
      if ($.bar === 0) return NaN;
      const h1 = $.series('high', 1), l1 = $.series('low', 1);
      if (isNa(prev)) {
        const long = $.close > $.series('close', 1);
        return { long, sar: long ? l1 : h1, ep: long ? $.high : $.low, af: start };
      }
      let { long, sar, ep, af } = prev;
      sar += af * (ep - sar);
      const h2 = $.nz($.series('high', 2), h1), l2 = $.nz($.series('low', 2), l1);
      sar = long ? Math.min(sar, l1, l2) : Math.max(sar, h1, h2);
      if (long ? $.low < sar : $.high > sar) {
        return { long: !long, sar: ep, ep: long ? $.low : $.high, af: start };
      }
      if (long ? $.high > ep : $.low < ep) {
        ep = long ? $.high : $.low;
        af = Math.min(af + inc, max);
      }
      return { long, sar, ep, af };
    });
    return isNa(state) ? NaN : state.sar;
  };

  // pivothigh(left, right) / pivothigh(source, left, right)
  const pivot = (s, args, defaultSeries, beats) => {
    const [src = $[defaultSeries], left, right] = args.length === 2 ? [undefined, ...args] : args;
    const d = push(s, 'w', src);
    if (d.length < left + right + 1) return NaN;
    const v = back(d, right);
    if (isNa(v)) return NaN;
    for (let i = 0; i <= left + right; i++) {
      if (i === right) continue;
      const other = back(d, i);
      // Ties are allowed on the left only, so a flat top reports one pivot.
      if (i < right ? !beats(v, other) : beats(other, v)) return NaN;
    }
    return v;
  };
  ta.pivothigh = (s, ...args) => pivot(s, args, 'high', (a, b) => a > b);
  ta.pivotlow = (s, ...args) => pivot(s, args, 'low', (a, b) => a < b);

  ta.obv = (s) => ta.cum(s, Math.sign($.close - $.series('close', 1)) * $.volume);
  ta.accdist = (s) => ta.cum(s, (($.close - $.low - ($.high - $.close)) / ($.high - $.low)) * $.volume);
  ta.iii = () => (2 * $.close - $.high - $.low) / (($.high - $.low) * $.volume);
  ta.wvad = () => (($.close - $.open) / ($.high - $.low)) * $.volume;
  ta.wad = (s) => {
    const prev = $.series('close', 1);
    const gain = $.close > prev ? $.close - Math.min($.low, prev)
      : $.close < prev ? $.close - Math.max($.high, prev) : 0;
    return ta.cum(s, gain);
  };
  // Positive / negative volume index: moves only when volume rose / fell.
  const volumeIndex = (s, moves) => {
    const close = $.series('close', 1);
    if (s.bar !== $.bar) { s.prev = s.value ?? 1; s.bar = $.bar; }
    const change = moves($.volume, $.series('volume', 1)) ? ($.close - close) / close : 0;
    s.value = s.prev * (1 + (isNa(change) ? 0 : change));
    return s.value;
  };
  ta.pvi = (s) => volumeIndex(s, (now, before) => now > before);
  ta.nvi = (s) => volumeIndex(s, (now, before) => now < before);
  ta.pvt = (s) => {
    const prev = $.series('close', 1);
    return ta.cum(s, (($.close - prev) / prev) * $.volume);
  };
  ta.vwap = (s, src = $.hlc3, anchor) => {
    const day = Math.floor($.time / 86400000);
    const reset = anchor === undefined ? s.day !== day : Boolean(anchor);
    s.day = day;
    const acc = recur(sub(s, 'a'), (prev) => {
      const base = reset || isNa(prev) ? { pv: 0, v: 0 } : prev;
      return { pv: base.pv + src * $.volume, v: base.v + $.volume };
    });
    return acc.pv / acc.v;
  };
  $.ta = ta;

  $.fixnan = (s, v) => recur(s, (prev) => (isNa(v) ? prev : v));

  // --- math.* ---------------------------------------------------------------

  const math = {
    pi: Math.PI, e: Math.E, phi: 1.618033988749895, rphi: 0.618033988749895,
    abs: Math.abs, ceil: Math.ceil, floor: Math.floor, sign: Math.sign, sqrt: Math.sqrt,
    pow: Math.pow, exp: Math.exp, log: Math.log, log10: Math.log10, sin: Math.sin,
    cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
    max: (...v) => Math.max(...v),
    min: (...v) => Math.min(...v),
    avg: (...v) => total(v.map(Number)) / v.length,
    todegrees: (r) => (r * 180) / Math.PI,
    toradians: (d) => (d * Math.PI) / 180,
    round: (v, precision) => {
      if (precision === undefined) return Math.sign(v) * Math.round(Math.abs(v));
      const f = 10 ** precision;
      return (Math.sign(v) * Math.round(Math.abs(v) * f * (1 + Number.EPSILON))) / f;
    },
    round_to_mintick: (v) => +(Math.round(v / $.mintick) * $.mintick).toFixed(10),
    random: (min = 0, max = 1) => min + Math.random() * (max - min),
    sum: (s, src, len) => { const w = take(s, src, len, 'sum'); return w ? total(w) : NaN; },
  };
  $.math = math;

  // --- Strings --------------------------------------------------------------

  const formatNumber = (value, pattern) => {
    if (isNa(value)) return 'NaN';
    if (pattern === 'mintick') pattern = $.mintick >= 1 ? '#' : `#.${'0'.repeat(Math.round(-Math.log10($.mintick)))}`;
    if (pattern === 'percent') pattern = '#.##%';
    if (pattern === 'volume') {
      const a = Math.abs(value);
      const [div, suffix] = a >= 1e9 ? [1e9, 'B'] : a >= 1e6 ? [1e6, 'M'] : a >= 1e3 ? [1e3, 'K'] : [1, ''];
      return `${+(value / div).toFixed(3)}${suffix}`;
    }
    const m = /^([^#0,.]*)([#0,]*)(\.[#0]*)?(.*)$/.exec(pattern);
    const [, prefix, intPart, decPart = '', suffix] = m;
    const decimals = Math.max(decPart.length - 1, 0);
    const required = (decPart.match(/0/g) || []).length;
    let [whole, fraction = ''] = Math.abs(value).toFixed(decimals).split('.');
    while (fraction.length > required && fraction.endsWith('0')) fraction = fraction.slice(0, -1);
    whole = whole.padStart((intPart.match(/0/g) || []).length, '0');
    if (intPart.includes(',')) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const negative = value < 0 && /[1-9]/.test(whole + fraction) ? '-' : '';
    return `${negative}${prefix}${whole}${fraction ? `.${fraction}` : ''}${suffix}`;
  };

  const str = {
    tostring: (v, format) => {
      if (Array.isArray(v)) return `[${v.map((x) => str.tostring(x, format)).join(', ')}]`;
      if (typeof v === 'number') return format === undefined ? (isNa(v) ? 'NaN' : String(+v.toFixed(10))) : formatNumber(v, format);
      return isNa(v) ? 'NaN' : String(v);
    },
    format: (template, ...args) =>
      String(template).replace(/\{(\d+)(?:,\s*(\w+))?(?:,\s*([^}]+))?\}/g, (match, i, type, pattern) => {
        const v = args[+i];
        if (v === undefined) return match;
        if (type === 'number') {
          const named = { integer: '#,###', currency: '$#,##0.00', percent: '#%' };
          return formatNumber(type && pattern === 'percent' ? v * 100 : v, named[pattern] ?? pattern ?? '#.###');
        }
        if (type === 'date' || type === 'time') return str.format_time(v, pattern);
        return typeof v === 'number' ? formatNumber(v, '#.###') : str.tostring(v);
      }),
    format_time: (t, format = "yyyy-MM-dd'T'HH:mm:ssZ", tz) => {
      if (isNa(t)) return 'NaN';
      const p = parts(t, tz);
      const pad = (v, n = 2) => String(v).padStart(n, '0');
      const map = {
        yyyy: p.year, yy: pad(p.year % 100), MM: pad(p.month), M: p.month, dd: pad(p.day), d: p.day,
        HH: pad(p.hour), H: p.hour, hh: pad(p.hour % 12 || 12), mm: pad(p.minute), ss: pad(p.second),
        a: p.hour < 12 ? 'AM' : 'PM', Z: '+0000',
      };
      return format.replace(/'([^']*)'|yyyy|yy|MM|M|dd|d|HH|H|hh|mm|ss|a|Z/g, (m, quoted) => (quoted !== undefined ? quoted : map[m]));
    },
    length: (s) => (isNa(s) ? NaN : s.length),
    contains: (s, t) => !isNa(s) && s.includes(t),
    pos: (s, t) => { const i = isNa(s) ? -1 : s.indexOf(t); return i < 0 ? NaN : i; },
    substring: (s, from, to) => (isNa(s) ? s : s.substring(from, to)),
    upper: (s) => (isNa(s) ? s : s.toUpperCase()),
    lower: (s) => (isNa(s) ? s : s.toLowerCase()),
    split: (s, sep) => (isNa(s) ? [] : s.split(sep)),
    startswith: (s, t) => !isNa(s) && s.startsWith(t),
    endswith: (s, t) => !isNa(s) && s.endsWith(t),
    replace: (s, target, replacement, occurrence = 0) => {
      let i = -1;
      for (let n = 0; n <= occurrence; n++) {
        i = s.indexOf(target, i + 1);
        if (i < 0) return s;
      }
      return s.slice(0, i) + replacement + s.slice(i + target.length);
    },
    replace_all: (s, target, replacement) => (isNa(s) ? s : s.split(target).join(replacement)),
    tonumber: (s) => (isNa(s) || String(s).trim() === '' ? NaN : Number(s)),
    trim: (s) => (isNa(s) ? '' : s.trim()),
    repeat: (s, count, separator = '') => (isNa(s) ? s : Array(Math.max(count, 0)).fill(s).join(separator)),
    match: (s, regex) => (isNa(s) ? '' : (s.match(new RegExp(regex)) || [''])[0]),
  };
  $.str = str;
  $.string = str;

  // --- Time -----------------------------------------------------------------

  const formatters = new Map();
  function parts(t, tz = $.syminfo.timezone) {
    let shift = 0;
    const offset = /^(?:UTC|GMT)([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(tz);
    if (offset) shift = (offset[1] === '-' ? -1 : 1) * (+offset[2] * 60 + +(offset[3] || 0)) * 60000;
    if (offset || /^(Etc\/)?(UTC|GMT)$|^exchange$/i.test(tz)) {
      const d = new Date(t + shift);
      return {
        year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(),
        hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds(), weekday: d.getUTCDay() + 1,
      };
    }
    let fmt = formatters.get(tz);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short',
      });
      formatters.set(tz, fmt);
    }
    const p = {};
    for (const { type, value } of fmt.formatToParts(t)) p[type] = value;
    return {
      year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute, second: +p.second,
      weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) + 1,
    };
  }
  const timeField = (name) => (t = $.time, tz) => (isNa(t) ? NaN : parts(t, tz)[name]);
  $.year = timeField('year');
  $.month = timeField('month');
  $.dayofmonth = timeField('day');
  $.hour = timeField('hour');
  $.minute = timeField('minute');
  $.second = timeField('second');
  $.dayofweek = Object.assign(timeField('weekday'), {
    sunday: 1, monday: 2, tuesday: 3, wednesday: 4, thursday: 5, friday: 6, saturday: 7,
  });
  $.weekofyear = (t = $.time, tz) => {
    const p = parts(t, tz);
    const d = new Date(Date.UTC(p.year, p.month - 1, p.day));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
  };
  $.timestamp = (...args) => {
    if (args.length === 1) return Date.parse(args[0]);
    const tz = typeof args[0] === 'string' ? args.shift() : undefined;
    const [y, mo, d, h = 0, mi = 0, s = 0] = args;
    const utc = Date.UTC(y, mo - 1, d, h, mi, s);
    if (Number.isNaN(utc)) return NaN;
    const p = parts(utc, tz);
    return utc - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - utc);
  };

  const seconds = (tf) => {
    if (isNa(tf) || tf === '') return $.chartSeconds;
    const m = /^(\d*)([SHDWM]?)$/.exec(String(tf).toUpperCase());
    if (!m) return NaN;
    const unit = { '': 60, S: 1, H: 3600, D: 86400, W: 604800, M: 2628003 }[m[2]];
    return (m[1] ? +m[1] : 1) * unit;
  };
  // Index of the `tf` period that contains time `t`.
  const bucket = (t, tf) => {
    const unit = /[WM]$/.exec(String(tf).toUpperCase())?.[0];
    const count = parseInt(tf, 10) || 1;
    if (unit === 'M') {
      const d = new Date(t);
      return Math.floor((d.getUTCFullYear() * 12 + d.getUTCMonth()) / count);
    }
    // 1970-01-01 was a Thursday; weeks start on Monday.
    if (unit === 'W') return Math.floor((t + 3 * 86400000) / (seconds(tf) * 1000));
    return Math.floor(t / (seconds(tf) * 1000));
  };
  const periodName = (s) => {
    if (s < 60) return `${Math.max(Math.round(s), 1)}S`;
    if (s < 86400) return String(Math.round(s / 60));
    if (s < 604800) return `${Math.round(s / 86400)}D`.replace(/^1D$/, 'D');
    if (s < 2419200) return `${Math.round(s / 604800)}W`.replace(/^1W$/, 'W');
    return `${Math.round(s / 2628003)}M`.replace(/^1M$/, 'M');
  };

  $.timeframe = {
    in_seconds: seconds,
    from_seconds: periodName,
    change: (tf) => $.bar > 0 && bucket($.time, tf) !== bucket($.bars.time[$.bar - 1], tf),
  };

  // Opening time of the `tf` bar containing the current bar, na outside `session`.
  $.time_of = (tf, session, tz) => {
    if (session) {
      const [hours, days] = String(session).split(':');
      const p = parts($.time, tz);
      const now = p.hour * 60 + p.minute;
      const inside = hours.split(',').some((range) => {
        const m = /^(\d\d)(\d\d)-(\d\d)(\d\d)$/.exec(range);
        if (!m) return true;
        const from = +m[1] * 60 + +m[2];
        const to = +m[3] * 60 + +m[4];
        return from < to ? now >= from && now < to : now >= from || now < to;
      });
      if (!inside || (days && !days.includes(String(p.weekday)))) return NaN;
    }
    let i = $.bar;
    while (i > 0 && !isNa(tf) && tf !== '' && bucket($.bars.time[i - 1], tf) === bucket($.time, tf)) i--;
    return isNa(tf) || tf === '' ? $.time : $.bars.time[i];
  };

  // --- Colors ---------------------------------------------------------------

  const hex = (v) => Math.round(Math.min(Math.max(v, 0), 255)).toString(16).padStart(2, '0').toUpperCase();
  const channel = (c, i) => (isNa(c) ? NaN : parseInt(c.slice(1 + i * 2, 3 + i * 2) || 'FF', 16));
  const rgb = (r, g, b, transp = 0) =>
    `#${hex(r)}${hex(g)}${hex(b)}${transp > 0 ? hex(255 * (1 - $.nz(transp) / 100)) : ''}`;
  const color = {
    new: (c, transp = 0) => (isNa(c) ? c : rgb(channel(c, 0), channel(c, 1), channel(c, 2), transp)),
    rgb,
    r: (c) => channel(c, 0),
    g: (c) => channel(c, 1),
    b: (c) => channel(c, 2),
    t: (c) => Math.round(100 - (channel(c, 3) / 255) * 100),
    from_gradient: (value, low, high, from, to) => {
      if (isNa(value)) return NaN;
      const f = Math.min(Math.max((value - low) / (high - low || 1), 0), 1);
      const mix = (i) => channel(from, i) + (channel(to, i) - channel(from, i)) * f;
      return rgb(mix(0), mix(1), mix(2), 100 - (mix(3) / 255) * 100);
    },
    aqua: '#00BCD4', black: '#363A45', blue: '#2962FF', fuchsia: '#E040FB', gray: '#787B86',
    green: '#4CAF50', lime: '#00E676', maroon: '#880E4F', navy: '#311B92', olive: '#808000',
    orange: '#FF9800', purple: '#9C27B0', red: '#FF5252', silver: '#B2B5BE', teal: '#00897B',
    white: '#FFFFFF', yellow: '#FFEB3B',
  };
  $.color = color;

  // --- Inputs, plots, alerts ------------------------------------------------

  const input = (defval, title) => {
    const overrides = $.options.inputs ?? {};
    return Object.hasOwn(overrides, title) && overrides[title] !== undefined ? overrides[title] : defval;
  };
  for (const kind of ['int', 'float', 'bool', 'string', 'symbol', 'timeframe', 'session', 'color', 'price', 'time', 'text_area', 'enum']) {
    input[kind] = input;
  }
  // The script passes the default source as this bar's value; an override names
  // another built-in series such as "hl2".
  input.source = (defval, title) => {
    const overrides = $.options.inputs ?? {};
    const name = Object.hasOwn(overrides, title) ? overrides[title] : undefined;
    return typeof name === 'string' && Object.hasOwn($, name) ? $[name] : defval;
  };
  $.input = input;

  // One output series per plot call site, keyed by its title.
  const outputFor = (bucketName, site, title, fallback, extra) => {
    let key = $.plotKeys[`${bucketName}:${site}`];
    if (key === undefined) {
      const base = typeof title === 'string' && title ? title : fallback;
      key = base;
      for (let n = 2; $.out[bucketName][key]; n++) key = `${base}_${n}`;
      $.plotKeys[`${bucketName}:${site}`] = key;
      $.out[bucketName][key] = { title: key, data: [], ...extra };
    }
    return $.out[bucketName][key];
  };

  $.plot = (site, series, title, color_, linewidth, style) => {
    const out = outputFor('plots', site, title, 'plot', { color: color_, linewidth, style });
    out.data[$.bar] = isNa(series) ? null : series;
    return out;
  };
  const shape = (site, series, title, style, location, color_, offset, text) => {
    const out = outputFor('plotshapes', site, title, 'shape', { style, location, color: color_, offset, text });
    out.data[$.bar] = Boolean(series) && !isNa(series);
    return out;
  };
  $.plotshape = shape;
  $.plotchar = (site, series, title, char, location, color_, offset, text) =>
    shape(site, series, title, char, location, color_, offset, text);
  $.plotarrow = (site, series, title) => $.plot(site, series, title);
  $.plotcandle = (site, open, high, low, close, title) => {
    const out = outputFor('candles', site, title, 'candle', {});
    out.data[$.bar] = { open, high, low, close };
    return out;
  };
  $.plotbar = $.plotcandle;
  $.bgcolor = (site, c, offset, editable, showLast, title) => {
    outputFor('bgcolors', site, title, 'bgcolor', {}).data[$.bar] = isNa(c) ? null : c;
  };
  $.barcolor = (site, c, offset, editable, showLast, title) => {
    outputFor('barcolors', site, title, 'barcolor', {}).data[$.bar] = isNa(c) ? null : c;
  };
  $.hline = (site, price, title, color_) => {
    const out = outputFor('hlines', site, title, 'hline', { color: color_ });
    out.price = price;
    return out;
  };
  $.fill = () => {};
  $.alert = Object.assign((message) => { $.out.alerts.push({ bar: $.bar, message }); }, {
    freq_all: 'all', freq_once_per_bar: 'once_per_bar', freq_once_per_bar_close: 'once_per_bar_close',
  });
  $.alertcondition = (condition, title, message) => {
    if (condition && !isNa(condition)) $.out.alerts.push({ bar: $.bar, title, message });
  };

  const log = (level) => (message, ...args) => {
    $.out.logs.push({ bar: $.bar, level, message: args.length ? str.format(message, ...args) : message });
  };
  $.log = { info: log('info'), warning: log('warning'), error: log('error') };
  $.runtime = {
    error: (message) => { throw new Error(`runtime.error: ${message}`); },
  };

  // --- Higher-timeframe data ------------------------------------------------

  const COLUMNS = ['open', 'high', 'low', 'close', 'volume', 'time', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'time_close'];
  $.setBar = (i) => {
    $.bar = i;
    for (const name of COLUMNS) $[name] = $.bars[name][i];
    $.bar_index = i;
    const last = i === $.last_bar_index;
    $.barstate = {
      isfirst: i === 0, islast: last, ishistory: true, isrealtime: false,
      isconfirmed: true, isnew: true, islastconfirmedhistory: last,
    };
  };

  const derive = (bars, i) => {
    const o = bars.open[i], h = bars.high[i], l = bars.low[i], c = bars.close[i];
    bars.hl2[i] = (h + l) / 2;
    bars.hlc3[i] = (h + l + c) / 3;
    bars.ohlc4[i] = (o + h + l + c) / 4;
    bars.hlcc4[i] = (h + l + c + c) / 4;
  };

  // request.security: evaluate `expression` on bars resampled to `tf`, with its
  // own indicator state. Without lookahead, a higher-timeframe value appears on
  // the chart bar that completes it.
  // Expressions that read script variables can only be evaluated on another
  // timeframe by running the whole script there. `$.script` builds an isolated
  // instance; its `capture` option records every request it evaluates directly.
  const runOn = (tf, bars) => {
    let captured = $.timeframeRuns.get(tf);
    if (!captured) {
      captured = new Map();
      const other = $.script();
      other.$.run(other.main, bars, { ...$.options, timeframe: tf, capture: captured });
      $.timeframeRuns.set(tf, captured);
    }
    return captured;
  };
  const copy = (value) => (Array.isArray(value) ? [...value] : value);

  $.security = (s, symbol, tf, expression, gaps, lookahead, usesVariables) => {
    if (symbol !== $.syminfo.tickerid && symbol !== $.syminfo.ticker && symbol !== '') {
      $.warn(`request.security: no data for symbol "${symbol}"; returning na`);
      const shape_ = expression(s.ctx ?? (s.ctx = new Context()));
      return Array.isArray(shape_) ? shape_.map(() => NaN) : NaN;
    }
    if (!(seconds(tf) > $.chartSeconds)) {
      const value = expression(s.ctx ?? (s.ctx = new Context()));
      if ($.options.capture) {
        let values = $.options.capture.get(s.key);
        if (!values) $.options.capture.set(s.key, values = []);
        values[$.bar] = copy(value);
      }
      return value;
    }

    if (!s.bars) {
      s.bars = Object.fromEntries(COLUMNS.map((c) => [c, []]));
      s.ctx = new Context();
      s.next = 0;
      s.groups = [];
      const time = $.bars.time;
      for (let i = 0; i < time.length; i++) {
        if (i === 0 || bucket(time[i], tf) !== bucket(time[i - 1], tf)) {
          s.groups.push({ start: i, end: i });
        } else {
          s.groups[s.groups.length - 1].end = i;
        }
      }
      for (const { start, end } of s.groups) {
        const k = s.bars.time.length;
        s.bars.open.push($.bars.open[start]);
        s.bars.high.push(Math.max(...$.bars.high.slice(start, end + 1)));
        s.bars.low.push(Math.min(...$.bars.low.slice(start, end + 1)));
        s.bars.close.push($.bars.close[end]);
        s.bars.volume.push(total($.bars.volume.slice(start, end + 1)));
        s.bars.time.push(time[start]);
        s.bars.time_close.push($.bars.time_close[end]);
        derive(s.bars, k);
      }
    }

    const chartBar = $.bar;
    let changed = false;
    while (s.next < s.groups.length) {
      const group = s.groups[s.next];
      if ((lookahead === 'lookahead_on' ? group.start : group.end) > chartBar) break;
      // The newest group may still be forming: it is complete only if the next
      // chart bar would start a new period.
      if (lookahead !== 'lookahead_on' && s.next === s.groups.length - 1 &&
        bucket($.bars.time_close[group.end], tf) === bucket($.bars.time[group.end], tf)) break;
      if (usesVariables) {
        s.value = runOn(tf, s.bars).get(s.key)?.[s.next] ?? s.value;
      } else {
        const chart = { bars: $.bars, last: $.last_bar_index };
        $.bars = s.bars;
        $.last_bar_index = s.groups.length - 1;
        $.setBar(s.next);
        s.value = copy(expression(s.ctx));
        $.bars = chart.bars;
        $.last_bar_index = chart.last;
        $.setBar(chartBar);
      }
      s.next++;
      changed = true;
    }
    if (s.value === undefined || (gaps === 'gaps_on' && !changed)) {
      // Nothing completed yet; evaluate once to learn the tuple arity.
      const probe = s.value ?? expression(new Context());
      return Array.isArray(probe) ? probe.map(() => NaN) : NaN;
    }
    return s.value;
  };

  // Lower-timeframe data is not available, so each chart bar holds one sample.
  $.security_lower_tf = (s, symbol, tf, expression) => {
    $.warn('request.security_lower_tf: no intrabar data; each bar holds a single sample');
    const value = expression(s.ctx ?? (s.ctx = new Context()));
    return Array.isArray(value) ? value.map((v) => [v]) : [value];
  };

  $.warn = (message) => {
    if (!$.out.warnings.includes(message)) $.out.warnings.push(message);
  };

  // --- Engine ---------------------------------------------------------------

  // Runs `main` once per bar. `data` holds equal-length arrays
  // { open, high, low, close, volume, time }; time is in milliseconds.
  $.run = (main, data = {}, options = {}) => {
    const close = Array.from(data.close ?? [], Number);
    const n = close.length;
    const column = (name, fallback) => (data[name] ? Array.from(data[name], Number) : fallback);
    const time = column('time', close.map((_, i) => i * 86400000));
    const bars = {
      open: column('open', close), high: column('high', close), low: column('low', close), close,
      volume: column('volume', new Array(n).fill(0)), time, hl2: [], hlc3: [], ohlc4: [], hlcc4: [],
    };
    const gaps = time.slice(1, 200).map((t, i) => t - time[i]).filter((g) => g > 0).sort((a, b) => a - b);
    $.chartSeconds = options.timeframe ? NaN : (gaps[gaps.length >> 1] ?? 86400000) / 1000;
    if (options.timeframe) $.chartSeconds = seconds(options.timeframe);
    bars.time_close = time.map((t) => t + $.chartSeconds * 1000);
    for (let i = 0; i < n; i++) derive(bars, i);

    const ticker = options.symbol ?? 'SYNTHETIC';
    $.syminfo = {
      tickerid: ticker, ticker: ticker.split(':').pop(), prefix: ticker.includes(':') ? ticker.split(':')[0] : '',
      mintick: 0.01, pointvalue: 1, currency: 'USD', basecurrency: '', type: 'stock', timezone: 'Etc/UTC',
      session: '24x7', description: ticker, ...options.syminfo,
    };
    $.mintick = $.syminfo.mintick;
    const period = options.timeframe ?? periodName($.chartSeconds);
    Object.assign($.timeframe, {
      period, main_period: period, multiplier: parseInt(period, 10) || 1,
      isseconds: period.endsWith('S'), isminutes: /^\d+$/.test(period), isintraday: $.chartSeconds < 86400,
      isdaily: period.endsWith('D'), isweekly: period.endsWith('W'), ismonthly: period.endsWith('M'),
      isdwm: $.chartSeconds >= 86400,
    });

    $.bars = bars;
    $.options = options;
    $.plotKeys = {};
    $.timeframeRuns = new Map();
    $.last_bar_index = n - 1;
    $.last_bar_time = time[n - 1];
    $.timenow = options.now ?? time[n - 1];
    $.out = {
      bars: n, plots: {}, plotshapes: {}, candles: {}, bgcolors: {}, barcolors: {}, hlines: {},
      alerts: [], logs: [], warnings: [], indicator: null, strategy: null, drawings: {},
    };
    for (const hook of $.resetHooks) hook();

    const root = new Context();
    for (let i = 0; i < n; i++) {
      $.setBar(i);
      for (const hook of $.beforeBar) hook();
      main(root);
      for (const hook of $.afterBar) hook();
    }

    // Every output series gets exactly one entry per bar.
    const fill = (group, empty) => {
      for (const series of Object.values($.out[group])) {
        if (!series.data) continue;
        for (let i = 0; i < n; i++) if (series.data[i] === undefined) series.data[i] = empty;
      }
    };
    for (const group of ['plots', 'candles', 'bgcolors', 'barcolors']) fill(group, null);
    fill('plotshapes', false);
    return $.out;
  };
  $.resetHooks = [];
  $.beforeBar = [];
  $.afterBar = [];

  return $;
}

function installObjects($) {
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

function installStrategy($) {
  const isNa = $.na;
  const has = (v) => v !== undefined && !isNa(v);
  let config, orders, open, closed, equityPeak, maxDrawdown;

  const reset = () => {
    config = { initial_capital: 1000000, default_qty_type: 'fixed', default_qty_value: 1, pyramiding: 1 };
    orders = new Map();
    open = [];
    closed = [];
    equityPeak = -Infinity;
    maxDrawdown = 0;
  };
  reset();

  const size = () => open.reduce((t, e) => t + e.qty * e.dir, 0);
  const netprofit = () => closed.reduce((t, c) => t + c.profit, 0);
  const openprofit = () => open.reduce((t, e) => t + e.dir * e.qty * ($.close - e.price), 0);
  const equity = () => config.initial_capital + netprofit() + openprofit();

  const commission = (qty, price) => {
    const value = config.commission_value ?? 0;
    if (config.commission_type === 'cash_per_order') return value;
    if (config.commission_type === 'cash_per_contract') return value * qty;
    return (qty * price * value) / 100;
  };

  const close = (trade, qty, price) => {
    const q = Math.min(qty, trade.qty);
    const fees = commission(q, price) + (trade.fees * q) / trade.qty;
    closed.push({
      entry_id: trade.id, direction: trade.dir, qty: q, entry_price: trade.price, exit_price: price,
      entry_bar_index: trade.bar, exit_bar_index: $.bar, entry_time: trade.time, exit_time: $.time,
      profit: trade.dir * q * (price - trade.price) - fees,
    });
    trade.fees -= (trade.fees * q) / trade.qty;
    trade.qty -= q;
    if (trade.qty <= 1e-12) open.splice(open.indexOf(trade), 1);
  };

  const quantity = (order, price) => {
    if (has(order.qty)) return order.qty;
    const v = config.default_qty_value;
    if (config.default_qty_type === 'percent_of_equity') return (equity() * v) / 100 / price;
    if (config.default_qty_type === 'cash') return v / price;
    return v;
  };

  const add = (id, dir, qty, price) =>
    open.push({ id, dir, qty, price, bar: $.bar, time: $.time, fees: commission(qty, price) });

  // Fill price for a buy/sell order on the current bar, or NaN if not reached.
  const fillPrice = (buy, limit, stop) => {
    if (!has(limit) && !has(stop)) return $.open;
    if (has(stop) && (buy ? $.high >= stop : $.low <= stop)) return buy ? Math.max($.open, stop) : Math.min($.open, stop);
    if (has(limit) && (buy ? $.low <= limit : $.high >= limit)) return buy ? Math.min($.open, limit) : Math.max($.open, limit);
    return NaN;
  };

  const fill = (order, price) => {
    if (order.kind === 'close') {
      for (const trade of [...open]) {
        if (order.from === null || trade.id === order.from) close(trade, trade.qty * order.fraction, price);
      }
      return;
    }
    let qty = quantity(order, price);
    const opposite = open.filter((t) => t.dir !== order.dir);
    if (order.kind === 'entry') {
      // An entry against the position reverses it.
      for (const trade of opposite) close(trade, trade.qty, price);
      if (open.length >= Math.max(config.pyramiding, 1)) return;
    } else {
      for (const trade of opposite) {
        const q = Math.min(qty, trade.qty);
        if (q <= 0) break;
        close(trade, q, price);
        qty -= q;
      }
    }
    if (qty > 0) add(order.id, order.dir, qty, price);
  };

  // Stop / limit / profit / loss exits attached to open trades.
  const runExit = (order) => {
    for (const trade of [...open]) {
      if (order.from !== null && trade.id !== order.from) continue;
      if (order.done.has(trade)) continue;
      const long = trade.dir === 1;
      const tick = $.mintick * trade.dir;
      const limit = has(order.limit) ? order.limit : has(order.profit) ? trade.price + order.profit * tick : NaN;
      const stop = has(order.stop) ? order.stop : has(order.loss) ? trade.price - order.loss * tick : NaN;
      let price = NaN;
      if (has(stop) && (long ? $.low <= stop : $.high >= stop)) price = long ? Math.min($.open, stop) : Math.max($.open, stop);
      else if (has(limit) && (long ? $.high >= limit : $.low <= limit)) price = long ? Math.max($.open, limit) : Math.min($.open, limit);
      if (isNa(price)) continue;
      const qty = has(order.qty) ? order.qty : (trade.qty * (order.qty_percent ?? 100)) / 100;
      close(trade, qty, price);
      order.done.add(trade);
    }
  };

  const process = () => {
    for (const [key, order] of orders) {
      if (order.kind === 'exit') { runExit(order); continue; }
      const price = order.kind === 'close' ? $.open : fillPrice(order.dir === 1, order.limit, order.stop);
      if (isNa(price)) continue;
      orders.delete(key);
      fill(order, price);
    }
  };

  $.resetHooks.push(reset);
  $.beforeBar.push(() => { if ($.out.strategy) process(); });
  $.afterBar.push(() => {
    if (!$.out.strategy) return;
    if (config.process_orders_on_close) {
      for (const [key, order] of orders) {
        if (order.kind === 'exit' || has(order.limit) || has(order.stop)) continue;
        orders.delete(key);
        fill(order, $.close);
      }
    }
    equityPeak = Math.max(equityPeak, equity());
    maxDrawdown = Math.max(maxDrawdown, equityPeak - equity());
    Object.assign($.out.strategy, {
      initial_capital: config.initial_capital, equity: equity(), netprofit: netprofit(), openprofit: openprofit(),
      max_drawdown: maxDrawdown, position_size: size(), closedtrades: closed, opentrades: open,
    });
  });

  // indicator() / strategy() declaration.
  $.declare = (type, options) => {
    if ($.bar !== 0 || $.out.indicator) return;
    $.out.indicator = { type, ...options };
    if (type === 'strategy') {
      for (const [k, v] of Object.entries(options)) if (v !== undefined) config[k] = v;
      $.out.strategy = {};
    }
  };

  const place = (key, order, when) => {
    if (when === false) return;
    orders.set(key, order);
  };
  const direction = (d) => (d === 'long' || d === true ? 1 : -1);

  const strategy = {
    long: 'long', short: 'short', fixed: 'fixed', cash: 'cash', percent_of_equity: 'percent_of_equity',
    commission: { percent: 'percent', cash_per_contract: 'cash_per_contract', cash_per_order: 'cash_per_order' },
    oca: { cancel: 'cancel', reduce: 'reduce', none: 'none' },
    direction: { all: 'all', long: 'long', short: 'short' },
    entry: (id, dir, qty, limit, stop, ocaName, ocaType, comment, alertMessage, disableAlert, when) =>
      place(`entry:${id}`, { kind: 'entry', id, dir: direction(dir), qty, limit, stop }, when),
    order: (id, dir, qty, limit, stop, ocaName, ocaType, comment, alertMessage, disableAlert, when) =>
      place(`order:${id}`, { kind: 'order', id, dir: direction(dir), qty, limit, stop }, when),
    close: (id, comment, qty, qtyPercent, alertMessage, immediately, disableAlert, when) => {
      const held = open.filter((t) => t.id === id);
      if (!held.length) return;
      const total = held.reduce((t, e) => t + e.qty, 0);
      const fraction = has(qty) ? Math.min(qty / total, 1) : (qtyPercent ?? 100) / 100;
      place(`close:${id}`, { kind: 'close', from: id, fraction }, when);
    },
    close_all: (comment, alertMessage, immediately, disableAlert, when) => {
      if (open.length) place('close_all', { kind: 'close', from: null, fraction: 1 }, when);
    },
    exit: (id, fromEntry, qty, qtyPercent, profit, limit, loss, stop, trailPrice, trailPoints, trailOffset,
      ocaName, comment, commentProfit, commentLoss, commentTrailing, alertMessage, alertProfit, alertLoss,
      alertTrailing, disableAlert, when) => {
      if (has(trailPrice) || has(trailPoints)) $.warn('strategy.exit: trailing stops are not simulated');
      const key = `exit:${id}`;
      const previous = orders.get(key);
      place(key, {
        kind: 'exit', from: fromEntry || null, qty, qty_percent: qtyPercent, profit, limit, loss, stop,
        done: previous?.done ?? new WeakSet(),
      }, when);
    },
    cancel: (id) => { for (const kind of ['entry', 'order', 'exit']) orders.delete(`${kind}:${id}`); },
    cancel_all: () => orders.clear(),
  };

  const getters = {
    position_size: size,
    position_avg_price: () => {
      const qty = open.reduce((t, e) => t + e.qty, 0);
      return qty ? open.reduce((t, e) => t + e.qty * e.price, 0) / qty : NaN;
    },
    netprofit,
    openprofit,
    equity,
    initial_capital: () => config.initial_capital,
    grossprofit: () => closed.reduce((t, c) => t + Math.max(c.profit, 0), 0),
    grossloss: () => closed.reduce((t, c) => t + Math.max(-c.profit, 0), 0),
    wintrades: () => closed.filter((c) => c.profit > 0).length,
    losstrades: () => closed.filter((c) => c.profit < 0).length,
    eventrades: () => closed.filter((c) => c.profit === 0).length,
    max_drawdown: () => maxDrawdown,
  };
  for (const [name, get] of Object.entries(getters)) Object.defineProperty(strategy, name, { get, enumerable: true });

  // strategy.closedtrades is a count; strategy.closedtrades.profit(i) compiles
  // to strategy.closedtrades_profit(i).
  Object.defineProperty(strategy, 'closedtrades', { get: () => closed.length, enumerable: true });
  Object.defineProperty(strategy, 'opentrades', { get: () => open.length, enumerable: true });
  for (const field of ['entry_price', 'exit_price', 'entry_bar_index', 'exit_bar_index', 'entry_time', 'exit_time', 'profit', 'entry_id']) {
    strategy[`closedtrades_${field}`] = (i) => closed[i]?.[field] ?? NaN;
  }
  strategy.closedtrades_size = (i) => (closed[i] ? closed[i].qty * closed[i].direction : NaN);
  for (const [field, key] of [['entry_price', 'price'], ['entry_bar_index', 'bar'], ['entry_time', 'time'], ['entry_id', 'id']]) {
    strategy[`opentrades_${field}`] = (i) => open[i]?.[key] ?? NaN;
  }
  strategy.opentrades_size = (i) => (open[i] ? open[i].qty * open[i].dir : NaN);
  strategy.opentrades_profit = (i) => (open[i] ? open[i].dir * open[i].qty * ($.close - open[i].price) : NaN);

  $.strategy = strategy;
}

// One isolated instance of the script. Higher-timeframe requests build more.
function createScript() {
  const $ = createRuntime();
  installObjects($);
  installStrategy($);
  $.script = createScript;
  const { ta, math, str, array, map, matrix, color, line, box, label, linefill, polyline, table, chart, strategy, timeframe, input, log, runtime } = $;

  // Runs once per bar. $c holds the state of this call site.
  function main($c) {
    $.declare("indicator", { title: "Hyperfork Matrix", overlay: true, max_lines_count: 500, max_labels_count: 500 });
    let MAX_BAR_EXTENSION = 500;
    let group_pivots = "1. Pivot Points";
    let start_pivot_type = input.string("Auto", "Starting Pivot Type");
    let pivotA_time = input.time(0, "Pivot A Time");
    let pivotB_time = input.time(0, "Pivot B Time");
    let pivotC_time = input.time(0, "Pivot C Time");
    let show_pivot_labels = input.bool(true, "Show Pivot Labels");
    let labelColorH = input.color(color.lime, "High Pivot Color");
    let labelColorL = input.color(color.red, "Low Pivot Color");
    let pivot_label_size = input.string("Normal", "Size");
    let group_pitchfork = "2. Pitchfork Settings";
    let use_log = input.bool(false, "Logarithmic Scale");
    let pitchfork_type = input.string("Original", "Pitchfork Type");
    let extra_levels = input.int(0, "Extra Parallel Levels");
    let line_color = input.color(color.lime, "Pitchfork Color");
    let line_width = input.int(1, "Width");
    let line_style = input.string("Solid", "Style");
    let extend_dir = input.string("Right", "Extend Direction");
    let enable_price_range = input.bool(true, "Enable Price Range Filter");
    let price_range_min = input.float(0, "Price Range Min");
    let price_range_max = input.float(1000000, "Price Range Max");
    let group_action_reaction = "3. Action / Reaction Lines";
    let draw_type = input.string("Both", "Draw Action/Reaction Lines");
    let forward_count = input.int(0, "Forward Lines Offset");
    let backward_count = input.int(0, "Backward Lines Count");
    let action_color = input.color(color.aqua, "Action Lines Color");
    let action_width = input.int(1, "Width");
    let action_style = input.string("Dotted", "Style");
    let reaction_color = input.color("#FF8C69", "Reaction Lines Color");
    let reaction_width = input.int(1, "Width");
    let reaction_style = input.string("Dotted", "Style");
    let group_lattice = "4. Lattice";
    let draw_lattice = input.bool(false, "Draw Lattice");
    let lattice_pivot = input.string("A", "Select Pivot for Horizontal");
    let lattice_source = input.string("Pitchfork & Parallels", "Intersection Source");
    let lattice_color = input.color(color.white, "Lattice Color");
    let lattice_width = input.int(1, "Width");
    let lattice_style = input.string("Dotted", "Style");
    let $v1 = NaN;
    const $v2 = line_style;
    if ($v2 === "Solid") {
      $v1 = line.style_solid;
    } else if ($v2 === "Dashed") {
      $v1 = line.style_dashed;
    } else if ($v2 === "Dotted") {
      $v1 = line.style_dotted;
    }
    let pitch_style = $v1;
    let $v3 = NaN;
    const $v4 = reaction_style;
    if ($v4 === "Solid") {
      $v3 = line.style_solid;
    } else if ($v4 === "Dashed") {
      $v3 = line.style_dashed;
    } else if ($v4 === "Dotted") {
      $v3 = line.style_dotted;
    }
    let reaction_line_style = $v3;
    let $v5 = NaN;
    const $v6 = action_style;
    if ($v6 === "Solid") {
      $v5 = line.style_solid;
    } else if ($v6 === "Dashed") {
      $v5 = line.style_dashed;
    } else if ($v6 === "Dotted") {
      $v5 = line.style_dotted;
    }
    let action_line_style = $v5;
    let $v7 = NaN;
    const $v8 = lattice_style;
    if ($v8 === "Solid") {
      $v7 = line.style_solid;
    } else if ($v8 === "Dashed") {
      $v7 = line.style_dashed;
    } else if ($v8 === "Dotted") {
      $v7 = line.style_dotted;
    }
    let lattice_line_style = $v7;
    let $v9 = NaN;
    const $v10 = pivot_label_size;
    if ($v10 === "Tiny") {
      $v9 = "tiny";
    } else if ($v10 === "Small") {
      $v9 = "small";
    } else if ($v10 === "Normal") {
      $v9 = "normal";
    } else if ($v10 === "Large") {
      $v9 = "large";
    }
    let label_size = $v9;
    let pivotA_x = ta.valuewhen($c.state(0), ($.time === pivotA_time), $.bar_index, 0);
    let pivotB_x = ta.valuewhen($c.state(1), ($.time === pivotB_time), $.bar_index, 0);
    let pivotC_x = ta.valuewhen($c.state(2), ($.time === pivotC_time), $.bar_index, 0);
    let rawA_high = ta.valuewhen($c.state(3), ($.time === pivotA_time), $.high, 0);
    let rawA_low = ta.valuewhen($c.state(4), ($.time === pivotA_time), $.low, 0);
    let rawB_high = ta.valuewhen($c.state(5), ($.time === pivotB_time), $.high, 0);
    let rawB_low = ta.valuewhen($c.state(6), ($.time === pivotB_time), $.low, 0);
    let rawC_high = ta.valuewhen($c.state(7), ($.time === pivotC_time), $.high, 0);
    let rawC_low = ta.valuewhen($c.state(8), ($.time === pivotC_time), $.low, 0);
    let pivotA_type = NaN;
    let pivotB_type = NaN;
    let pivotC_type = NaN;
    if ((start_pivot_type === "Auto")) {
      let lhl_strength = ((rawB_high - rawA_low) + (rawB_high - rawC_low));
      let hlh_strength = ((rawA_high - rawB_low) + (rawC_high - rawB_low));
      if ((lhl_strength >= hlh_strength)) {
        pivotA_type = "Low";
        pivotB_type = "High";
        pivotC_type = "Low";
      } else {
        pivotA_type = "High";
        pivotB_type = "Low";
        pivotC_type = "High";
      }
    } else {
      pivotA_type = start_pivot_type;
      pivotB_type = ((start_pivot_type === "Low") ? "High" : "Low");
      pivotC_type = start_pivot_type;
    }
    let pivotA_raw = ((pivotA_type === "High") ? rawA_high : rawA_low);
    let pivotB_raw = ((pivotB_type === "High") ? rawB_high : rawB_low);
    let pivotC_raw = ((pivotC_type === "High") ? rawC_high : rawC_low);
    let pivotA_y = (use_log ? math.log(pivotA_raw) : pivotA_raw);
    let pivotB_y = (use_log ? math.log(pivotB_raw) : pivotB_raw);
    let pivotC_y = (use_log ? math.log(pivotC_raw) : pivotC_raw);
    let mid_x = ((pivotB_x + pivotC_x) / 2);
    let mid_y = ((pivotB_y + pivotC_y) / 2);
    let anchor_x = NaN;
    let anchor_y = NaN;
    const $v11 = pitchfork_type;
    if ($v11 === "Original") {
      anchor_x = pivotA_x;
      anchor_y = pivotA_y;
    } else if ($v11 === "Schiff") {
      anchor_x = pivotA_x;
      anchor_y = (pivotA_y + (0.5 * (pivotB_y - pivotA_y)));
    } else if ($v11 === "Modified Schiff") {
      anchor_x = (pivotA_x + (0.5 * (pivotB_x - pivotA_x)));
      anchor_y = (pivotA_y + (0.5 * (pivotB_y - pivotA_y)));
    }
    let slope_ml = ($.ne(mid_x, anchor_x) ? ((mid_y - anchor_y) / (mid_x - anchor_x)) : NaN);
    let slope_trans = ($.ne(pivotC_x, pivotB_x) ? ((pivotC_y - pivotB_y) / (pivotC_x - pivotB_x)) : NaN);
    let slope_action = ($.ne(pivotB_x, pivotA_x) ? ((pivotB_y - pivotA_y) / (pivotB_x - pivotA_x)) : NaN);
    let upper_x = pivotB_x;
    let upper_y = pivotB_y;
    let lower_x = pivotC_x;
    let lower_y = pivotC_y;
    if ((pivotB_y < pivotC_y)) {
      upper_x = pivotC_x;
      upper_y = pivotC_y;
      lower_x = pivotB_x;
      lower_y = pivotB_y;
    }
    function f_intersect_x($c, s1, px1, py1, s2, px2, py2) {
      return ((s1 === s2) ? NaN : ((((py2 - py1) + (s1 * px1)) - (s2 * px2)) / (s1 - s2)));
    }
    function f_line_y_at_bar($c, start_x, start_y, slope, bar_idx) {
      return (start_y + (slope * (bar_idx - start_x)));
    }
    function f_price_crossed_line($c, prev_price, curr_price, prev_line_y, curr_line_y) {
      return ((((!($.na(prev_price)) && !($.na(curr_price))) && !($.na(prev_line_y))) && !($.na(curr_line_y))) && (((prev_price < prev_line_y) && (curr_price >= curr_line_y)) || ((prev_price > prev_line_y) && (curr_price <= curr_line_y))));
    }
    function f_draw_line($c, start_x$2, start_y$2, col, wid, st, min_x, max_x, all_min_x) {
      let x1 = NaN;
      let y1 = NaN;
      let x2 = NaN;
      let y2 = NaN;
      let $result = NaN;
      const $v12 = extend_dir;
      if ($v12 === "Right") {
        x1 = start_x$2;
        y1 = start_y$2;
        x2 = max_x;
        y2 = (start_y$2 + (slope_ml * (x2 - x1)));
        let draw_y1 = (use_log ? math.exp(y1) : y1);
        let draw_y2 = (use_log ? math.exp(y2) : y2);
        $result = line.new(Math.trunc(math.round(x1)), draw_y1, Math.trunc(math.round(x2)), draw_y2, $.named({ extend: "right", color: col, width: wid, style: st }));
      } else if ($v12 === "Both") {
        x1 = math.max(min_x, all_min_x);
        y1 = (start_y$2 + (slope_ml * (x1 - start_x$2)));
        x2 = max_x;
        y2 = (start_y$2 + (slope_ml * (x2 - start_x$2)));
        let draw_y1$2 = (use_log ? math.exp(y1) : y1);
        let draw_y2$2 = (use_log ? math.exp(y2) : y2);
        $result = line.new(Math.trunc(math.round(x1)), draw_y1$2, Math.trunc(math.round(x2)), draw_y2$2, $.named({ extend: "both", color: col, width: wid, style: st }));
      }
      return $result;
    }
    function f_draw_tine($c, px, py, col$2, wid$2, st$2, min_x$2, max_x$2, all_min_x$2, slope_t) {
      let int_x = f_intersect_x($c.child(9), slope_t, pivotB_x, pivotB_y, slope_ml, px, py);
      let int_y = ($.na(int_x) ? NaN : ((slope_t * (int_x - pivotB_x)) + pivotB_y));
      let $result = NaN;
      if (!($.na(int_x))) {
        let draw_x = int_x;
        let draw_y = int_y;
        if ((int_x < 0)) {
          draw_x = 0;
          draw_y = (py + (slope_ml * (draw_x - px)));
        }
        $result = f_draw_line($c.child(10), draw_x, draw_y, col$2, wid$2, st$2, min_x$2, max_x$2, all_min_x$2);
      }
      return $result;
    }
    const drawn = $c.cell(11);
    if (!drawn.ready) {
      drawn.set(false);
    }
    let max_x$3 = ($.last_bar_index + MAX_BAR_EXTENSION);
    let min_x$3 = 0;
    let all_min_x$3 = math.min(anchor_x, math.min(pivotB_x, pivotC_x));
    let all_max_x = math.max(anchor_x, math.max(pivotB_x, pivotC_x));
    const effective_extra_upper = $c.cell(12);
    if (!effective_extra_upper.ready) {
      effective_extra_upper.set(0);
    }
    const effective_extra_lower = $c.cell(13);
    if (!effective_extra_lower.ready) {
      effective_extra_lower.set(0);
    }
    if (((!(drawn.v) && !($.na(anchor_x))) && !($.na(slope_ml)))) {
      drawn.set(true);
      if (show_pivot_labels) {
        let style_A = ((pivotA_type === "Low") ? label.style_label_up : label.style_label_down);
        let style_B = ((pivotB_type === "Low") ? label.style_label_up : label.style_label_down);
        let style_C = ((pivotC_type === "Low") ? label.style_label_up : label.style_label_down);
        let color_A = ((pivotA_type === "High") ? labelColorH : labelColorL);
        let color_B = ((pivotB_type === "High") ? labelColorH : labelColorL);
        let color_C = ((pivotC_type === "High") ? labelColorH : labelColorL);
        let y_A = (use_log ? math.exp(pivotA_y) : pivotA_y);
        let y_B = (use_log ? math.exp(pivotB_y) : pivotB_y);
        let y_C = (use_log ? math.exp(pivotC_y) : pivotC_y);
        label.new(Math.trunc(pivotA_x), y_A, "A", $.named({ style: style_A, color: color.new(color_A, 100), textcolor: color_A, size: label_size, text_font_family: "family_monospace" }));
        label.new(Math.trunc(pivotB_x), y_B, "B", $.named({ style: style_B, color: color.new(color_B, 100), textcolor: color_B, size: label_size, text_font_family: "family_monospace" }));
        label.new(Math.trunc(pivotC_x), y_C, "C", $.named({ style: style_C, color: color.new(color_C, 100), textcolor: color_C, size: label_size, text_font_family: "family_monospace" }));
      }
      f_draw_line($c.child(14), anchor_x, anchor_y, line_color, line_width, pitch_style, min_x$3, max_x$3, all_min_x$3);
      let median_y_upper = (anchor_y + (slope_ml * (upper_x - anchor_x)));
      let offset_up = (upper_y - median_y_upper);
      let median_y_lower = (anchor_y + (slope_ml * (lower_x - anchor_x)));
      let offset_lo = (lower_y - median_y_lower);
      if (enable_price_range) {
        let range_min_y = (use_log ? math.log(math.max(price_range_min, 0.0001)) : price_range_min);
        let range_max_y = (use_log ? math.log(price_range_max) : price_range_max);
        effective_extra_upper.set(extra_levels);
        if (($.ne(offset_up, 0) && (extra_levels > 0))) {
          if ((offset_up > 0)) {
            let max_levels = Math.trunc(math.floor(((range_max_y - upper_y) / offset_up)));
            effective_extra_upper.set(math.max(0, math.min(extra_levels, max_levels)));
          } else {
            let max_levels$2 = Math.trunc(math.floor(((upper_y - range_min_y) / math.abs(offset_up))));
            effective_extra_upper.set(math.max(0, math.min(extra_levels, max_levels$2)));
          }
        }
        effective_extra_lower.set(extra_levels);
        if (($.ne(offset_lo, 0) && (extra_levels > 0))) {
          if ((offset_lo < 0)) {
            let max_levels$3 = Math.trunc(math.floor(((lower_y - range_min_y) / math.abs(offset_lo))));
            effective_extra_lower.set(math.max(0, math.min(extra_levels, max_levels$3)));
          } else {
            let max_levels$4 = Math.trunc(math.floor(((range_max_y - lower_y) / offset_lo)));
            effective_extra_lower.set(math.max(0, math.min(extra_levels, max_levels$4)));
          }
        }
      } else {
        effective_extra_upper.set(extra_levels);
        effective_extra_lower.set(extra_levels);
      }
      if (!($.na(slope_trans))) {
        f_draw_tine($c.child(15), upper_x, upper_y, line_color, line_width, pitch_style, min_x$3, max_x$3, all_min_x$3, slope_trans);
        f_draw_tine($c.child(16), lower_x, lower_y, line_color, line_width, pitch_style, min_x$3, max_x$3, all_min_x$3, slope_trans);
      }
      if (!($.na(slope_trans))) {
        if ((effective_extra_upper.v > 0)) {
          for (let i = 1, $step13 = $.loopStep(i, effective_extra_upper.v, 1); $step13 > 0 ? i <= effective_extra_upper.v : i >= effective_extra_upper.v; i += $step13) {
            let extra_up_y = (upper_y + ((i) * offset_up));
            f_draw_tine($c.child(17), upper_x, extra_up_y, line_color, line_width, pitch_style, min_x$3, max_x$3, all_min_x$3, slope_trans);
          }
        }
        if ((effective_extra_lower.v > 0)) {
          for (let i$2 = 1, $step14 = $.loopStep(i$2, effective_extra_lower.v, 1); $step14 > 0 ? i$2 <= effective_extra_lower.v : i$2 >= effective_extra_lower.v; i$2 += $step14) {
            let extra_lo_y = (lower_y + ((i$2) * offset_lo));
            f_draw_tine($c.child(18), lower_x, extra_lo_y, line_color, line_width, pitch_style, min_x$3, max_x$3, all_min_x$3, slope_trans);
          }
        }
      }
      let pitch_x = array.new();
      let pitch_y = array.new();
      $.method(pitch_x, "push", null, [anchor_x]);
      $.method(pitch_y, "push", null, [anchor_y]);
      let upper_start_x = f_intersect_x($c.child(19), slope_trans, pivotB_x, pivotB_y, slope_ml, upper_x, upper_y);
      let upper_start_y = ($.na(upper_start_x) ? NaN : ((slope_trans * (upper_start_x - pivotB_x)) + pivotB_y));
      $.method(pitch_x, "push", null, [upper_start_x]);
      $.method(pitch_y, "push", null, [upper_start_y]);
      let lower_start_x = f_intersect_x($c.child(20), slope_trans, pivotB_x, pivotB_y, slope_ml, lower_x, lower_y);
      let lower_start_y = ($.na(lower_start_x) ? NaN : ((slope_trans * (lower_start_x - pivotB_x)) + pivotB_y));
      $.method(pitch_x, "push", null, [lower_start_x]);
      $.method(pitch_y, "push", null, [lower_start_y]);
      if ((effective_extra_upper.v > 0)) {
        for (let i$3 = 1, $step15 = $.loopStep(i$3, effective_extra_upper.v, 1); $step15 > 0 ? i$3 <= effective_extra_upper.v : i$3 >= effective_extra_upper.v; i$3 += $step15) {
          let extra_up_y$2 = (upper_y + ((i$3) * offset_up));
          let ex_start_x = f_intersect_x($c.child(21), slope_trans, pivotB_x, pivotB_y, slope_ml, upper_x, extra_up_y$2);
          let ex_start_y = ($.na(ex_start_x) ? NaN : ((slope_trans * (ex_start_x - pivotB_x)) + pivotB_y));
          $.method(pitch_x, "push", null, [ex_start_x]);
          $.method(pitch_y, "push", null, [ex_start_y]);
        }
      }
      if ((effective_extra_lower.v > 0)) {
        for (let i$4 = 1, $step16 = $.loopStep(i$4, effective_extra_lower.v, 1); $step16 > 0 ? i$4 <= effective_extra_lower.v : i$4 >= effective_extra_lower.v; i$4 += $step16) {
          let extra_lo_y$2 = (lower_y + ((i$4) * offset_lo));
          let ex_lo_start_x = f_intersect_x($c.child(22), slope_trans, pivotB_x, pivotB_y, slope_ml, lower_x, extra_lo_y$2);
          let ex_lo_start_y = ($.na(ex_lo_start_x) ? NaN : ((slope_trans * (ex_lo_start_x - pivotB_x)) + pivotB_y));
          $.method(pitch_x, "push", null, [ex_lo_start_x]);
          $.method(pitch_y, "push", null, [ex_lo_start_y]);
        }
      }
      let eff_upper_y = (upper_y + (effective_extra_upper.v * offset_up));
      let outer_upper_start_x = f_intersect_x($c.child(23), slope_trans, pivotB_x, pivotB_y, slope_ml, upper_x, eff_upper_y);
      let outer_upper_start_y = ($.na(outer_upper_start_x) ? NaN : ((slope_trans * (outer_upper_start_x - pivotB_x)) + pivotB_y));
      let eff_lower_y = (lower_y + (effective_extra_lower.v * offset_lo));
      let outer_lower_start_x = f_intersect_x($c.child(24), slope_trans, pivotB_x, pivotB_y, slope_ml, lower_x, eff_lower_y);
      let outer_lower_start_y = ($.na(outer_lower_start_x) ? NaN : ((slope_trans * (outer_lower_start_x - pivotB_x)) + pivotB_y));
      let prop_x = array.new();
      let prop_y = array.new();
      let handle_dx = (mid_x - anchor_x);
      let handle_dy = (mid_y - anchor_y);
      let handle_len = math.sqrt((math.pow(handle_dx, 2) + math.pow(handle_dy, 2)));
      let auto_forward_count = 0;
      if ($.ne(handle_dx, 0)) {
        let bars_to_current = ($.last_bar_index - anchor_x);
        auto_forward_count = Math.trunc(math.ceil(math.abs((bars_to_current / handle_dx))));
        auto_forward_count = math.max(1, auto_forward_count);
      }
      let effective_forward_count = math.max(1, (auto_forward_count + forward_count));
      if ((handle_len > 0)) {
        let ux = (handle_dx / handle_len);
        let uy = (handle_dy / handle_len);
        if ((backward_count > 0)) {
          for (let i$5 = 0, $step17 = $.loopStep(i$5, backward_count, 1); $step17 > 0 ? i$5 <= backward_count : i$5 >= backward_count; i$5 += $step17) {
            let k = -(i$5);
            let p_dx = (((k) * handle_len) * ux);
            let p_dy = (((k) * handle_len) * uy);
            let p_x = (anchor_x + p_dx);
            let p_y = (anchor_y + p_dy);
            $.method(prop_x, "push", null, [p_x]);
            $.method(prop_y, "push", null, [p_y]);
          }
        }
        for (let i$6 = 1, $step18 = $.loopStep(i$6, effective_forward_count, 1); $step18 > 0 ? i$6 <= effective_forward_count : i$6 >= effective_forward_count; i$6 += $step18) {
          let k$2 = i$6;
          let p_dx$2 = (((k$2) * handle_len) * ux);
          let p_dy$2 = (((k$2) * handle_len) * uy);
          let p_x$2 = (anchor_x + p_dx$2);
          let p_y$2 = (anchor_y + p_dy$2);
          $.method(prop_x, "push", null, [p_x$2]);
          $.method(prop_y, "push", null, [p_y$2]);
        }
      }
      if (($.ne(draw_type, "None") && (handle_len > 0))) {
        for (let i$7 = 0, $step19 = $.loopStep(i$7, (array.size(prop_x) - 1), 1); $step19 > 0 ? i$7 <= (array.size(prop_x) - 1) : i$7 >= (array.size(prop_x) - 1); i$7 += $step19) {
          let p_x$3 = array.get(prop_x, i$7);
          let p_y$3 = array.get(prop_y, i$7);
          if ((((draw_type === "Reaction Only") || (draw_type === "Both")) && !($.na(slope_trans)))) {
            let upper_ix = f_intersect_x($c.child(25), slope_trans, p_x$3, p_y$3, slope_ml, upper_x, eff_upper_y);
            let upper_iy = ($.na(upper_ix) ? NaN : ((slope_trans * (upper_ix - p_x$3)) + p_y$3));
            let lower_ix = f_intersect_x($c.child(26), slope_trans, p_x$3, p_y$3, slope_ml, lower_x, eff_lower_y);
            let lower_iy = ($.na(lower_ix) ? NaN : ((slope_trans * (lower_ix - p_x$3)) + p_y$3));
            if (!($.na(upper_ix))) {
              upper_ix = math.max(min_x$3, math.min(max_x$3, upper_ix));
              upper_iy = ((slope_trans * (upper_ix - p_x$3)) + p_y$3);
            }
            if (!($.na(lower_ix))) {
              lower_ix = math.max(min_x$3, math.min(max_x$3, lower_ix));
              lower_iy = ((slope_trans * (lower_ix - p_x$3)) + p_y$3);
            }
            if (((!($.na(upper_ix)) && !($.na(lower_ix))) && $.ne(upper_ix, lower_ix))) {
              let draw_upper_iy = (use_log ? math.exp(upper_iy) : upper_iy);
              let draw_lower_iy = (use_log ? math.exp(lower_iy) : lower_iy);
              line.new(Math.trunc(math.round(upper_ix)), draw_upper_iy, Math.trunc(math.round(lower_ix)), draw_lower_iy, $.named({ extend: "none", color: reaction_color, width: reaction_width, style: reaction_line_style }));
            }
          }
          if ((((draw_type === "Action Only") || (draw_type === "Both")) && !($.na(slope_action)))) {
            let upper_ix$2 = f_intersect_x($c.child(27), slope_action, p_x$3, p_y$3, slope_ml, upper_x, eff_upper_y);
            let upper_iy$2 = ($.na(upper_ix$2) ? NaN : ((slope_action * (upper_ix$2 - p_x$3)) + p_y$3));
            let lower_ix$2 = f_intersect_x($c.child(28), slope_action, p_x$3, p_y$3, slope_ml, lower_x, eff_lower_y);
            let lower_iy$2 = ($.na(lower_ix$2) ? NaN : ((slope_action * (lower_ix$2 - p_x$3)) + p_y$3));
            if (!($.na(upper_ix$2))) {
              upper_ix$2 = math.max(min_x$3, math.min(max_x$3, upper_ix$2));
              upper_iy$2 = ((slope_action * (upper_ix$2 - p_x$3)) + p_y$3);
            }
            if (!($.na(lower_ix$2))) {
              lower_ix$2 = math.max(min_x$3, math.min(max_x$3, lower_ix$2));
              lower_iy$2 = ((slope_action * (lower_ix$2 - p_x$3)) + p_y$3);
            }
            if (((!($.na(upper_ix$2)) && !($.na(lower_ix$2))) && $.ne(upper_ix$2, lower_ix$2))) {
              let draw_upper_iy$2 = (use_log ? math.exp(upper_iy$2) : upper_iy$2);
              let draw_lower_iy$2 = (use_log ? math.exp(lower_iy$2) : lower_iy$2);
              line.new(Math.trunc(math.round(upper_ix$2)), draw_upper_iy$2, Math.trunc(math.round(lower_ix$2)), draw_lower_iy$2, $.named({ extend: "none", color: action_color, width: action_width, style: action_line_style }));
            }
          }
        }
      }
      if (draw_lattice) {
        let horiz_y = NaN;
        let pivot_x = NaN;
        const $v20 = lattice_pivot;
        if ($v20 === "A") {
          horiz_y = pivotA_y;
          pivot_x = pivotA_x;
        } else if ($v20 === "B") {
          horiz_y = pivotB_y;
          pivot_x = pivotB_x;
        } else if ($v20 === "C") {
          horiz_y = pivotC_y;
          pivot_x = pivotC_x;
        }
        let all_inter_xs = array.new();
        let inter_xs = array.new();
        if ((lattice_source === "Pitchfork & Parallels")) {
          for (let p = 0, $step21 = $.loopStep(p, (array.size(pitch_x) - 1), 1); $step21 > 0 ? p <= (array.size(pitch_x) - 1) : p >= (array.size(pitch_x) - 1); p += $step21) {
            let sx = array.get(pitch_x, p);
            let sy = array.get(pitch_y, p);
            if ($.ne(slope_ml, 0)) {
              let ix = (sx + ((horiz_y - sy) / slope_ml));
              if (!($.na(ix))) {
                array.push(inter_xs, ix);
              }
            }
          }
        }
        if (((lattice_source === "Reaction Lines") || (lattice_source === "Action & Reaction"))) {
          for (let r = 0, $step22 = $.loopStep(r, (array.size(prop_x) - 1), 1); $step22 > 0 ? r <= (array.size(prop_x) - 1) : r >= (array.size(prop_x) - 1); r += $step22) {
            let px$2 = array.get(prop_x, r);
            let py$2 = array.get(prop_y, r);
            if ($.ne(slope_trans, 0)) {
              let ix$2 = (px$2 + ((horiz_y - py$2) / slope_trans));
              if (!($.na(ix$2))) {
                array.push(inter_xs, ix$2);
              }
            }
          }
        }
        if (((lattice_source === "Action Lines") || (lattice_source === "Action & Reaction"))) {
          for (let r$2 = 0, $step23 = $.loopStep(r$2, (array.size(prop_x) - 1), 1); $step23 > 0 ? r$2 <= (array.size(prop_x) - 1) : r$2 >= (array.size(prop_x) - 1); r$2 += $step23) {
            let px$3 = array.get(prop_x, r$2);
            let py$3 = array.get(prop_y, r$2);
            if ($.ne(slope_action, 0)) {
              let ix$3 = (px$3 + ((horiz_y - py$3) / slope_action));
              if (!($.na(ix$3))) {
                array.push(inter_xs, ix$3);
              }
            }
          }
        }
        if ((array.size(inter_xs) > 0)) {
          let filtered_inter_xs = array.new();
          for (let f = 0, $step24 = $.loopStep(f, (array.size(inter_xs) - 1), 1); $step24 > 0 ? f <= (array.size(inter_xs) - 1) : f >= (array.size(inter_xs) - 1); f += $step24) {
            let f_ix = array.get(inter_xs, f);
            if (((f_ix >= 0) && (f_ix <= max_x$3))) {
              array.push(filtered_inter_xs, f_ix);
            }
          }
          if ((array.size(filtered_inter_xs) > 0)) {
            let max_inter = array.max(filtered_inter_xs);
            let min_inter = array.min(filtered_inter_xs);
            let lat_median_y_upper = (anchor_y + (slope_ml * (upper_x - anchor_x)));
            let lat_offset_up = (upper_y - lat_median_y_upper);
            let lat_median_y_lower = (anchor_y + (slope_ml * (lower_x - anchor_x)));
            let lat_offset_lo = (lower_y - lat_median_y_lower);
            let lat_eff_upper_y = (upper_y + (effective_extra_upper.v * lat_offset_up));
            let lat_eff_lower_y = (lower_y + (effective_extra_lower.v * lat_offset_lo));
            if ((!($.na(slope_ml)) && $.ne(slope_ml, 0))) {
              let upper_bound_x = (upper_x + ((horiz_y - lat_eff_upper_y) / slope_ml));
              let lower_bound_x = (lower_x + ((horiz_y - lat_eff_lower_y) / slope_ml));
              let envelope_max_x = NaN;
              if (((upper_bound_x >= pivot_x) && (lower_bound_x >= pivot_x))) {
                envelope_max_x = math.min(upper_bound_x, lower_bound_x);
              } else if ((upper_bound_x >= pivot_x)) {
                envelope_max_x = upper_bound_x;
              } else if ((lower_bound_x >= pivot_x)) {
                envelope_max_x = lower_bound_x;
              } else {
                envelope_max_x = pivot_x;
              }
              let draw_max_x = max_inter;
              if (!($.na(envelope_max_x))) {
                draw_max_x = math.min(max_inter, envelope_max_x);
              }
              let horiz_start_x = pivot_x;
              if (((Math.trunc(math.round(draw_max_x)) <= ($.last_bar_index + MAX_BAR_EXTENSION)) && (Math.trunc(math.round(horiz_start_x)) <= ($.last_bar_index + MAX_BAR_EXTENSION)))) {
                let draw_horiz_y = (use_log ? math.exp(horiz_y) : horiz_y);
                line.new(Math.trunc(math.round(horiz_start_x)), draw_horiz_y, Math.trunc(math.round(draw_max_x)), draw_horiz_y, $.named({ color: lattice_color, width: lattice_width, style: lattice_line_style }));
              }
            }
          }
          for (let ii = 0, $step25 = $.loopStep(ii, (array.size(inter_xs) - 1), 1); $step25 > 0 ? ii <= (array.size(inter_xs) - 1) : ii >= (array.size(inter_xs) - 1); ii += $step25) {
            array.push(all_inter_xs, array.get(inter_xs, ii));
          }
        }
        if ((array.size(all_inter_xs) > 0)) {
          array.sort(all_inter_xs);
          let unique_xs = array.new();
          let last = array.get(all_inter_xs, 0);
          array.push(unique_xs, last);
          for (let uu = 1, $step26 = $.loopStep(uu, (array.size(all_inter_xs) - 1), 1); $step26 > 0 ? uu <= (array.size(all_inter_xs) - 1) : uu >= (array.size(all_inter_xs) - 1); uu += $step26) {
            let curr = array.get(all_inter_xs, uu);
            if ($.ne(curr, last)) {
              array.push(unique_xs, curr);
              last = curr;
            }
          }
          for (let vv = 0, $step27 = $.loopStep(vv, (array.size(unique_xs) - 1), 1); $step27 > 0 ? vv <= (array.size(unique_xs) - 1) : vv >= (array.size(unique_xs) - 1); vv += $step27) {
            let v_x = array.get(unique_xs, vv);
            if ((((v_x >= pivot_x) && (v_x >= min_x$3)) && (v_x <= max_x$3))) {
              if ((!($.na(outer_upper_start_x)) && !($.na(outer_lower_start_x)))) {
                let y_max = (outer_upper_start_y + (slope_ml * (v_x - outer_upper_start_x)));
                let y_min = (outer_lower_start_y + (slope_ml * (v_x - outer_lower_start_x)));
                let top = math.max(y_min, y_max);
                let bot = math.min(y_min, y_max);
                let draw_top = (use_log ? math.exp(top) : top);
                let draw_bot = (use_log ? math.exp(bot) : bot);
                line.new(Math.trunc(math.round(v_x)), draw_bot, Math.trunc(math.round(v_x)), draw_top, $.named({ color: lattice_color, width: lattice_width, style: lattice_line_style }));
              }
            }
          }
        }
      }
    }
    let price_y = (use_log ? math.log($.close) : $.close);
    let prev_price_y = (use_log ? math.log($.series("close", 1)) : $.series("close", 1));
    let median_y_at_upper = (anchor_y + (slope_ml * (upper_x - anchor_x)));
    let alert_offset_up = (upper_y - median_y_at_upper);
    let median_y_at_lower = (anchor_y + (slope_ml * (lower_x - anchor_x)));
    let alert_offset_lo = (lower_y - median_y_at_lower);
    let crossed_pitchfork = false;
    let crossed_action = false;
    let crossed_reaction = false;
    let crossed_lattice_h = false;
    if (((!($.na(anchor_x)) && !($.na(slope_ml))) && ($.bar_index > pivotC_x))) {
      let ml_y_curr = f_line_y_at_bar($c.child(29), anchor_x, anchor_y, slope_ml, $.bar_index);
      let ml_y_prev = f_line_y_at_bar($c.child(30), anchor_x, anchor_y, slope_ml, ($.bar_index - 1));
      if (f_price_crossed_line($c.child(31), prev_price_y, price_y, ml_y_prev, ml_y_curr)) {
        crossed_pitchfork = true;
      }
      let up_y_curr = f_line_y_at_bar($c.child(32), upper_x, upper_y, slope_ml, $.bar_index);
      let up_y_prev = f_line_y_at_bar($c.child(33), upper_x, upper_y, slope_ml, ($.bar_index - 1));
      if (f_price_crossed_line($c.child(34), prev_price_y, price_y, up_y_prev, up_y_curr)) {
        crossed_pitchfork = true;
      }
      let lo_y_curr = f_line_y_at_bar($c.child(35), lower_x, lower_y, slope_ml, $.bar_index);
      let lo_y_prev = f_line_y_at_bar($c.child(36), lower_x, lower_y, slope_ml, ($.bar_index - 1));
      if (f_price_crossed_line($c.child(37), prev_price_y, price_y, lo_y_prev, lo_y_curr)) {
        crossed_pitchfork = true;
      }
      if ((effective_extra_upper.v > 0)) {
        for (let i$8 = 1, $step28 = $.loopStep(i$8, effective_extra_upper.v, 1); $step28 > 0 ? i$8 <= effective_extra_upper.v : i$8 >= effective_extra_upper.v; i$8 += $step28) {
          let extra_up_ref_y = (upper_y + ((i$8) * alert_offset_up));
          let ex_up_y_curr = f_line_y_at_bar($c.child(38), upper_x, extra_up_ref_y, slope_ml, $.bar_index);
          let ex_up_y_prev = f_line_y_at_bar($c.child(39), upper_x, extra_up_ref_y, slope_ml, ($.bar_index - 1));
          if (f_price_crossed_line($c.child(40), prev_price_y, price_y, ex_up_y_prev, ex_up_y_curr)) {
            crossed_pitchfork = true;
          }
        }
      }
      if ((effective_extra_lower.v > 0)) {
        for (let i$9 = 1, $step29 = $.loopStep(i$9, effective_extra_lower.v, 1); $step29 > 0 ? i$9 <= effective_extra_lower.v : i$9 >= effective_extra_lower.v; i$9 += $step29) {
          let extra_lo_ref_y = (lower_y + ((i$9) * alert_offset_lo));
          let ex_lo_y_curr = f_line_y_at_bar($c.child(41), lower_x, extra_lo_ref_y, slope_ml, $.bar_index);
          let ex_lo_y_prev = f_line_y_at_bar($c.child(42), lower_x, extra_lo_ref_y, slope_ml, ($.bar_index - 1));
          if (f_price_crossed_line($c.child(43), prev_price_y, price_y, ex_lo_y_prev, ex_lo_y_curr)) {
            crossed_pitchfork = true;
          }
        }
      }
      let alert_handle_dx = (mid_x - anchor_x);
      let alert_handle_dy = (mid_y - anchor_y);
      let alert_handle_len = math.sqrt((math.pow(alert_handle_dx, 2) + math.pow(alert_handle_dy, 2)));
      let auto_alert_forward = 0;
      if ($.ne(alert_handle_dx, 0)) {
        let alert_bars_to_current = ($.last_bar_index - anchor_x);
        auto_alert_forward = Math.trunc(math.ceil(math.abs((alert_bars_to_current / alert_handle_dx))));
        auto_alert_forward = math.max(1, auto_alert_forward);
      }
      let alert_effective_forward = math.max(1, (auto_alert_forward + forward_count));
      if (((alert_handle_len > 0) && $.ne(draw_type, "None"))) {
        let alert_ux = (alert_handle_dx / alert_handle_len);
        let alert_uy = (alert_handle_dy / alert_handle_len);
        let eff_up_y = (upper_y + (effective_extra_upper.v * alert_offset_up));
        let eff_lo_y = (lower_y + (effective_extra_lower.v * alert_offset_lo));
        if ((backward_count > 0)) {
          for (let i$10 = 0, $step30 = $.loopStep(i$10, backward_count, 1); $step30 > 0 ? i$10 <= backward_count : i$10 >= backward_count; i$10 += $step30) {
            let k$3 = -(i$10);
            let p_x$4 = (anchor_x + (((k$3) * alert_handle_len) * alert_ux));
            let p_y$4 = (anchor_y + (((k$3) * alert_handle_len) * alert_uy));
            if ((((draw_type === "Reaction Only") || (draw_type === "Both")) && !($.na(slope_trans)))) {
              let rx_upper = f_intersect_x($c.child(44), slope_trans, p_x$4, p_y$4, slope_ml, upper_x, eff_up_y);
              let rx_lower = f_intersect_x($c.child(45), slope_trans, p_x$4, p_y$4, slope_ml, lower_x, eff_lo_y);
              if ((!($.na(rx_upper)) && !($.na(rx_lower)))) {
                let seg_min_x = math.min(rx_upper, rx_lower);
                let seg_max_x = math.max(rx_upper, rx_lower);
                if ((($.bar_index >= seg_min_x) && ($.bar_index <= seg_max_x))) {
                  let ry_curr = (p_y$4 + (slope_trans * ($.bar_index - p_x$4)));
                  let ry_prev = (p_y$4 + (slope_trans * (($.bar_index - 1) - p_x$4)));
                  if (f_price_crossed_line($c.child(46), prev_price_y, price_y, ry_prev, ry_curr)) {
                    crossed_reaction = true;
                  }
                }
              }
            }
            if ((((draw_type === "Action Only") || (draw_type === "Both")) && !($.na(slope_action)))) {
              let ax_upper = f_intersect_x($c.child(47), slope_action, p_x$4, p_y$4, slope_ml, upper_x, eff_up_y);
              let ax_lower = f_intersect_x($c.child(48), slope_action, p_x$4, p_y$4, slope_ml, lower_x, eff_lo_y);
              if ((!($.na(ax_upper)) && !($.na(ax_lower)))) {
                let seg_min_x$2 = math.min(ax_upper, ax_lower);
                let seg_max_x$2 = math.max(ax_upper, ax_lower);
                if ((($.bar_index >= seg_min_x$2) && ($.bar_index <= seg_max_x$2))) {
                  let ay_curr = (p_y$4 + (slope_action * ($.bar_index - p_x$4)));
                  let ay_prev = (p_y$4 + (slope_action * (($.bar_index - 1) - p_x$4)));
                  if (f_price_crossed_line($c.child(49), prev_price_y, price_y, ay_prev, ay_curr)) {
                    crossed_action = true;
                  }
                }
              }
            }
          }
        }
        for (let i$11 = 1, $step31 = $.loopStep(i$11, alert_effective_forward, 1); $step31 > 0 ? i$11 <= alert_effective_forward : i$11 >= alert_effective_forward; i$11 += $step31) {
          let k$4 = i$11;
          let p_x$5 = (anchor_x + (((k$4) * alert_handle_len) * alert_ux));
          let p_y$5 = (anchor_y + (((k$4) * alert_handle_len) * alert_uy));
          if ((((draw_type === "Reaction Only") || (draw_type === "Both")) && !($.na(slope_trans)))) {
            let rx_upper$2 = f_intersect_x($c.child(50), slope_trans, p_x$5, p_y$5, slope_ml, upper_x, eff_up_y);
            let rx_lower$2 = f_intersect_x($c.child(51), slope_trans, p_x$5, p_y$5, slope_ml, lower_x, eff_lo_y);
            if ((!($.na(rx_upper$2)) && !($.na(rx_lower$2)))) {
              let seg_min_x$3 = math.min(rx_upper$2, rx_lower$2);
              let seg_max_x$3 = math.max(rx_upper$2, rx_lower$2);
              if ((($.bar_index >= seg_min_x$3) && ($.bar_index <= seg_max_x$3))) {
                let ry_curr$2 = (p_y$5 + (slope_trans * ($.bar_index - p_x$5)));
                let ry_prev$2 = (p_y$5 + (slope_trans * (($.bar_index - 1) - p_x$5)));
                if (f_price_crossed_line($c.child(52), prev_price_y, price_y, ry_prev$2, ry_curr$2)) {
                  crossed_reaction = true;
                }
              }
            }
          }
          if ((((draw_type === "Action Only") || (draw_type === "Both")) && !($.na(slope_action)))) {
            let ax_upper$2 = f_intersect_x($c.child(53), slope_action, p_x$5, p_y$5, slope_ml, upper_x, eff_up_y);
            let ax_lower$2 = f_intersect_x($c.child(54), slope_action, p_x$5, p_y$5, slope_ml, lower_x, eff_lo_y);
            if ((!($.na(ax_upper$2)) && !($.na(ax_lower$2)))) {
              let seg_min_x$4 = math.min(ax_upper$2, ax_lower$2);
              let seg_max_x$4 = math.max(ax_upper$2, ax_lower$2);
              if ((($.bar_index >= seg_min_x$4) && ($.bar_index <= seg_max_x$4))) {
                let ay_curr$2 = (p_y$5 + (slope_action * ($.bar_index - p_x$5)));
                let ay_prev$2 = (p_y$5 + (slope_action * (($.bar_index - 1) - p_x$5)));
                if (f_price_crossed_line($c.child(55), prev_price_y, price_y, ay_prev$2, ay_curr$2)) {
                  crossed_action = true;
                }
              }
            }
          }
        }
      }
      if (draw_lattice) {
        let $v32 = NaN;
        const $v33 = lattice_pivot;
        if ($v33 === "A") {
          $v32 = pivotA_y;
        } else if ($v33 === "B") {
          $v32 = pivotB_y;
        } else if ($v33 === "C") {
          $v32 = pivotC_y;
        }
        let lattice_horiz_y = $v32;
        if (!($.na(lattice_horiz_y))) {
          if (f_price_crossed_line($c.child(56), prev_price_y, price_y, lattice_horiz_y, lattice_horiz_y)) {
            crossed_lattice_h = true;
          }
        }
      }
    }
    $.alertcondition(crossed_pitchfork, "Pitchfork Line Crossing", "Price crossed a pitchfork line (median or parallel)");
    $.alertcondition(crossed_action, "Action Line Crossing", "Price crossed an action line");
    $.alertcondition(crossed_reaction, "Reaction Line Crossing", "Price crossed a reaction line");
    $.alertcondition(crossed_lattice_h, "Lattice Horizontal Crossing", "Price crossed lattice horizontal");
    $.alertcondition((((crossed_pitchfork || crossed_action) || crossed_reaction) || crossed_lattice_h), "Any Line Crossing", "Price crossed a pitchfork, action, reaction, or lattice line");
  }

  return { $, main };
}

const script = createScript();
const { main } = script;

// data: { open, high, low, close, volume, time } as equal-length arrays.
function run(data, options) {
  return script.$.run(main, data, options);
}

export { run, main };
export default run;
