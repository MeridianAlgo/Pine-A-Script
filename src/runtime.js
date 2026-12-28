// Core PineScript runtime: execution engine, series history, indicators, math,
// strings, time, colors, inputs and plotting.
//
// createRuntime() must stay self-contained (no references to anything outside
// its own body): the generator inlines its source into every converted script
// so the output runs on its own.
//
// Model: every value is a plain JS value for the current bar, `na` is NaN, and
// anything that needs the past keeps it explicitly, either in a variable's
// history buffer or in per-call-site indicator state.

export function createRuntime() {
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
