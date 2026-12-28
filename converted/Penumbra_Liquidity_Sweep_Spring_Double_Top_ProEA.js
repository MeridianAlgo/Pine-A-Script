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
    $.declare("indicator", { title: "Penumbra: Liquidity Sweep, Spring & Double Top [ProEA]", shorttitle: "Penumbra", overlay: true, max_lines_count: 500, max_labels_count: 500, max_boxes_count: 200, max_polylines_count: 100, calc_bars_count: 10000, behind_chart: false });
    let G1 = "Model";
    let G2 = "On the chart";
    let G3 = "Look";
    let levLen = input.int(5, "Swing length for levels");
    let innLen = input.int(2, "Swing length for the break");
    let equalAtr = input.float(0.2, "Touch distance, ATR");
    let acceptBars = input.int(3, "Closes allowed beyond the level");
    let follow = input.int(40, "Candles to follow each setup");
    let showTrail = input.bool(true, "Trail");
    let showColour = input.bool(true, "Colour the candles");
    let showFan = input.bool(true, "Fan and R levels");
    let showLevels = input.bool(true, "Untouched swing levels");
    let keep = input.int(6, "Earlier setups shown");
    let showOld = input.bool(false, "Keep the last finished fan");
    let showCard = input.bool(true, "Summary card");
    let roomRight = input.string("10 candles", "Empty candles at the right");
    let palette = input.string("Aurora", "Palette");
    let textSize = input.string("Normal", "Text size");
    let cardPlace = input.string("Automatic", "Card position");
    let BREAK_MAX = 40;
    let LEVEL_AGE = 300;
    let DEPTH_MIN = 0.5;
    let PAD = 0.1;
    let FAN_MIN = 20;
    let JUDGE_MIN = 30;
    function channel($c, v) {
      let x = (v / 255);
      return ((x <= 0.04045) ? (x / 12.92) : math.pow(((x + 0.055) / 1.055), 2.4));
    }
    function luminance($c, c) {
      return (((0.2126 * channel($c.child(0), color.r(c))) + (0.7152 * channel($c.child(1), color.g(c)))) + (0.0722 * channel($c.child(2), color.b(c))));
    }
    function contrast($c, a, b) {
      let x$2 = luminance($c.child(3), a);
      let y = luminance($c.child(4), b);
      return ((math.max(x$2, y) + 0.05) / (math.min(x$2, y) + 0.05));
    }
    function mix($c, a$2, b$2, t) {
      return color.from_gradient(t, 0, 1, a$2, b$2);
    }
    let PAPER = chart.bg_color;
    let dark = (luminance($c.child(5), PAPER) < 0.18);
    let INK = (dark ? "#F4F7FF" : "#10131C");
    function readable($c, c$2, need) {
      let r = c$2;
      for (let i = 0, $step1 = $.loopStep(i, 20, 1); $step1 > 0 ? i <= 20 : i >= 20; i += $step1) {
        r = mix($c.child(6), c$2, INK, (i * 0.05));
        if ((contrast($c.child(7), r, PAPER) >= need)) {
          break;
        }
      }
      return r;
    }
    let $v2 = NaN;
    const $v3 = palette;
    if ($v3 === "Citrine and iris") {
      $v2 = (dark ? "#D6F03C" : "#5F6E00");
    } else if ($v3 === "Glacier and copper") {
      $v2 = (dark ? "#B9DCFF" : "#1F6FB2");
    } else if ($v3 === "Pearl and orchid") {
      $v2 = (dark ? "#FFF1D6" : "#23202B");
    } else if ($v3 === "Classic") {
      $v2 = (dark ? "#4FF0C0" : "#00806F");
    } else {
      $v2 = (dark ? "#3DF2C8" : "#00766A");
    }
    let upBase = $v2;
    let $v4 = NaN;
    const $v5 = palette;
    if ($v5 === "Citrine and iris") {
      $v4 = (dark ? "#9B7BFF" : "#6A3DF0");
    } else if ($v5 === "Glacier and copper") {
      $v4 = (dark ? "#F0793F" : "#B8481A");
    } else if ($v5 === "Pearl and orchid") {
      $v4 = (dark ? "#E052D6" : "#B8269E");
    } else if ($v5 === "Classic") {
      $v4 = (dark ? "#F0384E" : "#B3182C");
    } else {
      $v4 = (dark ? "#9F78FF" : "#6A3DF0");
    }
    let dnBase = $v4;
    const UP = $c.cell(8);
    if (!UP.ready) {
      UP.set(readable($c.child(9), upBase, 5));
    }
    const DN = $c.cell(10);
    if (!DN.ready) {
      DN.set(readable($c.child(11), dnBase, 5));
    }
    const MUTE = $c.cell(12);
    if (!MUTE.ready) {
      MUTE.set(readable($c.child(13), "#8A93A8", 5.4));
    }
    const FAIL = $c.cell(14);
    if (!FAIL.ready) {
      FAIL.set(readable($c.child(15), "#FF6A55", 4.6));
    }
    const PANEL = $c.cell(16);
    if (!PANEL.ready) {
      PANEL.set((dark ? mix($c.child(17), PAPER, "#1A2030", 0.55) : mix($c.child(18), PAPER, "#EEF1F8", 0.8)));
    }
    const EDGE = $c.cell(19);
    if (!EDGE.ready) {
      EDGE.set(mix($c.child(20), PAPER, INK, 0.16));
    }
    const VEIL = $c.cell(21);
    if (!VEIL.ready) {
      VEIL.set(color.new(PAPER, 12));
    }
    let NONE = color.new(PAPER, 100);
    function hue($c, way) {
      return ((way === 1) ? UP.v : DN.v);
    }
    function onHue($c, c$3) {
      return ((contrast($c.child(22), "#0B0D12", c$3) >= contrast($c.child(23), "#FFFFFF", c$3)) ? "#0B0D12" : "#FFFFFF");
    }
    let S1 = ((textSize === "Small") ? 8 : ((textSize === "Large") ? 12 : 10));
    let S2 = (S1 + 1);
    let S3 = (S1 + 6);
    const highs = $c.cell(24);
    if (!highs.ready) {
      highs.set(array.new());
    }
    const lows = $c.cell(25);
    if (!lows.ready) {
      lows.set(array.new());
    }
    const topBar = $c.cell(26);
    if (!topBar.ready) {
      topBar.set(array.new());
    }
    const topY = $c.cell(27);
    if (!topY.ready) {
      topY.set(array.new());
    }
    const botBar = $c.cell(28);
    if (!botBar.ready) {
      botBar.set(array.new());
    }
    const botY = $c.cell(29);
    if (!botY.ready) {
      botY.set(array.new());
    }
    const trapHi = $c.cell(30);
    if (!trapHi.ready) {
      trapHi.set(NaN);
    }
    const trapLo = $c.cell(31);
    if (!trapLo.ready) {
      trapLo.set(NaN);
    }
    const open_ = $c.cell(32);
    if (!open_.ready) {
      open_.set(array.new());
    }
    const done = $c.cell(33);
    if (!done.ready) {
      done.set(array.new());
    }
    const starts = $c.cell(34);
    if (!starts.ready) {
      starts.set(array.new());
    }
    const risks = $c.cell(35);
    if (!risks.ready) {
      risks.set(array.new());
    }
    const loans = $c.cell(36);
    if (!loans.ready) {
      loans.set(array.new());
    }
    const longs = $c.cell(37);
    if (!longs.ready) {
      longs.set({ __type: "Tally", n: 0, r1: 0, r2: 0, r3: 0, x0: 0, x1: 0, x2: 0 });
    }
    const shorts = $c.cell(38);
    if (!shorts.ready) {
      shorts.set({ __type: "Tally", n: 0, r1: 0, r2: 0, r3: 0, x0: 0, x1: 0, x2: 0 });
    }
    const hits = $c.cell(39);
    if (!hits.ready) {
      hits.set(0);
    }
    const backs = $c.cell(40);
    if (!backs.ready) {
      backs.set(0);
    }
    const breaks = $c.cell(41);
    if (!breaks.ready) {
      breaks.set(0);
    }
    const fanN = $c.cell(42);
    if (!fanN.ready) {
      fanN.set(0);
    }
    const fanIn = $c.cell(43);
    if (!fanIn.ready) {
      fanIn.set(0);
    }
    let QUANTILES = array.from(10, 15, 20, 25, 30, 35, 40, 45, 55, 60, 65, 70, 75, 80, 85, 90);
    let QN = 16;
    function fanNow($c) {
      let m = matrix.new();
      if (($.method(done.v, "size", null, []) >= FAN_MIN)) {
        m = matrix.new(QN, follow, 0);
        for (let h = 0, $step6 = $.loopStep(h, (follow - 1), 1); $step6 > 0 ? h <= (follow - 1) : h >= (follow - 1); h += $step6) {
          let a$3 = array.new();
          for (const s of $.iterate(done.v)) {
            $.method(a$3, "push", null, [$.method(s.path, "get", null, [h])]);
          }
          $.method(a$3, "sort", null, []);
          for (let q = 0, $step7 = $.loopStep(q, (QN - 1), 1); $step7 > 0 ? q <= (QN - 1) : q >= (QN - 1); q += $step7) {
            let k = ((($.method(QUANTILES, "get", null, [q]) / 100) * $.method(a$3, "size", null, [])) - 0.5);
            let j = math.floor(k);
            $.method(m, "set", null, [q, h, ($.method(a$3, "get", null, [j]) + (($.method(a$3, "get", null, [(j + 1)]) - $.method(a$3, "get", null, [j])) * (k - j)))]);
          }
        }
      }
      return m;
    }
    const zSide = $c.cell(44);
    if (!zSide.ready) {
      zSide.set(array.new());
    }
    const zY = $c.cell(45);
    if (!zY.ready) {
      zY.set(array.new());
    }
    const zAtr = $c.cell(46);
    if (!zAtr.ready) {
      zAtr.set(array.new());
    }
    const depth = $c.cell(47);
    if (!depth.ready) {
      depth.set(array.new());
    }
    const wide = $c.cell(48);
    if (!wide.ready) {
      wide.set(3);
    }
    const half = $c.cell(49);
    if (!half.ready) {
      half.set(1.5);
    }
    const side = $c.cell(50);
    if (!side.ready) {
      side.set(0);
    }
    const peak = $c.cell(51);
    if (!peak.ready) {
      peak.set(NaN);
    }
    const trail = $c.cell(52);
    if (!trail.ready) {
      trail.set(NaN);
    }
    let isFinal = ($.time === $.last_bar_time);
    const mid = $c.cell(53);
    if (!mid.ready) {
      mid.set(NaN);
    }
    function turn($c, d, y$2, a$4) {
      let k$2 = $.method(zSide.v, "size", null, []);
      if (((k$2 > 0) && ($.method(zSide.v, "last", null, []) === d))) {
        if (((d * (y$2 - $.method(zY.v, "last", null, []))) > 0)) {
          $.method(zY.v, "set", null, [(k$2 - 1), y$2]);
          $.method(zAtr.v, "set", null, [(k$2 - 1), a$4]);
        }
      } else {
        $.method(zSide.v, "push", null, [d]);
        $.method(zY.v, "push", null, [y$2]);
        $.method(zAtr.v, "push", null, [a$4]);
        if ((k$2 >= 3)) {
          let A = $.method(zY.v, "get", null, [(k$2 - 3)]);
          let B = $.method(zY.v, "get", null, [(k$2 - 2)]);
          let C = $.method(zY.v, "get", null, [(k$2 - 1)]);
          if ((($.method(zSide.v, "get", null, [(k$2 - 3)]) * (C - A)) > 0)) {
            $.method(depth.v, "push", null, [(math.abs((A - B)) / $.method(zAtr.v, "get", null, [(k$2 - 3)]))]);
            if (($.method(depth.v, "size", null, []) > 100)) {
              $.method(depth.v, "shift", null, []);
            }
          }
        }
        if ((k$2 > 12)) {
          $.method(zSide.v, "shift", null, []);
          $.method(zY.v, "shift", null, []);
          $.method(zAtr.v, "shift", null, []);
        }
      }
      return k$2;
    }
    const atr$h = $c.hist(54);
    let atr = atr$h.set(ta.atr($c.state(55), 14));
    let atrI = atr$h.past(atr, innLen);
    let pHi = ta.pivothigh($c.state(56), $.high, levLen, levLen);
    let pLo = ta.pivotlow($c.state(57), $.low, levLen, levLen);
    let iHi = ta.pivothigh($c.state(58), $.high, innLen, innLen);
    let iLo = ta.pivotlow($c.state(59), $.low, innLen, innLen);
    let topOf120 = ta.highest($c.state(60), $.high, 120);
    let lowOf120 = ta.lowest($c.state(61), $.low, 120);
    let topInView = ta.highest($c.state(62), $.high, 190);
    let lowInView = ta.lowest($c.state(63), $.low, 190);
    let lowAtLeft = $c.past(65, ta.lowest($c.state(64), $.low, 60), 130);
    let topBeside = ta.highest($c.state(66), $.high, 40);
    let lowBeside = ta.lowest($c.state(67), $.low, 40);
    const dayHi = $c.cell(68);
    if (!dayHi.ready) {
      dayHi.set(NaN);
    }
    const dayLo = $c.cell(69);
    if (!dayLo.ready) {
      dayLo.set(NaN);
    }
    const pdh = $c.cell(70);
    if (!pdh.ready) {
      pdh.set(NaN);
    }
    const pdl = $c.cell(71);
    if (!pdl.ready) {
      pdl.set(NaN);
    }
    let newDay = timeframe.change("D");
    if ((timeframe.isintraday && newDay)) {
      pdh.set(dayHi.v);
      pdl.set(dayLo.v);
      dayHi.set($.high);
      dayLo.set($.low);
    } else {
      dayHi.set(math.max($.nz(dayHi.v, $.high), $.high));
      dayLo.set(math.min($.nz(dayLo.v, $.low), $.low));
    }
    function isDaily($c, q$2, y$3) {
      return (math.abs((y$3 - ((q$2 === -(1)) ? pdh.v : pdl.v))) <= (equalAtr * atr));
    }
    let turned = false;
    let reachHi = false;
    let reachLo = false;
    let backHi = false;
    let backLo = false;
    let breakDn = false;
    let breakUp = false;
    let dropped = false;
    if ((($.barstate.isconfirmed && !($.na(atr))) && !($.na(atrI)))) {
      if (!($.na(iHi))) {
        turn($c.child(72), 1, iHi, atrI);
        $.method(topBar.v, "push", null, [($.bar_index - innLen)]);
        $.method(topY.v, "push", null, [iHi]);
        if (($.method(topBar.v, "size", null, []) > 60)) {
          $.method(topBar.v, "shift", null, []);
          $.method(topY.v, "shift", null, []);
        }
      }
      if (!($.na(iLo))) {
        turn($c.child(73), -(1), iLo, atrI);
        $.method(botBar.v, "push", null, [($.bar_index - innLen)]);
        $.method(botY.v, "push", null, [iLo]);
        if (($.method(botBar.v, "size", null, []) > 60)) {
          $.method(botBar.v, "shift", null, []);
          $.method(botY.v, "shift", null, []);
        }
      }
      if (!($.na(pHi))) {
        $.method(highs.v, "push", null, [{ __type: "Level", price: pHi, bar: ($.bar_index - levLen) }]);
      }
      if (!($.na(pLo))) {
        $.method(lows.v, "push", null, [{ __type: "Level", price: pLo, bar: ($.bar_index - levLen) }]);
      }
      if (($.method(depth.v, "size", null, []) >= 20)) {
        wide.set(math.max($.method(depth.v, "percentile_linear_interpolation", null, [90]), 1));
        half.set($.method(depth.v, "percentile_linear_interpolation", null, [50]));
      }
      if ((side.v === 0)) {
        side.set((($.close >= $.open) ? 1 : -(1)));
        peak.set(((side.v === 1) ? $.high : $.low));
        trail.set((peak.v - ((side.v * wide.v) * atr)));
      } else {
        peak.set(((side.v === 1) ? math.max(peak.v, $.high) : math.min(peak.v, $.low)));
        let next = (peak.v - ((side.v * wide.v) * atr));
        trail.set(((side.v === 1) ? math.max(trail.v, next) : math.min(trail.v, next)));
        if (((side.v * ($.close - trail.v)) < 0)) {
          side.set(-(side.v));
          peak.set(((side.v === 1) ? $.high : $.low));
          trail.set((peak.v - ((side.v * wide.v) * atr)));
          turned = true;
        }
      }
      mid.set(((side.v === 1) ? math.max((peak.v - (half.v * atr)), trail.v) : math.min((peak.v + (half.v * atr)), trail.v)));
      if (($.method(open_.v, "size", null, []) > 0)) {
        for (let i$2 = ($.method(open_.v, "size", null, []) - 1), $step8 = $.loopStep(i$2, 0, 1); $step8 > 0 ? i$2 <= 0 : i$2 >= 0; i$2 += $step8) {
          let s$2 = $.method(open_.v, "get", null, [i$2]);
          let d$2 = s$2.t.side;
          let h$2 = ($.bar_index - s$2.bar);
          let best = (((d$2 === 1) ? ($.high - s$2.ref) : (s$2.ref - $.low)) / s$2.risk);
          $.method(s$2.path, "push", null, [((d$2 * ($.close - s$2.ref)) / s$2.unit)]);
          if ((s$2.wrongAt === 0)) {
            if (((d$2 === 1) ? ($.low <= s$2.wrong) : ($.high >= s$2.wrong))) {
              s$2.wrongAt = h$2;
              if ((s$2.reached === 0)) {
                s$2.markBar = $.bar_index;
                s$2.markY = s$2.wrong;
              }
            } else {
              let now = ((best >= 3) ? 3 : ((best >= 2) ? 2 : ((best >= 1) ? 1 : 0)));
              if ((now > s$2.reached)) {
                s$2.reached = now;
                s$2.markBar = $.bar_index;
                s$2.markY = ((d$2 === 1) ? $.high : $.low);
              }
            }
          }
          if ((h$2 >= follow)) {
            if ((s$2.markBar === 0)) {
              s$2.markBar = $.bar_index;
              s$2.markY = ((d$2 === 1) ? $.high : $.low);
            }
            if (($.method(s$2.fan, "rows", null, []) > 0)) {
              fanN.set(fanN.v + (1));
              fanIn.set(fanIn.v + (((($.method(s$2.path, "last", null, []) >= $.method(s$2.fan, "get", null, [0, (follow - 1)])) && ($.method(s$2.path, "last", null, []) <= $.method(s$2.fan, "get", null, [(QN - 1), (follow - 1)]))) ? 1 : 0)));
            }
            $.method(done.v, "push", null, [s$2]);
            $.method(open_.v, "remove", null, [i$2]);
          }
        }
      }
      if (($.method(starts.v, "size", null, []) > 0)) {
        for (let i$3 = ($.method(starts.v, "size", null, []) - 1), $step9 = $.loopStep(i$3, 0, 1); $step9 > 0 ? i$3 <= 0 : i$3 >= 0; i$3 += $step9) {
          let g = $.method(starts.v, "get", null, [i$3]);
          let h$3 = ($.bar_index - g.bar);
          if (!(g.over)) {
            let best$2 = (((g.side === 1) ? ($.high - g.ref) : (g.ref - $.low)) / g.risk);
            if ((((g.side === 1) ? (g.ref - $.low) : ($.high - g.ref)) >= g.risk)) {
              g.over = true;
            } else {
              g.reached = math.max(g.reached, ((best$2 >= 3) ? 3 : ((best$2 >= 2) ? 2 : ((best$2 >= 1) ? 1 : 0))));
            }
          }
          if ((h$3 >= follow)) {
            let y$4 = ((g.side === 1) ? longs.v : shorts.v);
            y$4.n += 1;
            y$4.r1 += ((g.reached >= 1) ? 1 : 0);
            y$4.r2 += ((g.reached >= 2) ? 1 : 0);
            y$4.r3 += ((g.reached >= 3) ? 1 : 0);
            y$4.x0 += ((g.over && (g.reached === 0)) ? 1 : 0);
            y$4.x1 += ((g.over && (g.reached === 1)) ? 1 : 0);
            y$4.x2 += ((g.over && (g.reached === 2)) ? 1 : 0);
            $.method(starts.v, "remove", null, [i$3]);
          }
        }
      }
      for (const q$3 of $.iterate(array.from(-(1), 1))) {
        let levels = ((q$3 === -(1)) ? highs.v : lows.v);
        let t$2 = ((q$3 === -(1)) ? trapHi.v : trapLo.v);
        let ext = ((q$3 === -(1)) ? $.high : $.low);
        let hit = NaN;
        if (($.method(levels, "size", null, []) > 0)) {
          for (let i$4 = ($.method(levels, "size", null, []) - 1), $step10 = $.loopStep(i$4, 0, 1); $step10 > 0 ? i$4 <= 0 : i$4 >= 0; i$4 += $step10) {
            let L = $.method(levels, "get", null, [i$4]);
            if ((($.bar_index - L.bar) > LEVEL_AGE)) {
              $.method(levels, "remove", null, [i$4]);
            } else if (((q$3 === -(1)) ? ($.high >= (L.price - (equalAtr * atr))) : ($.low <= (L.price + (equalAtr * atr))))) {
              if (((($.bar_index - L.bar) >= (2 * levLen)) && ($.na(hit) || ((q$3 * (hit.price - L.price)) > 0)))) {
                hit = L;
              }
              $.method(levels, "remove", null, [i$4]);
            }
          }
        }
        let further = false;
        let wasBack = false;
        if ((!($.na(t$2)) && !($.na(hit)))) {
          further = ((q$3 * (t$2.level - hit.price)) > 0);
          wasBack = (further && t$2.wasBack);
        }
        if ((!($.na(hit)) && ($.na(t$2) || further))) {
          let oppBar = ((q$3 === -(1)) ? botBar.v : topBar.v);
          let oppY = ((q$3 === -(1)) ? botY.v : topY.v);
          let sameBar = ((q$3 === -(1)) ? topBar.v : botBar.v);
          let sameY = ((q$3 === -(1)) ? topY.v : botY.v);
          let neck = NaN;
          let neckBar = NaN;
          if (($.method(oppBar, "size", null, []) > 0)) {
            for (let i$5 = ($.method(oppBar, "size", null, []) - 1), $step11 = $.loopStep(i$5, 0, 1); $step11 > 0 ? i$5 <= 0 : i$5 >= 0; i$5 += $step11) {
              if (($.method(oppBar, "get", null, [i$5]) <= hit.bar)) {
                break;
              }
              if (((q$3 * ($.method(oppY, "get", null, [i$5]) - hit.price)) >= (DEPTH_MIN * atr))) {
                neck = $.method(oppY, "get", null, [i$5]);
                neckBar = $.method(oppBar, "get", null, [i$5]);
                break;
              }
            }
          }
          if (!($.na(neck))) {
            let farEdge = neck;
            for (const [i$6, y$5] of $.entries(oppY)) {
              if (($.method(oppBar, "get", null, [i$6]) >= (hit.bar - 10))) {
                farEdge = ((q$3 === -(1)) ? math.min(farEdge, y$5) : math.max(farEdge, y$5));
              }
            }
            let around = 0;
            let across = 0;
            for (const [i$7, y$6] of $.entries(sameY)) {
              around = around + (((($.method(sameBar, "get", null, [i$7]) >= hit.bar) && (math.abs((y$6 - hit.price)) <= (0.75 * atr))) ? 1 : 0));
            }
            for (const [i$8, y$7] of $.entries(oppY)) {
              across = across + (((($.method(oppBar, "get", null, [i$8]) >= (hit.bar - 10)) && (math.abs((y$7 - farEdge)) <= (0.75 * atr))) ? 1 : 0));
            }
            t$2 = { __type: "Trap", side: q$3, level: hit.price, levelBar: hit.bar, extreme: ext, extremeBar: $.bar_index, hitBar: $.bar_index, neck: neck, neckBar: neckBar, farEdge: farEdge, kind: ((((around >= 2) && (across >= 2)) && (($.bar_index - hit.bar) >= (4 * levLen))) ? 3 : 1), state: 1, outside: 0, wasBack: wasBack, told: false, daily: isDaily($c.child(74), q$3, hit.price) };
            if (!(further)) {
              hits.set(hits.v + (1));
            }
            if ((q$3 === -(1))) {
              reachHi = true;
            } else {
              reachLo = true;
            }
          }
        }
        if (!($.na(t$2))) {
          if (((q$3 === -(1)) ? ($.high > t$2.extreme) : ($.low < t$2.extreme))) {
            t$2.extreme = ext;
            t$2.extremeBar = $.bar_index;
          }
          let inside = ((q$3 * ($.close - t$2.level)) > 0);
          t$2.outside = (inside ? 0 : (t$2.outside + 1));
          t$2.state = (inside ? 2 : 1);
          if ((inside && !(t$2.wasBack))) {
            t$2.wasBack = true;
            backs.set(backs.v + (1));
          }
          if ((inside && !(t$2.told))) {
            t$2.told = true;
            if ((q$3 === -(1))) {
              backHi = true;
            } else {
              backLo = true;
            }
          }
          let drop = false;
          if ((t$2.outside > acceptBars)) {
            drop = true;
            dropped = true;
          } else if ((($.bar_index - t$2.hitBar) > BREAK_MAX)) {
            drop = true;
          } else if ((inside && ((q$3 * ($.close - t$2.neck)) > 0))) {
            drop = true;
            breaks.set(breaks.v + (1));
            t$2.state = 3;
            t$2.kind = (((t$2.kind === 3) && ((q$3 * (t$2.level - t$2.extreme)) > 0)) ? 3 : (((q$3 * (t$2.level - t$2.extreme)) <= (equalAtr * atr)) ? 2 : 1));
            let wrong = (t$2.extreme - ((q$3 * PAD) * atr));
            let risk = math.abs(($.close - wrong));
            $.method(open_.v, "push", null, [{ __type: "Setup", t: t$2, bar: $.bar_index, ref: $.close, wrong: wrong, risk: risk, unit: atr, path: array.new(), fan: fanNow($c.child(75)), wrongAt: 0, reached: 0, markBar: 0, markY: NaN }]);
            $.method(risks.v, "push", null, [(risk / atr)]);
            $.method(loans.v, "push", null, [0]);
            if ((q$3 === -(1))) {
              breakDn = true;
            } else {
              breakUp = true;
            }
          }
          if (drop) {
            t$2 = NaN;
          }
        }
        if ((q$3 === -(1))) {
          trapHi.set(t$2);
        } else {
          trapLo.set(t$2);
        }
      }
      if (((($.bar_index % 3) === 0) && ($.method(risks.v, "size", null, []) > 0))) {
        let least = $.method(loans.v, "indexof", null, [$.method(loans.v, "min", null, [])]);
        let lent = ($.method(risks.v, "get", null, [least]) * atr);
        $.method(loans.v, "set", null, [least, ($.method(loans.v, "get", null, [least]) + 1)]);
        $.method(starts.v, "push", null, [{ __type: "Start", side: 1, bar: $.bar_index, ref: $.close, risk: lent, unit: atr, over: false, reached: 0 }]);
        $.method(starts.v, "push", null, [{ __type: "Start", side: -(1), bar: $.bar_index, ref: $.close, risk: lent, unit: atr, over: false, reached: 0 }]);
      }
    }
    let tc = hue($c.child(76), side.v);
    let on = (showTrail && !(turned));
    let yT = (on ? trail.v : NaN);
    let yM = (on ? mid.v : NaN);
    let yP = (on ? ((side.v === 1) ? math.max($.hl2, mid.v) : math.min($.hl2, mid.v)) : NaN);
    $.plot(77, yT, "Glow 4", color.new(tc, (dark ? 95 : 96)), 17, "style_steplinebr");
    $.plot(78, yT, "Glow 3", color.new(tc, (dark ? 91 : 94)), 11, "style_steplinebr");
    $.plot(79, yT, "Glow 2", color.new(tc, (dark ? 80 : 86)), 6, "style_steplinebr");
    $.plot(80, yT, "Glow 1", color.new(tc, (dark ? 15 : 0)), 3, "style_steplinebr");
    let pT = $.plot(81, yT, "Trail", (dark ? mix($c.child(82), tc, INK, 0.55) : tc), 1, "style_steplinebr");
    let pM = $.plot(83, yM, "Half of the pullbacks", color.new(tc, 62), 1, "style_steplinebr");
    let pP = $.plot(84, yP, "Price side of the curtain");
    $.fill();
    $.fill();
    let waxColour = ((showColour && $.ne(side.v, 0)) ? (((side.v * ($.close - $.open)) >= 0) ? tc : mix($c.child(85), tc, PAPER, 0.4)) : NaN);
    $.plotcandle(86, $.open, $.high, $.low, $.close, "Candles", waxColour);
    let roomA = NaN;
    let roomB = NaN;
    if (showFan) {
      for (const s$3 of $.iterate(open_.v)) {
        if ((s$3.wrongAt === 0)) {
          roomA = (s$3.ref + ((s$3.t.side * ((s$3.reached > 0) ? 3.2 : 2.2)) * s$3.risk));
          let tall = math.abs((((s$3.t.side === 1) ? math.max($.nz(topInView, roomA), roomA) : math.min($.nz(lowInView, roomA), roomA)) - s$3.wrong));
          roomB = (s$3.wrong - ((s$3.t.side * ((showCard && (cardPlace === "Automatic")) ? 0.42 : 0.12)) * tall));
        }
      }
    }
    $.plot(87, (isFinal ? roomA : NaN), "Room 1", NONE, 1, "style_linebr");
    $.plot(88, (isFinal ? roomB : NaN), "Room 2", NONE, 1, "style_linebr");
    const lines_ = $c.cell(89);
    if (!lines_.ready) {
      lines_.set(array.new());
    }
    const labels_ = $c.cell(90);
    if (!labels_.ready) {
      labels_.set(array.new());
    }
    const boxes_ = $c.cell(91);
    if (!boxes_.ready) {
      boxes_.set(array.new());
    }
    const polys_ = $c.cell(92);
    if (!polys_.ready) {
      polys_.set(array.new());
    }
    undefined;
    const takenX = $c.cell(93);
    if (!takenX.ready) {
      takenX.set(array.new());
    }
    const takenY = $c.cell(94);
    if (!takenY.ready) {
      takenY.set(array.new());
    }
    function seg($c, fromBar, fromY, toBar, toY, ink, thick, dash) {
      return $.method(lines_.v, "push", null, [line.new(fromBar, fromY, toBar, toY, $.named({ color: ink, width: thick, style: dash }))]);
    }
    function tag($c, x$3, y$8, t$3, c$4, st, size, tip, back, strong) {
      return $.method(labels_.v, "push", null, [label.new(x$3, y$8, t$3, $.named({ style: st, color: back, textcolor: c$4, size: size, tooltip: tip, text_formatting: (strong ? "format_bold" : "format_none") }))]);
    }
    function block($c, x1, y1, x2, y2, c$5, edge) {
      return $.method(boxes_.v, "push", null, [box.new(x1, y1, x2, y2, $.named({ border_color: edge, bgcolor: c$5 }))]);
    }
    let slim = (roomRight === "10 candles");
    function near($c, y$9, over, t$4, c$6, size$2, tip$2, back$2, strong$2) {
      return tag($c.child(95), ($.bar_index + 10), y$9, t$4, c$6, (over ? label.style_label_lower_right : label.style_label_upper_right), size$2, tip$2, back$2, strong$2);
    }
    function isFree($c, x$4, y$10) {
      let ok = true;
      for (const [i$9, u] of $.entries(takenX.v)) {
        ok = (ok && !(((math.abs((u - x$4)) < 16) && (math.abs(($.method(takenY.v, "get", null, [i$9]) - y$10)) < (1.3 * atr)))));
      }
      if (ok) {
        $.method(takenX.v, "push", null, [x$4]);
        $.method(takenY.v, "push", null, [y$10]);
      }
      return ok;
    }
    function freeAt($c, x$5, y$11, way$2, steps) {
      let at = NaN;
      for (let i$10 = 0, $step12 = $.loopStep(i$10, steps, 1); $step12 > 0 ? i$10 <= steps : i$10 >= steps; i$10 += $step12) {
        let t$5 = (y$11 - (((way$2 * i$10) * 1.45) * atr));
        if (isFree($c.child(96), x$5, t$5)) {
          at = t$5;
          break;
        }
      }
      return at;
    }
    function nameOf($c, t$6) {
      let day = ((t$6.side === 1) ? "PDL" : "PDH");
      return ((t$6.kind === 1) ? ((t$6.daily ? day : ((t$6.side === 1) ? "LOW" : "HIGH")) + " SWEPT") : (((t$6.kind === 3) ? ((t$6.side === 1) ? "SPRING" : "UPTHRUST") : ((t$6.side === 1) ? "DOUBLE BOTTOM" : "DOUBLE TOP")) + (t$6.daily ? (" AT " + day) : "")));
    }
    function beyond($c, t$7) {
      return math.max(0, (t$7.side * (t$7.level - t$7.extreme)));
    }
    function later($c, k$3) {
      return ((k$3 === 0) ? "on this candle" : ((str.tostring(k$3) + ((k$3 === 1) ? " candle" : " candles")) + " after this one"));
    }
    function signed($c, r$2) {
      return ((((r$2 > 0) ? "+" : "") + str.tostring(r$2, "0.0")) + "R");
    }
    function path($c, t$8, xEnd, yEnd, bright) {
      let p = array.new();
      if (((t$8.neckBar - t$8.levelBar) <= 25)) {
        $.method(p, "push", null, [chart.point.from_index(t$8.levelBar, t$8.level)]);
      }
      $.method(p, "push", null, [chart.point.from_index(t$8.neckBar, t$8.neck)]);
      $.method(p, "push", null, [chart.point.from_index(t$8.extremeBar, t$8.extreme)]);
      if ((xEnd > t$8.extremeBar)) {
        $.method(p, "push", null, [chart.point.from_index(xEnd, yEnd)]);
      }
      let c$7 = hue($c.child(97), t$8.side);
      if (bright) {
        $.method(polys_.v, "push", null, [polyline.new(p, false, false, $.named({ line_color: color.new(c$7, 88), line_width: 10 }))]);
        $.method(polys_.v, "push", null, [polyline.new(p, false, false, $.named({ line_color: color.new(c$7, 70), line_width: 5 }))]);
      }
      return $.method(polys_.v, "push", null, [polyline.new(p, false, false, $.named({ line_color: color.new(c$7, (bright ? 0 : 45)), line_width: 2 }))]);
    }
    function ring($c, x$6, y$12, c$8, core, bright$2, tip$3) {
      if (bright$2) {
        tag($c.child(98), x$6, y$12, "", c$8, label.style_circle, 15, tip$3, color.new(c$8, 88), false);
        tag($c.child(99), x$6, y$12, "", c$8, label.style_circle, 10, tip$3, color.new(c$8, 68), false);
      }
      tag($c.child(100), x$6, y$12, "", c$8, label.style_circle, (bright$2 ? 6 : 4), tip$3, c$8, false);
      return tag($c.child(101), x$6, y$12, "", c$8, label.style_circle, (bright$2 ? 3 : 2), tip$3, core, false);
    }
    function rangeBox($c, t$9, xEnd$2) {
      let $result = NaN;
      if (((t$9.kind === 3) && ((xEnd$2 - t$9.levelBar) <= 60))) {
        $result = block($c.child(104), t$9.levelBar, t$9.level, xEnd$2, t$9.farEdge, color.new(hue($c.child(102), t$9.side), 94), color.new(hue($c.child(103), t$9.side), 78));
      }
      return $result;
    }
    function smooth($c, m$2) {
      let o = $.method(m$2, "copy", null, []);
      let last = ($.method(m$2, "columns", null, []) - 1);
      for (let q$4 = 0, $step13 = $.loopStep(q$4, ($.method(m$2, "rows", null, []) - 1), 1); $step13 > 0 ? q$4 <= ($.method(m$2, "rows", null, []) - 1) : q$4 >= ($.method(m$2, "rows", null, []) - 1); q$4 += $step13) {
        for (let h$4 = 0, $step14 = $.loopStep(h$4, last, 1); $step14 > 0 ? h$4 <= last : h$4 >= last; h$4 += $step14) {
          let r$3 = math.min(5, h$4);
          let k$4 = 0;
          let sx = 0;
          let sxx = 0;
          let sy = 0;
          let sxy = 0;
          for (let j$2 = (h$4 - r$3), $step15 = $.loopStep(j$2, math.min(last, (h$4 + r$3)), 1); $step15 > 0 ? j$2 <= math.min(last, (h$4 + r$3)) : j$2 >= math.min(last, (h$4 + r$3)); j$2 += $step15) {
            k$4 = k$4 + (1);
            sx = sx + ((j$2 - h$4));
            sxx = sxx + (((j$2 - h$4) * (j$2 - h$4)));
            sy = sy + ($.method(m$2, "get", null, [q$4, j$2]));
            sxy = sxy + (((j$2 - h$4) * $.method(m$2, "get", null, [q$4, j$2])));
          }
          let det = ((k$4 * sxx) - (sx * sx));
          $.method(o, "set", null, [q$4, h$4, ((det === 0) ? (sy / k$4) : (((sy * sxx) - (sx * sxy)) / det))]);
        }
      }
      return o;
    }
    function fanPoint($c, m$3, s$4, q$5, h$5) {
      return chart.point.from_index((s$4.bar + h$5), (s$4.ref + ((s$4.t.side * s$4.unit) * ((h$5 === 0) ? 0 : $.method(m$3, "get", null, [q$5, (h$5 - 1)])))));
    }
    function fanBand($c, m$4, s$5, q$6, h1, h2, c$9) {
      let p$2 = array.new();
      for (let h$6 = h1, $step16 = $.loopStep(h$6, h2, 1); $step16 > 0 ? h$6 <= h2 : h$6 >= h2; h$6 += $step16) {
        $.method(p$2, "push", null, [fanPoint($c.child(105), m$4, s$5, ((QN - 1) - q$6), h$6)]);
      }
      for (let h$7 = h2, $step17 = $.loopStep(h$7, h1, 1); $step17 > 0 ? h$7 <= h1 : h$7 >= h1; h$7 += $step17) {
        $.method(p$2, "push", null, [fanPoint($c.child(106), m$4, s$5, q$6, h$7)]);
      }
      return $.method(polys_.v, "push", null, [polyline.new(p$2, false, true, $.named({ line_color: NONE, fill_color: c$9 }))]);
    }
    function fanEdge($c, m$5, s$6, q$7, c$10) {
      let p$3 = array.new();
      for (let h$8 = 0, $step18 = $.loopStep(h$8, follow, 1); $step18 > 0 ? h$8 <= follow : h$8 >= follow; h$8 += $step18) {
        $.method(p$3, "push", null, [fanPoint($c.child(107), m$5, s$6, q$7, h$8)]);
      }
      return $.method(polys_.v, "push", null, [polyline.new(p$3, false, false, $.named({ line_color: c$10, line_width: 1, line_style: line.style_dotted }))]);
    }
    function whole($c, v$2) {
      return (str.tostring(math.round((100 * v$2))) + "%");
    }
    function gauge($c, s$7, r$4, wins, chance, count, tip$4) {
      let y$13 = (s$7.ref + ((s$7.t.side * r$4) * s$7.risk));
      let x$7 = (slim ? ($.bar_index + 9) : math.max((s$7.bar + follow), ($.bar_index + 23)));
      let c$11 = hue($c.child(108), s$7.t.side);
      seg($c.child(109), ($.bar_index + 1), y$13, x$7, y$13, color.new(c$11, 10), 1, line.style_dotted);
      let $result = NaN;
      if ((s$7.reached >= r$4)) {
        ring($c.child(110), x$7, y$13, c$11, PAPER, true, "Price has touched this line since the break.");
        if (slim) {
          $result = near($c.child(111), y$13, (y$13 >= $.close), (("+" + str.tostring(r$4)) + "R reached"), c$11, S2, (("Price has touched this line since the break: " + str.tostring(y$13, "mintick")) + "."), NONE, true);
        } else {
          $result = tag($c.child(112), (x$7 + 1), y$13, ((("+" + str.tostring(r$4)) + "R reached  ") + str.tostring(y$13, "mintick")), c$11, label.style_label_left, S2, "Price has touched this line since the break.", NONE, true);
        }
      } else {
        let odds = ((count < JUDGE_MIN) ? (((("The count is told once one of the two came in " + str.tostring(JUDGE_MIN)) + " of them. So far: ") + str.tostring(count)) + ".") : (((((((("That is " + str.tostring(math.round(((100 * wins) / count)))) + " of 100. Any entry: ") + str.tostring(math.round((100 * chance)))) + " of 100, from a long and a short started on every third candle. With ") + str.tostring(count)) + " setups, chance alone moves the share by up to ") + str.tostring(math.round((196 * math.sqrt(((chance * (1 - chance)) / count)))))) + " points either way, 95 times in 100."));
        ring($c.child(113), x$7, y$13, c$11, PAPER, false, ((tip$4 + "\n") + odds));
        if (slim) {
          $result = near($c.child(114), y$13, (y$13 >= $.close), ((("+" + str.tostring(r$4)) + "R ") + str.tostring(y$13, "mintick")), INK, S1, ((tip$4 + "\n") + odds), NONE, false);
        } else {
          $result = tag($c.child(115), (x$7 + 1), y$13, (((("+" + str.tostring(r$4)) + "R  ") + str.tostring(y$13, "mintick")) + (((count < JUDGE_MIN) || (r$4 > 1)) ? "" : (((("\n" + str.tostring(wins)) + " of ") + str.tostring(count)) + " got here"))), INK, label.style_label_left, S2, ((tip$4 + "\n") + odds), NONE, false);
        }
      }
      return $result;
    }
    const card = $c.cell(116);
    if (!card.ready) {
      card.set(NaN);
    }
    if (($.barstate.isfirst && showCard)) {
      card.set(table.new(((cardPlace === "Middle left") ? "middle_left" : ((cardPlace === "Bottom right") ? "bottom_right" : ((cardPlace === "Bottom left") ? "bottom_left" : "top_right"))), 2, 9, $.named({ bgcolor: PANEL.v, frame_color: EDGE.v, frame_width: 1, border_color: PANEL.v, border_width: 2 })));
      $.method(card.v, "merge_cells", null, [0, 1, 1, 1]);
      $.method(card.v, "merge_cells", null, [0, 7, 1, 7]);
      $.method(card.v, "merge_cells", null, [0, 8, 1, 8]);
    }
    if (isFinal) {
      for (const o$2 of $.iterate(lines_.v)) {
        $.method(o$2, "delete", null, []);
      }
      for (const o$3 of $.iterate(labels_.v)) {
        $.method(o$3, "delete", null, []);
      }
      for (const o$4 of $.iterate(boxes_.v)) {
        $.method(o$4, "delete", null, []);
      }
      for (const o$5 of $.iterate(polys_.v)) {
        $.method(o$5, "delete", null, []);
      }
      $.method(lines_.v, "clear", null, []);
      $.method(labels_.v, "clear", null, []);
      $.method(boxes_.v, "clear", null, []);
      $.method(polys_.v, "clear", null, []);
      $.method(takenX.v, "clear", null, []);
      $.method(takenY.v, "clear", null, []);
      let hot = NaN;
      for (const s$8 of $.iterate(open_.v)) {
        if ((s$8.wrongAt === 0)) {
          hot = s$8;
        }
      }
      let n = $.method(done.v, "size", null, []);
      let nLong = 0;
      let got = array.new(4, 0);
      let out = array.new(4, 0);
      let gotL = array.new(4, 0);
      let outL = array.new(4, 0);
      let partN = array.new(2, 0);
      let partR = array.new(2, 0);
      for (const [i$11, s$9] of $.entries(done.v)) {
        let isL = ((s$9.t.side === 1) ? 1 : 0);
        for (let r$5 = 0, $step19 = $.loopStep(r$5, s$9.reached, 1); $step19 > 0 ? r$5 <= s$9.reached : r$5 >= s$9.reached; r$5 += $step19) {
          $.method(got, "set", null, [r$5, ($.method(got, "get", null, [r$5]) + 1)]);
          $.method(gotL, "set", null, [r$5, ($.method(gotL, "get", null, [r$5]) + isL)]);
        }
        if ((s$9.wrongAt > 0)) {
          $.method(out, "set", null, [s$9.reached, ($.method(out, "get", null, [s$9.reached]) + 1)]);
          $.method(outL, "set", null, [s$9.reached, ($.method(outL, "get", null, [s$9.reached]) + isL)]);
        }
        if (((s$9.reached >= 1) || (s$9.wrongAt > 0))) {
          let r1 = ((s$9.reached >= 1) ? 1 : 0);
          let p$4 = ((i$11 < (n / 2)) ? 0 : 1);
          nLong = nLong + (((s$9.t.side === 1) ? 1 : 0));
          $.method(partN, "set", null, [p$4, ($.method(partN, "get", null, [p$4]) + 1)]);
          $.method(partR, "set", null, [p$4, ($.method(partR, "get", null, [p$4]) + r1)]);
        }
      }
      let dec = ($.method(got, "get", null, [1]) + $.method(out, "get", null, [0]));
      let m$6 = math.max(dec, 1);
      let f1 = ($.method(got, "get", null, [1]) / m$6);
      let wL = ((dec > 0) ? (nLong / dec) : 0.5);
      let gL = array.from(0, longs.v.r1, longs.v.r2, longs.v.r3);
      let gS = array.from(0, shorts.v.r1, shorts.v.r2, shorts.v.r3);
      let oL = array.from((0 + longs.v.x0), longs.v.x1, longs.v.x2);
      let oS = array.from((0 + shorts.v.x0), shorts.v.x1, shorts.v.x2);
      let c1 = (((wL * longs.v.r1) / math.max((longs.v.r1 + longs.v.x0), 1)) + (((1 - wL) * shorts.v.r1) / math.max((shorts.v.r1 + shorts.v.x0), 1)));
      let z2 = (1.96 * 1.96);
      let lo = (((f1 + (z2 / (2 * m$6))) - math.sqrt((z2 * (((f1 * (1 - f1)) / m$6) + (z2 / ((4 * m$6) * m$6)))))) / (1 + (z2 / m$6)));
      let hi = (((f1 + (z2 / (2 * m$6))) + math.sqrt((z2 * (((f1 * (1 - f1)) / m$6) + (z2 / ((4 * m$6) * m$6)))))) / (1 + (z2 / m$6)));
      let j2 = 9;
      let judged = (dec >= JUDGE_MIN);
      let above = (judged && ((((f1 + (j2 / (2 * m$6))) - math.sqrt((j2 * (((f1 * (1 - f1)) / m$6) + (j2 / ((4 * m$6) * m$6)))))) / (1 + (j2 / m$6))) > c1));
      let below = (judged && ((((f1 + (j2 / (2 * m$6))) + math.sqrt((j2 * (((f1 * (1 - f1)) / m$6) + (j2 / ((4 * m$6) * m$6)))))) / (1 + (j2 / m$6))) < c1));
      let now$2 = $.close;
      if (!($.na(hot))) {
        let t$10 = hot.t;
        let c$12 = hue($c.child(117), t$10.side);
        let h$9 = ($.bar_index - hot.bar);
        let deep = (beyond($c.child(118), t$10) / hot.unit);
        for (let i$12 = -(1), $step20 = $.loopStep(i$12, 1, 1); $step20 > 0 ? i$12 <= 1 : i$12 >= 1; i$12 += $step20) {
          isFree($c.child(119), (t$10.extremeBar + (16 * i$12)), (t$10.extreme - ((t$10.side * 0.6) * atr)));
        }
        isFree($c.child(120), ($.bar_index + 8), now$2);
        rangeBox($c.child(121), t$10, hot.bar);
        if ((showFan && ($.method(hot.fan, "rows", null, []) > 0))) {
          let fm = smooth($c.child(122), hot.fan);
          for (let q$8 = 0, $step21 = $.loopStep(q$8, 7, 1); $step21 > 0 ? q$8 <= 7 : q$8 >= 7; q$8 += $step21) {
            if ((h$9 > 0)) {
              fanBand($c.child(123), fm, hot, q$8, 0, math.min(h$9, follow), color.new(c$12, 97));
            }
            if ((h$9 < follow)) {
              fanBand($c.child(124), fm, hot, q$8, h$9, follow, color.new(c$12, (92 - q$8)));
            }
          }
          if (((follow - h$9) >= 20)) {
            let fanX = (slim ? math.min((hot.bar + follow), ($.bar_index + 10)) : (hot.bar + follow));
            let k$5 = math.max(0, ((fanX - hot.bar) - 1));
            let midAt = (hot.ref + (((t$10.side * hot.unit) * 0.5) * ($.method(fm, "get", null, [7, k$5]) + $.method(fm, "get", null, [8, k$5]))));
            let free = freeAt($c.child(125), (fanX - 9), midAt, t$10.side, 2);
            if (!($.na(free))) {
              tag($c.child(126), fanX, free, "where earlier\nsetups went", INK, label.style_label_right, S1, "The brightest band holds the middle tenth of them, the whole fan the middle 80 in 100.", NONE, false);
            }
          }
        }
        seg($c.child(127), t$10.levelBar, t$10.level, hot.bar, t$10.level, color.new(c$12, 35), 1, line.style_dotted);
        seg($c.child(128), t$10.neckBar, t$10.neck, hot.bar, t$10.neck, color.new(INK, 30), 1, line.style_solid);
        path($c.child(129), t$10, hot.bar, hot.ref, true);
        ring($c.child(130), t$10.extremeBar, t$10.extreme, c$12, (above ? c$12 : PAPER), true, (above ? "Filled: on this chart, setups got +1R first more often than any entry, by more than three standard errors. It describes the past." : (below ? "Hollow: on this chart, setups got +1R first less often than any entry, by more than three standard errors." : (judged ? "Hollow: on this chart, setups show no clear gap to any entry." : "Hollow: too few setups to compare with any entry."))));
        tag($c.child(134), t$10.extremeBar, (t$10.extreme - ((t$10.side * 0.6) * atr)), nameOf($c.child(131), t$10), onHue($c.child(132), c$12), ((t$10.side === 1) ? label.style_label_up : label.style_label_down), S3, (((((deep >= 0.05) ? (("Price went " + str.tostring(deep, "0.0")) + " ATR beyond the level before it turned. ") : "Price turned at the level. ") + "The name was known at the break, ") + later($c.child(133), (hot.bar - t$10.extremeBar))) + "."), c$12, true);
        if (isFree($c.child(135), t$10.levelBar, t$10.level)) {
          tag($c.child(136), t$10.levelBar, t$10.level, (t$10.daily ? ((t$10.side === 1) ? "PDL" : "PDH") : ((t$10.side === 1) ? "OLD LOW" : "OLD HIGH")), c$12, ((t$10.side === 1) ? label.style_label_up : label.style_label_down), S1, (t$10.daily ? (("At the " + ((t$10.side === 1) ? "low" : "high")) + " of the day before, or within the touch distance of it.") : NaN), VEIL.v, false);
        }
        if (isFree($c.child(137), (hot.bar - 6), t$10.neck)) {
          tag($c.child(138), hot.bar, t$10.neck, "BREAK", INK, ((t$10.side === 1) ? label.style_label_lower_right : label.style_label_upper_right), S1, "This candle closed through the last smaller swing, and the setup became known. Before that it had no name: the chart could only show that a level had been reached.", VEIL.v, false);
        }
        if (showFan) {
          let b$3 = math.min(hot.reached, 2);
          for (let r$6 = 1, $step22 = $.loopStep(r$6, ((hot.reached > 0) ? 3 : 2), 1); $step22 > 0 ? r$6 <= ((hot.reached > 0) ? 3 : 2) : r$6 >= ((hot.reached > 0) ? 3 : 2); r$6 += $step22) {
            let sOut = 0;
            let sLong = $.method(gotL, "get", null, [r$6]);
            let lOut = 0;
            let hOut = 0;
            if ((r$6 > b$3)) {
              for (let j$3 = b$3, $step23 = $.loopStep(j$3, (r$6 - 1), 1); $step23 > 0 ? j$3 <= (r$6 - 1) : j$3 >= (r$6 - 1); j$3 += $step23) {
                sOut = sOut + ($.method(out, "get", null, [j$3]));
                sLong = sLong + ($.method(outL, "get", null, [j$3]));
                lOut = lOut + ($.method(oL, "get", null, [j$3]));
                hOut = hOut + ($.method(oS, "get", null, [j$3]));
              }
            }
            let cnt = ($.method(got, "get", null, [r$6]) + sOut);
            let mixL = ((cnt > 0) ? (sLong / cnt) : 0.5);
            let tip$5 = ("1R is the distance from the break's close to just beyond the turning point." + ((r$6 > b$3) ? (((((((((((((" Of the " + str.tostring($.method(got, "get", null, [b$3]))) + " earlier setups") + ((b$3 > 0) ? ((" that also got +" + str.tostring(b$3)) + "R") : "")) + ", ") + str.tostring($.method(got, "get", null, [r$6]))) + " got here first and ") + str.tostring(sOut)) + ((sOut === 1) ? " was" : " were")) + " back beyond the turning point first. In the other ") + str.tostring(($.method(got, "get", null, [b$3]) - cnt))) + " neither came within ") + str.tostring(follow)) + " candles: they are left out of the count.") : ""));
            gauge($c.child(139), hot, r$6, $.method(got, "get", null, [r$6]), (((mixL * $.method(gL, "get", null, [r$6])) / math.max(($.method(gL, "get", null, [r$6]) + lOut), 1)) + (((1 - mixL) * $.method(gS, "get", null, [r$6])) / math.max(($.method(gS, "get", null, [r$6]) + hOut), 1))), cnt, tip$5);
          }
          let xf = (slim ? ($.bar_index + 9) : math.max((hot.bar + follow), ($.bar_index + 23)));
          seg($c.child(140), ($.bar_index + 1), hot.wrong, xf, hot.wrong, color.new(FAIL.v, 20), 1, line.style_dashed);
          tag($c.child(141), (slim ? ($.bar_index + 10) : (xf - 1)), hot.wrong, ((slim ? "Ends here " : "Setup ends here  ") + str.tostring(hot.wrong, "mintick")), FAIL.v, (slim ? ((t$10.side === 1) ? label.style_label_upper_right : label.style_label_lower_right) : label.style_label_left), S2, ((hot.reached > 0) ? "Just beyond the turning point. +1R came before it, so this setup no longer counts as failed. If price gets here, it is over." : "Just beyond the turning point. If price gets here before +1R, the setup counts as failed."), (slim ? NONE : VEIL.v), false);
        }
        let stand = (t$10.side * (now$2 - hot.ref));
        let ahead = 0;
        if (((h$9 > 0) && (h$9 <= follow))) {
          for (const s$10 of $.iterate(done.v)) {
            ahead = ahead + ((($.method(s$10.path, "get", null, [(h$9 - 1)]) < (stand / hot.unit)) ? 1 : 0));
          }
        }
        tag($c.child(142), $.bar_index, now$2, "", INK, label.style_circle, 2, NaN, INK, false);
        tag($c.child(144), ($.bar_index + 1), now$2, (signed($c.child(143), (stand / hot.risk)) + (slim ? "" : " now")), INK, label.style_label_left, S2, ((((n >= FAN_MIN) && (h$9 > 0)) ? (((("Further along than " + str.tostring(ahead)) + " of this chart's ") + str.tostring(n)) + " earlier setups after the same number of candles, in ATR and in the setup's direction. ") : "") + "It says where price is, not what comes next."), VEIL.v, true);
      }
      for (const q$9 of $.iterate(array.from(-(1), 1))) {
        let t$11 = ((q$9 === -(1)) ? trapHi.v : trapLo.v);
        if (!($.na(t$11))) {
          let c$13 = hue($c.child(145), q$9);
          if ($.na(hot)) {
            path($c.child(146), t$11, $.bar_index, now$2, false);
            ring($c.child(147), t$11.extremeBar, t$11.extreme, c$13, PAPER, true, NaN);
            seg($c.child(148), t$11.levelBar, t$11.level, ($.bar_index + 8), t$11.level, c$13, 1, line.style_dashed);
            seg($c.child(149), t$11.neckBar, t$11.neck, ($.bar_index + 8), t$11.neck, INK, 1, line.style_dashed);
            if (isFree($c.child(150), ($.bar_index + 8), t$11.neck)) {
              tag($c.child(151), (slim ? ($.bar_index + 10) : ($.bar_index + 8)), t$11.neck, (("Next: a close\n" + ((q$9 === 1) ? "above " : "below ")) + str.tostring(t$11.neck, "mintick")), INK, (slim ? ((q$9 === 1) ? label.style_label_lower_right : label.style_label_upper_right) : label.style_label_left), S1, (((("That close completes the setup if it comes within " + str.tostring(BREAK_MAX)) + " candles of reaching the level. So far it came for ") + str.tostring(math.round(((100 * breaks.v) / math.max(backs.v, 1))))) + "% of the levels price closed back from."), VEIL.v, false);
            }
            if (isFree($c.child(152), ($.bar_index + 8), t$11.level)) {
              tag($c.child(153), (slim ? ($.bar_index + 10) : ($.bar_index + 8)), t$11.level, ((t$11.daily ? ((q$9 === 1) ? "PDL " : "PDH ") : ((q$9 === 1) ? "Old low " : "Old high ")) + str.tostring(t$11.level, "mintick")), c$13, (slim ? ((q$9 === 1) ? label.style_label_upper_right : label.style_label_lower_right) : label.style_label_left), S1, (("More than " + str.tostring(acceptBars)) + " closes in a row beyond it and the setup is dropped."), VEIL.v, false);
            }
          } else if ((t$11.extremeBar < $.bar_index)) {
            ring($c.child(154), t$11.extremeBar, t$11.extreme, c$13, PAPER, false, "Price has reached a level on this side too.");
          }
        }
      }
      if (showLevels) {
        let used = array.from((now$2 - (0.8 * atr)), now$2, (now$2 + (0.8 * atr)));
        if (!($.na(hot))) {
          for (const r$7 of $.iterate(array.from(-(1), 1, 2, 3))) {
            $.method(used, "push", null, [(hot.ref + ((hot.t.side * r$7) * hot.risk))]);
          }
          for (const r$8 of $.iterate(array.from(-(1.6), 1.6))) {
            $.method(used, "push", null, [(hot.wrong + (r$8 * atr))]);
          }
        }
        for (const q$10 of $.iterate(array.from(-(1), 1))) {
          let t$12 = ((q$10 === -(1)) ? trapHi.v : trapLo.v);
          if (!($.na(t$12))) {
            $.method(used, "push", null, [t$12.level]);
            $.method(used, "push", null, [t$12.neck]);
          }
        }
        for (const q$11 of $.iterate(array.from(-(1), 1))) {
          let levels$2 = ((q$11 === -(1)) ? highs.v : lows.v);
          let gap = array.new();
          for (const L$2 of $.iterate(levels$2)) {
            $.method(gap, "push", null, [math.abs((L$2.price - now$2))]);
          }
          if (($.method(gap, "size", null, []) > 0)) {
            let rank = $.method(gap, "sort_indices", null, ["ascending"]);
            for (let i$13 = 0, $step24 = $.loopStep(i$13, math.min(1, ($.method(rank, "size", null, []) - 1)), 1); $step24 > 0 ? i$13 <= math.min(1, ($.method(rank, "size", null, []) - 1)) : i$13 >= math.min(1, ($.method(rank, "size", null, []) - 1)); i$13 += $step24) {
              let L$3 = $.method(levels$2, "get", null, [$.method(rank, "get", null, [i$13])]);
              let c$14 = hue($c.child(155), q$11);
              let x1$2 = math.max(L$3.bar, ($.bar_index - 200));
              seg($c.child(156), x1$2, L$3.price, $.bar_index, L$3.price, color.new(c$14, 62), 1, line.style_solid);
              let room = true;
              for (const u$2 of $.iterate(used)) {
                room = (room && (math.abs((u$2 - L$3.price)) > (1.1 * atr)));
              }
              if (room) {
                $.method(used, "push", null, [L$3.price]);
                seg($c.child(157), $.bar_index, L$3.price, ($.bar_index + (slim ? 9 : 4)), L$3.price, c$14, (slim ? 1 : 2), line.style_solid);
                tag($c.child(159), ($.bar_index + (slim ? 10 : 4)), L$3.price, ((isDaily($c.child(158), q$11, L$3.price) ? ((q$11 === -(1)) ? "PDH " : "PDL ") : ((q$11 === -(1)) ? "High " : "Low ")) + str.tostring(L$3.price, "mintick")), c$14, (slim ? ((q$11 === -(1)) ? label.style_label_lower_right : label.style_label_upper_right) : label.style_label_left), S1, (((("Untouched swing " + ((q$11 === -(1)) ? "high" : "low")) + ", ") + str.tostring((math.abs((L$3.price - now$2)) / atr), "0.0")) + " ATR from price."), VEIL.v, false);
              }
            }
          }
        }
      }
      let past = array.new();
      for (const s$11 of $.iterate(done.v)) {
        if ((($.bar_index - s$11.t.levelBar) < 4900)) {
          $.method(past, "push", null, [s$11]);
        }
      }
      for (const s$12 of $.iterate(open_.v)) {
        if (($.na(hot) || $.ne(s$12.bar, hot.bar))) {
          $.method(past, "push", null, [s$12]);
        }
      }
      let np = $.method(past, "size", null, []);
      if (((keep > 0) && (np > 0))) {
        for (let i$14 = (np - 1), $step25 = $.loopStep(i$14, math.max(0, (np - keep)), 1); $step25 > 0 ? i$14 <= math.max(0, (np - keep)) : i$14 >= math.max(0, (np - keep)); i$14 += $step25) {
          let s$13 = $.method(past, "get", null, [i$14]);
          let c$15 = hue($c.child(160), s$13.t.side);
          let lost = ((s$13.wrongAt > 0) && (s$13.reached === 0));
          let over$2 = (beyond($c.child(161), s$13.t) / s$13.unit);
          if (($.na(hot) || (s$13.bar < hot.t.levelBar))) {
            rangeBox($c.child(162), s$13.t, s$13.bar);
            path($c.child(163), s$13.t, s$13.bar, s$13.ref, false);
            if (((s$13.markBar > s$13.bar) && (lost || (s$13.reached > 0)))) {
              seg($c.child(164), s$13.bar, s$13.ref, s$13.markBar, (lost ? s$13.wrong : s$13.markY), color.new((lost ? MUTE.v : c$15), 40), 1, line.style_dotted);
            }
          }
          ring($c.child(165), s$13.t.extremeBar, s$13.t.extreme, (lost ? MUTE.v : c$15), PAPER, false, NaN);
          let yn = (s$13.t.extreme - ((s$13.t.side * 0.35) * atr));
          let at$2 = freeAt($c.child(166), s$13.t.extremeBar, yn, s$13.t.side, (lost ? 11 : 4));
          if (($.na(at$2) && lost)) {
            at$2 = (yn - ((s$13.t.side * 17.4) * atr));
          }
          if (!($.na(at$2))) {
            if ($.ne(at$2, yn)) {
              seg($c.child(167), s$13.t.extremeBar, yn, s$13.t.extremeBar, at$2, color.new((lost ? MUTE.v : c$15), 45), 1, line.style_dotted);
            }
            tag($c.child(170), s$13.t.extremeBar, at$2, (nameOf($c.child(168), s$13.t) + (lost ? "  failed" : ((s$13.reached > 0) ? (("  touched +" + str.tostring(s$13.reached)) + "R") : ""))), (lost ? MUTE.v : c$15), ((s$13.t.side === 1) ? label.style_label_up : label.style_label_down), S1, ((("Known at the break, " + later($c.child(169), (s$13.bar - s$13.t.extremeBar))) + ((over$2 >= 0.05) ? ((". Price went " + str.tostring(over$2, "0.0")) + " ATR beyond the level.") : ". Price turned at the level.")) + (lost ? "\nFailed: price was back beyond the turning point before +1R." : ((s$13.reached > 0) ? (("\nIt touched +" + str.tostring(s$13.reached)) + "R before it was back beyond the turning point. How far price went, not what a trade made.") : ((s$13.markBar > 0) ? (("\nNeither +1R nor the turning point came in " + str.tostring(follow)) + " candles.") : "")))), VEIL.v, false);
          }
          if (lost) {
            tag($c.child(171), s$13.markBar, s$13.wrong, "✕", MUTE.v, label.style_label_center, S2, "Price was back beyond the turning point here, before +1R.", NONE, false);
          }
        }
      }
      if ((showOld && (n > 0))) {
        let s$14 = $.method(done.v, "last", null, []);
        if (($.method(s$14.fan, "rows", null, []) > 0)) {
          let om = smooth($c.child(172), s$14.fan);
          fanEdge($c.child(174), om, s$14, 0, color.new(hue($c.child(173), s$14.t.side), 55));
          fanEdge($c.child(176), om, s$14, (QN - 1), color.new(hue($c.child(175), s$14.t.side), 55));
        }
      }
      if (showCard) {
        let t$13 = (!($.na(hot)) ? hot.t : (!($.na(trapHi.v)) ? trapHi.v : trapLo.v));
        let d$3 = ($.na(t$13) ? side.v : t$13.side);
        let st$2 = ($.na(t$13) ? 0 : t$13.state);
        let live_ = !($.na(hot));
        let hc = ((d$3 === 0) ? MUTE.v : hue($c.child(177), d$3));
        let cardLeft = (cardPlace === "Bottom left");
        if ((cardPlace === "Automatic")) {
          let topBusy = ((st$2 > 0) ? math.max(topBeside, t$13.level, t$13.neck) : topBeside);
          let lowBusy = ((st$2 > 0) ? math.min(lowBeside, t$13.level, t$13.neck) : lowBeside);
          if ((live_ && (($.bar_index - t$13.extremeBar) < 44))) {
            let foot = (hot.ref - (((hot.reached > 0) ? 3 : 2) * hot.risk));
            cardLeft = ((d$3 === 1) ? (lowAtLeft >= t$13.extreme) : (lowAtLeft > (foot + (0.42 * (hot.wrong - foot)))));
          }
          $.method(card.v, "set_position", null, [(cardLeft ? "bottom_left" : ((live_ ? (d$3 === 1) : ((lowBusy - lowInView) > (topInView - topBusy))) ? "bottom_right" : "top_right"))]);
        }
        let arrow = ((d$3 === 1) ? "▲ " : ((d$3 === -(1)) ? "▼ " : ""));
        let head = (live_ ? ((((arrow + nameOf($c.child(178), t$13)) + "  ·  ") + signed($c.child(179), (((d$3 === 1) ? (now$2 - hot.ref) : (hot.ref - now$2)) / hot.risk))) + " now") : ((st$2 === 0) ? ((arrow + ((d$3 === 0) ? "" : ((d$3 === 1) ? "TRAIL UP  ·  " : "TRAIL DOWN  ·  "))) + "NEXT LEVELS") : ((st$2 === 1) ? (((d$3 === 1) ? "CLOSED BELOW THE LOW  ·  " : "CLOSED ABOVE THE HIGH  ·  ") + str.tostring(t$13.level, "mintick")) : ((((d$3 * (t$13.level - t$13.extreme)) > 0) ? ((d$3 === 1) ? "CLOSED BACK ABOVE THE LOW  ·  " : "CLOSED BACK BELOW THE HIGH  ·  ") : ((d$3 === 1) ? "HOLDING ABOVE THE LOW  ·  " : "HOLDING BELOW THE HIGH  ·  ")) + str.tostring(t$13.level, "mintick")))));
        $.method(card.v, "cell", null, [0, 0, "PENUMBRA", $.named({ text_color: INK, text_halign: "align_left", text_size: S2, text_formatting: "format_bold" })]);
        $.method(card.v, "cell", null, [1, 0, (($.syminfo.ticker + "  ") + timeframe.period), $.named({ text_color: MUTE.v, text_halign: "align_right", text_size: S1 })]);
        $.method(card.v, "cell", null, [0, 1, head, $.named({ text_color: onHue($c.child(180), hc), bgcolor: hc, text_size: S2, text_formatting: "format_bold" })]);
        let upNext = NaN;
        let dnNext = NaN;
        for (const L$4 of $.iterate(highs.v)) {
          if ((L$4.price > now$2)) {
            upNext = ($.na(upNext) ? L$4.price : math.min(upNext, L$4.price));
          }
        }
        for (const L$5 of $.iterate(lows.v)) {
          if ((L$5.price < now$2)) {
            dnNext = ($.na(dnNext) ? L$5.price : math.max(dnNext, L$5.price));
          }
        }
        let names = array.new();
        let values = array.new();
        let tips = array.new();
        if (live_) {
          $.method(names, "push", null, ["Break closed at"]);
          $.method(values, "push", null, [str.tostring(hot.ref, "mintick")]);
          $.method(tips, "push", null, ["The close that completed the setup. R is counted from here."]);
          $.method(names, "push", null, [((d$3 === 1) ? "Ends below" : "Ends above")]);
          $.method(values, "push", null, [str.tostring(hot.wrong, "mintick")]);
          $.method(tips, "push", null, ["Just beyond the turning point."]);
          for (let r$9 = 1, $step26 = $.loopStep(r$9, 2, 1); $step26 > 0 ? r$9 <= 2 : r$9 >= 2; r$9 += $step26) {
            $.method(names, "push", null, [(("+" + str.tostring(r$9)) + "R")]);
            $.method(values, "push", null, [(str.tostring((hot.ref + ((d$3 * r$9) * hot.risk)), "mintick") + ((hot.reached >= r$9) ? "  ✓" : ""))]);
            $.method(tips, "push", null, [((((r$9 === 1) ? "The distance" : "Twice the distance") + " from the break's close to just beyond the turning point.") + ((hot.reached >= r$9) ? " Price has touched it since the break." : ""))]);
          }
        } else if ((st$2 > 0)) {
          let wrongIf = (t$13.extreme - ((d$3 * PAD) * atr));
          let leftNow = math.max(0, (BREAK_MAX - ($.bar_index - t$13.hitBar)));
          $.method(names, "push", null, [((d$3 === 1) ? "Needs a close above" : "Needs a close below")]);
          $.method(values, "push", null, [str.tostring(t$13.neck, "mintick")]);
          $.method(tips, "push", null, [(((("That close completes the setup. Price reached the untouched swing " + ((d$3 === 1) ? "low" : "high")) + " at ") + str.tostring(t$13.level, "mintick")) + ".")]);
          $.method(names, "push", null, [((d$3 === 1) ? "Then ends below" : "Then ends above")]);
          $.method(values, "push", null, [str.tostring(wrongIf, "mintick")]);
          $.method(tips, "push", null, [(("Just beyond the turning point so far, " + str.tostring(t$13.extreme, "mintick")) + ". Before the break, a move beyond it doesn't end anything: it moves the turning point.")]);
          $.method(names, "push", null, ["Then +1R near"]);
          $.method(values, "push", null, [str.tostring(((2 * t$13.neck) - wrongIf), "mintick")]);
          $.method(tips, "push", null, ["Where +1R would be if the close came right at the price it needs and the turning point stayed. A close further on puts +1R further on."]);
          $.method(names, "push", null, ["Time left"]);
          $.method(values, "push", null, [(str.tostring(leftNow) + ((leftNow === 1) ? " candle" : " candles"))]);
          $.method(tips, "push", null, [(((("The close has to come within " + str.tostring(BREAK_MAX)) + " candles of reaching the level. More than ") + str.tostring(acceptBars)) + " closes in a row beyond the level end it too.")]);
        } else {
          let upThen = NaN;
          let dnThen = NaN;
          for (const L$6 of $.iterate(highs.v)) {
            if ((L$6.price > upNext)) {
              upThen = ($.na(upThen) ? L$6.price : math.min(upThen, L$6.price));
            }
          }
          for (const L$7 of $.iterate(lows.v)) {
            if ((L$7.price < dnNext)) {
              dnThen = ($.na(dnThen) ? L$7.price : math.max(dnThen, L$7.price));
            }
          }
          for (const [i$15, p$5] of $.entries(array.from(upNext, ($.na(dnNext) ? upThen : NaN), dnNext, ($.na(upNext) ? dnThen : NaN)))) {
            if (!($.na(p$5))) {
              let up_ = (i$15 < 2);
              $.method(names, "push", null, [(((((isDaily($c.child(181), (up_ ? -(1) : 1), p$5) ? (up_ ? "PDH" : "PDL") : (up_ ? "High" : "Low")) + " to watch, ") + str.tostring((math.abs((p$5 - now$2)) / atr), "0.0")) + " ATR ") + (up_ ? "up" : "down"))]);
              $.method(values, "push", null, [str.tostring(p$5, "mintick")]);
              $.method(tips, "push", null, [((((((i$15 % 2) === 0) ? "The nearest" : "The second") + " untouched swing ") + (up_ ? "high above" : "low below")) + " price.")]);
            }
          }
          if (!($.na(trail.v))) {
            $.method(names, "push", null, ["Trail turns at"]);
            $.method(values, "push", null, [str.tostring(trail.v, "mintick")]);
            $.method(tips, "push", null, ["A close beyond this price turns the trail."]);
          }
          $.method(names, "push", null, ["Levels reached"]);
          $.method(values, "push", null, [str.tostring(hits.v)]);
          $.method(tips, "push", null, ["Times price reached an untouched swing high or low with a smaller swing behind it to break, in the candles loaded. A level further out that is reached while one is open is not counted again."]);
          let $guard27 = 0;
          while (($.method(names, "size", null, []) < 4)) {
            if (++$guard27 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
            $.method(names, "push", null, [(($.method(names, "size", null, []) === 3) ? "Candles read" : "Setups finished")]);
            $.method(values, "push", null, [str.tostring((($.method(names, "size", null, []) === 4) ? ($.bar_index + 1) : n))]);
            $.method(tips, "push", null, ["On this chart, in the candles loaded."]);
          }
        }
        for (let i$16 = 0, $step28 = $.loopStep(i$16, 3, 1); $step28 > 0 ? i$16 <= 3 : i$16 >= 3; i$16 += $step28) {
          $.method(card.v, "cell", null, [0, (i$16 + 2), $.method(names, "get", null, [i$16]), $.named({ text_color: INK, text_halign: "align_left", text_size: S1, tooltip: $.method(tips, "get", null, [i$16]) })]);
          $.method(card.v, "cell", null, [1, (i$16 + 2), $.method(values, "get", null, [i$16]), $.named({ text_color: INK, text_halign: "align_right", text_size: S1, text_formatting: "format_bold", tooltip: $.method(tips, "get", null, [i$16]) })]);
        }
        let split = (!(judged) ? (("Counted: finished setups where +1R or the turning point came. No share is shown before there are " + str.tostring(JUDGE_MIN)) + ".") : (((((((((((("Got +1R first, 95% interval: " + str.tostring(math.round((100 * lo)))) + "% to ") + str.tostring(math.round((100 * hi)))) + "%. The verdict asks for three standard errors, because it is read on every candle and every chart: with ") + str.tostring(dec)) + " setups the gap has to be more than ") + str.tostring(math.round((300 * math.sqrt(((c1 * (1 - c1)) / m$6)))))) + " points.\nOlder half ") + str.tostring(math.round(((100 * $.method(partR, "get", null, [0])) / math.max($.method(partN, "get", null, [0]), 1))))) + "%, newer half ") + str.tostring(math.round(((100 * $.method(partR, "get", null, [1])) / math.max($.method(partN, "get", null, [1]), 1))))) + "%."));
        let told = (judged ? (above ? "Above any entry so far, by more than three standard errors. " : (below ? "Below any entry so far, by more than three standard errors. " : "No clear gap to any entry so far. ")) : "");
        let name = (judged ? (str.tostring(dec) + " earlier setups") : (("Record starts at " + str.tostring(JUDGE_MIN)) + " results"));
        let value = (judged ? (((str.tostring($.method(got, "get", null, [1])) + " got +1R, ") + str.tostring((dec - $.method(got, "get", null, [1])))) + " ended first") : (str.tostring(dec) + " so far"));
        let about = (((((((((((((told + (judged ? "A record tells what happened, not what comes: on the 16 charts it was tested on, the first half of a record said little about the second. " : "")) + "Of the ") + str.tostring(dec)) + " finished setups where one of the two came: +1R before price was back beyond the turning point. In ") + str.tostring((n - dec))) + " more neither came within ") + str.tostring(follow)) + " candles.\nAny entry") + (judged ? ((", " + str.tostring(math.round((100 * c1)))) + " of 100") : "")) + ": the same question for a long and a short started on every third candle, whatever the chart is doing, with risks lent by the setups and the same mix of longs and shorts: ") + str.tostring((longs.v.n + shorts.v.n))) + " starts.\n") + split);
        $.method(card.v, "cell", null, [0, 6, name, $.named({ text_color: INK, text_halign: "align_left", text_size: S1, tooltip: about })]);
        $.method(card.v, "cell", null, [1, 6, value, $.named({ text_color: INK, text_halign: "align_right", text_size: S1, text_formatting: "format_bold", tooltip: about })]);
        let step2 = ((((st$2 > 1) ? "●" : "○") + "  Closed back") + (((st$2 === 1) && (hits.v >= JUDGE_MIN)) ? (((("  (" + str.tostring(backs.v)) + " of ") + str.tostring(hits.v)) + ")") : ""));
        let step3 = ((((st$2 > 2) ? "●" : "○") + "  Break") + (((st$2 === 2) && (backs.v >= JUDGE_MIN)) ? (((("  (" + str.tostring(breaks.v)) + " of ") + str.tostring(backs.v)) + ")") : ""));
        $.method(card.v, "cell", null, [0, 7, (below ? (((("Entries at any time: " + str.tostring(math.round((dec * c1)))) + " of ") + str.tostring(dec)) + " got +1R") : (above ? (((("Entries at any time: " + str.tostring(math.round((dec * c1)))) + " of ") + str.tostring(dec)) + " got +1R") : (judged ? (((str.tostring((n - dec)) + " more: neither within ") + str.tostring(follow)) + " candles") : ((n >= FAN_MIN) ? (((str.tostring(n) + " setups finished, ") + str.tostring((n - dec))) + " without a result") : (((str.tostring(n) + " of the ") + str.tostring(FAN_MIN)) + " setups the fan needs"))))), $.named({ text_color: ((below || above) ? INK : MUTE.v), text_halign: "align_left", text_size: S1, tooltip: ((((judged ? (((((((("On this chart so far +1R came before the turning point in " + whole($c.child(182), f1)) + " of ") + str.tostring(dec)) + " setups, and in ") + whole($c.child(183), c1)) + " of the entries started on every third candle, where one of the two came.") + ((above || below) ? " The gap is more than three standard errors. It describes the past." : " That is no clear gap.")) + "\n") : "") + ((fanN.v > 0) ? (((("Ended inside the 80% fan: " + whole($c.child(184), ((1 * fanIn.v) / fanN.v))) + " of ") + str.tostring(fanN.v)) + ". ") : "")) + "Near 80% means the fan is about the right width. Counted at the setup's last candle only: on the way there most setups leave the band at some point.\nTrail: ") + (($.method(depth.v, "size", null, []) < 20) ? "a fixed start distance until 20 pullbacks are measured." : (((((("9 in 10 of the last " + str.tostring($.method(depth.v, "size", null, []))) + " pullbacks the move survived were under ") + str.tostring(wide.v, "0.0")) + " ATR, half were under ") + str.tostring(half.v, "0.0")) + "."))) })]);
        $.method(card.v, "cell", null, [0, 8, ((cardLeft ? "            " : "") + (live_ ? (((("Runs " + str.tostring(((hot.bar + follow) - $.bar_index))) + " more") + ((((hot.bar + follow) - $.bar_index) === 1) ? " candle" : " candles")) + (($.na(trail.v) || (side.v === 0)) ? "" : ((", trail turns " + ((side.v === 1) ? "below " : "above ")) + str.tostring(trail.v, "mintick")))) : ((st$2 === 0) ? (str.tostring(breaks.v) + " setups on this chart") : ((("●  Level   " + step2) + "   ") + step3)))), $.named({ text_color: (((st$2 > 0) || live_) ? hc : MUTE.v), text_halign: "align_left", text_size: S1, tooltip: (((((("A setup in three steps: price reaches an untouched swing level, a candle closes back on the near side, a candle closes through the last smaller swing. On this chart " + str.tostring(backs.v)) + " of ") + str.tostring(hits.v)) + " levels reached were closed back from, and ") + str.tostring(breaks.v)) + " of those went on to break.") })]);
      }
    }
    $.alertcondition(($.barstate.isconfirmed && reachHi), "Price reached a swing high", "{{ticker}} {{interval}}: price reached an untouched swing high");
    $.alertcondition(($.barstate.isconfirmed && reachLo), "Price reached a swing low", "{{ticker}} {{interval}}: price reached an untouched swing low");
    $.alertcondition(($.barstate.isconfirmed && backHi), "Closed back below the high", "{{ticker}} {{interval}}: closed back below the swing high it reached");
    $.alertcondition(($.barstate.isconfirmed && backLo), "Closed back above the low", "{{ticker}} {{interval}}: closed back above the swing low it reached");
    $.alertcondition(($.barstate.isconfirmed && breakDn), "Setup complete at a high", "{{ticker}} {{interval}}: turned at a swing high and closed below the last smaller swing, close {{close}}");
    $.alertcondition(($.barstate.isconfirmed && breakUp), "Setup complete at a low", "{{ticker}} {{interval}}: turned at a swing low and closed above the last smaller swing, close {{close}}");
    $.alertcondition(($.barstate.isconfirmed && dropped), "Dropped: too many closes beyond the level", "{{ticker}} {{interval}}: price kept closing beyond the level, no setup");
    $.alertcondition(($.barstate.isconfirmed && turned), "Trail turned", "{{ticker}} {{interval}}: the trail changed side, close {{close}}");
    if (((breakUp || breakDn) && ($.method(open_.v, "size", null, []) > 0))) {
      let made = $.method(open_.v, "last", null, []);
      $.alert(((((((((((((($.syminfo.ticker + " ") + timeframe.period) + ": ") + nameOf($c.child(185), made.t)) + ((made.t.side === 1) ? ", up" : ", down")) + ". Break closed at ") + str.tostring(made.ref, "mintick")) + ", ends beyond ") + str.tostring(made.wrong, "mintick")) + ", +1R ") + str.tostring((made.ref + (made.t.side * made.risk)), "mintick")) + ", +2R ") + str.tostring((made.ref + ((2 * made.t.side) * made.risk)), "mintick")), "freq_once_per_bar_close");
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
