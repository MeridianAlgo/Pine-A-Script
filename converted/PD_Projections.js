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
    $.declare("indicator", { title: "PD Projections+ (M1D)", shorttitle: "PDP+", overlay: true, max_lines_count: 30, max_labels_count: 20, max_boxes_count: 20 });
    let G_READ = "Read";
    let G_LOOK = "Look";
    let G_TBL = "Tables";
    let adrLen = input.int(5, "ADR length (days)");
    let atrLen = input.int(14, "ATR length (days)");
    let basis = input.string("ADR and ATR", "Expected range from");
    let band = input.int(15, "Expand / contract margin (%)");
    let keepN = input.int(500, "Most past days per kind");
    let minN = input.int(20, "Fewest past days per kind");
    let showBox = input.bool(true, "Previous day box");
    let showPD = input.bool(true, "PDH and PDL");
    let showEQ = input.bool(true, "PDEQ");
    let showMv = input.bool(true, "Move zones");
    let showDO = input.bool(false, "Day open");
    let showMO = input.bool(true, "Midnight open");
    let showLbl = input.bool(true, "Labels");
    let showPx = input.bool(false, "Prices on names");
    let TXT = input.int(10, "Text size");
    let runway = input.int(8, "Names start (bars past price)");
    let BULL = input.color("#A88BE6", "Bullish");
    let BEAR = input.color("#4A4A4A", "Bearish");
    let shadeTr = input.int(88, "Shade transparency");
    let showTbl = input.bool(true, "Read table");
    let tblPos = input.string("Top Right", "Position");
    let screen = input.string("PC", "Screen");
    let showNY = input.bool(true, "New York part of the previous day");
    let nyCol = input.color(color.new("#787B86", 72), "New York shade");
    let showWO = input.bool(true, "Week open");
    let showPMO = input.bool(true, "Previous month open");
    let farX = input.float(2, "Hide W OPEN and PMO further than (x ADR)");
    let ldCol = input.color("#F23645", "London shade");
    let showLD = input.bool(true, "London move zones");
    let only15 = input.bool(true, "PDEQ and opens on 15m and under only");
    let DARK = (((color.r(chart.bg_color) + color.g(chart.bg_color)) + color.b(chart.bg_color)) < 384);
    let INK = (DARK ? "#FFFFFF" : "#000000");
    let MUTE = (DARK ? "#B2B5BE" : "#4A4A4A");
    let PILL = color.new("#787B86", 75);
    let HEAD = color.new("#787B86", 88);
    let P_UP = color.new(BULL, 55);
    let P_DN = color.new(BEAR, 60);
    let NOFILL = color.new("#FFFFFF", 100);
    let TZ = "America/New_York";
    let MAX_REACH = 4900;
    let ROW_SHARE = ((screen === "Phone") ? 0.043 : 0.024);
    undefined;
    let LD_FROM = 2;
    let LD_TO = 5;
    let LD_HIDE = 7;
    let LD_KEEP = 120;
    let BROKE_UP = 0;
    let BROKE_DN = 1;
    let SWEPT_H = 2;
    let SWEPT_L = 3;
    let INSIDE = 4;
    let SWEPT_BOTH = 5;
    function f_px($c, v) {
      return ($.na(v) ? "-" : str.tostring(v, "mintick"));
    }
    function f_pts($c, v$2) {
      return ($.na(v$2) ? "-" : ((v$2 >= 10) ? str.tostring(math.round(v$2)) : str.tostring(v$2, "mintick")));
    }
    function f_pct($c, v$3) {
      return ($.na(v$3) ? "?" : (str.tostring(math.round((v$3 * 100))) + "%"));
    }
    function f_kind($c, h1, l1, c1, h2, l2) {
      let upTaken = (h1 > h2);
      let dnTaken = (l1 < l2);
      let $result = NaN;
      if ($.na(h2)) {
        $result = Math.trunc(NaN);
      } else if ((c1 > h2)) {
        $result = BROKE_UP;
      } else if ((c1 < l2)) {
        $result = BROKE_DN;
      } else if ((upTaken && dnTaken)) {
        $result = SWEPT_BOTH;
      } else if (upTaken) {
        $result = SWEPT_H;
      } else if (dnTaken) {
        $result = SWEPT_L;
      } else {
        $result = INSIDE;
      }
      return $result;
    }
    function f_lean($c, kind) {
      let $result = NaN;
      const $v1 = kind;
      if ($v1 === BROKE_UP) {
        $result = 1;
      } else if ($v1 === SWEPT_L) {
        $result = 1;
      } else if ($v1 === BROKE_DN) {
        $result = -(1);
      } else if ($v1 === SWEPT_H) {
        $result = -(1);
      } else {
        $result = 0;
      }
      return $result;
    }
    function f_base($c, adr, atr) {
      return ((basis === "ADR") ? adr : ((basis === "ATR") ? atr : math.avg(adr, atr)));
    }
    function f_call($c, ratio) {
      return ($.na(ratio) ? Math.trunc(NaN) : ((ratio >= (1 + (band / 100))) ? 1 : ((ratio <= (1 - (band / 100))) ? -(1) : 0)));
    }
    function f_week($c) {
      return Math.trunc(math.floor(((($.time / 86400000) + 3) / 7)));
    }
    function f_add($c, store, v$4) {
      $.method(store, "push", null, [v$4]);
      if (($.method(store, "size", null, []) > keepN)) {
        $.method(store, "shift", null, []);
      }
      return $.method(store, "size", null, []);
    }
    function f_daily($c) {
      const books = $c.cell(0);
      if (!books.ready) {
        books.set(array.new());
      }
      const recN = $c.cell(1);
      if (!recN.ready) {
        recN.set(array.new(3, 0));
      }
      const recUp = $c.cell(2);
      if (!recUp.ready) {
        recUp.set(array.new(3, 0));
      }
      if (($.method(books.v, "size", null, []) === 0)) {
        for (let i = 0, $step2 = $.loopStep(i, 5, 1); $step2 > 0 ? i <= 5 : i >= 5; i += $step2) {
          $.method(books.v, "push", null, [{ __type: "Book", rng: array.new(), run: array.new(), tookH: array.new(), tookL: array.new() }]);
        }
      }
      const wk$h = $c.hist(3);
      let wk = wk$h.set(f_week($c.child(4)));
      const mo$h = $c.hist(5);
      let mo = mo$h.set($.month($.time, "UTC"));
      const wkO = $c.cell(6);
      if (!wkO.ready) {
        wkO.set(NaN);
      }
      const moO = $c.cell(7);
      if (!moO.ready) {
        moO.set(NaN);
      }
      const pmO = $c.cell(8);
      if (!pmO.ready) {
        pmO.set(NaN);
      }
      if ((!($.na(wk$h.past(wk, 1))) && $.ne(wk, wk$h.past(wk, 1)))) {
        wkO.set($.open);
      }
      if ((!($.na(mo$h.past(mo, 1))) && $.ne(mo, mo$h.past(mo, 1)))) {
        pmO.set(moO.v);
        moO.set($.open);
      }
      const dayR$h = $c.hist(9);
      let dayR = dayR$h.set(($.high - $.low));
      const adr$2$h = $c.hist(10);
      let adr$2 = adr$2$h.set(ta.sma($c.state(11), dayR, adrLen));
      const atr$2$h = $c.hist(12);
      let atr$2 = atr$2$h.set(ta.atr($c.state(13), atrLen));
      const base$h = $c.hist(14);
      let base = base$h.set(f_base($c.child(15), adr$2, atr$2));
      const kind$2$h = $c.hist(16);
      let kind$2 = kind$2$h.set(f_kind($c.child(17), $.high, $.low, $.close, $.series("high", 1), $.series("low", 1)));
      if (((!($.na(kind$2$h.past(kind$2, 2))) && !($.na(base$h.past(base, 2)))) && (base$h.past(base, 2) > 0))) {
        let bk = $.method(books.v, "get", null, [kind$2$h.past(kind$2, 2)]);
        if ((($.method(bk.rng, "size", null, []) >= math.min(minN, keepN)) && (dayR$h.past(dayR, 2) > 0))) {
          let slot = (f_call($c.child(18), ((base$h.past(base, 2) * $.method(bk.rng, "median", null, [])) / dayR$h.past(dayR, 2))) + 1);
          $.method(recN.v, "set", null, [slot, ($.method(recN.v, "get", null, [slot]) + 1)]);
          if ((dayR$h.past(dayR, 1) > dayR$h.past(dayR, 2))) {
            $.method(recUp.v, "set", null, [slot, ($.method(recUp.v, "get", null, [slot]) + 1)]);
          }
        }
        f_add($c.child(19), bk.rng, (dayR$h.past(dayR, 1) / base$h.past(base, 2)));
        f_add($c.child(20), bk.run, (math.max(($.series("high", 1) - $.series("open", 1)), ($.series("open", 1) - $.series("low", 1))) / base$h.past(base, 2)));
        f_add($c.child(21), bk.tookH, (($.series("high", 1) > $.series("high", 2)) ? 1 : 0));
        f_add($c.child(22), bk.tookL, (($.series("low", 1) < $.series("low", 2)) ? 1 : 0));
      }
      let medR = NaN;
      let medS = NaN;
      let farS = NaN;
      let pH = NaN;
      let pL = NaN;
      let n = 0;
      let recP = NaN;
      let recC = 0;
      if (!($.na(kind$2$h.past(kind$2, 1)))) {
        let now = $.method(books.v, "get", null, [kind$2$h.past(kind$2, 1)]);
        n = $.method(now.rng, "size", null, []);
        if ((n >= math.min(minN, keepN))) {
          medR = $.method(now.rng, "median", null, []);
          medS = $.method(now.run, "median", null, []);
          farS = $.method(now.run, "percentile_linear_interpolation", null, [75]);
          pH = $.method(now.tookH, "avg", null, []);
          pL = $.method(now.tookL, "avg", null, []);
          let call = f_call($c.child(23), ((base$h.past(base, 1) * medR) / dayR$h.past(dayR, 1)));
          if (!($.na(call))) {
            recC = $.method(recN.v, "get", null, [(call + 1)]);
            recP = ((recC > 0) ? ($.method(recUp.v, "get", null, [(call + 1)]) / (recC)) : NaN);
          }
        }
      }
      return [adr$2$h.past(adr$2, 1), atr$2$h.past(atr$2, 1), $.series("high", 1), $.series("low", 1), $.series("close", 1), dayR$h.past(dayR, 1), (dayR$h.past(dayR, 1) / adr$2$h.past(adr$2, 2)), $.series("high", 2), $.series("low", 2), kind$2$h.past(kind$2, 1), medR, medS, farS, pH, pL, n, recP, recC, wkO.past(wkO.v, 1), moO.past(moO.v, 1), pmO.past(pmO.v, 1), wk$h.past(wk, 1), mo$h.past(mo, 1)];
    }
    function f_london($c) {
      const days = $c.cell(24);
      if (!days.ready) {
        days.set(array.new());
      }
      const runs = $c.cell(25);
      if (!runs.ready) {
        runs.set(array.new());
      }
      const hitU = $c.cell(26);
      if (!hitU.ready) {
        hitU.set(array.new());
      }
      const hitD = $c.cell(27);
      if (!hitD.ready) {
        hitD.set(array.new());
      }
      const dO = $c.cell(28);
      if (!dO.ready) {
        dO.set(NaN);
      }
      const dH = $c.cell(29);
      if (!dH.ready) {
        dH.set(NaN);
      }
      const dL = $c.cell(30);
      if (!dL.ready) {
        dL.set(NaN);
      }
      const o = $c.cell(31);
      if (!o.ready) {
        o.set(NaN);
      }
      const h = $c.cell(32);
      if (!h.ready) {
        h.set(NaN);
      }
      const l = $c.cell(33);
      if (!l.ready) {
        l.set(NaN);
      }
      const ad = $c.cell(34);
      if (!ad.ready) {
        ad.set(NaN);
      }
      const ln = $c.cell(35);
      if (!ln.ready) {
        ln.set(NaN);
      }
      const md = $c.cell(36);
      if (!md.ready) {
        md.set(NaN);
      }
      const fr = $c.cell(37);
      if (!fr.ready) {
        fr.set(NaN);
      }
      const k = $c.cell(38);
      if (!k.ready) {
        k.set(0);
      }
      if (timeframe.change("D")) {
        if (!($.na(dH.v))) {
          $.method(days.v, "push", null, [(dH.v - dL.v)]);
          if (($.method(days.v, "size", null, []) > adrLen)) {
            $.method(days.v, "shift", null, []);
          }
        }
        dO.set($.open);
        dH.set($.high);
        dL.set($.low);
      } else if (!($.na(dH.v))) {
        dH.set(math.max(dH.v, $.high));
        dL.set(math.min(dL.v, $.low));
      }
      let hr = $.hour($.time, TZ);
      const in3$h = $c.hist(39);
      let in3 = in3$h.set(((hr >= LD_FROM) && (hr < LD_TO)));
      if (((hr === LD_FROM) && !(in3$h.past(in3, 1)))) {
        o.set($.open);
        h.set($.high);
        l.set($.low);
        k.set(1);
        ad.set((($.method(days.v, "size", null, []) === adrLen) ? $.method(days.v, "avg", null, []) : NaN));
        ln.set(md.v);
      } else if ((in3 && !($.na(o.v)))) {
        h.set(math.max(h.v, $.high));
        l.set(math.min(l.v, $.low));
        k.set(k.v + (1));
      } else if ((!(in3) && !($.na(o.v)))) {
        if (((k.v === (LD_TO - LD_FROM)) && (ad.v > 0))) {
          if (!($.na(ln.v))) {
            $.method(hitU.v, "push", null, [(((h.v - o.v) >= (ln.v * ad.v)) ? 1 : 0)]);
            $.method(hitD.v, "push", null, [(((o.v - l.v) >= (ln.v * ad.v)) ? 1 : 0)]);
            if (($.method(hitU.v, "size", null, []) > LD_KEEP)) {
              $.method(hitU.v, "shift", null, []);
              $.method(hitD.v, "shift", null, []);
            }
          }
          $.method(runs.v, "push", null, [(math.max((h.v - o.v), (o.v - l.v)) / ad.v)]);
          if (($.method(runs.v, "size", null, []) > LD_KEEP)) {
            $.method(runs.v, "shift", null, []);
          }
          if (($.method(runs.v, "size", null, []) >= minN)) {
            md.set($.method(runs.v, "median", null, []));
            fr.set($.method(runs.v, "percentile_linear_interpolation", null, [75]));
          }
        }
        o.set(NaN);
      }
      return [md.v, fr.v, $.method(hitU.v, "avg", null, []), $.method(hitD.v, "avg", null, []), $.method(runs.v, "size", null, []), $.time, dO.v, dH.v, dL.v];
    }
    let [adrV, atrV, pdH, pdL, pdC, pdR, pdX, olH, olL, kindV, medR$2, medS$2, farS$2, rateH, rateL, cnt, recP$2, recC$2, wkO1, moO1, pmO1, wkP, moP] = $.tuple($.security($c.state(40), $.syminfo.tickerid, "D", ($c) => (f_daily($c.child(41))), undefined, "lookahead_on", true));
    let [ldM, ldF, ldU, ldD, ldN, tdDay, tdO, tdH, tdL] = $.tuple($.security($c.state(42), $.syminfo.tickerid, "60", ($c) => (f_london($c.child(43))), undefined, "lookahead_off", true));
    let expR = (f_base($c.child(44), adrV, atrV) * medR$2);
    let ratio$2 = ((pdR > 0) ? (expR / pdR) : NaN);
    let callV = f_call($c.child(45), ratio$2);
    let lean = f_lean($c.child(46), kindV);
    let newDay = timeframe.change("D");
    const dOpen = $c.cell(47);
    if (!dOpen.ready) {
      dOpen.set(NaN);
    }
    const dCut = $c.cell(48);
    if (!dCut.ready) {
      dCut.set(false);
    }
    const dHi = $c.cell(49);
    if (!dHi.ready) {
      dHi.set(NaN);
    }
    const dLo = $c.cell(50);
    if (!dLo.ready) {
      dLo.set(NaN);
    }
    const dBar = $c.cell(51);
    if (!dBar.ready) {
      dBar.set(NaN);
    }
    const hiBar = $c.cell(52);
    if (!hiBar.ready) {
      hiBar.set(NaN);
    }
    const loBar = $c.cell(53);
    if (!loBar.ready) {
      loBar.set(NaN);
    }
    const pBar = $c.cell(54);
    if (!pBar.ready) {
      pBar.set(NaN);
    }
    const pHiB = $c.cell(55);
    if (!pHiB.ready) {
      pHiB.set(NaN);
    }
    const pLoB = $c.cell(56);
    if (!pLoB.ready) {
      pLoB.set(NaN);
    }
    const nyA = $c.cell(57);
    if (!nyA.ready) {
      nyA.set(NaN);
    }
    const nyB = $c.cell(58);
    if (!nyB.ready) {
      nyB.set(NaN);
    }
    const pNyA = $c.cell(59);
    if (!pNyA.ready) {
      pNyA.set(NaN);
    }
    const pNyB = $c.cell(60);
    if (!pNyB.ready) {
      pNyB.set(NaN);
    }
    if ((newDay || $.na(dOpen.v))) {
      pBar.set(dBar.v);
      pHiB.set(hiBar.v);
      pLoB.set(loBar.v);
      pNyA.set(nyA.v);
      pNyB.set(nyB.v);
      nyA.set(NaN);
      nyB.set(NaN);
      dOpen.set($.open);
      dCut.set(!(newDay));
      dHi.set($.high);
      dLo.set($.low);
      dBar.set($.bar_index);
      hiBar.set($.bar_index);
      loBar.set($.bar_index);
    } else {
      if (($.high > dHi.v)) {
        dHi.set($.high);
        hiBar.set($.bar_index);
      }
      if (($.low < dLo.v)) {
        dLo.set($.low);
        loBar.set($.bar_index);
      }
    }
    let nyHr = $.hour($.time, TZ);
    if (((timeframe.isintraday && (nyHr >= 7)) && (nyHr < 17))) {
      nyA.set($.nz(nyA.v, $.bar_index));
      nyB.set($.bar_index);
    }
    const ldIn$h = $c.hist(61);
    let ldIn = ldIn$h.set((((timeframe.isintraday && (timeframe.in_seconds() <= 3600)) && (nyHr >= LD_FROM)) && (nyHr < LD_TO)));
    const ldO = $c.cell(62);
    if (!ldO.ready) {
      ldO.set(NaN);
    }
    const ldNr = $c.cell(63);
    if (!ldNr.ready) {
      ldNr.set(NaN);
    }
    const ldFr = $c.cell(64);
    if (!ldFr.ready) {
      ldFr.set(NaN);
    }
    const ldHi = $c.cell(65);
    if (!ldHi.ready) {
      ldHi.set(NaN);
    }
    const ldLo = $c.cell(66);
    if (!ldLo.ready) {
      ldLo.set(NaN);
    }
    const ldBar = $c.cell(67);
    if (!ldBar.ready) {
      ldBar.set(NaN);
    }
    if (newDay) {
      ldO.set(NaN);
    }
    if ((((ldIn && (nyHr === LD_FROM)) && !(ldIn$h.past(ldIn, 1))) && ($.bar_index > 0))) {
      ldO.set($.open);
      ldNr.set((ldM * adrV));
      ldFr.set((ldF * adrV));
      ldHi.set($.high);
      ldLo.set($.low);
      ldBar.set($.bar_index);
    } else if ((ldIn && !($.na(ldO.v)))) {
      ldHi.set(math.max(ldHi.v, $.high));
      ldLo.set(math.min(ldLo.v, $.low));
    }
    let ldOn = ((((showLD && !($.na(ldO.v))) && !($.na(ldNr.v))) && (nyHr >= LD_FROM)) && (nyHr < LD_HIDE));
    let ldUp = (ldHi.v >= (ldO.v + ldNr.v));
    let ldDn = (ldLo.v <= (ldO.v - ldNr.v));
    if ((($.barstate.islast && (tdDay === $.time)) && (timeframe.in_seconds() <= 86400))) {
      dOpen.set((dCut.v ? tdO : dOpen.v));
      dHi.set(math.max(dHi.v, tdH));
      dLo.set(math.min(dLo.v, tdL));
    }
    const nyDay$h = $c.hist(68);
    let nyDay = nyDay$h.set($.dayofmonth($.time, TZ));
    const moPx = $c.cell(69);
    if (!moPx.ready) {
      moPx.set(NaN);
    }
    const moBar = $c.cell(70);
    if (!moBar.ready) {
      moBar.set(NaN);
    }
    if ((timeframe.isintraday && $.ne(nyDay, nyDay$h.past(nyDay, 1)))) {
      let atMid = ($.hour($.time, TZ) === 0);
      moPx.set((atMid ? $.open : NaN));
      moBar.set((atMid ? $.bar_index : NaN));
    }
    const wkNow$h = $c.hist(71);
    let wkNow = wkNow$h.set(f_week($c.child(72)));
    const moNow$h = $c.hist(73);
    let moNow = moNow$h.set($.month($.time, "UTC"));
    let woPx = ((!($.na(wkP)) && $.ne(wkNow, wkP)) ? dOpen.v : wkO1);
    let pmPx = ((!($.na(moP)) && $.ne(moNow, moP)) ? moO1 : pmO1);
    const woBar = $c.cell(74);
    if (!woBar.ready) {
      woBar.set(NaN);
    }
    const mBar = $c.cell(75);
    if (!mBar.ready) {
      mBar.set(NaN);
    }
    const pmBar = $c.cell(76);
    if (!pmBar.ready) {
      pmBar.set(NaN);
    }
    if ((!($.na(wkNow$h.past(wkNow, 1))) && $.ne(wkNow, wkNow$h.past(wkNow, 1)))) {
      woBar.set($.bar_index);
    }
    if ((!($.na(moNow$h.past(moNow, 1))) && $.ne(moNow, moNow$h.past(moNow, 1)))) {
      pmBar.set(mBar.v);
      mBar.set($.bar_index);
    }
    let base$2 = f_base($c.child(77), adrV, atrV);
    let upNr = (dOpen.v + (base$2 * medS$2));
    let upFr = (dOpen.v + (base$2 * farS$2));
    let dnNr = (dOpen.v - (base$2 * medS$2));
    let dnFr = (dOpen.v - (base$2 * farS$2));
    let todR = (dHi.v - dLo.v);
    const hTook$h = $c.hist(78);
    let hTook = hTook$h.set((dHi.v > pdH));
    const lTook$h = $c.hist(79);
    let lTook = lTook$h.set((dLo.v < pdL));
    const upHit$h = $c.hist(80);
    let upHit = upHit$h.set((dHi.v >= upNr));
    const dnHit$h = $c.hist(81);
    let dnHit = dnHit$h.set((dLo.v <= dnNr));
    let woNear = ((farX === 0) || (math.abs((dOpen.v - woPx)) <= (farX * adrV)));
    let pmNear = ((farX === 0) || (math.abs((dOpen.v - pmPx)) <= (farX * adrV)));
    function f_kindName($c, kind$3) {
      let $result = NaN;
      const $v3 = kind$3;
      if ($v3 === BROKE_UP) {
        $result = "BROKE UP";
      } else if ($v3 === BROKE_DN) {
        $result = "BROKE DOWN";
      } else if ($v3 === SWEPT_H) {
        $result = "SWEPT HIGH";
      } else if ($v3 === SWEPT_L) {
        $result = "SWEPT LOW";
      } else if ($v3 === INSIDE) {
        $result = "INSIDE";
      } else if ($v3 === SWEPT_BOTH) {
        $result = "SWEPT BOTH";
      } else {
        $result = "?";
      }
      return $result;
    }
    function f_trend($c, side) {
      return ((side === 1) ? "TREND ↑" : ((side === -(1)) ? "TREND ↓" : "X TREND"));
    }
    function f_kindTip($c, kind$4) {
      let $result = NaN;
      const $v4 = kind$4;
      if ($v4 === BROKE_UP) {
        $result = "Closed above the high of the day before.";
      } else if ($v4 === BROKE_DN) {
        $result = "Closed below the low of the day before.";
      } else if ($v4 === SWEPT_H) {
        $result = "Traded above the high of the day before and closed back inside.";
      } else if ($v4 === SWEPT_L) {
        $result = "Traded below the low of the day before and closed back inside.";
      } else if ($v4 === INSIDE) {
        $result = "Stayed inside the range of the day before: neither side was taken.";
      } else if ($v4 === SWEPT_BOTH) {
        $result = "Traded through both sides of the day before and closed back inside.";
      } else {
        $result = "Not enough daily history.";
      }
      return $result;
    }
    const lns = $c.cell(82);
    if (!lns.ready) {
      lns.set(array.new());
    }
    const lbs = $c.cell(83);
    if (!lbs.ready) {
      lbs.set(array.new());
    }
    const bxs = $c.cell(84);
    if (!bxs.ready) {
      bxs.set(array.new());
    }
    let seenR = $c.past(87, (ta.highest($c.state(85), $.high, 100) - ta.lowest($c.state(86), $.low, 100)), 1);
    function runMoves($c, d, a, b) {
      let down = array.new();
      let s = 0;
      for (let k$2 = a, $step5 = $.loopStep(k$2, b, 1); $step5 > 0 ? k$2 <= b : k$2 >= b; k$2 += $step5) {
        s = s + (((k$2 === a) ? 0 : $.method(d, "get", null, [k$2])));
        $.method(down, "push", null, [s]);
      }
      let n$2 = $.method(down, "size", null, []);
      let so = $.method(down, "copy", null, []);
      $.method(so, "sort", null, []);
      let mid = Math.trunc(math.floor(((($.method(so, "get", null, [Math.trunc(((n$2 - 1) / 2))]) + $.method(so, "get", null, [Math.trunc((n$2 / 2))])) + 1) / 2)));
      let mv = array.new();
      for (const v$5 of $.iterate(down)) {
        $.method(mv, "push", null, [(mid - v$5)]);
      }
      return mv;
    }
    function nameRows($c, ys, rowH) {
      let d$2 = array.new();
      let st = array.new();
      for (const [k$3, y] of $.entries(ys)) {
        $.method(d$2, "push", null, [((k$3 === 0) ? 0 : Math.trunc(math.ceil((2 * (1 - (($.method(ys, "get", null, [(k$3 - 1)]) - y) / rowH))))))]);
        $.method(st, "push", null, [k$3]);
        let $guard6 = 0;
        while (($.method(st, "size", null, []) > 1)) {
          if (++$guard6 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
          let f = $.method(st, "last", null, []);
          let up = runMoves($c.child(88), d$2, $.method(st, "get", null, [($.method(st, "size", null, []) - 2)]), (f - 1));
          let dn = runMoves($c.child(89), d$2, f, k$3);
          if (((($.method(ys, "get", null, [(f - 1)]) - $.method(ys, "get", null, [f])) + ((($.method(up, "last", null, []) - $.method(dn, "first", null, [])) * 0.5) * rowH)) >= rowH)) {
            break;
          }
          $.method(st, "pop", null, []);
        }
      }
      let out = array.new();
      for (const [i$2, a$2] of $.entries(st)) {
        let b$2 = ((i$2 === ($.method(st, "size", null, []) - 1)) ? ($.method(ys, "size", null, []) - 1) : ($.method(st, "get", null, [(i$2 + 1)]) - 1));
        $.method(out, "concat", null, [runMoves($c.child(90), d$2, a$2, b$2)]);
      }
      return out;
    }
    function rowText($c, t, hr$2) {
      let s$2 = t;
      if ($.ne(hr$2, 0)) {
        for (let i$3 = 1, $step7 = $.loopStep(i$3, math.abs(hr$2), 1); $step7 > 0 ? i$3 <= math.abs(hr$2) : i$3 >= math.abs(hr$2); i$3 += $step7) {
          s$2 = ((hr$2 > 0) ? (s$2 + "\n ") : (" \n" + s$2));
        }
      }
      return s$2;
    }
    function f_shade($c, x1, x2, xc, t$2, b$3, cuts, c) {
      let hit = false;
      if ((!($.na(xc)) && ($.method(cuts, "size", null, []) > 1))) {
        for (let i$4 = 0, $step8 = $.loopStep(i$4, ($.method(cuts, "size", null, []) - 2), 2); $step8 > 0 ? i$4 <= ($.method(cuts, "size", null, []) - 2) : i$4 >= ($.method(cuts, "size", null, []) - 2); i$4 += $step8) {
          if ((($.method(cuts, "get", null, [i$4]) > b$3) && ($.method(cuts, "get", null, [(i$4 + 1)]) < t$2))) {
            hit = true;
          }
        }
      }
      if (!(hit)) {
        $.method(bxs.v, "push", null, [box.new(x1, t$2, x2, b$3, $.named({ border_color: NOFILL, border_width: 0, bgcolor: c }))]);
      } else {
        if ((xc > x1)) {
          $.method(bxs.v, "push", null, [box.new(x1, t$2, xc, b$3, $.named({ border_color: NOFILL, border_width: 0, bgcolor: c }))]);
        }
        let edge = t$2;
        for (let i$5 = 0, $step9 = $.loopStep(i$5, ($.method(cuts, "size", null, []) - 2), 2); $step9 > 0 ? i$5 <= ($.method(cuts, "size", null, []) - 2) : i$5 >= ($.method(cuts, "size", null, []) - 2); i$5 += $step9) {
          let ct = $.method(cuts, "get", null, [i$5]);
          let cb = $.method(cuts, "get", null, [(i$5 + 1)]);
          if (((ct > b$3) && (cb < t$2))) {
            if (((edge - ct) >= $.syminfo.mintick)) {
              $.method(bxs.v, "push", null, [box.new(math.max(xc, x1), edge, x2, ct, $.named({ border_color: NOFILL, border_width: 0, bgcolor: c }))]);
            }
            edge = math.min(edge, cb);
          }
        }
        if (((edge - b$3) >= $.syminfo.mintick)) {
          $.method(bxs.v, "push", null, [box.new(math.max(xc, x1), edge, x2, b$3, $.named({ border_color: NOFILL, border_width: 0, bgcolor: c }))]);
        }
      }
      return true;
    }
    if ($.barstate.islast) {
      for (const l$2 of $.iterate(lns.v)) {
        line.delete(l$2);
      }
      for (const l$3 of $.iterate(lbs.v)) {
        label.delete(l$3);
      }
      for (const b$4 of $.iterate(bxs.v)) {
        box.delete(b$4);
      }
      $.method(lns.v, "clear", null, []);
      $.method(lbs.v, "clear", null, []);
      $.method(bxs.v, "clear", null, []);
    }
    if ((($.barstate.islast && timeframe.isintraday) && !($.na(pdH)))) {
      let xN = ($.bar_index + runway);
      let first = math.max(dBar.v, ($.bar_index - MAX_REACH));
      let nyOn = ((showNY && !($.na(pNyA.v))) && (pNyB.v >= ($.bar_index - MAX_REACH)));
      let nyL = math.max(pNyA.v, ($.bar_index - MAX_REACH));
      let split = (((nyOn && showBox) && !($.na(pBar.v))) && (pNyA.v <= (math.max(pBar.v, ($.bar_index - MAX_REACH)) + 2)));
      if (nyOn) {
        $.method(bxs.v, "push", null, [box.new(nyL, pdH, (pNyB.v + 1), pdL, $.named({ border_color: NOFILL, border_width: 0, bgcolor: nyCol }))]);
      }
      if ((showBox && !($.na(pBar.v)))) {
        let wm = color.new("#787B86", 93);
        let boxL = math.max(pBar.v, ($.bar_index - MAX_REACH));
        let wmR = (((showNY && !($.na(pNyA.v))) && (pNyA.v > (boxL + 2))) ? pNyA.v : first);
        $.method(bxs.v, "push", null, [box.new(boxL, pdH, first, pdL, $.named({ border_color: NOFILL, border_width: 0, bgcolor: color.new("#787B86", shadeTr) }))]);
        $.method(bxs.v, "push", null, [box.new(boxL, pdH, wmR, (split ? math.avg(pdH, pdL) : pdL), $.named({ border_color: NOFILL, border_width: 0, bgcolor: NOFILL, text: (showLbl ? f_trend($c.child(91), lean) : ""), text_color: wm, text_size: "auto", text_halign: "align_center", text_valign: "align_center" }))]);
      }
      if ((nyOn && showLbl)) {
        $.method(bxs.v, "push", null, [box.new(nyL, (split ? math.avg(pdH, pdL) : pdH), (pNyB.v + 1), pdL, $.named({ border_color: NOFILL, border_width: 0, bgcolor: NOFILL, text: "NY", text_color: color.new(nyCol, 90), text_size: "auto", text_halign: "align_center", text_valign: "align_center" }))]);
      }
      let mv$2 = (showMv && !($.na(medS$2)));
      let ldX = (ldOn ? math.max(ldBar.v, first) : NaN);
      let cuts$2 = (ldOn ? array.from((ldO.v + ldFr.v), (ldO.v + ldNr.v), (ldO.v - ldNr.v), (ldO.v - ldFr.v)) : array.new());
      if (mv$2) {
        f_shade($c.child(92), first, xN, ldX, upFr, upNr, cuts$2, color.new(((lean === 1) ? BULL : "#787B86"), shadeTr));
        f_shade($c.child(93), first, xN, ldX, dnNr, dnFr, cuts$2, color.new(((lean === -(1)) ? BEAR : "#787B86"), shadeTr));
      }
      if (ldOn) {
        $.method(bxs.v, "push", null, [box.new(ldX, (ldO.v + ldFr.v), xN, (ldO.v + ldNr.v), $.named({ border_color: NOFILL, border_width: 0, bgcolor: color.new(ldCol, 85) }))]);
        $.method(bxs.v, "push", null, [box.new(ldX, (ldO.v - ldNr.v), xN, (ldO.v - ldFr.v), $.named({ border_color: NOFILL, border_width: 0, bgcolor: color.new(ldCol, 85) }))]);
      }
      let ys$2 = array.new();
      let ns = array.new();
      let x1$2 = array.new();
      let cs = array.new();
      let st$2 = array.new();
      let tp = array.new();
      let rated = ($.na(rateH) ? "" : ((" Over " + str.tostring(cnt)) + " past days that followed a day like yesterday, "));
      if (showPD) {
        $.method(ys$2, "push", null, [pdH]);
        $.method(ns, "push", null, ["PDH"]);
        $.method(x1$2, "push", null, [$.nz(pHiB.v, first)]);
        $.method(cs, "push", null, [((lean === 1) ? BULL : INK)]);
        $.method(st$2, "push", null, [(hTook ? line.style_dotted : line.style_solid)]);
        $.method(tp, "push", null, [((("Previous day high " + f_px($c.child(94), pdH)) + (hTook ? ", taken today." : ", not taken yet today.")) + ((rated === "") ? "" : ((rated + f_pct($c.child(95), rateH)) + " took it.")))]);
        $.method(ys$2, "push", null, [pdL]);
        $.method(ns, "push", null, ["PDL"]);
        $.method(x1$2, "push", null, [$.nz(pLoB.v, first)]);
        $.method(cs, "push", null, [((lean === -(1)) ? BEAR : INK)]);
        $.method(st$2, "push", null, [(lTook ? line.style_dotted : line.style_solid)]);
        $.method(tp, "push", null, [((("Previous day low " + f_px($c.child(96), pdL)) + (lTook ? ", taken today." : ", not taken yet today.")) + ((rated === "") ? "" : ((rated + f_pct($c.child(97), rateL)) + " took it.")))]);
      }
      let lvOn = (!(only15) || (timeframe.in_seconds() <= 900));
      if ((showEQ && lvOn)) {
        $.method(ys$2, "push", null, [math.avg(pdH, pdL)]);
        $.method(ns, "push", null, ["PDEQ"]);
        $.method(x1$2, "push", null, [$.nz(pBar.v, first)]);
        $.method(cs, "push", null, [MUTE]);
        $.method(st$2, "push", null, [line.style_dotted]);
        $.method(tp, "push", null, [(((((("Equilibrium " + f_px($c.child(98), math.avg(pdH, pdL))) + ": halfway from ") + f_px($c.child(99), pdL)) + " to ") + f_px($c.child(100), pdH)) + ".")]);
      }
      if ((showDO && lvOn)) {
        $.method(ys$2, "push", null, [dOpen.v]);
        $.method(ns, "push", null, ["D OPEN"]);
        $.method(x1$2, "push", null, [first]);
        $.method(cs, "push", null, [MUTE]);
        $.method(st$2, "push", null, [line.style_dotted]);
        $.method(tp, "push", null, [(("Day open " + f_px($c.child(101), dOpen.v)) + ". The move zones are measured from here.")]);
      }
      if (((showMO && lvOn) && !($.na(moPx.v)))) {
        $.method(ys$2, "push", null, [moPx.v]);
        $.method(ns, "push", null, ["12AM"]);
        $.method(x1$2, "push", null, [moBar.v]);
        $.method(cs, "push", null, [MUTE]);
        $.method(st$2, "push", null, [line.style_dotted]);
        $.method(tp, "push", null, [(("Midnight open " + f_px($c.child(102), moPx.v)) + ", 00:00 New York.")]);
      }
      if ((((showWO && lvOn) && !($.na(woPx))) && woNear)) {
        $.method(ys$2, "push", null, [woPx]);
        $.method(ns, "push", null, ["W OPEN"]);
        $.method(x1$2, "push", null, [$.nz(woBar.v, 0)]);
        $.method(cs, "push", null, [MUTE]);
        $.method(st$2, "push", null, [line.style_dotted]);
        $.method(tp, "push", null, [(("Week open " + f_px($c.child(103), woPx)) + ".")]);
      }
      if ((((showPMO && lvOn) && !($.na(pmPx))) && pmNear)) {
        $.method(ys$2, "push", null, [pmPx]);
        $.method(ns, "push", null, ["PMO"]);
        $.method(x1$2, "push", null, [$.nz(pmBar.v, 0)]);
        $.method(cs, "push", null, [MUTE]);
        $.method(st$2, "push", null, [line.style_dotted]);
        $.method(tp, "push", null, [(("Previous month open " + f_px($c.child(104), pmPx)) + ".")]);
      }
      if (mv$2) {
        let sums = ((str.tostring(medS$2, "0.00") + " x ") + f_pts($c.child(105), base$2));
        let far = ((str.tostring(farS$2, "0.00") + " x ") + f_pts($c.child(106), base$2));
        $.method(ys$2, "push", null, [upNr]);
        $.method(ns, "push", null, ["MOVE +"]);
        $.method(x1$2, "push", null, [first]);
        $.method(cs, "push", null, [((lean === 1) ? BULL : INK)]);
        $.method(st$2, "push", null, [(upHit ? line.style_dotted : line.style_dashed)]);
        $.method(tp, "push", null, [(((((((((("Open " + f_px($c.child(107), dOpen.v)) + " + ") + sums) + " = ") + f_px($c.child(108), upNr)) + ". Zone runs to + ") + far) + " = ") + f_px($c.child(109), upFr)) + ". If today's longer side is up, half of days like this got to the line and one in four ran past the zone.")]);
        $.method(ys$2, "push", null, [dnNr]);
        $.method(ns, "push", null, ["MOVE -"]);
        $.method(x1$2, "push", null, [first]);
        $.method(cs, "push", null, [((lean === -(1)) ? BEAR : INK)]);
        $.method(st$2, "push", null, [(dnHit ? line.style_dotted : line.style_dashed)]);
        $.method(tp, "push", null, [(((((((((("Open " + f_px($c.child(110), dOpen.v)) + " - ") + sums) + " = ") + f_px($c.child(111), dnNr)) + ". Zone runs to - ") + far) + " = ") + f_px($c.child(112), dnFr)) + ". If today's longer side is down, half of days like this got to the line and one in four ran past the zone.")]);
      }
      if (ldOn) {
        let cntd = ((" Over " + str.tostring(ldN)) + " sessions the longer side reached its line on about half and passed the zone on one in four; ");
        let near = (((str.tostring((ldNr.v / adrV), "0.00") + " x ADR ") + f_pts($c.child(113), adrV)) + " = ");
        $.method(ys$2, "push", null, [(ldO.v + ldNr.v)]);
        $.method(ns, "push", null, ["LDN +"]);
        $.method(x1$2, "push", null, [ldBar.v]);
        $.method(cs, "push", null, [INK]);
        $.method(st$2, "push", null, [(ldUp ? line.style_dotted : line.style_dashed)]);
        $.method(tp, "push", null, [((((((((((("London 02:00 open " + f_px($c.child(114), ldO.v)) + " + ") + near) + f_px($c.child(115), math.round_to_mintick((ldO.v + ldNr.v)))) + ". Zone runs to ") + f_px($c.child(116), math.round_to_mintick((ldO.v + ldFr.v)))) + ".") + cntd) + "this side alone reached it on ") + f_pct($c.child(117), ldU)) + ".")]);
        $.method(ys$2, "push", null, [(ldO.v - ldNr.v)]);
        $.method(ns, "push", null, ["LDN -"]);
        $.method(x1$2, "push", null, [ldBar.v]);
        $.method(cs, "push", null, [INK]);
        $.method(st$2, "push", null, [(ldDn ? line.style_dotted : line.style_dashed)]);
        $.method(tp, "push", null, [((((((((((("London 02:00 open " + f_px($c.child(118), ldO.v)) + " - ") + near) + f_px($c.child(119), math.round_to_mintick((ldO.v - ldNr.v)))) + ". Zone runs to ") + f_px($c.child(120), math.round_to_mintick((ldO.v - ldFr.v)))) + ".") + cntd) + "this side alone reached it on ") + f_pct($c.child(121), ldD)) + ".")]);
      }
      let n$3 = $.method(ys$2, "size", null, []);
      if ((n$3 > 0)) {
        if (showPx) {
          for (let i$6 = 0, $step10 = $.loopStep(i$6, (n$3 - 1), 1); $step10 > 0 ? i$6 <= (n$3 - 1) : i$6 >= (n$3 - 1); i$6 += $step10) {
            $.method(ns, "set", null, [i$6, (($.method(ns, "get", null, [i$6]) + " ") + f_px($c.child(122), $.method(ys$2, "get", null, [i$6])))]);
          }
        }
        let rowH$2 = math.max(((($.nz(seenR) * ROW_SHARE) * TXT) / 10), $.syminfo.mintick);
        let byY = $.method(ys$2, "sort_indices", null, ["descending"]);
        let own = array.new();
        let hy = array.new();
        for (const i$7 of $.iterate(byY)) {
          if ((($.method(own, "size", null, []) > 0) && (math.abs(($.method(ys$2, "get", null, [i$7]) - $.method(ys$2, "get", null, [$.method(own, "last", null, [])]))) < ($.syminfo.mintick * 0.5)))) {
            $.method(ns, "set", null, [$.method(own, "last", null, []), (($.method(ns, "get", null, [$.method(own, "last", null, [])]) + "   ") + $.method(ns, "get", null, [i$7]))]);
            $.method(tp, "set", null, [$.method(own, "last", null, []), (($.method(tp, "get", null, [$.method(own, "last", null, [])]) + "\n") + $.method(tp, "get", null, [i$7]))]);
          } else {
            $.method(own, "push", null, [i$7]);
            $.method(hy, "push", null, [$.method(ys$2, "get", null, [i$7])]);
          }
        }
        let mvR = nameRows($c.child(123), hy, rowH$2);
        for (let i$8 = 0, $step11 = $.loopStep(i$8, (n$3 - 1), 1); $step11 > 0 ? i$8 <= (n$3 - 1) : i$8 >= (n$3 - 1); i$8 += $step11) {
          let y$2 = $.method(ys$2, "get", null, [i$8]);
          $.method(lns.v, "push", null, [line.new(math.max($.method(x1$2, "get", null, [i$8]), ($.bar_index - MAX_REACH)), y$2, xN, y$2, $.named({ color: $.method(cs, "get", null, [i$8]), style: $.method(st$2, "get", null, [i$8]), width: 1 }))]);
        }
        if (showLbl) {
          for (const [k$4, i$9] of $.entries(own)) {
            $.method(lbs.v, "push", null, [label.new(xN, $.method(ys$2, "get", null, [i$9]), rowText($c.child(124), $.method(ns, "get", null, [i$9]), $.method(mvR, "get", null, [k$4])), $.named({ style: label.style_label_left, color: NOFILL, textcolor: INK, size: TXT, text_font_family: "family_monospace", tooltip: $.method(tp, "get", null, [i$9]) }))]);
          }
        }
      }
    }
    let tPos = ((tblPos === "Middle Right") ? "middle_right" : ((tblPos === "Bottom Right") ? "bottom_right" : "top_right"));
    let tblOn = ((showTbl && (screen === "PC")) && (timeframe.in_seconds() <= 86400));
    const tb = $c.cell(125);
    if (!tb.ready) {
      tb.set((tblOn ? table.new(tPos, 2, 13, $.named({ frame_width: 0, border_width: 0 })) : NaN));
    }
    function f_row($c, r, nm, v$6, fill, tip) {
      table.cell(tb.v, 0, r, nm, $.named({ text_color: INK, bgcolor: fill, text_size: (TXT + 2), text_halign: "align_left", text_font_family: "family_monospace", tooltip: tip }));
      table.cell(tb.v, 1, r, v$6, $.named({ text_color: INK, bgcolor: fill, text_size: (TXT + 2), text_halign: "align_right", text_font_family: "family_monospace", tooltip: tip }));
      return (r + 1);
    }
    if ((($.barstate.islast && tblOn) && !($.na(pdH)))) {
      table.clear(tb.v, 0, 0, 1, 12);
      let like = (((str.tostring(cnt) + " past days that followed a ") + f_kindName($c.child(126), kindV)) + " day");
      let few = (((("Only " + like) + ". The read needs ") + str.tostring(math.min(minN, keepN))) + ".");
      let ok = !($.na(medR$2));
      let r$2 = f_row($c.child(134), 0, "PD", f_kindName($c.child(127), kindV), ((lean === 1) ? P_UP : ((lean === -(1)) ? P_DN : PILL)), (((((((((((f_kindTip($c.child(128), kindV) + "\nYesterday: high ") + f_px($c.child(129), pdH)) + ", low ") + f_px($c.child(130), pdL)) + ", close ") + f_px($c.child(131), pdC)) + ".\nThe day before: high ") + f_px($c.child(132), olH)) + ", low ") + f_px($c.child(133), olL)) + "."));
      table.cell_set_text_formatting(tb.v, 0, 0, "format_bold");
      table.cell_set_text_formatting(tb.v, 1, 0, "format_bold");
      r$2 = f_row($c.child(136), r$2, "SIZE", ($.na(pdX) ? "?" : (str.tostring(pdX, "0.00") + " ADR")), HEAD, (("Yesterday's range " + f_pts($c.child(135), pdR)) + " against the ADR it opened with."));
      r$2 = f_row($c.child(141), r$2, "ADR|ATR", ((f_pts($c.child(137), adrV) + "|") + f_pts($c.child(138), atrV)), HEAD, (((((((("ADR " + str.tostring(adrLen)) + " days: ") + f_pts($c.child(139), adrV)) + " points. ATR ") + str.tostring(atrLen)) + " days: ") + f_pts($c.child(140), atrV)) + " points."));
      let word = ((callV === 1) ? "EXPAND" : ((callV === -(1)) ? "CONTRACT" : "SIMILAR"));
      let rec = ($.na(recP$2) ? "" : (((((("\nOf " + str.tostring(recC$2)) + " past days read ") + word) + ", ") + f_pct($c.child(142), recP$2)) + " had a bigger range than the day before."));
      r$2 = f_row($c.child(145), r$2, "READ", (ok ? (((word + " ") + str.tostring(ratio$2, "0.0")) + "x") : "?"), (!(ok) ? PILL : ((callV === 1) ? P_UP : ((callV === -(1)) ? P_DN : PILL))), (ok ? ((((((("Expected range " + f_pts($c.child(143), expR)) + " / yesterday's ") + f_pts($c.child(144), pdR)) + " = ") + str.tostring(ratio$2, "0.00")) + "x. Size only, not direction.") + rec) : few));
      r$2 = f_row($c.child(150), r$2, "RANGE", ((f_pts($c.child(146), todR) + "/") + (ok ? f_pts($c.child(147), expR) : "?")), ((ok && (todR >= expR)) ? P_UP : PILL), (ok ? (((((((("Today so far / expected. Expected = " + f_pts($c.child(148), base$2)) + " x ") + str.tostring(medR$2, "0.00")) + " = ") + f_pts($c.child(149), expR)) + ", the middle result of ") + like) + ".") : few));
      r$2 = f_row($c.child(153), r$2, "PDH", (f_pct($c.child(151), rateH) + (hTook ? " ✓" : " ×")), (hTook ? P_UP : PILL), (ok ? ((((f_pct($c.child(152), rateH) + " of ") + like) + " took the previous high. ") + (hTook ? "Taken today." : "Not taken yet today.")) : few));
      r$2 = f_row($c.child(156), r$2, "PDL", (f_pct($c.child(154), rateL) + (lTook ? " ✓" : " ×")), (lTook ? P_DN : PILL), (ok ? ((((f_pct($c.child(155), rateL) + " of ") + like) + " took the previous low. ") + (lTook ? "Taken today." : "Not taken yet today.")) : few));
      if ((ok && timeframe.isintraday)) {
        r$2 = f_row($c.child(161), r$2, "MOVE +", (f_px($c.child(157), math.round_to_mintick(upNr)) + (upHit ? " ✓" : " ×")), (upHit ? P_UP : PILL), (((((("Zone " + f_px($c.child(158), math.round_to_mintick(upNr))) + " to ") + f_px($c.child(159), math.round_to_mintick(upFr))) + ", from the day open ") + f_px($c.child(160), dOpen.v)) + "."));
        r$2 = f_row($c.child(166), r$2, "MOVE -", (f_px($c.child(162), math.round_to_mintick(dnNr)) + (dnHit ? " ✓" : " ×")), (dnHit ? P_DN : PILL), (((((("Zone " + f_px($c.child(163), math.round_to_mintick(dnNr))) + " to ") + f_px($c.child(164), math.round_to_mintick(dnFr))) + ", from the day open ") + f_px($c.child(165), dOpen.v)) + "."));
      }
      if ((((timeframe.isintraday && (timeframe.in_seconds() <= 3600)) && showLD) && !($.na(ldM)))) {
        r$2 = f_row($c.child(171), r$2, "LDN", ((f_pts($c.child(167), (ldM * adrV)) + "|") + f_pts($c.child(168), (ldF * adrV))), HEAD, (((((("Points London's longer side runs from the 02:00 open by 05:00: half of sessions reach the first, one in four pass the second. From " + str.tostring(ldN)) + " sessions. One side alone: up ") + f_pct($c.child(169), ldU)) + ", down ") + f_pct($c.child(170), ldD)) + "."));
      }
      if (((timeframe.isintraday && showWO) && !($.na(woPx)))) {
        r$2 = f_row($c.child(174), r$2, "W OPEN", f_px($c.child(172), woPx), HEAD, (((("This week's open. Price is " + f_pts($c.child(173), math.abs(($.close - woPx)))) + " points ") + (($.close >= woPx) ? "above" : "below")) + " it."));
      }
      if (((timeframe.isintraday && showPMO) && !($.na(pmPx)))) {
        r$2 = f_row($c.child(177), r$2, "PMO", f_px($c.child(175), pmPx), HEAD, (((("The previous month's open. Price is " + f_pts($c.child(176), math.abs(($.close - pmPx)))) + " points ") + (($.close >= pmPx) ? "above" : "below")) + " it."));
      }
    }
    $.alertcondition(((hTook && (newDay || !(hTook$h.past(hTook, 1)))) && timeframe.isintraday), "PDH taken", "{{ticker}}: previous day high taken");
    $.alertcondition(((lTook && (newDay || !(lTook$h.past(lTook, 1)))) && timeframe.isintraday), "PDL taken", "{{ticker}}: previous day low taken");
    $.alertcondition(((upHit && (newDay || !(upHit$h.past(upHit, 1)))) && timeframe.isintraday), "Move + reached", "{{ticker}}: reached the expected move above the day open");
    $.alertcondition(((dnHit && (newDay || !(dnHit$h.past(dnHit, 1)))) && timeframe.isintraday), "Move - reached", "{{ticker}}: reached the expected move below the day open");
    $.plot(178, expR, "Expected range");
    $.plot(179, ratio$2, "Expected / yesterday");
    $.plot(180, rateH, "PDH taken rate");
    $.plot(181, rateL, "PDL taken rate");
    $.plot(182, recP$2, "Read record");
    $.plot(183, kindV, "Kind of day");
    $.plot(184, upNr, "Move +");
    $.plot(185, dnNr, "Move -");
    $.plot(186, woPx, "Week open");
    $.plot(187, ldM, "London line (x ADR)");
    $.plot(188, ldF, "London far (x ADR)");
    $.plot(189, ldN, "London sessions");
    $.plot(190, (ldO.v + ldNr.v), "London +");
    $.plot(191, (ldO.v - ldNr.v), "London -");
    $.plot(192, pmPx, "Previous month open");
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
