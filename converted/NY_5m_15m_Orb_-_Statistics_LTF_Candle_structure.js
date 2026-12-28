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
    $.declare("indicator", { title: "NY Opening Range (Enhanced with LTF)", shorttitle: "NY ORB", overlay: true, max_lines_count: 500, max_labels_count: 500, max_boxes_count: 500, max_bars_back: 5000 });
    const g_5MIN = $c.cell(0);
    if (!g_5MIN.ready) {
      g_5MIN.set("━━━━━━━━━ 5-MINUTE ORB ━━━━━━━━━");
    }
    let show_5min = input.bool(true, "Show 5-Minute ORB");
    let bullish_color_5m = input.color(color.rgb(0, 255, 149), "Bullish Color");
    let bearish_color_5m = input.color(color.rgb(195, 0, 255), "Bearish Color");
    let bullish_fill_5m = input.color(color.rgb(0, 255, 149, 85), "Bullish Fill");
    let bearish_fill_5m = input.color(color.rgb(195, 0, 255, 85), "Bearish Fill");
    let boxStyle_5m = input.string("Solid", "Range Style");
    let borderWidth_5m = input.int(1, "Width", 1, 10);
    let show_midLine_5m = input.bool(true, "Show Midline");
    let lineStyle_5m = input.string("Dashed", "Style");
    let lineWidth_5m = input.int(1, "Width", 1, 10);
    let show_extensions_5m = input.bool(true, "Show Median Extensions");
    let ext_line_style_5m = input.string("Dotted", "Style");
    let ext_line_width_5m = input.int(1, "Width");
    let show_ext_labels_5m = input.bool(true, "Show Extension Labels");
    let show_ltf_5m = input.bool(true, "Show LTF Candles");
    let ltf_5m_count = input.int(5, "  └─ Number of Candles");
    let ltf_offset_5m = input.int(5, "  └─ Offset (bars from right)");
    let ltf_spacing_5m = input.int(3, "  └─ Candle Spacing");
    let ltf_width_5m = input.int(2, "  └─ Candle Width");
    let ltf_bull_color_5m = input.color(color.rgb(0, 255, 149, 60), "  └─ LTF Bullish Color");
    let ltf_bear_color_5m = input.color(color.rgb(195, 0, 255, 60), "  └─ LTF Bearish Color");
    let show_ltf_range_5m = input.bool(true, "  └─ Show LTF High/Low Lines");
    let ltf_range_style_5m = input.string("Dotted", "  └─ LTF Range Style");
    let ltf_range_width_5m = input.int(1, "  └─ LTF Range Width");
    let ltf_range_color_5m = input.color(color.rgb(0, 255, 149, 50), "  └─ LTF Range Color");
    const g_15MIN = $c.cell(1);
    if (!g_15MIN.ready) {
      g_15MIN.set("━━━━━━━━━ 15-MINUTE ORB ━━━━━━━━━");
    }
    let show_15min = input.bool(true, "Show 15-Minute ORB");
    let bullish_color_15m = input.color(color.rgb(33, 150, 243), "Bullish Color");
    let bearish_color_15m = input.color(color.rgb(255, 152, 0), "Bearish Color");
    let bullish_fill_15m = input.color(color.rgb(33, 150, 243, 85), "Bullish Fill");
    let bearish_fill_15m = input.color(color.rgb(255, 152, 0, 85), "Bearish Fill");
    let boxStyle_15m = input.string("Solid", "Range Style");
    let borderWidth_15m = input.int(1, "Width", 1, 10);
    let show_midLine_15m = input.bool(true, "Show Midline");
    let lineStyle_15m = input.string("Dashed", "Style");
    let lineWidth_15m = input.int(1, "Width", 1, 10);
    let show_extensions_15m = input.bool(true, "Show Median Extensions");
    let ext_line_style_15m = input.string("Dotted", "Style");
    let ext_line_width_15m = input.int(1, "Width");
    let show_ext_labels_15m = input.bool(true, "Show Extension Labels");
    let show_ltf_15m = input.bool(true, "Show LTF Candles");
    let ltf_15m_count = input.int(15, "  └─ Number of Candles");
    let ltf_offset_15m = input.int(35, "  └─ Offset (bars from right)");
    let ltf_spacing_15m = input.int(3, "  └─ Candle Spacing");
    let ltf_width_15m = input.int(2, "  └─ Candle Width");
    let ltf_bull_color_15m = input.color(color.rgb(0, 255, 149, 60), "  └─ LTF Bullish Color");
    let ltf_bear_color_15m = input.color(color.rgb(195, 0, 255, 60), "  └─ LTF Bearish Color");
    let show_ltf_range_15m = input.bool(true, "  └─ Show LTF High/Low Lines");
    let ltf_range_style_15m = input.string("Dotted", "  └─ LTF Range Style");
    let ltf_range_width_15m = input.int(1, "  └─ LTF Range Width");
    let ltf_range_color_15m = input.color(color.rgb(33, 150, 243, 50), "  └─ LTF Range Color");
    const g_LABELS = $c.cell(2);
    if (!g_LABELS.ready) {
      g_LABELS.set("Labels & Display");
    }
    let showL = input.bool(true, "Show High/Low/Mid Labels");
    let showP = input.bool(false, "Show Prices");
    let pos = input.string("Left", "Position");
    const g_TABLE = $c.cell(3);
    if (!g_TABLE.ready) {
      g_TABLE.set("Statistics Table");
    }
    let show_stats_table = input.bool(true, "Show Statistics Table");
    let stats_table_pos = input.string("Top Right", "Table Position");
    let stats_table_size = input.string("Small", "Table Size");
    function get_style($c, style) {
      let $result = NaN;
      const $v1 = style;
      if ($v1 === "Solid") {
        $result = line.style_solid;
      } else if ($v1 === "Dashed") {
        $result = line.style_dashed;
      } else if ($v1 === "Dotted") {
        $result = line.style_dotted;
      }
      return $result;
    }
    function get_label_size($c, size) {
      let $result = NaN;
      const $v2 = size;
      if ($v2 === "Tiny") {
        $result = size.tiny;
      } else if ($v2 === "Small") {
        $result = size.small;
      } else if ($v2 === "Normal") {
        $result = size.normal;
      } else if ($v2 === "Large") {
        $result = size.large;
      } else if ($v2 === "Huge") {
        $result = size.huge;
      }
      return $result;
    }
    function get_table_position($c, pos$2) {
      let $result = NaN;
      const $v3 = pos$2;
      if ($v3 === "Bottom Center") {
        $result = "bottom_center";
      } else if ($v3 === "Bottom Left") {
        $result = "bottom_left";
      } else if ($v3 === "Bottom Right") {
        $result = "bottom_right";
      } else if ($v3 === "Middle Center") {
        $result = "middle_center";
      } else if ($v3 === "Middle Left") {
        $result = "middle_left";
      } else if ($v3 === "Middle Right") {
        $result = "middle_right";
      } else if ($v3 === "Top Center") {
        $result = "top_center";
      } else if ($v3 === "Top Left") {
        $result = "top_left";
      } else if ($v3 === "Top Right") {
        $result = "top_right";
      }
      return $result;
    }
    function get_table_text_size($c, size$2) {
      let $result = NaN;
      const $v4 = size$2;
      if ($v4 === "Auto") {
        $result = size$2.auto;
      } else if ($v4 === "Tiny") {
        $result = size$2.tiny;
      } else if ($v4 === "Small") {
        $result = size$2.small;
      } else if ($v4 === "Normal") {
        $result = size$2.normal;
      } else if ($v4 === "Large") {
        $result = size$2.large;
      } else if ($v4 === "Huge") {
        $result = size$2.huge;
      }
      return $result;
    }
    let MEDIAN_EXT_5M_HIGH = 0.411;
    let MEDIAN_EXT_5M_LOW = 0.45;
    let MEDIAN_EXT_15M_HIGH = 0.38;
    let MEDIAN_EXT_15M_LOW = 0.415;
    let tz = "America/New_York";
    const or5_high = $c.cell(4);
    if (!or5_high.ready) {
      or5_high.set(NaN);
    }
    const or5_low = $c.cell(5);
    if (!or5_low.ready) {
      or5_low.set(NaN);
    }
    const or5_mid = $c.cell(6);
    if (!or5_mid.ready) {
      or5_mid.set(NaN);
    }
    const or5_open = $c.cell(7);
    if (!or5_open.ready) {
      or5_open.set(NaN);
    }
    const or5_close = $c.cell(8);
    if (!or5_close.ready) {
      or5_close.set(NaN);
    }
    const or5_start_bar = $c.cell(9);
    if (!or5_start_bar.ready) {
      or5_start_bar.set(NaN);
    }
    const or5_end_bar = $c.cell(10);
    if (!or5_end_bar.ready) {
      or5_end_bar.set(NaN);
    }
    const or5_captured = $c.cell(11);
    if (!or5_captured.ready) {
      or5_captured.set(false);
    }
    const or5_extreme_first = $c.cell(12);
    if (!or5_extreme_first.ready) {
      or5_extreme_first.set("none");
    }
    const or5_top_line = $c.cell(13);
    if (!or5_top_line.ready) {
      or5_top_line.set(NaN);
    }
    const or5_bot_line = $c.cell(14);
    if (!or5_bot_line.ready) {
      or5_bot_line.set(NaN);
    }
    const or5_mid_line = $c.cell(15);
    if (!or5_mid_line.ready) {
      or5_mid_line.set(NaN);
    }
    const or5_fill = $c.cell(16);
    if (!or5_fill.ready) {
      or5_fill.set(NaN);
    }
    const or5_high_label = $c.cell(17);
    if (!or5_high_label.ready) {
      or5_high_label.set(NaN);
    }
    const or5_low_label = $c.cell(18);
    if (!or5_low_label.ready) {
      or5_low_label.set(NaN);
    }
    const or5_mid_label = $c.cell(19);
    if (!or5_mid_label.ready) {
      or5_mid_label.set(NaN);
    }
    const or5_ext_high = $c.cell(20);
    if (!or5_ext_high.ready) {
      or5_ext_high.set(NaN);
    }
    const or5_ext_low = $c.cell(21);
    if (!or5_ext_low.ready) {
      or5_ext_low.set(NaN);
    }
    const or5_ext_high_label = $c.cell(22);
    if (!or5_ext_high_label.ready) {
      or5_ext_high_label.set(NaN);
    }
    const or5_ext_low_label = $c.cell(23);
    if (!or5_ext_low_label.ready) {
      or5_ext_low_label.set(NaN);
    }
    const or5_ltf_opens_frozen = $c.cell(24);
    if (!or5_ltf_opens_frozen.ready) {
      or5_ltf_opens_frozen.set(array.new());
    }
    const or5_ltf_highs_frozen = $c.cell(25);
    if (!or5_ltf_highs_frozen.ready) {
      or5_ltf_highs_frozen.set(array.new());
    }
    const or5_ltf_lows_frozen = $c.cell(26);
    if (!or5_ltf_lows_frozen.ready) {
      or5_ltf_lows_frozen.set(array.new());
    }
    const or5_ltf_closes_frozen = $c.cell(27);
    if (!or5_ltf_closes_frozen.ready) {
      or5_ltf_closes_frozen.set(array.new());
    }
    const or5_ltf_frozen = $c.cell(28);
    if (!or5_ltf_frozen.ready) {
      or5_ltf_frozen.set(false);
    }
    const ltf5 = $c.cell(29);
    if (!ltf5.ready) {
      ltf5.set({ __type: "LTFCandles", bodies: array.new(), wicks_high: array.new(), wicks_low: array.new(), opens: array.new(), highs: array.new(), lows: array.new(), closes: array.new() });
    }
    const or5_ltf_high_line = $c.cell(30);
    if (!or5_ltf_high_line.ready) {
      or5_ltf_high_line.set(NaN);
    }
    const or5_ltf_low_line = $c.cell(31);
    if (!or5_ltf_low_line.ready) {
      or5_ltf_low_line.set(NaN);
    }
    const or15_high = $c.cell(32);
    if (!or15_high.ready) {
      or15_high.set(NaN);
    }
    const or15_low = $c.cell(33);
    if (!or15_low.ready) {
      or15_low.set(NaN);
    }
    const or15_mid = $c.cell(34);
    if (!or15_mid.ready) {
      or15_mid.set(NaN);
    }
    const or15_open = $c.cell(35);
    if (!or15_open.ready) {
      or15_open.set(NaN);
    }
    const or15_close = $c.cell(36);
    if (!or15_close.ready) {
      or15_close.set(NaN);
    }
    const or15_start_bar = $c.cell(37);
    if (!or15_start_bar.ready) {
      or15_start_bar.set(NaN);
    }
    const or15_end_bar = $c.cell(38);
    if (!or15_end_bar.ready) {
      or15_end_bar.set(NaN);
    }
    const or15_captured = $c.cell(39);
    if (!or15_captured.ready) {
      or15_captured.set(false);
    }
    const or15_extreme_first = $c.cell(40);
    if (!or15_extreme_first.ready) {
      or15_extreme_first.set("none");
    }
    const or15_top_line = $c.cell(41);
    if (!or15_top_line.ready) {
      or15_top_line.set(NaN);
    }
    const or15_bot_line = $c.cell(42);
    if (!or15_bot_line.ready) {
      or15_bot_line.set(NaN);
    }
    const or15_mid_line = $c.cell(43);
    if (!or15_mid_line.ready) {
      or15_mid_line.set(NaN);
    }
    const or15_fill = $c.cell(44);
    if (!or15_fill.ready) {
      or15_fill.set(NaN);
    }
    const or15_high_label = $c.cell(45);
    if (!or15_high_label.ready) {
      or15_high_label.set(NaN);
    }
    const or15_low_label = $c.cell(46);
    if (!or15_low_label.ready) {
      or15_low_label.set(NaN);
    }
    const or15_mid_label = $c.cell(47);
    if (!or15_mid_label.ready) {
      or15_mid_label.set(NaN);
    }
    const or15_ext_high = $c.cell(48);
    if (!or15_ext_high.ready) {
      or15_ext_high.set(NaN);
    }
    const or15_ext_low = $c.cell(49);
    if (!or15_ext_low.ready) {
      or15_ext_low.set(NaN);
    }
    const or15_ext_high_label = $c.cell(50);
    if (!or15_ext_high_label.ready) {
      or15_ext_high_label.set(NaN);
    }
    const or15_ext_low_label = $c.cell(51);
    if (!or15_ext_low_label.ready) {
      or15_ext_low_label.set(NaN);
    }
    const or15_ltf_opens_frozen = $c.cell(52);
    if (!or15_ltf_opens_frozen.ready) {
      or15_ltf_opens_frozen.set(array.new());
    }
    const or15_ltf_highs_frozen = $c.cell(53);
    if (!or15_ltf_highs_frozen.ready) {
      or15_ltf_highs_frozen.set(array.new());
    }
    const or15_ltf_lows_frozen = $c.cell(54);
    if (!or15_ltf_lows_frozen.ready) {
      or15_ltf_lows_frozen.set(array.new());
    }
    const or15_ltf_closes_frozen = $c.cell(55);
    if (!or15_ltf_closes_frozen.ready) {
      or15_ltf_closes_frozen.set(array.new());
    }
    const or15_ltf_frozen = $c.cell(56);
    if (!or15_ltf_frozen.ready) {
      or15_ltf_frozen.set(false);
    }
    const ltf15 = $c.cell(57);
    if (!ltf15.ready) {
      ltf15.set({ __type: "LTFCandles", bodies: array.new(), wicks_high: array.new(), wicks_low: array.new(), opens: array.new(), highs: array.new(), lows: array.new(), closes: array.new() });
    }
    const or15_ltf_high_line = $c.cell(58);
    if (!or15_ltf_high_line.ready) {
      or15_ltf_high_line.set(NaN);
    }
    const or15_ltf_low_line = $c.cell(59);
    if (!or15_ltf_low_line.ready) {
      or15_ltf_low_line.set(NaN);
    }
    const or5_high_broken = $c.cell(60);
    if (!or5_high_broken.ready) {
      or5_high_broken.set(false);
    }
    const or5_low_broken = $c.cell(61);
    if (!or5_low_broken.ready) {
      or5_low_broken.set(false);
    }
    const or15_high_broken = $c.cell(62);
    if (!or15_high_broken.ready) {
      or15_high_broken.set(false);
    }
    const or15_low_broken = $c.cell(63);
    if (!or15_low_broken.ready) {
      or15_low_broken.set(false);
    }
    const or5_mid_retested = $c.cell(64);
    if (!or5_mid_retested.ready) {
      or5_mid_retested.set(false);
    }
    const or15_mid_retested = $c.cell(65);
    if (!or15_mid_retested.ready) {
      or15_mid_retested.set(false);
    }
    const or5_ext_high_reached = $c.cell(66);
    if (!or5_ext_high_reached.ready) {
      or5_ext_high_reached.set(false);
    }
    const or5_ext_low_reached = $c.cell(67);
    if (!or5_ext_low_reached.ready) {
      or5_ext_low_reached.set(false);
    }
    const or15_ext_high_reached = $c.cell(68);
    if (!or15_ext_high_reached.ready) {
      or15_ext_high_reached.set(false);
    }
    const or15_ext_low_reached = $c.cell(69);
    if (!or15_ext_low_reached.ready) {
      or15_ext_low_reached.set(false);
    }
    const ib_high = $c.cell(70);
    if (!ib_high.ready) {
      ib_high.set(NaN);
    }
    const ib_low = $c.cell(71);
    if (!ib_low.ready) {
      ib_low.set(NaN);
    }
    const ib_open = $c.cell(72);
    if (!ib_open.ready) {
      ib_open.set(NaN);
    }
    const ib_close = $c.cell(73);
    if (!ib_close.ready) {
      ib_close.set(NaN);
    }
    const ib_captured = $c.cell(74);
    if (!ib_captured.ready) {
      ib_captured.set(false);
    }
    const ib_is_bullish = $c.cell(75);
    if (!ib_is_bullish.ready) {
      ib_is_bullish.set(false);
    }
    const is_5m_session$h = $c.hist(76);
    let is_5m_session = is_5m_session$h.set(!($.na($.time_of(timeframe.period, "0930-0935", tz))));
    let is_5m_start = (is_5m_session && !(is_5m_session$h.past(is_5m_session, 1)));
    let is_5m_end = (is_5m_session$h.past(is_5m_session, 1) && !(is_5m_session));
    const is_15m_session$h = $c.hist(77);
    let is_15m_session = is_15m_session$h.set(!($.na($.time_of(timeframe.period, "0930-0945", tz))));
    let is_15m_start = (is_15m_session && !(is_15m_session$h.past(is_15m_session, 1)));
    let is_15m_end = (is_15m_session$h.past(is_15m_session, 1) && !(is_15m_session));
    const is_ib_session$h = $c.hist(78);
    let is_ib_session = is_ib_session$h.set(!($.na($.time_of(timeframe.period, "0930-1030", tz))));
    let is_ib_start = (is_ib_session && !(is_ib_session$h.past(is_ib_session, 1)));
    let is_ib_end = (is_ib_session$h.past(is_ib_session, 1) && !(is_ib_session));
    const is_ny_session$h = $c.hist(79);
    let is_ny_session = is_ny_session$h.set(!($.na($.time_of(timeframe.period, "0930-1600", tz))));
    let is_ny_session_end = (is_ny_session$h.past(is_ny_session, 1) && !(is_ny_session));
    let [H5, L5, M5, O5, C5] = $.tuple($.security($c.state(80), $.syminfo.tickerid, "5", ($c) => ([$.high, $.low, $.hl2, $.open, $.close]), undefined, "lookahead_on", false));
    let [H15, L15, M15, O15, C15] = $.tuple($.security($c.state(81), $.syminfo.tickerid, "15", ($c) => ([$.high, $.low, $.hl2, $.open, $.close]), undefined, "lookahead_on", false));
    let [H60, L60, O60, C60] = $.tuple($.security($c.state(82), $.syminfo.tickerid, "60", ($c) => ([$.high, $.low, $.open, $.close]), undefined, "lookahead_on", false));
    let [high_1m, low_1m, open_1m, close_1m] = $.tuple($.security_lower_tf($c.state(83), $.syminfo.tickerid, "1", ($c) => ([$.high, $.low, $.open, $.close])));
    let _style = ((pos === "Left") ? label.style_label_right : label.style_label_left);
    if (((is_ib_start && !($.na(H60))) && !($.na(L60)))) {
      ib_high.set(H60);
      ib_low.set(L60);
      ib_open.set(O60);
      ib_close.set(C60);
      ib_captured.set(false);
    }
    if (((is_ib_end && !($.na(ib_high.v))) && !($.na(ib_low.v)))) {
      ib_is_bullish.set((ib_close.v >= ib_open.v));
      ib_captured.set(true);
    }
    function draw_ltf_candles($c, ltf, o_array, h_array, l_array, c_array, bull_color, bear_color, offset_from_right, max_candles, spacing, width) {
      let $result = NaN;
      if ((array.size(o_array) > 0)) {
        let $guard5 = 0;
        while ((array.size(ltf.bodies) > 0)) {
          if (++$guard5 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
          box.delete($.method(ltf.bodies, "shift", null, []));
        }
        let $guard6 = 0;
        while ((array.size(ltf.wicks_high) > 0)) {
          if (++$guard6 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
          line.delete($.method(ltf.wicks_high, "shift", null, []));
        }
        let $guard7 = 0;
        while ((array.size(ltf.wicks_low) > 0)) {
          if (++$guard7 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
          line.delete($.method(ltf.wicks_low, "shift", null, []));
        }
        $.method(ltf.highs, "clear", null, []);
        $.method(ltf.lows, "clear", null, []);
        let start_index = math.max(0, (array.size(o_array) - max_candles));
        let num_candles = (array.size(o_array) - start_index);
        for (let i = start_index, $step8 = $.loopStep(i, (array.size(o_array) - 1), 1); $step8 > 0 ? i <= (array.size(o_array) - 1) : i >= (array.size(o_array) - 1); i += $step8) {
          let o = array.get(o_array, i);
          let h = array.get(h_array, i);
          let l = array.get(l_array, i);
          let c = array.get(c_array, i);
          let is_bull = (c >= o);
          let candle_color = (is_bull ? bull_color : bear_color);
          let candle_index = (i - start_index);
          let x_start = (($.bar_index + offset_from_right) + (candle_index * spacing));
          let x_end = (x_start + width);
          let x_mid = math.round((x_start + (width / 2)));
          let body_top = math.max(o, c);
          let body_bottom = math.min(o, c);
          $.method(ltf.bodies, "push", null, [box.new(x_start, body_top, x_end, body_bottom, $.named({ border_color: candle_color, bgcolor: candle_color, border_width: 1 }))]);
          $.method(ltf.wicks_high, "push", null, [line.new(x_mid, body_top, x_mid, h, $.named({ color: candle_color, width: 1 }))]);
          $.method(ltf.wicks_low, "push", null, [line.new(x_mid, body_bottom, x_mid, l, $.named({ color: candle_color, width: 1 }))]);
          $.method(ltf.highs, "push", null, [h]);
          $.method(ltf.lows, "push", null, [l]);
        }
        let ltf_start_x = ($.bar_index + offset_from_right);
        let ltf_end_x = ((($.bar_index + offset_from_right) + (num_candles * spacing)) + width);
        $result = [ltf_start_x, ltf_end_x];
      }
      return $result;
    }
    if (show_5min) {
      if (is_5m_start) {
        line.delete(or5_top_line.v);
        line.delete(or5_bot_line.v);
        line.delete(or5_mid_line.v);
        linefill.delete(or5_fill.v);
        label.delete(or5_high_label.v);
        label.delete(or5_low_label.v);
        label.delete(or5_mid_label.v);
        line.delete(or5_ext_high.v);
        line.delete(or5_ext_low.v);
        label.delete(or5_ext_high_label.v);
        label.delete(or5_ext_low_label.v);
        line.delete(or5_ltf_high_line.v);
        line.delete(or5_ltf_low_line.v);
        or5_start_bar.set($.bar_index);
        or5_captured.set(false);
        or5_high_broken.set(false);
        or5_low_broken.set(false);
        or5_extreme_first.set("none");
        or5_mid_retested.set(false);
        or5_ltf_frozen.set(false);
        or5_ext_high_reached.set(false);
        or5_ext_low_reached.set(false);
        $.method(or5_ltf_opens_frozen.v, "clear", null, []);
        $.method(or5_ltf_highs_frozen.v, "clear", null, []);
        $.method(or5_ltf_lows_frozen.v, "clear", null, []);
        $.method(or5_ltf_closes_frozen.v, "clear", null, []);
        or5_top_line.set(NaN);
        or5_bot_line.set(NaN);
        or5_mid_line.set(NaN);
        or5_fill.set(NaN);
        or5_high_label.set(NaN);
        or5_low_label.set(NaN);
        or5_mid_label.set(NaN);
        or5_ext_high.set(NaN);
        or5_ext_low.set(NaN);
        or5_ext_high_label.set(NaN);
        or5_ext_low_label.set(NaN);
      }
      if (((is_5m_session && !($.na(H5))) && !($.na(L5)))) {
        or5_high.set(H5);
        or5_low.set(L5);
        or5_mid.set(M5);
        or5_open.set(O5);
        or5_close.set(C5);
      }
      if (is_5m_end) {
        or5_end_bar.set($.bar_index);
        or5_captured.set(true);
      }
      if ((((is_5m_session && !(or5_ltf_frozen.v)) && !($.na(open_1m))) && (array.size(open_1m) > 0))) {
        for (let i$2 = 0, $step9 = $.loopStep(i$2, (array.size(open_1m) - 1), 1); $step9 > 0 ? i$2 <= (array.size(open_1m) - 1) : i$2 >= (array.size(open_1m) - 1); i$2 += $step9) {
          $.method(or5_ltf_opens_frozen.v, "push", null, [array.get(open_1m, i$2)]);
          $.method(or5_ltf_highs_frozen.v, "push", null, [array.get(high_1m, i$2)]);
          $.method(or5_ltf_lows_frozen.v, "push", null, [array.get(low_1m, i$2)]);
          $.method(or5_ltf_closes_frozen.v, "push", null, [array.get(close_1m, i$2)]);
        }
      }
      if ((is_5m_end && !(or5_ltf_frozen.v))) {
        or5_ltf_frozen.set(true);
        if (((or5_extreme_first.v === "none") && (array.size(or5_ltf_highs_frozen.v) > 0))) {
          for (let i$3 = 0, $step10 = $.loopStep(i$3, (array.size(or5_ltf_highs_frozen.v) - 1), 1); $step10 > 0 ? i$3 <= (array.size(or5_ltf_highs_frozen.v) - 1) : i$3 >= (array.size(or5_ltf_highs_frozen.v) - 1); i$3 += $step10) {
            let h_1m = array.get(or5_ltf_highs_frozen.v, i$3);
            let l_1m = array.get(or5_ltf_lows_frozen.v, i$3);
            if ((h_1m >= or5_high.v)) {
              or5_extreme_first.set("high");
              break;
            } else if ((l_1m <= or5_low.v)) {
              or5_extreme_first.set("low");
              break;
            }
          }
        }
      }
      if ((or5_captured.v && !(or5_mid_retested.v))) {
        if ((((($.high >= or5_mid.v) && ($.low <= or5_mid.v)) || (($.series("close", 1) < or5_mid.v) && ($.close >= or5_mid.v))) || (($.series("close", 1) > or5_mid.v) && ($.close <= or5_mid.v)))) {
          or5_mid_retested.set(true);
        }
      }
      if ((((or5_captured.v && !($.na(or5_high.v))) && !($.na(or5_low.v))) && $.na(or5_top_line.v))) {
        let is_bullish = (or5_close.v >= or5_open.v);
        let _color = (is_bullish ? bullish_color_5m : bearish_color_5m);
        let _fillcolor = (is_bullish ? bullish_fill_5m : bearish_fill_5m);
        or5_top_line.set(line.new(or5_start_bar.v, or5_high.v, $.bar_index, or5_high.v, $.named({ color: _color, style: get_style($c.child(84), boxStyle_5m), width: borderWidth_5m })));
        or5_bot_line.set(line.new(or5_start_bar.v, or5_low.v, $.bar_index, or5_low.v, $.named({ color: _color, style: get_style($c.child(85), boxStyle_5m), width: borderWidth_5m })));
        or5_fill.set(linefill.new(or5_top_line.v, or5_bot_line.v, _fillcolor));
        if (show_midLine_5m) {
          or5_mid_line.set(line.new(or5_start_bar.v, or5_mid.v, $.bar_index, or5_mid.v, $.named({ color: _color, style: get_style($c.child(86), lineStyle_5m), width: lineWidth_5m })));
        }
        if (show_extensions_5m) {
          let ext_high_price = (or5_high.v * (1 + (MEDIAN_EXT_5M_HIGH / 100)));
          let ext_low_price = (or5_low.v * (1 - (MEDIAN_EXT_5M_LOW / 100)));
          or5_ext_high.set(line.new(or5_start_bar.v, ext_high_price, $.bar_index, ext_high_price, $.named({ color: _color, style: get_style($c.child(87), ext_line_style_5m), width: ext_line_width_5m })));
          or5_ext_low.set(line.new(or5_start_bar.v, ext_low_price, $.bar_index, ext_low_price, $.named({ color: _color, style: get_style($c.child(88), ext_line_style_5m), width: ext_line_width_5m })));
        }
        let x = ((pos === "Left") ? or5_start_bar.v : $.bar_index);
        if (showL) {
          or5_high_label.set(label.new(x, or5_high.v, ("5m High" + (showP ? ((" (" + str.tostring(or5_high.v, "mintick")) + ")") : "")), $.named({ style: _style, color: color.new(_color, 100), textcolor: _color, size: get_label_size($c.child(89), "Normal") })));
          or5_low_label.set(label.new(x, or5_low.v, ("5m Low" + (showP ? ((" (" + str.tostring(or5_low.v, "mintick")) + ")") : "")), $.named({ style: _style, color: color.new(_color, 100), textcolor: _color, size: get_label_size($c.child(90), "Normal") })));
          if (show_midLine_5m) {
            or5_mid_label.set(label.new(x, or5_mid.v, ("5m Mid" + (showP ? ((" (" + str.tostring(or5_mid.v, "mintick")) + ")") : "")), $.named({ style: _style, color: color.new(_color, 100), textcolor: _color, size: get_label_size($c.child(91), "Normal") })));
          }
        }
        if ((show_extensions_5m && show_ext_labels_5m)) {
          let ext_high_price$2 = (or5_high.v * (1 + (MEDIAN_EXT_5M_HIGH / 100)));
          let ext_low_price$2 = (or5_low.v * (1 - (MEDIAN_EXT_5M_LOW / 100)));
          or5_ext_high_label.set(label.new(x, ext_high_price$2, "Med Ext +0.41%", $.named({ style: _style, color: color.new(_color, 100), textcolor: _color, size: get_label_size($c.child(92), "Small") })));
          or5_ext_low_label.set(label.new(x, ext_low_price$2, "Med Ext -0.45%", $.named({ style: _style, color: color.new(_color, 100), textcolor: _color, size: get_label_size($c.child(93), "Small") })));
        }
      }
      if (((((or5_captured.v && show_ltf_5m) && or5_ltf_frozen.v) && (array.size(or5_ltf_opens_frozen.v) > 0)) && is_ny_session)) {
        let [ltf_start_x$2, ltf_end_x$2] = $.tuple(draw_ltf_candles($c.child(94), ltf5.v, or5_ltf_opens_frozen.v, or5_ltf_highs_frozen.v, or5_ltf_lows_frozen.v, or5_ltf_closes_frozen.v, ltf_bull_color_5m, ltf_bear_color_5m, ltf_offset_5m, ltf_5m_count, ltf_spacing_5m, ltf_width_5m));
        if ((show_ltf_range_5m && (array.size(ltf5.v.highs) > 0))) {
          line.delete(or5_ltf_high_line.v);
          line.delete(or5_ltf_low_line.v);
          let ltf_high = array.max(ltf5.v.highs);
          let ltf_low = array.min(ltf5.v.lows);
          or5_ltf_high_line.set(line.new(ltf_start_x$2, ltf_high, ltf_end_x$2, ltf_high, $.named({ color: ltf_range_color_5m, style: get_style($c.child(95), ltf_range_style_5m), width: ltf_range_width_5m })));
          or5_ltf_low_line.set(line.new(ltf_start_x$2, ltf_low, ltf_end_x$2, ltf_low, $.named({ color: ltf_range_color_5m, style: get_style($c.child(96), ltf_range_style_5m), width: ltf_range_width_5m })));
        }
      }
      if (((or5_captured.v && !($.na(or5_top_line.v))) && is_ny_session)) {
        or5_end_bar.set($.bar_index);
        if (!($.na(or5_top_line.v))) {
          line.set_x2(or5_top_line.v, $.bar_index);
        }
        if (!($.na(or5_bot_line.v))) {
          line.set_x2(or5_bot_line.v, $.bar_index);
        }
        if ((!($.na(or5_mid_line.v)) && show_midLine_5m)) {
          line.set_x2(or5_mid_line.v, $.bar_index);
        }
        if ((!($.na(or5_ext_high.v)) && show_extensions_5m)) {
          line.set_x2(or5_ext_high.v, $.bar_index);
        }
        if ((!($.na(or5_ext_low.v)) && show_extensions_5m)) {
          line.set_x2(or5_ext_low.v, $.bar_index);
        }
        if ((showL && (pos === "Right"))) {
          if (!($.na(or5_high_label.v))) {
            label.set_x(or5_high_label.v, $.bar_index);
          }
          if (!($.na(or5_low_label.v))) {
            label.set_x(or5_low_label.v, $.bar_index);
          }
          if ((!($.na(or5_mid_label.v)) && show_midLine_5m)) {
            label.set_x(or5_mid_label.v, $.bar_index);
          }
        }
        if (((show_extensions_5m && show_ext_labels_5m) && (pos === "Right"))) {
          if (!($.na(or5_ext_high_label.v))) {
            label.set_x(or5_ext_high_label.v, $.bar_index);
          }
          if (!($.na(or5_ext_low_label.v))) {
            label.set_x(or5_ext_low_label.v, $.bar_index);
          }
        }
        if (!(is_5m_session)) {
          if ((!(or5_high_broken.v) && ($.high > or5_high.v))) {
            or5_high_broken.set(true);
          }
          if ((!(or5_low_broken.v) && ($.low < or5_low.v))) {
            or5_low_broken.set(true);
          }
          if (show_extensions_5m) {
            let ext_high_price$3 = (or5_high.v * (1 + (MEDIAN_EXT_5M_HIGH / 100)));
            let ext_low_price$3 = (or5_low.v * (1 - (MEDIAN_EXT_5M_LOW / 100)));
            if ((!(or5_ext_high_reached.v) && ($.high > ext_high_price$3))) {
              or5_ext_high_reached.set(true);
            }
            if ((!(or5_ext_low_reached.v) && ($.low < ext_low_price$3))) {
              or5_ext_low_reached.set(true);
            }
          }
        }
      }
    }
    if (show_15min) {
      if (is_15m_start) {
        line.delete(or15_top_line.v);
        line.delete(or15_bot_line.v);
        line.delete(or15_mid_line.v);
        linefill.delete(or15_fill.v);
        label.delete(or15_high_label.v);
        label.delete(or15_low_label.v);
        label.delete(or15_mid_label.v);
        line.delete(or15_ext_high.v);
        line.delete(or15_ext_low.v);
        label.delete(or15_ext_high_label.v);
        label.delete(or15_ext_low_label.v);
        line.delete(or15_ltf_high_line.v);
        line.delete(or15_ltf_low_line.v);
        or15_start_bar.set($.bar_index);
        or15_captured.set(false);
        or15_high_broken.set(false);
        or15_low_broken.set(false);
        or15_extreme_first.set("none");
        or15_mid_retested.set(false);
        or15_ltf_frozen.set(false);
        or15_ext_high_reached.set(false);
        or15_ext_low_reached.set(false);
        $.method(or15_ltf_opens_frozen.v, "clear", null, []);
        $.method(or15_ltf_highs_frozen.v, "clear", null, []);
        $.method(or15_ltf_lows_frozen.v, "clear", null, []);
        $.method(or15_ltf_closes_frozen.v, "clear", null, []);
        or15_top_line.set(NaN);
        or15_bot_line.set(NaN);
        or15_mid_line.set(NaN);
        or15_fill.set(NaN);
        or15_high_label.set(NaN);
        or15_low_label.set(NaN);
        or15_mid_label.set(NaN);
        or15_ext_high.set(NaN);
        or15_ext_low.set(NaN);
        or15_ext_high_label.set(NaN);
        or15_ext_low_label.set(NaN);
      }
      if (((is_15m_session && !($.na(H15))) && !($.na(L15)))) {
        or15_high.set(H15);
        or15_low.set(L15);
        or15_mid.set(M15);
        or15_open.set(O15);
        or15_close.set(C15);
      }
      if (is_15m_end) {
        or15_end_bar.set($.bar_index);
        or15_captured.set(true);
      }
      if ((((is_15m_session && !(or15_ltf_frozen.v)) && !($.na(open_1m))) && (array.size(open_1m) > 0))) {
        for (let i$4 = 0, $step11 = $.loopStep(i$4, (array.size(open_1m) - 1), 1); $step11 > 0 ? i$4 <= (array.size(open_1m) - 1) : i$4 >= (array.size(open_1m) - 1); i$4 += $step11) {
          $.method(or15_ltf_opens_frozen.v, "push", null, [array.get(open_1m, i$4)]);
          $.method(or15_ltf_highs_frozen.v, "push", null, [array.get(high_1m, i$4)]);
          $.method(or15_ltf_lows_frozen.v, "push", null, [array.get(low_1m, i$4)]);
          $.method(or15_ltf_closes_frozen.v, "push", null, [array.get(close_1m, i$4)]);
        }
      }
      if ((is_15m_end && !(or15_ltf_frozen.v))) {
        or15_ltf_frozen.set(true);
        if (((or15_extreme_first.v === "none") && (array.size(or15_ltf_highs_frozen.v) > 0))) {
          for (let i$5 = 0, $step12 = $.loopStep(i$5, (array.size(or15_ltf_highs_frozen.v) - 1), 1); $step12 > 0 ? i$5 <= (array.size(or15_ltf_highs_frozen.v) - 1) : i$5 >= (array.size(or15_ltf_highs_frozen.v) - 1); i$5 += $step12) {
            let h_1m$2 = array.get(or15_ltf_highs_frozen.v, i$5);
            let l_1m$2 = array.get(or15_ltf_lows_frozen.v, i$5);
            if ((h_1m$2 >= or15_high.v)) {
              or15_extreme_first.set("high");
              break;
            } else if ((l_1m$2 <= or15_low.v)) {
              or15_extreme_first.set("low");
              break;
            }
          }
        }
      }
      if ((or15_captured.v && !(or15_mid_retested.v))) {
        if ((((($.high >= or15_mid.v) && ($.low <= or15_mid.v)) || (($.series("close", 1) < or15_mid.v) && ($.close >= or15_mid.v))) || (($.series("close", 1) > or15_mid.v) && ($.close <= or15_mid.v)))) {
          or15_mid_retested.set(true);
        }
      }
      if ((((or15_captured.v && !($.na(or15_high.v))) && !($.na(or15_low.v))) && $.na(or15_top_line.v))) {
        let is_bullish$2 = (or15_close.v >= or15_open.v);
        let _color$2 = (is_bullish$2 ? bullish_color_15m : bearish_color_15m);
        let _fillcolor$2 = (is_bullish$2 ? bullish_fill_15m : bearish_fill_15m);
        or15_top_line.set(line.new(or15_start_bar.v, or15_high.v, $.bar_index, or15_high.v, $.named({ color: _color$2, style: get_style($c.child(97), boxStyle_15m), width: borderWidth_15m })));
        or15_bot_line.set(line.new(or15_start_bar.v, or15_low.v, $.bar_index, or15_low.v, $.named({ color: _color$2, style: get_style($c.child(98), boxStyle_15m), width: borderWidth_15m })));
        or15_fill.set(linefill.new(or15_top_line.v, or15_bot_line.v, _fillcolor$2));
        if (show_midLine_15m) {
          or15_mid_line.set(line.new(or15_start_bar.v, or15_mid.v, $.bar_index, or15_mid.v, $.named({ color: _color$2, style: get_style($c.child(99), lineStyle_15m), width: lineWidth_15m })));
        }
        if (show_extensions_15m) {
          let ext_high_price$4 = (or15_high.v * (1 + (MEDIAN_EXT_15M_HIGH / 100)));
          let ext_low_price$4 = (or15_low.v * (1 - (MEDIAN_EXT_15M_LOW / 100)));
          or15_ext_high.set(line.new(or15_start_bar.v, ext_high_price$4, $.bar_index, ext_high_price$4, $.named({ color: _color$2, style: get_style($c.child(100), ext_line_style_15m), width: ext_line_width_15m })));
          or15_ext_low.set(line.new(or15_start_bar.v, ext_low_price$4, $.bar_index, ext_low_price$4, $.named({ color: _color$2, style: get_style($c.child(101), ext_line_style_15m), width: ext_line_width_15m })));
        }
        let x$2 = ((pos === "Left") ? or15_start_bar.v : $.bar_index);
        if (showL) {
          or15_high_label.set(label.new(x$2, or15_high.v, ("15m High" + (showP ? ((" (" + str.tostring(or15_high.v, "mintick")) + ")") : "")), $.named({ style: _style, color: color.new(_color$2, 100), textcolor: _color$2, size: get_label_size($c.child(102), "Normal") })));
          or15_low_label.set(label.new(x$2, or15_low.v, ("15m Low" + (showP ? ((" (" + str.tostring(or15_low.v, "mintick")) + ")") : "")), $.named({ style: _style, color: color.new(_color$2, 100), textcolor: _color$2, size: get_label_size($c.child(103), "Normal") })));
          if (show_midLine_15m) {
            or15_mid_label.set(label.new(x$2, or15_mid.v, ("15m Mid" + (showP ? ((" (" + str.tostring(or15_mid.v, "mintick")) + ")") : "")), $.named({ style: _style, color: color.new(_color$2, 100), textcolor: _color$2, size: get_label_size($c.child(104), "Normal") })));
          }
        }
        if ((show_extensions_15m && show_ext_labels_15m)) {
          let ext_high_price$5 = (or15_high.v * (1 + (MEDIAN_EXT_15M_HIGH / 100)));
          let ext_low_price$5 = (or15_low.v * (1 - (MEDIAN_EXT_15M_LOW / 100)));
          or15_ext_high_label.set(label.new(x$2, ext_high_price$5, "Med Ext +0.38%", $.named({ style: _style, color: color.new(_color$2, 100), textcolor: _color$2, size: get_label_size($c.child(105), "Small") })));
          or15_ext_low_label.set(label.new(x$2, ext_low_price$5, "Med Ext -0.42%", $.named({ style: _style, color: color.new(_color$2, 100), textcolor: _color$2, size: get_label_size($c.child(106), "Small") })));
        }
      }
      if (((((or15_captured.v && show_ltf_15m) && or15_ltf_frozen.v) && (array.size(or15_ltf_opens_frozen.v) > 0)) && is_ny_session)) {
        let [ltf_start_x$3, ltf_end_x$3] = $.tuple(draw_ltf_candles($c.child(107), ltf15.v, or15_ltf_opens_frozen.v, or15_ltf_highs_frozen.v, or15_ltf_lows_frozen.v, or15_ltf_closes_frozen.v, ltf_bull_color_15m, ltf_bear_color_15m, ltf_offset_15m, ltf_15m_count, ltf_spacing_15m, ltf_width_15m));
        if ((show_ltf_range_15m && (array.size(ltf15.v.highs) > 0))) {
          line.delete(or15_ltf_high_line.v);
          line.delete(or15_ltf_low_line.v);
          let ltf_high$2 = array.max(ltf15.v.highs);
          let ltf_low$2 = array.min(ltf15.v.lows);
          or15_ltf_high_line.set(line.new(ltf_start_x$3, ltf_high$2, ltf_end_x$3, ltf_high$2, $.named({ color: ltf_range_color_15m, style: get_style($c.child(108), ltf_range_style_15m), width: ltf_range_width_15m })));
          or15_ltf_low_line.set(line.new(ltf_start_x$3, ltf_low$2, ltf_end_x$3, ltf_low$2, $.named({ color: ltf_range_color_15m, style: get_style($c.child(109), ltf_range_style_15m), width: ltf_range_width_15m })));
        }
      }
      if (((or15_captured.v && !($.na(or15_top_line.v))) && is_ny_session)) {
        or15_end_bar.set($.bar_index);
        if (!($.na(or15_top_line.v))) {
          line.set_x2(or15_top_line.v, $.bar_index);
        }
        if (!($.na(or15_bot_line.v))) {
          line.set_x2(or15_bot_line.v, $.bar_index);
        }
        if ((!($.na(or15_mid_line.v)) && show_midLine_15m)) {
          line.set_x2(or15_mid_line.v, $.bar_index);
        }
        if ((!($.na(or15_ext_high.v)) && show_extensions_15m)) {
          line.set_x2(or15_ext_high.v, $.bar_index);
        }
        if ((!($.na(or15_ext_low.v)) && show_extensions_15m)) {
          line.set_x2(or15_ext_low.v, $.bar_index);
        }
        if ((showL && (pos === "Right"))) {
          if (!($.na(or15_high_label.v))) {
            label.set_x(or15_high_label.v, $.bar_index);
          }
          if (!($.na(or15_low_label.v))) {
            label.set_x(or15_low_label.v, $.bar_index);
          }
          if ((!($.na(or15_mid_label.v)) && show_midLine_15m)) {
            label.set_x(or15_mid_label.v, $.bar_index);
          }
        }
        if (((show_extensions_15m && show_ext_labels_15m) && (pos === "Right"))) {
          if (!($.na(or15_ext_high_label.v))) {
            label.set_x(or15_ext_high_label.v, $.bar_index);
          }
          if (!($.na(or15_ext_low_label.v))) {
            label.set_x(or15_ext_low_label.v, $.bar_index);
          }
        }
        if (!(is_15m_session)) {
          if ((!(or15_high_broken.v) && ($.high > or15_high.v))) {
            or15_high_broken.set(true);
          }
          if ((!(or15_low_broken.v) && ($.low < or15_low.v))) {
            or15_low_broken.set(true);
          }
          if (show_extensions_15m) {
            let ext_high_price$6 = (or15_high.v * (1 + (MEDIAN_EXT_15M_HIGH / 100)));
            let ext_low_price$6 = (or15_low.v * (1 - (MEDIAN_EXT_15M_LOW / 100)));
            if ((!(or15_ext_high_reached.v) && ($.high > ext_high_price$6))) {
              or15_ext_high_reached.set(true);
            }
            if ((!(or15_ext_low_reached.v) && ($.low < ext_low_price$6))) {
              or15_ext_low_reached.set(true);
            }
          }
        }
      }
    }
    if ((show_stats_table && (or5_captured.v || or15_captured.v))) {
      const stats_table = $c.cell(110);
      if (!stats_table.ready) {
        stats_table.set(NaN);
      }
      table.delete(stats_table.past(stats_table.v, 1));
      let table_pos = get_table_position($c.child(111), stats_table_pos);
      let table_size = get_table_text_size($c.child(112), stats_table_size);
      let header_bg = color.rgb(64, 64, 64);
      let header_text = color.white;
      let cell_bg = color.white;
      let cell_text = color.rgb(64, 64, 64);
      let pending_bg = color.rgb(255, 235, 59);
      let pending_text = color.rgb(64, 64, 64);
      let validated_bg = color.rgb(0, 150, 136);
      let validated_text = color.white;
      stats_table.set(table.new(table_pos, 3, 35, $.named({ border_width: 1, border_color: color.rgb(64, 64, 64), bgcolor: cell_bg })));
      let session_ended = (is_ny_session_end || !(is_ny_session));
      let row = 0;
      table.cell(stats_table.v, 0, row, "━━━ ORB STATISTICS ━━━", $.named({ bgcolor: header_bg, text_color: header_text, text_size: table_size, text_font_family: "family_monospace" }));
      table.merge_cells(stats_table.v, 0, row, 2, row);
      row = (row + 1);
      if ((show_5min && or5_captured.v)) {
        let is_bull_5m = (or5_close.v >= or5_open.v);
        let extreme_5m = or5_extreme_first.v;
        table.cell(stats_table.v, 0, row, "━━━ 5-MIN ORB ━━━", $.named({ bgcolor: header_bg, text_color: header_text, text_size: table_size, text_font_family: "family_monospace" }));
        table.merge_cells(stats_table.v, 0, row, 2, row);
        row = (row + 1);
        table.cell(stats_table.v, 0, row, "Direction", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        let dir_text = (is_bull_5m ? "Bullish" : "Bearish");
        let dir_color = (is_bull_5m ? bullish_color_5m : bearish_color_5m);
        table.cell(stats_table.v, 1, row, dir_text, $.named({ bgcolor: cell_bg, text_color: dir_color, text_size: table_size, text_font_family: "family_monospace" }));
        table.cell(stats_table.v, 2, row, "Validated", $.named({ bgcolor: validated_bg, text_color: validated_text, text_size: table_size, text_font_family: "family_monospace" }));
        row = (row + 1);
        table.cell(stats_table.v, 0, row, "Extreme First", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        let extreme_text = ((extreme_5m === "high") ? "High First" : ((extreme_5m === "low") ? "Low First" : "Unknown"));
        table.cell(stats_table.v, 1, row, extreme_text, $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        let extreme_validated = $.ne(extreme_5m, "none");
        let status_bg = (extreme_validated ? validated_bg : pending_bg);
        let status_text = (extreme_validated ? validated_text : pending_text);
        let status_symbol = (extreme_validated ? "Validated" : "Pending");
        table.cell(stats_table.v, 2, row, status_symbol, $.named({ bgcolor: status_bg, text_color: status_text, text_size: table_size, text_font_family: "family_monospace" }));
        row = (row + 1);
        table.cell(stats_table.v, 0, row, "Extension ↑", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        table.cell(stats_table.v, 1, row, "84.9%", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        let ext_up_validated = or5_ext_high_reached.v;
        status_bg = (ext_up_validated ? validated_bg : pending_bg);
        status_text = (ext_up_validated ? validated_text : pending_text);
        status_symbol = (ext_up_validated ? "Validated" : "Pending");
        table.cell(stats_table.v, 2, row, status_symbol, $.named({ bgcolor: status_bg, text_color: status_text, text_size: table_size, text_font_family: "family_monospace" }));
        row = (row + 1);
        table.cell(stats_table.v, 0, row, "Extension ↓", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        table.cell(stats_table.v, 1, row, "81.0%", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        let ext_down_validated = or5_ext_low_reached.v;
        status_bg = (ext_down_validated ? validated_bg : pending_bg);
        status_text = (ext_down_validated ? validated_text : pending_text);
        status_symbol = (ext_down_validated ? "Validated" : "Pending");
        table.cell(stats_table.v, 2, row, status_symbol, $.named({ bgcolor: status_bg, text_color: status_text, text_size: table_size, text_font_family: "family_monospace" }));
        row = (row + 1);
        if ($.ne(extreme_5m, "none")) {
          let retest_prob = 0;
          if ((is_bull_5m && (extreme_5m === "high"))) {
            retest_prob = 88.4;
          } else if ((is_bull_5m && (extreme_5m === "low"))) {
            retest_prob = 81.8;
          } else if ((!(is_bull_5m) && (extreme_5m === "high"))) {
            retest_prob = 82.7;
          } else if ((!(is_bull_5m) && (extreme_5m === "low"))) {
            retest_prob = 85.6;
          }
          table.cell(stats_table.v, 0, row, "Midpoint Retest", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          table.cell(stats_table.v, 1, row, (str.tostring(retest_prob, "#.#") + "%"), $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          status_bg = (or5_mid_retested.v ? validated_bg : pending_bg);
          status_text = (or5_mid_retested.v ? validated_text : pending_text);
          status_symbol = (or5_mid_retested.v ? "Validated" : "Pending");
          table.cell(stats_table.v, 2, row, status_symbol, $.named({ bgcolor: status_bg, text_color: status_text, text_size: table_size, text_font_family: "family_monospace" }));
          row = (row + 1);
        }
        if ($.ne(extreme_5m, "none")) {
          let ib_prob = 0;
          let ib_dir = "";
          if ((is_bull_5m && (extreme_5m === "low"))) {
            ib_prob = 68.7;
            ib_dir = "Bullish";
          } else if ((is_bull_5m && (extreme_5m === "high"))) {
            ib_prob = 61.6;
            ib_dir = "Bullish";
          } else if ((!(is_bull_5m) && (extreme_5m === "high"))) {
            ib_prob = 64.8;
            ib_dir = "Bearish";
          } else if ((!(is_bull_5m) && (extreme_5m === "low"))) {
            ib_prob = 58.6;
            ib_dir = "Bearish";
          }
          table.cell(stats_table.v, 0, row, "IB Prediction", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          table.cell(stats_table.v, 1, row, (((ib_dir + " ") + str.tostring(ib_prob, "#.#")) + "%"), $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          status_bg = (ib_captured.v ? validated_bg : pending_bg);
          status_text = (ib_captured.v ? validated_text : pending_text);
          status_symbol = (ib_captured.v ? "Validated" : "Pending");
          table.cell(stats_table.v, 2, row, status_symbol, $.named({ bgcolor: status_bg, text_color: status_text, text_size: table_size, text_font_family: "family_monospace" }));
          row = (row + 1);
        }
        if ($.ne(extreme_5m, "none")) {
          let break_prob = 0;
          let break_dir = "";
          if ((is_bull_5m && (extreme_5m === "low"))) {
            break_prob = 79.9;
            break_dir = "High";
          } else if ((is_bull_5m && (extreme_5m === "high"))) {
            break_prob = 66.3;
            break_dir = "High";
          } else if ((!(is_bull_5m) && (extreme_5m === "high"))) {
            break_prob = 74.6;
            break_dir = "Low";
          } else if ((!(is_bull_5m) && (extreme_5m === "low"))) {
            break_prob = 67.4;
            break_dir = "Low";
          }
          table.cell(stats_table.v, 0, row, "Next Break", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          table.cell(stats_table.v, 1, row, (((break_dir + " ") + str.tostring(break_prob, "#.#")) + "%"), $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          let break_validated = (or5_high_broken.v || or5_low_broken.v);
          status_bg = (break_validated ? validated_bg : pending_bg);
          status_text = (break_validated ? validated_text : pending_text);
          status_symbol = (break_validated ? "Validated" : "Pending");
          table.cell(stats_table.v, 2, row, status_symbol, $.named({ bgcolor: status_bg, text_color: status_text, text_size: table_size, text_font_family: "family_monospace" }));
          row = (row + 1);
        }
        if ((or5_high_broken.v || or5_low_broken.v)) {
          let close_prob = 0;
          let close_dir = "";
          if ((is_bull_5m && or5_high_broken.v)) {
            close_prob = 67.1;
            close_dir = "Bullish";
          } else if ((is_bull_5m && or5_low_broken.v)) {
            close_prob = 53.2;
            close_dir = "Bullish";
          } else if ((!(is_bull_5m) && or5_high_broken.v)) {
            close_prob = 60.8;
            close_dir = "Bullish";
          } else if ((!(is_bull_5m) && or5_low_broken.v)) {
            close_prob = 60.5;
            close_dir = "Bearish";
          }
          table.cell(stats_table.v, 0, row, "Session Close", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          table.cell(stats_table.v, 1, row, (((close_dir + " ") + str.tostring(close_prob, "#.#")) + "%"), $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          status_bg = (session_ended ? validated_bg : pending_bg);
          status_text = (session_ended ? validated_text : pending_text);
          status_symbol = (session_ended ? "Validated" : "Pending");
          table.cell(stats_table.v, 2, row, status_symbol, $.named({ bgcolor: status_bg, text_color: status_text, text_size: table_size, text_font_family: "family_monospace" }));
          row = (row + 1);
        }
        table.cell(stats_table.v, 0, row, "", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size }));
        table.merge_cells(stats_table.v, 0, row, 2, row);
        row = (row + 1);
      }
      if ((show_15min && or15_captured.v)) {
        let is_bull_15m = (or15_close.v >= or15_open.v);
        let extreme_15m = or15_extreme_first.v;
        table.cell(stats_table.v, 0, row, "━━━ 15-MIN ORB ━━━", $.named({ bgcolor: header_bg, text_color: header_text, text_size: table_size, text_font_family: "family_monospace" }));
        table.merge_cells(stats_table.v, 0, row, 2, row);
        row = (row + 1);
        table.cell(stats_table.v, 0, row, "Direction", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        let dir_text$2 = (is_bull_15m ? "Bullish" : "Bearish");
        let dir_color$2 = (is_bull_15m ? bullish_color_15m : bearish_color_15m);
        table.cell(stats_table.v, 1, row, dir_text$2, $.named({ bgcolor: cell_bg, text_color: dir_color$2, text_size: table_size, text_font_family: "family_monospace" }));
        table.cell(stats_table.v, 2, row, "Validated", $.named({ bgcolor: validated_bg, text_color: validated_text, text_size: table_size, text_font_family: "family_monospace" }));
        row = (row + 1);
        table.cell(stats_table.v, 0, row, "Extreme First", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        let extreme_text$2 = ((extreme_15m === "high") ? "High First" : ((extreme_15m === "low") ? "Low First" : "Unknown"));
        table.cell(stats_table.v, 1, row, extreme_text$2, $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        let extreme_validated$2 = $.ne(extreme_15m, "none");
        let status_bg$2 = (extreme_validated$2 ? validated_bg : pending_bg);
        let status_text$2 = (extreme_validated$2 ? validated_text : pending_text);
        let status_symbol$2 = (extreme_validated$2 ? "Validated" : "Pending");
        table.cell(stats_table.v, 2, row, status_symbol$2, $.named({ bgcolor: status_bg$2, text_color: status_text$2, text_size: table_size, text_font_family: "family_monospace" }));
        row = (row + 1);
        table.cell(stats_table.v, 0, row, "Extension ↑", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        table.cell(stats_table.v, 1, row, "77.2%", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        let ext_up_validated$2 = or15_ext_high_reached.v;
        status_bg$2 = (ext_up_validated$2 ? validated_bg : pending_bg);
        status_text$2 = (ext_up_validated$2 ? validated_text : pending_text);
        status_symbol$2 = (ext_up_validated$2 ? "Validated" : "Pending");
        table.cell(stats_table.v, 2, row, status_symbol$2, $.named({ bgcolor: status_bg$2, text_color: status_text$2, text_size: table_size, text_font_family: "family_monospace" }));
        row = (row + 1);
        table.cell(stats_table.v, 0, row, "Extension ↓", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        table.cell(stats_table.v, 1, row, "73.5%", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
        let ext_down_validated$2 = or15_ext_low_reached.v;
        status_bg$2 = (ext_down_validated$2 ? validated_bg : pending_bg);
        status_text$2 = (ext_down_validated$2 ? validated_text : pending_text);
        status_symbol$2 = (ext_down_validated$2 ? "Validated" : "Pending");
        table.cell(stats_table.v, 2, row, status_symbol$2, $.named({ bgcolor: status_bg$2, text_color: status_text$2, text_size: table_size, text_font_family: "family_monospace" }));
        row = (row + 1);
        if ($.ne(extreme_15m, "none")) {
          let retest_prob$2 = 0;
          if ((is_bull_15m && (extreme_15m === "high"))) {
            retest_prob$2 = 80.8;
          } else if ((is_bull_15m && (extreme_15m === "low"))) {
            retest_prob$2 = 71.4;
          } else if ((!(is_bull_15m) && (extreme_15m === "high"))) {
            retest_prob$2 = 72.8;
          } else if ((!(is_bull_15m) && (extreme_15m === "low"))) {
            retest_prob$2 = 83.8;
          }
          table.cell(stats_table.v, 0, row, "Midpoint Retest", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          table.cell(stats_table.v, 1, row, (str.tostring(retest_prob$2, "#.#") + "%"), $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          status_bg$2 = (or15_mid_retested.v ? validated_bg : pending_bg);
          status_text$2 = (or15_mid_retested.v ? validated_text : pending_text);
          status_symbol$2 = (or15_mid_retested.v ? "Validated" : "Pending");
          table.cell(stats_table.v, 2, row, status_symbol$2, $.named({ bgcolor: status_bg$2, text_color: status_text$2, text_size: table_size, text_font_family: "family_monospace" }));
          row = (row + 1);
        }
        if ($.ne(extreme_15m, "none")) {
          let ib_prob$2 = 0;
          let ib_dir$2 = "";
          if ((is_bull_15m && (extreme_15m === "low"))) {
            ib_prob$2 = 74;
            ib_dir$2 = "Bullish";
          } else if ((is_bull_15m && (extreme_15m === "high"))) {
            ib_prob$2 = 59.6;
            ib_dir$2 = "Bullish";
          } else if ((!(is_bull_15m) && (extreme_15m === "high"))) {
            ib_prob$2 = 73.2;
            ib_dir$2 = "Bearish";
          } else if ((!(is_bull_15m) && (extreme_15m === "low"))) {
            ib_prob$2 = 50.3;
            ib_dir$2 = "Bearish";
          }
          table.cell(stats_table.v, 0, row, "IB Prediction", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          table.cell(stats_table.v, 1, row, (((ib_dir$2 + " ") + str.tostring(ib_prob$2, "#.#")) + "%"), $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          status_bg$2 = (ib_captured.v ? validated_bg : pending_bg);
          status_text$2 = (ib_captured.v ? validated_text : pending_text);
          status_symbol$2 = (ib_captured.v ? "Validated" : "Pending");
          table.cell(stats_table.v, 2, row, status_symbol$2, $.named({ bgcolor: status_bg$2, text_color: status_text$2, text_size: table_size, text_font_family: "family_monospace" }));
          row = (row + 1);
        }
        if ($.ne(extreme_15m, "none")) {
          let break_prob$2 = 0;
          let break_dir$2 = "";
          if ((is_bull_15m && (extreme_15m === "low"))) {
            break_prob$2 = 75.3;
            break_dir$2 = "High";
          } else if ((is_bull_15m && (extreme_15m === "high"))) {
            break_prob$2 = 59.6;
            break_dir$2 = "High";
          } else if ((!(is_bull_15m) && (extreme_15m === "high"))) {
            break_prob$2 = 74.4;
            break_dir$2 = "Low";
          } else if ((!(is_bull_15m) && (extreme_15m === "low"))) {
            break_prob$2 = 61.8;
            break_dir$2 = "Low";
          }
          table.cell(stats_table.v, 0, row, "Next Break", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          table.cell(stats_table.v, 1, row, (((break_dir$2 + " ") + str.tostring(break_prob$2, "#.#")) + "%"), $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          let break_validated$2 = (or15_high_broken.v || or15_low_broken.v);
          status_bg$2 = (break_validated$2 ? validated_bg : pending_bg);
          status_text$2 = (break_validated$2 ? validated_text : pending_text);
          status_symbol$2 = (break_validated$2 ? "Validated" : "Pending");
          table.cell(stats_table.v, 2, row, status_symbol$2, $.named({ bgcolor: status_bg$2, text_color: status_text$2, text_size: table_size, text_font_family: "family_monospace" }));
          row = (row + 1);
        }
        if ((or15_high_broken.v || or15_low_broken.v)) {
          let close_prob$2 = 0;
          let close_dir$2 = "";
          if ((is_bull_15m && or15_high_broken.v)) {
            close_prob$2 = 74.3;
            close_dir$2 = "Bullish";
          } else if ((is_bull_15m && or15_low_broken.v)) {
            close_prob$2 = 49.7;
            close_dir$2 = "Bullish";
          } else if ((!(is_bull_15m) && or15_high_broken.v)) {
            close_prob$2 = 57;
            close_dir$2 = "Bullish";
          } else if ((!(is_bull_15m) && or15_low_broken.v)) {
            close_prob$2 = 66;
            close_dir$2 = "Bearish";
          }
          table.cell(stats_table.v, 0, row, "Session Close", $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          table.cell(stats_table.v, 1, row, (((close_dir$2 + " ") + str.tostring(close_prob$2, "#.#")) + "%"), $.named({ bgcolor: cell_bg, text_color: cell_text, text_size: table_size, text_font_family: "family_monospace" }));
          status_bg$2 = (session_ended ? validated_bg : pending_bg);
          status_text$2 = (session_ended ? validated_text : pending_text);
          status_symbol$2 = (session_ended ? "Validated" : "Pending");
          table.cell(stats_table.v, 2, row, status_symbol$2, $.named({ bgcolor: status_bg$2, text_color: status_text$2, text_size: table_size, text_font_family: "family_monospace" }));
          row = (row + 1);
        }
      }
    }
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
