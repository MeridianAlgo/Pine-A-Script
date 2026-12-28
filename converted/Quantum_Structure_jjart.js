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
    $.declare("indicator", { title: "Quantum Structure | jjart", overlay: true, max_boxes_count: 500, max_lines_count: 500, max_labels_count: 500 });
    let current_tf_minutes = (timeframe.in_seconds() / 60);
    let is_ltf_15 = (current_tf_minutes <= 15);
    let input_htf = input.timeframe("60", "Base Higher Timeframe (Auto-adjusts)");
    let resolved_htf = ((current_tf_minutes >= 240) ? "D" : ((current_tf_minutes >= 60) ? "240" : input_htf));
    let profile = input.string("Scalping", "Auto Profile");
    function get_profiled_swing_length($c) {
      let $result = NaN;
      if ((profile === "Scalping")) {
        if ((current_tf_minutes <= 5)) {
          $result = 4;
        } else if ((current_tf_minutes <= 15)) {
          $result = 5;
        } else if ((current_tf_minutes <= 30)) {
          $result = 8;
        } else if ((current_tf_minutes <= 60)) {
          $result = 5;
        } else if ((current_tf_minutes <= 240)) {
          $result = 3;
        } else {
          $result = 2;
        }
      } else if ((profile === "Swing")) {
        if ((current_tf_minutes <= 5)) {
          $result = 4;
        } else if ((current_tf_minutes <= 15)) {
          $result = 5;
        } else if ((current_tf_minutes <= 30)) {
          $result = 17;
        } else if ((current_tf_minutes <= 60)) {
          $result = 10;
        } else if ((current_tf_minutes <= 240)) {
          $result = 7;
        } else {
          $result = 4;
        }
      } else {
        if ((current_tf_minutes <= 5)) {
          $result = 4;
        } else if ((current_tf_minutes <= 15)) {
          $result = 5;
        } else if ((current_tf_minutes <= 30)) {
          $result = 12;
        } else if ((current_tf_minutes <= 60)) {
          $result = 7;
        } else if ((current_tf_minutes <= 240)) {
          $result = 5;
        } else {
          $result = 3;
        }
      }
      return $result;
    }
    function get_profiled_consolidation_bars($c) {
      let $result = NaN;
      if ((profile === "Scalping")) {
        if ((current_tf_minutes <= 5)) {
          $result = 35;
        } else if ((current_tf_minutes <= 15)) {
          $result = 21;
        } else if ((current_tf_minutes <= 30)) {
          $result = 13;
        } else if ((current_tf_minutes <= 60)) {
          $result = 8;
        } else if ((current_tf_minutes <= 240)) {
          $result = 6;
        } else {
          $result = 3;
        }
      } else if ((profile === "Swing")) {
        if ((current_tf_minutes <= 5)) {
          $result = 70;
        } else if ((current_tf_minutes <= 15)) {
          $result = 42;
        } else if ((current_tf_minutes <= 30)) {
          $result = 25;
        } else if ((current_tf_minutes <= 60)) {
          $result = 17;
        } else if ((current_tf_minutes <= 240)) {
          $result = 11;
        } else {
          $result = 7;
        }
      } else {
        if ((current_tf_minutes <= 5)) {
          $result = 50;
        } else if ((current_tf_minutes <= 15)) {
          $result = 30;
        } else if ((current_tf_minutes <= 30)) {
          $result = 18;
        } else if ((current_tf_minutes <= 60)) {
          $result = 12;
        } else if ((current_tf_minutes <= 240)) {
          $result = 8;
        } else {
          $result = 5;
        }
      }
      return $result;
    }
    function f_tfPretty($c, tf) {
      let $result = NaN;
      const $v1 = tf;
      if ($v1 === "1") {
        $result = "1m";
      } else if ($v1 === "3") {
        $result = "3m";
      } else if ($v1 === "5") {
        $result = "5m";
      } else if ($v1 === "15") {
        $result = "15m";
      } else if ($v1 === "30") {
        $result = "30m";
      } else if ($v1 === "45") {
        $result = "45m";
      } else if ($v1 === "60") {
        $result = "1H";
      } else if ($v1 === "120") {
        $result = "2H";
      } else if ($v1 === "180") {
        $result = "3H";
      } else if ($v1 === "240") {
        $result = "4H";
      } else if ($v1 === "D") {
        $result = "1D";
      } else if ($v1 === "W") {
        $result = "1W";
      } else if ($v1 === "M") {
        $result = "1M";
      } else {
        $result = tf;
      }
      return $result;
    }
    let use_htf = input.bool(false, "Show Higher Timeframe Support/Resistance Boxes");
    let align_entries_with_htf = input.bool(false, "Filter Entries by HTF Direction");
    let use_manual_settings = input.bool(false, "Use Manual Timeframe Settings");
    let manual_swing_length = input.int(7, "Manual Swing Length");
    let manual_consolidation_bars = input.int(20, "Manual Consolidation Bars");
    let consol_wiggle_pct = input.float(0.2, "Consolidation Wiggle (%)");
    let swing_length = (use_manual_settings ? manual_swing_length : get_profiled_swing_length($c.child(0)));
    let consolidation_bars = (use_manual_settings ? manual_consolidation_bars : get_profiled_consolidation_bars($c.child(1)));
    function get_profiled_wiggle_pct($c) {
      let $result = NaN;
      if ((profile === "Entry")) {
        $result = 0.4;
      } else if ((profile === "Scalping")) {
        $result = 0.3;
      } else if ((profile === "Intraday")) {
        $result = 0.2;
      } else if ((profile === "Swing")) {
        $result = 0.1;
      } else {
        $result = 0.2;
      }
      return $result;
    }
    let wiggle_pct = (use_manual_settings ? consol_wiggle_pct : get_profiled_wiggle_pct($c.child(2)));
    let show_tp_sl = input.bool(true, "Show TP/SL Lines");
    let use_structure_stop = input.bool(true, "Use Structure Based Stop and Take Profit");
    let structure_sl_factor = input.float(1, " - Structure SL Tightness");
    let max_structure_atr_mult = input.float(2, " - Max Structure SL (ATR)");
    let sl_atr_mult = input.float(1, "ATR SL Multiple");
    let tp1_r_mult = input.float(1, " - ATR Take Profit 1 (R)");
    let tp2_r_mult = input.float(2, " - ATR Take Profit 2 (R)");
    let show_reversal_entries = input.bool(false, "Show Reversal Entries");
    let MAX_HIST_ZONES = 10;
    let show_indication_labels = true;
    let show_zones = true;
    let num_historical_zones = input.int(5, "Number of Historical S/R Zones");
    let show_signals = true;
    let show_phase_background = input.bool(true, "Show Phase Background");
    let phase_bg_transparency = input.int(90, "Phase Background Transparency");
    let auto_hide_phase_bg = (current_tf_minutes <= 15);
    let alert_freq_opt = input.string("Once Per Bar Close", "Alert Frequency");
    let alert_tz = input.string("America/Chicago", "Alert Timezone");
    function f_pad2($c, v) {
      return str.format("{0,number,00}", v);
    }
    function f_ts($c, ts) {
      let tz = ((alert_tz === "Exchange") ? $.syminfo.timezone : alert_tz);
      return ((((((((((str.tostring($.year(ts, tz)) + "-") + f_pad2($c.child(3), $.month(ts, tz))) + "-") + f_pad2($c.child(4), $.dayofmonth(ts, tz))) + " ") + f_pad2($c.child(5), $.hour(ts, tz))) + ":") + f_pad2($c.child(6), $.minute(ts, tz))) + ":") + f_pad2($c.child(7), $.second(ts, tz)));
    }
    let htf_bullish_color = input.color(color.new(color.blue, 0), "HTF Bullish Color");
    let htf_bearish_color = input.color(color.new(color.purple, 0), "HTF Bearish Color");
    let zone_transparency = 75;
    let bullish_color = color.new(color.green, 0);
    let bearish_color = color.new(color.red, 0);
    let zone_bull_color = color.new(color.green, zone_transparency);
    let zone_bear_color = color.new(color.red, zone_transparency);
    let cont_bg_tan = color.new(color.rgb(243, 212, 164), phase_bg_transparency);
    let swing_high = ta.pivothigh($c.state(8), $.high, swing_length, swing_length);
    let swing_low = ta.pivotlow($c.state(9), $.low, swing_length, swing_length);
    let atr_value = ta.atr($c.state(10), 14);
    let atr_percent = (atr_value / $.close);
    function get_zone_buffer($c, price) {
      let base_buffer = (price * 0.0003);
      return (base_buffer * (1 + (atr_percent * 10)));
    }
    const last_swing_high = $c.cell(11);
    if (!last_swing_high.ready) {
      last_swing_high.set(NaN);
    }
    const last_swing_low = $c.cell(12);
    if (!last_swing_low.ready) {
      last_swing_low.set(NaN);
    }
    const prev_swing_high = $c.cell(13);
    if (!prev_swing_high.ready) {
      prev_swing_high.set(NaN);
    }
    const prev_swing_low = $c.cell(14);
    if (!prev_swing_low.ready) {
      prev_swing_low.set(NaN);
    }
    const prev_bullish_indication = $c.cell(15);
    if (!prev_bullish_indication.ready) {
      prev_bullish_indication.set(NaN);
    }
    const prev_bearish_indication = $c.cell(16);
    if (!prev_bearish_indication.ready) {
      prev_bearish_indication.set(NaN);
    }
    const last_high_bar = $c.cell(17);
    if (!last_high_bar.ready) {
      last_high_bar.set(NaN);
    }
    const last_low_bar = $c.cell(18);
    if (!last_low_bar.ready) {
      last_low_bar.set(NaN);
    }
    const bars_since_last_structure = $c.cell(19);
    if (!bars_since_last_structure.ready) {
      bars_since_last_structure.set(0);
    }
    const bars_in_correction = $c.cell(20);
    if (!bars_in_correction.ready) {
      bars_in_correction.set(0);
    }
    const bars_in_continuation = $c.cell(21);
    if (!bars_in_continuation.ready) {
      bars_in_continuation.set(0);
    }
    const correction_range_high = $c.cell(22);
    if (!correction_range_high.ready) {
      correction_range_high.set(NaN);
    }
    const correction_range_low = $c.cell(23);
    if (!correction_range_low.ready) {
      correction_range_low.set(NaN);
    }
    const market_structure = $c.cell(24);
    if (!market_structure.ready) {
      market_structure.set("no_setup");
    }
    const no_setup_label = $c.cell(25);
    if (!no_setup_label.ready) {
      no_setup_label.set("No Setup");
    }
    const last_trend_dir = $c.cell(26);
    if (!last_trend_dir.ready) {
      last_trend_dir.set(NaN);
    }
    const indication_detected = $c.cell(27);
    if (!indication_detected.ready) {
      indication_detected.set(false);
    }
    const indication_level = $c.cell(28);
    if (!indication_level.ready) {
      indication_level.set(NaN);
    }
    const indication_type = $c.cell(29);
    if (!indication_type.ready) {
      indication_type.set(NaN);
    }
    const correction_phase = $c.cell(30);
    if (!correction_phase.ready) {
      correction_phase.set(false);
    }
    const last_entry_type = $c.cell(31);
    if (!last_entry_type.ready) {
      last_entry_type.set(NaN);
    }
    const prev_profile = $c.cell(32);
    if (!prev_profile.ready) {
      prev_profile.set(profile);
    }
    let profile_changed = $.ne(profile, prev_profile.v);
    if (profile_changed) {
      prev_profile.set(profile);
      correction_phase.set(false);
      correction_range_high.set(NaN);
      correction_range_low.set(NaN);
      bars_in_correction.set(0);
      bars_in_continuation.set(0);
      indication_detected.set(false);
      market_structure.set("no_setup");
    }
    const last_entry_price = $c.cell(33);
    if (!last_entry_price.ready) {
      last_entry_price.set(NaN);
    }
    const last_stop_loss = $c.cell(34);
    if (!last_stop_loss.ready) {
      last_stop_loss.set(NaN);
    }
    const last_tp1_price = $c.cell(35);
    if (!last_tp1_price.ready) {
      last_tp1_price.set(NaN);
    }
    const last_tp2_price = $c.cell(36);
    if (!last_tp2_price.ready) {
      last_tp2_price.set(NaN);
    }
    const sl_line = $c.cell(37);
    if (!sl_line.ready) {
      sl_line.set(NaN);
    }
    const tp1_line = $c.cell(38);
    if (!tp1_line.ready) {
      tp1_line.set(NaN);
    }
    const tp2_line = $c.cell(39);
    if (!tp2_line.ready) {
      tp2_line.set(NaN);
    }
    const sl_label = $c.cell(40);
    if (!sl_label.ready) {
      sl_label.set(NaN);
    }
    const tp1_label = $c.cell(41);
    if (!tp1_label.ready) {
      tp1_label.set(NaN);
    }
    const tp2_label = $c.cell(42);
    if (!tp2_label.ready) {
      tp2_label.set(NaN);
    }
    const entry_line = $c.cell(43);
    if (!entry_line.ready) {
      entry_line.set(NaN);
    }
    const entry_label = $c.cell(44);
    if (!entry_label.ready) {
      entry_label.set(NaN);
    }
    const cont_active = $c.cell(45);
    if (!cont_active.ready) {
      cont_active.set(false);
    }
    if (!($.na(swing_high))) {
      prev_swing_high.set(last_swing_high.v);
      last_swing_high.set(swing_high);
      last_high_bar.set(($.bar_index - swing_length));
      bars_since_last_structure.set(0);
    } else {
      bars_since_last_structure.set(bars_since_last_structure.v + (1));
    }
    if (!($.na(swing_low))) {
      prev_swing_low.set(last_swing_low.v);
      last_swing_low.set(swing_low);
      last_low_bar.set(($.bar_index - swing_length));
      bars_since_last_structure.set(0);
    }
    let higher_high = ((!($.na(prev_swing_high.v)) && !($.na(swing_high))) && (swing_high > prev_swing_high.v));
    let lower_low = ((!($.na(prev_swing_low.v)) && !($.na(swing_low))) && (swing_low < prev_swing_low.v));
    let lower_high = ((!($.na(prev_swing_high.v)) && !($.na(swing_high))) && (swing_high < prev_swing_high.v));
    let higher_low = ((!($.na(prev_swing_low.v)) && !($.na(swing_low))) && (swing_low > prev_swing_low.v));
    let bullish_indication = (!($.na(swing_high)) && higher_high);
    let bearish_indication = (!($.na(swing_low)) && lower_low);
    let in_consolidation = (((bars_since_last_structure.v >= consolidation_bars) && !($.na(last_swing_high.v))) && !($.na(last_swing_low.v)));
    let upper_band = ($.na(last_swing_high.v) ? NaN : (last_swing_high.v * (1 + (wiggle_pct / 100))));
    let lower_band = ($.na(last_swing_low.v) ? NaN : (last_swing_low.v * (1 - (wiggle_pct / 100))));
    let price_in_range = (((!($.na(upper_band)) && !($.na(lower_band))) && ($.close <= upper_band)) && ($.close >= lower_band));
    let is_consolidating = (in_consolidation && price_in_range);
    if (bullish_indication) {
      prev_bullish_indication.set(last_swing_high.v);
      indication_detected.set(true);
      indication_level.set(last_swing_high.v);
      indication_type.set("bullish");
      correction_phase.set(false);
      market_structure.set("bullish_indication");
      bars_in_correction.set(0);
      correction_range_high.set(NaN);
      correction_range_low.set(NaN);
      last_entry_type.set(NaN);
      last_trend_dir.set("bullish");
      no_setup_label.set("No Setup");
    }
    if (bearish_indication) {
      prev_bearish_indication.set(last_swing_low.v);
      indication_detected.set(true);
      indication_level.set(last_swing_low.v);
      indication_type.set("bearish");
      correction_phase.set(false);
      market_structure.set("bearish_indication");
      bars_in_correction.set(0);
      correction_range_high.set(NaN);
      correction_range_low.set(NaN);
      last_entry_type.set(NaN);
      last_trend_dir.set("bearish");
      no_setup_label.set("No Setup");
    }
    if ((correction_phase.v && (indication_type.v === "bearish"))) {
      if ((!($.na(prev_bullish_indication.v)) && ($.close > prev_bullish_indication.v))) {
        indication_detected.set(false);
        correction_phase.set(false);
        market_structure.set("no_setup");
        no_setup_label.set("Breaking Structure");
        bars_in_correction.set(0);
        correction_range_high.set(NaN);
        correction_range_low.set(NaN);
      } else if (((!($.na(swing_high)) && !($.na(prev_bullish_indication.v))) && (swing_high > prev_bullish_indication.v))) {
        prev_bullish_indication.set(last_swing_high.v);
        indication_detected.set(true);
        indication_level.set(last_swing_high.v);
        indication_type.set("bullish");
        correction_phase.set(false);
        market_structure.set("bullish_indication");
        bars_in_correction.set(0);
        correction_range_high.set(NaN);
        correction_range_low.set(NaN);
      }
    }
    if ((correction_phase.v && (indication_type.v === "bullish"))) {
      if ((!($.na(prev_bearish_indication.v)) && ($.close < prev_bearish_indication.v))) {
        indication_detected.set(false);
        correction_phase.set(false);
        market_structure.set("no_setup");
        no_setup_label.set("Breaking Structure");
        bars_in_correction.set(0);
        correction_range_high.set(NaN);
        correction_range_low.set(NaN);
      } else if (((!($.na(swing_low)) && !($.na(prev_bearish_indication.v))) && (swing_low < prev_bearish_indication.v))) {
        prev_bearish_indication.set(last_swing_low.v);
        indication_detected.set(true);
        indication_level.set(last_swing_low.v);
        indication_type.set("bearish");
        correction_phase.set(false);
        market_structure.set("bearish_indication");
        bars_in_correction.set(0);
        correction_range_high.set(NaN);
        correction_range_low.set(NaN);
      }
    }
    if ((is_consolidating && !(indication_detected.v))) {
      market_structure.set("consolidation");
      indication_detected.set(false);
      correction_phase.set(false);
      indication_level.set(NaN);
      indication_type.set(NaN);
      last_entry_type.set(NaN);
    }
    let neutral_consolidation = (market_structure.v === "consolidation");
    let live_buf = math.max(($.syminfo.mintick * 2), (atr_value * 0.05));
    let idle_state = ((!(indication_detected.v) && !(correction_phase.v)) && !(cont_active.v));
    let break_struct_live = (idle_state && ((((last_trend_dir.v === "bullish") && !($.na(last_swing_low.v))) && ($.close < (last_swing_low.v - live_buf))) || (((last_trend_dir.v === "bearish") && !($.na(last_swing_high.v))) && ($.close > (last_swing_high.v + live_buf)))));
    let trend_drift_live = (((idle_state && !(break_struct_live)) && (((last_trend_dir.v === "bullish") && !($.na(last_swing_high.v))) && ($.close > (last_swing_high.v + live_buf)))) || (((last_trend_dir.v === "bearish") && !($.na(last_swing_low.v))) && ($.close < (last_swing_low.v - live_buf))));
    let phase_display_override = NaN;
    if (break_struct_live) {
      phase_display_override = "Breaking Structure (Live)";
    } else if (trend_drift_live) {
      phase_display_override = ((last_trend_dir.v === "bullish") ? "Trend Drift (Live Bull)" : "Trend Drift (Live Bear)");
    }
    let in_no_setup_state = (((!(indication_detected.v) && !(correction_phase.v)) && !(neutral_consolidation)) && !(cont_active.v));
    if (in_no_setup_state) {
      if (((!($.na(swing_high)) && higher_high) && (last_trend_dir.v === "bullish"))) {
        no_setup_label.set("Trend Drift (Bull)");
      }
      if (((!($.na(swing_low)) && lower_low) && (last_trend_dir.v === "bearish"))) {
        no_setup_label.set("Trend Drift (Bear)");
      }
    }
    if ($.ne(market_structure.v, "no_setup")) {
      no_setup_label.set("No Setup");
    }
    if ((indication_detected.v && !(correction_phase.v))) {
      if (((indication_type.v === "bullish") && ($.close < indication_level.v))) {
        correction_phase.set(true);
        market_structure.set("bullish_correction");
        bars_in_correction.set(0);
        correction_range_high.set(last_swing_high.v);
        correction_range_low.set(last_swing_low.v);
      }
      if (((indication_type.v === "bearish") && ($.close > indication_level.v))) {
        correction_phase.set(true);
        market_structure.set("bearish_correction");
        bars_in_correction.set(0);
        correction_range_high.set(last_swing_high.v);
        correction_range_low.set(last_swing_low.v);
      }
    }
    if (correction_phase.v) {
      if ((!($.na(last_swing_high.v)) && !($.na(last_swing_low.v)))) {
        correction_range_high.set(last_swing_high.v);
        correction_range_low.set(last_swing_low.v);
      }
      bars_in_correction.set(bars_in_correction.v + (1));
      bars_in_continuation.set(0);
    } else if (cont_active.v) {
      bars_in_continuation.set(bars_in_continuation.v + (1));
      bars_in_correction.set(0);
    } else {
      bars_in_correction.set(0);
      bars_in_continuation.set(0);
    }
    const left_correction_box = $c.cell(46);
    if (!left_correction_box.ready) {
      left_correction_box.set(false);
    }
    if (!(correction_phase.v)) {
      left_correction_box.set(false);
    } else if ((!($.na(correction_range_high.v)) && !($.na(correction_range_low.v)))) {
      if ((($.high > correction_range_high.v) || ($.low < correction_range_low.v))) {
        left_correction_box.set(true);
      }
    }
    let correction_consolidation = ((((correction_phase.v && !(left_correction_box.v)) && (bars_in_correction.v >= consolidation_bars)) && !($.na(correction_range_high.v))) && !($.na(correction_range_low.v)));
    let bullish_entry_traditional = ((((indication_detected.v && correction_phase.v) && (indication_type.v === "bullish")) && ($.close > indication_level.v)) && ($.series("close", 1) <= indication_level.v));
    let bearish_entry_traditional = ((((indication_detected.v && correction_phase.v) && (indication_type.v === "bearish")) && ($.close < indication_level.v)) && ($.series("close", 1) >= indication_level.v));
    let bullish_entry_breakout = (((((indication_detected.v && correction_phase.v) && (indication_type.v === "bullish")) && !($.na(correction_range_high.v))) && ($.close > correction_range_high.v)) && ($.series("close", 1) <= correction_range_high.v));
    let bearish_entry_breakout = (((((indication_detected.v && correction_phase.v) && (indication_type.v === "bearish")) && !($.na(correction_range_low.v))) && ($.close < correction_range_low.v)) && ($.series("close", 1) >= correction_range_low.v));
    let bullish_entry_reversal = (((((indication_detected.v && correction_phase.v) && (indication_type.v === "bearish")) && !($.na(correction_range_high.v))) && ($.close > correction_range_high.v)) && ($.series("close", 1) <= correction_range_high.v));
    let bearish_entry_reversal = (((((indication_detected.v && correction_phase.v) && (indication_type.v === "bullish")) && !($.na(correction_range_low.v))) && ($.close < correction_range_low.v)) && ($.series("close", 1) >= correction_range_low.v));
    let bullish_entry_cont = (bullish_entry_traditional || bullish_entry_breakout);
    let bearish_entry_cont = (bearish_entry_traditional || bearish_entry_breakout);
    let [htf_indication_level_entry, htf_indication_type_entry] = $.tuple($.security($c.state(47), $.syminfo.tickerid, resolved_htf, ($c) => ([indication_level.v, indication_type.v]), undefined, "lookahead_off", true));
    let htf_bullish = (htf_indication_type_entry === "bullish");
    let htf_bearish = (htf_indication_type_entry === "bearish");
    let htf_ok_bull = (!(align_entries_with_htf) || htf_bullish);
    let htf_ok_bear = (!(align_entries_with_htf) || htf_bearish);
    let bullish_entry_cont_allowed = (bullish_entry_cont && htf_ok_bull);
    let bearish_entry_cont_allowed = (bearish_entry_cont && htf_ok_bear);
    const last_cont_entry_bar = $c.cell(48);
    if (!last_cont_entry_bar.ready) {
      last_cont_entry_bar.set(NaN);
    }
    let tp_visible_bars = 2;
    let bull_cont_fire = (bullish_entry_cont_allowed && show_signals);
    let bear_cont_fire = (bearish_entry_cont_allowed && show_signals);
    let any_entry_candidate = (bull_cont_fire || bear_cont_fire);
    function f_calc_preview_tpsl($c, _dir) {
      let _entry = $.close;
      let _sl = NaN;
      let _tp1 = NaN;
      let _tp2 = NaN;
      if (use_structure_stop) {
        if (((_dir === "bullish") && !($.na(last_swing_low.v)))) {
          let raw_dist = math.abs((_entry - last_swing_low.v));
          let struct_dist = (raw_dist * structure_sl_factor);
          let max_dist = (atr_value * max_structure_atr_mult);
          let final_dist = math.min(struct_dist, max_dist);
          _sl = (_entry - final_dist);
        } else if (((_dir === "bearish") && !($.na(last_swing_high.v)))) {
          let raw_dist$2 = math.abs((last_swing_high.v - _entry));
          let struct_dist$2 = (raw_dist$2 * structure_sl_factor);
          let max_dist$2 = (atr_value * max_structure_atr_mult);
          let final_dist$2 = math.min(struct_dist$2, max_dist$2);
          _sl = (_entry + final_dist$2);
        }
      }
      if ($.na(_sl)) {
        _sl = ((_dir === "bullish") ? (_entry - (atr_value * sl_atr_mult)) : (_entry + (atr_value * sl_atr_mult)));
      }
      let _risk = math.abs((_entry - _sl));
      if ((_dir === "bullish")) {
        _tp1 = (_entry + (_risk * tp1_r_mult));
        _tp2 = (_entry + (_risk * tp2_r_mult));
      } else {
        _tp1 = (_entry - (_risk * tp1_r_mult));
        _tp2 = (_entry - (_risk * tp2_r_mult));
      }
      return [_entry, _sl, _tp1, _tp2];
    }
    const preview_active = $c.cell(49);
    if (!preview_active.ready) {
      preview_active.set(false);
    }
    if (any_entry_candidate) {
      let cand_dir = (bull_cont_fire ? "bullish" : "bearish");
      let [p_entry, p_sl, p_tp1, p_tp2] = $.tuple(f_calc_preview_tpsl($c.child(50), cand_dir));
      last_entry_price.set(p_entry);
      last_stop_loss.set(p_sl);
      last_tp1_price.set(p_tp1);
      last_tp2_price.set(p_tp2);
      if (show_tp_sl) {
        if (!(preview_active.v)) {
          if (!($.na(entry_line.v))) {
            line.delete(entry_line.v);
          }
          if (!($.na(sl_line.v))) {
            line.delete(sl_line.v);
          }
          if (!($.na(tp1_line.v))) {
            line.delete(tp1_line.v);
          }
          if (!($.na(tp2_line.v))) {
            line.delete(tp2_line.v);
          }
          if (!($.na(entry_label.v))) {
            label.delete(entry_label.v);
          }
          if (!($.na(sl_label.v))) {
            label.delete(sl_label.v);
          }
          if (!($.na(tp1_label.v))) {
            label.delete(tp1_label.v);
          }
          if (!($.na(tp2_label.v))) {
            label.delete(tp2_label.v);
          }
          entry_line.set(line.new($.bar_index, last_entry_price.v, ($.bar_index + 50), last_entry_price.v, $.named({ color: color.new(color.blue, 0), width: 2 })));
          entry_label.set(label.new(($.bar_index + 50), last_entry_price.v, "ENTRY", $.named({ style: label.style_label_right, textcolor: color.white, color: color.new(color.blue, 70), size: "small" })));
          sl_line.set(line.new($.bar_index, last_stop_loss.v, ($.bar_index + 50), last_stop_loss.v, $.named({ color: color.new(color.red, 0), width: 2, style: line.style_dashed })));
          sl_label.set(label.new(($.bar_index + 50), last_stop_loss.v, "SL", $.named({ style: label.style_label_right, textcolor: color.white, color: color.new(color.red, 80), size: "small" })));
          tp1_line.set(line.new($.bar_index, last_tp1_price.v, ($.bar_index + 50), last_tp1_price.v, $.named({ color: color.new(color.green, 0), width: 2, style: line.style_dashed })));
          tp1_label.set(label.new(($.bar_index + 50), last_tp1_price.v, "TP1", $.named({ style: label.style_label_right, textcolor: color.black, color: color.new(color.green, 70), size: "small" })));
          tp2_line.set(line.new($.bar_index, last_tp2_price.v, ($.bar_index + 50), last_tp2_price.v, $.named({ color: color.new(color.green, 0), width: 2, style: line.style_dotted })));
          tp2_label.set(label.new(($.bar_index + 50), last_tp2_price.v, "TP2", $.named({ style: label.style_label_right, textcolor: color.black, color: color.new(color.green, 85), size: "small" })));
          preview_active.set(true);
        }
        line.set_x1(entry_line.v, $.bar_index);
        line.set_x2(entry_line.v, ($.bar_index + 50));
        line.set_y1(entry_line.v, last_entry_price.v);
        line.set_y2(entry_line.v, last_entry_price.v);
        label.set_x(entry_label.v, ($.bar_index + 50));
        label.set_y(entry_label.v, last_entry_price.v);
        line.set_x1(sl_line.v, $.bar_index);
        line.set_x2(sl_line.v, ($.bar_index + 50));
        line.set_y1(sl_line.v, last_stop_loss.v);
        line.set_y2(sl_line.v, last_stop_loss.v);
        label.set_x(sl_label.v, ($.bar_index + 50));
        label.set_y(sl_label.v, last_stop_loss.v);
        line.set_x1(tp1_line.v, $.bar_index);
        line.set_x2(tp1_line.v, ($.bar_index + 50));
        line.set_y1(tp1_line.v, last_tp1_price.v);
        line.set_y2(tp1_line.v, last_tp1_price.v);
        label.set_x(tp1_label.v, ($.bar_index + 50));
        label.set_y(tp1_label.v, last_tp1_price.v);
        line.set_x1(tp2_line.v, $.bar_index);
        line.set_x2(tp2_line.v, ($.bar_index + 50));
        line.set_y1(tp2_line.v, last_tp2_price.v);
        line.set_y2(tp2_line.v, last_tp2_price.v);
        label.set_x(tp2_label.v, ($.bar_index + 50));
        label.set_y(tp2_label.v, last_tp2_price.v);
      }
    } else if (preview_active.v) {
      if (!($.na(entry_line.v))) {
        line.delete(entry_line.v);
        entry_line.set(NaN);
      }
      if (!($.na(sl_line.v))) {
        line.delete(sl_line.v);
        sl_line.set(NaN);
      }
      if (!($.na(tp1_line.v))) {
        line.delete(tp1_line.v);
        tp1_line.set(NaN);
      }
      if (!($.na(tp2_line.v))) {
        line.delete(tp2_line.v);
        tp2_line.set(NaN);
      }
      if (!($.na(entry_label.v))) {
        label.delete(entry_label.v);
        entry_label.set(NaN);
      }
      if (!($.na(sl_label.v))) {
        label.delete(sl_label.v);
        sl_label.set(NaN);
      }
      if (!($.na(tp1_label.v))) {
        label.delete(tp1_label.v);
        tp1_label.set(NaN);
      }
      if (!($.na(tp2_label.v))) {
        label.delete(tp2_label.v);
        tp2_label.set(NaN);
      }
      preview_active.set(false);
    }
    let any_entry_confirmed = ((bull_cont_fire || bear_cont_fire) && $.barstate.isconfirmed);
    if (any_entry_confirmed) {
      indication_detected.set(false);
      correction_phase.set(false);
      cont_active.set(true);
      last_cont_entry_bar.set($.bar_index);
      last_entry_type.set((bull_cont_fire ? "bullish" : "bearish"));
      last_trend_dir.set(last_entry_type.v);
      no_setup_label.set("No Setup");
      bars_in_correction.set(0);
      bars_in_continuation.set(0);
      correction_range_high.set(NaN);
      correction_range_low.set(NaN);
      preview_active.set(false);
    }
    if ((cont_active.v && !($.na(last_entry_type.v)))) {
      let exit_now = false;
      if ((last_entry_type.v === "bullish")) {
        let hit_sl = (!($.na(last_stop_loss.v)) && ($.low <= last_stop_loss.v));
        let hit_tp2 = (!($.na(last_tp2_price.v)) && ($.high >= last_tp2_price.v));
        if (((bearish_indication || hit_sl) || hit_tp2)) {
          exit_now = true;
        }
      } else if ((last_entry_type.v === "bearish")) {
        let hit_sl$2 = (!($.na(last_stop_loss.v)) && ($.high >= last_stop_loss.v));
        let hit_tp2$2 = (!($.na(last_tp2_price.v)) && ($.low <= last_tp2_price.v));
        if (((bullish_indication || hit_sl$2) || hit_tp2$2)) {
          exit_now = true;
        }
      }
      if (exit_now) {
        cont_active.set(false);
        last_entry_type.set(NaN);
      }
    }
    let tp_window_active = ((show_tp_sl && !($.na(last_cont_entry_bar.v))) && (($.bar_index - last_cont_entry_bar.v) <= tp_visible_bars));
    if (tp_window_active) {
      if (!($.na(entry_line.v))) {
        line.set_x1(entry_line.v, $.bar_index);
        line.set_x2(entry_line.v, ($.bar_index + 50));
        line.set_y1(entry_line.v, last_entry_price.v);
        line.set_y2(entry_line.v, last_entry_price.v);
        if (!($.na(entry_label.v))) {
          label.set_x(entry_label.v, ($.bar_index + 50));
          label.set_y(entry_label.v, last_entry_price.v);
        }
      }
      if (!($.na(sl_line.v))) {
        line.set_x1(sl_line.v, $.bar_index);
        line.set_x2(sl_line.v, ($.bar_index + 50));
        line.set_y1(sl_line.v, last_stop_loss.v);
        line.set_y2(sl_line.v, last_stop_loss.v);
        if (!($.na(sl_label.v))) {
          label.set_x(sl_label.v, ($.bar_index + 50));
          label.set_y(sl_label.v, last_stop_loss.v);
        }
      }
      if (!($.na(tp1_line.v))) {
        line.set_x1(tp1_line.v, $.bar_index);
        line.set_x2(tp1_line.v, ($.bar_index + 50));
        line.set_y1(tp1_line.v, last_tp1_price.v);
        line.set_y2(tp1_line.v, last_tp1_price.v);
        if (!($.na(tp1_label.v))) {
          label.set_x(tp1_label.v, ($.bar_index + 50));
          label.set_y(tp1_label.v, last_tp1_price.v);
        }
      }
      if (!($.na(tp2_line.v))) {
        line.set_x1(tp2_line.v, $.bar_index);
        line.set_x2(tp2_line.v, ($.bar_index + 50));
        line.set_y1(tp2_line.v, last_tp2_price.v);
        line.set_y2(tp2_line.v, last_tp2_price.v);
        if (!($.na(tp2_label.v))) {
          label.set_x(tp2_label.v, ($.bar_index + 50));
          label.set_y(tp2_label.v, last_tp2_price.v);
        }
      }
    } else if (!(preview_active.v)) {
      if (!($.na(entry_line.v))) {
        line.delete(entry_line.v);
        entry_line.set(NaN);
      }
      if (!($.na(sl_line.v))) {
        line.delete(sl_line.v);
        sl_line.set(NaN);
      }
      if (!($.na(tp1_line.v))) {
        line.delete(tp1_line.v);
        tp1_line.set(NaN);
      }
      if (!($.na(tp2_line.v))) {
        line.delete(tp2_line.v);
        tp2_line.set(NaN);
      }
      if (!($.na(entry_label.v))) {
        label.delete(entry_label.v);
        entry_label.set(NaN);
      }
      if (!($.na(sl_label.v))) {
        label.delete(sl_label.v);
        sl_label.set(NaN);
      }
      if (!($.na(tp1_label.v))) {
        label.delete(tp1_label.v);
        tp1_label.set(NaN);
      }
      if (!($.na(tp2_label.v))) {
        label.delete(tp2_label.v);
        tp2_label.set(NaN);
      }
      last_cont_entry_bar.set(NaN);
    }
    let waiting_for_bullish_entry = (((indication_detected.v && correction_phase.v) && (indication_type.v === "bullish")) && ($.close <= indication_level.v));
    let waiting_for_bearish_entry = (((indication_detected.v && correction_phase.v) && (indication_type.v === "bearish")) && ($.close >= indication_level.v));
    $.plotchar(51, ((!(is_ltf_15) && waiting_for_bullish_entry) && show_signals), "Waiting Bullish", "↑", "belowbar", color.new(color.green, 50));
    $.plotchar(52, ((!(is_ltf_15) && waiting_for_bearish_entry) && show_signals), "Waiting Bearish", "↓", "abovebar", color.new(color.red, 50));
    $.plotshape(53, swing_high, "Swing High", "triangledown", "abovebar", bearish_color, -(swing_length));
    $.plotshape(54, swing_low, "Swing Low", "triangleup", "belowbar", bullish_color, -(swing_length));
    if ((bullish_indication && show_indication_labels)) {
      label.new(last_high_bar.v, last_swing_high.v, "IND", $.named({ style: label.style_label_down, textcolor: color.white, color: bullish_color, size: "small" }));
    }
    if ((bearish_indication && show_indication_labels)) {
      label.new(last_low_bar.v, last_swing_low.v, "IND", $.named({ style: label.style_label_up, textcolor: color.white, color: bearish_color, size: "small" }));
    }
    let ZN = (MAX_HIST_ZONES + 1);
    const resistance_boxes = $c.cell(55);
    if (!resistance_boxes.ready) {
      resistance_boxes.set(array.new(ZN));
    }
    const resistance_levels = $c.cell(56);
    if (!resistance_levels.ready) {
      resistance_levels.set(array.new(ZN, NaN));
    }
    const resistance_start_bars = $c.cell(57);
    if (!resistance_start_bars.ready) {
      resistance_start_bars.set(array.new(ZN, NaN));
    }
    const resistance_hist_lines = $c.cell(58);
    if (!resistance_hist_lines.ready) {
      resistance_hist_lines.set(array.new(ZN));
    }
    const support_boxes = $c.cell(59);
    if (!support_boxes.ready) {
      support_boxes.set(array.new(ZN));
    }
    const support_levels = $c.cell(60);
    if (!support_levels.ready) {
      support_levels.set(array.new(ZN, NaN));
    }
    const support_start_bars = $c.cell(61);
    if (!support_start_bars.ready) {
      support_start_bars.set(array.new(ZN, NaN));
    }
    const support_hist_lines = $c.cell(62);
    if (!support_hist_lines.ready) {
      support_hist_lines.set(array.new(ZN));
    }
    const consolidation_box = $c.cell(63);
    if (!consolidation_box.ready) {
      consolidation_box.set(NaN);
    }
    const last_zone_edge_entry = $c.cell(64);
    if (!last_zone_edge_entry.ready) {
      last_zone_edge_entry.set(NaN);
    }
    const last_zone_edge_entry_bar = $c.cell(65);
    if (!last_zone_edge_entry_bar.ready) {
      last_zone_edge_entry_bar.set(NaN);
    }
    function f_hist_x2($c, start_i, start_prev) {
      let baseLen = math.max(1, (start_prev - start_i));
      let extBars = Math.trunc(math.round((baseLen * 0.15)));
      return (start_prev + extBars);
    }
    function f_delete_box($c, b) {
      let $result = NaN;
      if (!($.na(b))) {
        $result = box.delete(b);
      }
      return $result;
    }
    function shift_resistance_zones($c) {
      let last = (array.size(resistance_boxes.v) - 1);
      let old_box = array.get(resistance_boxes.v, last);
      f_delete_box($c.child(66), old_box);
      let old_ln = array.get(resistance_hist_lines.v, last);
      if (!($.na(old_ln))) {
        line.delete(old_ln);
        array.set(resistance_hist_lines.v, last, NaN);
      }
      for (let i = last, $step2 = $.loopStep(i, 1, 1); $step2 > 0 ? i <= 1 : i >= 1; i += $step2) {
        array.set(resistance_boxes.v, i, array.get(resistance_boxes.v, (i - 1)));
        array.set(resistance_levels.v, i, array.get(resistance_levels.v, (i - 1)));
        array.set(resistance_start_bars.v, i, array.get(resistance_start_bars.v, (i - 1)));
        array.set(resistance_hist_lines.v, i, array.get(resistance_hist_lines.v, (i - 1)));
      }
      return array.set(resistance_hist_lines.v, 0, NaN);
    }
    function shift_support_zones($c) {
      let last$2 = (array.size(support_boxes.v) - 1);
      let old_box$2 = array.get(support_boxes.v, last$2);
      f_delete_box($c.child(67), old_box$2);
      let old_ln$2 = array.get(support_hist_lines.v, last$2);
      if (!($.na(old_ln$2))) {
        line.delete(old_ln$2);
        array.set(support_hist_lines.v, last$2, NaN);
      }
      for (let i$2 = last$2, $step3 = $.loopStep(i$2, 1, 1); $step3 > 0 ? i$2 <= 1 : i$2 >= 1; i$2 += $step3) {
        array.set(support_boxes.v, i$2, array.get(support_boxes.v, (i$2 - 1)));
        array.set(support_levels.v, i$2, array.get(support_levels.v, (i$2 - 1)));
        array.set(support_start_bars.v, i$2, array.get(support_start_bars.v, (i$2 - 1)));
        array.set(support_hist_lines.v, i$2, array.get(support_hist_lines.v, (i$2 - 1)));
      }
      return array.set(support_hist_lines.v, 0, NaN);
    }
    if ((show_zones && !($.na(swing_high)))) {
      shift_resistance_zones($c.child(68));
      let zone_buffer = get_zone_buffer($c.child(69), swing_high);
      let new_box = box.new(($.bar_index - swing_length), (swing_high + zone_buffer), $.bar_index, (swing_high - zone_buffer), $.named({ bgcolor: zone_bear_color, border_color: bearish_color, border_width: 2 }));
      let ln0 = array.get(resistance_hist_lines.v, 0);
      if (!($.na(ln0))) {
        line.delete(ln0);
        array.set(resistance_hist_lines.v, 0, NaN);
      }
      array.set(resistance_boxes.v, 0, new_box);
      array.set(resistance_levels.v, 0, swing_high);
      array.set(resistance_start_bars.v, 0, ($.bar_index - swing_length));
      last_zone_edge_entry.set(NaN);
      last_zone_edge_entry_bar.set(NaN);
    }
    if ((show_zones && !($.na(swing_low)))) {
      shift_support_zones($c.child(70));
      let zone_buffer$2 = get_zone_buffer($c.child(71), swing_low);
      let new_box$2 = box.new(($.bar_index - swing_length), (swing_low + zone_buffer$2), $.bar_index, (swing_low - zone_buffer$2), $.named({ bgcolor: zone_bull_color, border_color: bullish_color, border_width: 2 }));
      let ln0$2 = array.get(support_hist_lines.v, 0);
      if (!($.na(ln0$2))) {
        line.delete(ln0$2);
        array.set(support_hist_lines.v, 0, NaN);
      }
      array.set(support_boxes.v, 0, new_box$2);
      array.set(support_levels.v, 0, swing_low);
      array.set(support_start_bars.v, 0, ($.bar_index - swing_length));
      last_zone_edge_entry.set(NaN);
      last_zone_edge_entry_bar.set(NaN);
    }
    if (show_zones) {
      let res0 = array.get(resistance_boxes.v, 0);
      if (!($.na(res0))) {
        box.set_right(res0, $.bar_index);
        box.set_bgcolor(res0, zone_bear_color);
        box.set_border_color(res0, bearish_color);
        box.set_border_width(res0, 2);
      }
      let sup0 = array.get(support_boxes.v, 0);
      if (!($.na(sup0))) {
        box.set_right(sup0, $.bar_index);
        box.set_bgcolor(sup0, zone_bull_color);
        box.set_border_color(sup0, bullish_color);
        box.set_border_width(sup0, 2);
      }
      let last$3 = (array.size(resistance_levels.v) - 1);
      let maxHist = math.min(num_historical_zones, last$3);
      for (let i$3 = 1, $step4 = $.loopStep(i$3, last$3, 1); $step4 > 0 ? i$3 <= last$3 : i$3 >= last$3; i$3 += $step4) {
        let r_lvl = array.get(resistance_levels.v, i$3);
        let r_x1 = array.get(resistance_start_bars.v, i$3);
        let r_rep = array.get(resistance_start_bars.v, (i$3 - 1));
        let r_box = array.get(resistance_boxes.v, i$3);
        if (!($.na(r_box))) {
          box.delete(r_box);
          array.set(resistance_boxes.v, i$3, NaN);
        }
        let r_ln = array.get(resistance_hist_lines.v, i$3);
        let r_ok = ((((i$3 <= maxHist) && !($.na(r_lvl))) && !($.na(r_x1))) && !($.na(r_rep)));
        if (r_ok) {
          let r_x2 = f_hist_x2($c.child(72), r_x1, r_rep);
          if ($.na(r_ln)) {
            r_ln = line.new(r_x1, r_lvl, r_x2, r_lvl, $.named({ color: bearish_color, width: 4, style: line.style_dotted }));
            array.set(resistance_hist_lines.v, i$3, r_ln);
          } else {
            line.set_x1(r_ln, r_x1);
            line.set_x2(r_ln, r_x2);
            line.set_y1(r_ln, r_lvl);
            line.set_y2(r_ln, r_lvl);
            line.set_color(r_ln, bearish_color);
            line.set_style(r_ln, line.style_dotted);
            line.set_width(r_ln, 4);
          }
        } else if (!($.na(r_ln))) {
          line.delete(r_ln);
          array.set(resistance_hist_lines.v, i$3, NaN);
        }
        let s_lvl = array.get(support_levels.v, i$3);
        let s_x1 = array.get(support_start_bars.v, i$3);
        let s_rep = array.get(support_start_bars.v, (i$3 - 1));
        let s_box = array.get(support_boxes.v, i$3);
        if (!($.na(s_box))) {
          box.delete(s_box);
          array.set(support_boxes.v, i$3, NaN);
        }
        let s_ln = array.get(support_hist_lines.v, i$3);
        let s_ok = ((((i$3 <= maxHist) && !($.na(s_lvl))) && !($.na(s_x1))) && !($.na(s_rep)));
        if (s_ok) {
          let s_x2 = f_hist_x2($c.child(73), s_x1, s_rep);
          if ($.na(s_ln)) {
            s_ln = line.new(s_x1, s_lvl, s_x2, s_lvl, $.named({ color: bullish_color, width: 4, style: line.style_dotted }));
            array.set(support_hist_lines.v, i$3, s_ln);
          } else {
            line.set_x1(s_ln, s_x1);
            line.set_x2(s_ln, s_x2);
            line.set_y1(s_ln, s_lvl);
            line.set_y2(s_ln, s_lvl);
            line.set_color(s_ln, bullish_color);
            line.set_style(s_ln, line.style_dotted);
            line.set_width(s_ln, 4);
          }
        } else if (!($.na(s_ln))) {
          line.delete(s_ln);
          array.set(support_hist_lines.v, i$3, NaN);
        }
      }
    } else {
      let last$4 = (array.size(resistance_boxes.v) - 1);
      for (let i$4 = 0, $step5 = $.loopStep(i$4, last$4, 1); $step5 > 0 ? i$4 <= last$4 : i$4 >= last$4; i$4 += $step5) {
        let b$2 = array.get(resistance_boxes.v, i$4);
        if (!($.na(b$2))) {
          box.delete(b$2);
          array.set(resistance_boxes.v, i$4, NaN);
        }
        let l = array.get(resistance_hist_lines.v, i$4);
        if (!($.na(l))) {
          line.delete(l);
          array.set(resistance_hist_lines.v, i$4, NaN);
        }
        let b2 = array.get(support_boxes.v, i$4);
        if (!($.na(b2))) {
          box.delete(b2);
          array.set(support_boxes.v, i$4, NaN);
        }
        let l2 = array.get(support_hist_lines.v, i$4);
        if (!($.na(l2))) {
          line.delete(l2);
          array.set(support_hist_lines.v, i$4, NaN);
        }
      }
    }
    let is_consolidating_overlay = correction_consolidation;
    if ((is_consolidating_overlay && show_zones)) {
      if ($.na(consolidation_box.v)) {
        consolidation_box.set(box.new(($.bar_index - bars_in_correction.v), correction_range_high.v, $.bar_index, correction_range_low.v, $.named({ bgcolor: color.new(color.gray, 70), border_color: color.new(color.gray, 20), border_width: 2, border_style: line.style_dashed })));
      } else {
        box.set_right(consolidation_box.v, $.bar_index);
        box.set_top(consolidation_box.v, correction_range_high.v);
        box.set_bottom(consolidation_box.v, correction_range_low.v);
      }
    } else if (!($.na(consolidation_box.v))) {
      box.delete(consolidation_box.v);
      consolidation_box.set(NaN);
    }
    let _res0 = array.get(resistance_boxes.v, 0);
    let _sup0 = array.get(support_boxes.v, 0);
    let res_top = (!($.na(_res0)) ? box.get_top(_res0) : NaN);
    let sup_bot = (!($.na(_sup0)) ? box.get_bottom(_sup0) : NaN);
    let bull_entry_zone_edge = ((($.barstate.isconfirmed && !($.na(res_top))) && ($.close > res_top)) && ($.series("close", 1) <= res_top));
    let bear_entry_zone_edge = ((($.barstate.isconfirmed && !($.na(sup_bot))) && ($.close < sup_bot)) && ($.series("close", 1) >= sup_bot));
    if (bull_entry_zone_edge) {
      last_zone_edge_entry.set("BULL");
      last_zone_edge_entry_bar.set($.bar_index);
    }
    if (bear_entry_zone_edge) {
      last_zone_edge_entry.set("BEAR");
      last_zone_edge_entry_bar.set($.bar_index);
    }
    let [htf_indication_level, htf_indication_type, htf_market_structure, htf_last_swing_high, htf_last_swing_low] = $.tuple($.security($c.state(74), $.syminfo.tickerid, resolved_htf, ($c) => ([indication_level.v, indication_type.v, market_structure.v, last_swing_high.v, last_swing_low.v]), undefined, "lookahead_off", true));
    const htf_bias_label = $c.cell(75);
    if (!htf_bias_label.ready) {
      htf_bias_label.set(NaN);
    }
    let show_htf_bias = (((use_htf && show_zones) && !($.na(htf_indication_level))) && !($.na(htf_indication_type)));
    if (show_htf_bias) {
      let htf_y = htf_indication_level;
      let bias_txt = ((htf_indication_type === "bullish") ? "HTF Bull" : ((htf_indication_type === "bearish") ? "HTF Bear" : ""));
      if ((bias_txt === "")) {
        if (!($.na(htf_bias_label.v))) {
          label.delete(htf_bias_label.v);
          htf_bias_label.set(NaN);
        }
      } else {
        let bias_bg = ((htf_indication_type === "bullish") ? color.new(htf_bullish_color, 75) : color.new(htf_bearish_color, 75));
        let bias_txt_col = color.white;
        let x_off = 15;
        if ($.na(htf_bias_label.v)) {
          htf_bias_label.set(label.new(($.bar_index + x_off), htf_y, bias_txt, $.named({ style: label.style_label_left, textcolor: bias_txt_col, color: bias_bg, size: "small" })));
        } else {
          label.set_x(htf_bias_label.v, ($.bar_index + x_off));
          label.set_y(htf_bias_label.v, htf_y);
          label.set_text(htf_bias_label.v, bias_txt);
          label.set_color(htf_bias_label.v, bias_bg);
          label.set_textcolor(htf_bias_label.v, bias_txt_col);
        }
      }
    } else if (!($.na(htf_bias_label.v))) {
      label.delete(htf_bias_label.v);
      htf_bias_label.set(NaN);
    }
    const htf_resistance_box = $c.cell(76);
    if (!htf_resistance_box.ready) {
      htf_resistance_box.set(NaN);
    }
    const htf_support_box = $c.cell(77);
    if (!htf_support_box.ready) {
      htf_support_box.set(NaN);
    }
    if (((use_htf && show_zones) && !($.na(htf_last_swing_high)))) {
      let zone_buffer$3 = get_zone_buffer($c.child(78), htf_last_swing_high);
      if ($.na(htf_resistance_box.v)) {
        htf_resistance_box.set(box.new(($.bar_index - 25), (htf_last_swing_high + zone_buffer$3), $.bar_index, (htf_last_swing_high - zone_buffer$3), $.named({ bgcolor: color.new(htf_bearish_color, 90), border_color: htf_bearish_color, border_width: 2, border_style: line.style_dashed })));
      } else {
        box.set_left(htf_resistance_box.v, ($.bar_index - 25));
        box.set_right(htf_resistance_box.v, $.bar_index);
        box.set_top(htf_resistance_box.v, (htf_last_swing_high + zone_buffer$3));
        box.set_bottom(htf_resistance_box.v, (htf_last_swing_high - zone_buffer$3));
      }
    }
    if (((use_htf && show_zones) && !($.na(htf_last_swing_low)))) {
      let zone_buffer$4 = get_zone_buffer($c.child(79), htf_last_swing_low);
      if ($.na(htf_support_box.v)) {
        htf_support_box.set(box.new(($.bar_index - 25), (htf_last_swing_low + zone_buffer$4), $.bar_index, (htf_last_swing_low - zone_buffer$4), $.named({ bgcolor: color.new(htf_bullish_color, 90), border_color: htf_bullish_color, border_width: 2, border_style: line.style_dashed })));
      } else {
        box.set_left(htf_support_box.v, ($.bar_index - 25));
        box.set_right(htf_support_box.v, $.bar_index);
        box.set_top(htf_support_box.v, (htf_last_swing_low + zone_buffer$4));
        box.set_bottom(htf_support_box.v, (htf_last_swing_low - zone_buffer$4));
      }
    }
    if ((!(use_htf) || !(show_zones))) {
      if (!($.na(htf_resistance_box.v))) {
        box.delete(htf_resistance_box.v);
        htf_resistance_box.set(NaN);
      }
      if (!($.na(htf_support_box.v))) {
        box.delete(htf_support_box.v);
        htf_support_box.set(NaN);
      }
      if (!($.na(htf_bias_label.v))) {
        label.delete(htf_bias_label.v);
        htf_bias_label.set(NaN);
      }
    }
    const cur_support$h = $c.hist(80);
    let cur_support = cur_support$h.set(((array.size(support_levels.v) > 0) ? array.get(support_levels.v, 0) : NaN));
    const cur_resistance$h = $c.hist(81);
    let cur_resistance = cur_resistance$h.set(((array.size(resistance_levels.v) > 0) ? array.get(resistance_levels.v, 0) : NaN));
    let sup_break = (!($.na(cur_support$h.past(cur_support, 1))) ? cur_support$h.past(cur_support, 1) : cur_support);
    let res_break = (!($.na(cur_resistance$h.past(cur_resistance, 1))) ? cur_resistance$h.past(cur_resistance, 1) : cur_resistance);
    let ltf_bear_entry = ((($.barstate.isconfirmed && !($.na(sup_break))) && ($.close < sup_break)) && ($.series("close", 1) >= sup_break));
    let ltf_bull_entry = ((($.barstate.isconfirmed && !($.na(res_break))) && ($.close > res_break)) && ($.series("close", 1) <= res_break));
    let bullish_cont_raw = (show_signals && (is_ltf_15 ? ltf_bull_entry : bullish_entry_cont_allowed));
    let bearish_cont_raw = (show_signals && (is_ltf_15 ? ltf_bear_entry : bearish_entry_cont_allowed));
    let bullish_reversal_vis = (((!(is_ltf_15) && bullish_entry_reversal) && show_signals) && show_reversal_entries);
    let bearish_reversal_vis = (((!(is_ltf_15) && bearish_entry_reversal) && show_signals) && show_reversal_entries);
    let use_htf_filter_for_color = (align_entries_with_htf && !(is_ltf_15));
    let bullish_light_vis = (bullish_cont_raw && !(use_htf_filter_for_color));
    let bearish_light_vis = (bearish_cont_raw && !(use_htf_filter_for_color));
    let bullish_dark_vis = ((bullish_cont_raw && use_htf_filter_for_color) && htf_bullish);
    let bearish_dark_vis = ((bearish_cont_raw && use_htf_filter_for_color) && htf_bearish);
    $.plotshape(82, (bullish_light_vis && is_ltf_15), "Bullish Entry (Normal) LTF", "labelup", "belowbar", color.new(color.green, 40), undefined, "ENTRY");
    $.plotshape(83, (bullish_light_vis && !(is_ltf_15)), "Bullish Entry (Normal)", "labelup", "belowbar", color.new(color.green, 40), undefined, "BUY");
    $.plotshape(84, (bullish_dark_vis && is_ltf_15), "Bullish Entry (HTF Aligned) LTF", "labelup", "belowbar", color.new(color.green, 0), undefined, "ENTRY+");
    $.plotshape(85, (bullish_dark_vis && !(is_ltf_15)), "Bullish Entry (HTF Aligned)", "labelup", "belowbar", color.new(color.green, 0), undefined, "BUY+");
    $.plotshape(86, (bearish_light_vis && is_ltf_15), "Bearish Entry (Normal) LTF", "labeldown", "abovebar", color.new(color.red, 40), undefined, "ENTRY");
    $.plotshape(87, (bearish_light_vis && !(is_ltf_15)), "Bearish Entry (Normal)", "labeldown", "abovebar", color.new(color.red, 40), undefined, "SELL");
    $.plotshape(88, (bearish_dark_vis && is_ltf_15), "Bearish Entry (HTF Aligned) LTF", "labeldown", "abovebar", color.new(color.red, 0), undefined, "ENTRY+");
    $.plotshape(89, (bearish_dark_vis && !(is_ltf_15)), "Bearish Entry (HTF Aligned)", "labeldown", "abovebar", color.new(color.red, 0), undefined, "SELL+");
    $.plotshape(90, bullish_reversal_vis, "Bullish Entry (Reversal)", "labelup", "belowbar", color.new(color.yellow, 0), undefined, "⚠BUY");
    $.plotshape(91, bearish_reversal_vis, "Bearish Entry (Reversal)", "labeldown", "abovebar", color.new(color.yellow, 0), undefined, "⚠SELL");
    let any_bullish_flag_vis = ((bullish_light_vis || bullish_dark_vis) || bullish_reversal_vis);
    let any_bearish_flag_vis = ((bearish_light_vis || bearish_dark_vis) || bearish_reversal_vis);
    const last_visible_bull_flag_bar = $c.cell(92);
    if (!last_visible_bull_flag_bar.ready) {
      last_visible_bull_flag_bar.set(NaN);
    }
    const last_visible_bear_flag_bar = $c.cell(93);
    if (!last_visible_bear_flag_bar.ready) {
      last_visible_bear_flag_bar.set(NaN);
    }
    if (any_bullish_flag_vis) {
      last_visible_bull_flag_bar.set($.bar_index);
    }
    if (any_bearish_flag_vis) {
      last_visible_bear_flag_bar.set($.bar_index);
    }
    let $v6 = NaN;
    const $v7 = market_structure.v;
    if ($v7 === "bullish_indication") {
      $v6 = color.new(color.green, phase_bg_transparency);
    } else if ($v7 === "bullish_correction") {
      $v6 = color.new(color.green, math.min((phase_bg_transparency + 3), 99));
    } else if ($v7 === "bearish_indication") {
      $v6 = color.new(color.red, phase_bg_transparency);
    } else if ($v7 === "bearish_correction") {
      $v6 = color.new(color.red, math.min((phase_bg_transparency + 3), 99));
    } else if ($v7 === "consolidation") {
      $v6 = color.new(color.gray, math.min((phase_bg_transparency + 2), 99));
    } else if ($v7 === "no_setup") {
      $v6 = color.new(color.gray, math.min((phase_bg_transparency + 2), 99));
    } else {
      $v6 = NaN;
    }
    let struct_bg_color = $v6;
    let cont_bg_bar = (bullish_entry_cont_allowed || bearish_entry_cont_allowed);
    let phase_bg_allowed = (show_phase_background && !(auto_hide_phase_bg));
    let bgcolor_color = (phase_bg_allowed ? (cont_bg_bar ? cont_bg_tan : struct_bg_color) : NaN);
    $.bgcolor(94, bgcolor_color, undefined, undefined, undefined, "Market Structure Phase");
    let table_pos_in = input.string("Top Right", "Info Table Position");
    let table_pos = ((table_pos_in === "Top Right") ? "top_right" : ((table_pos_in === "Top Left") ? "top_left" : ((table_pos_in === "Bottom Right") ? "bottom_right" : ((table_pos_in === "Bottom Left") ? "bottom_left" : ((table_pos_in === "Middle Right") ? "middle_right" : ((table_pos_in === "Middle Left") ? "middle_left" : ((table_pos_in === "Top Center") ? "top_center" : "bottom_center")))))));
    let bg = chart.bg_color;
    let lum = (((color.r(bg) + color.g(bg)) + color.b(bg)) / 3);
    let is_dark = (lum < 128);
    let T_TABLE_BG = (is_dark ? color.new(color.black, 85) : color.new(color.white, 90));
    let T_HDR_BG = (is_dark ? color.new(color.gray, 80) : color.new(color.gray, 70));
    let T_VAL_BG = (is_dark ? color.new(color.black, 70) : color.new(color.white, 10));
    let T_ENTRY_BG = (is_dark ? color.new(color.black, 85) : color.new(color.white, 100));
    let T_TEXT = (is_dark ? color.white : color.black);
    let T_NEUTRAL_BG = (is_dark ? color.new(color.gray, 80) : color.new(color.gray, 85));
    let T_BULL_BG = (is_dark ? color.new(color.green, 65) : color.new(color.green, 70));
    let T_BEAR_BG = (is_dark ? color.new(color.red, 65) : color.new(color.red, 70));
    let T_WARN_BG = (is_dark ? color.new(color.orange, 55) : color.new(color.orange, 65));
    function f_phase_bg($c, _is_bull, _is_bear) {
      return (_is_bull ? T_BULL_BG : (_is_bear ? T_BEAR_BG : T_NEUTRAL_BG));
    }
    const info_table = $c.cell(95);
    if (!info_table.ready) {
      info_table.set(NaN);
    }
    const _last_pos_in = $c.cell(96);
    if (!_last_pos_in.ready) {
      _last_pos_in.set(NaN);
    }
    if ($.barstate.islast) {
      let pos_changed = ($.na(_last_pos_in.v) || $.ne(_last_pos_in.v, table_pos_in));
      _last_pos_in.set(table_pos_in);
      if (($.na(info_table.v) || pos_changed)) {
        info_table.set(table.new(table_pos, 2, 19, $.named({ bgcolor: T_TABLE_BG, border_width: 1 })));
      }
      let is_bullish_phase = str.contains(market_structure.v, "bullish");
      let is_bearish_phase = str.contains(market_structure.v, "bearish");
      let phase_color = f_phase_bg($c.child(97), is_bullish_phase, is_bearish_phase);
      if (is_ltf_15) {
        table.cell(info_table.v, 0, 0, "ICC Phase:", $.named({ text_color: T_TEXT, bgcolor: T_ENTRY_BG }));
        table.cell(info_table.v, 1, 0, "ICC ENTRY MODE", $.named({ text_color: T_TEXT, bgcolor: T_ENTRY_BG }));
      } else {
        table.cell(info_table.v, 0, 0, "ICC Phase:", $.named({ text_color: T_TEXT, bgcolor: T_HDR_BG }));
        let $v8 = NaN;
        const $v9 = market_structure.v;
        if ($v9 === "no_setup") {
          $v8 = no_setup_label.v;
        } else if ($v9 === "bullish_indication") {
          $v8 = "Bullish Indication";
        } else if ($v9 === "bullish_correction") {
          $v8 = "Bullish Correction";
        } else if ($v9 === "bearish_indication") {
          $v8 = "Bearish Indication";
        } else if ($v9 === "bearish_correction") {
          $v8 = "Bearish Correction";
        } else if ($v9 === "consolidation") {
          $v8 = "Neutral Range";
        } else {
          $v8 = market_structure.v;
        }
        let struct_phase_display = $v8;
        let phase_display_final = (!($.na(phase_display_override)) ? phase_display_override : struct_phase_display);
        let phase_bg_final = (!($.na(phase_display_override)) ? T_WARN_BG : phase_color);
        table.cell(info_table.v, 1, 0, phase_display_final, $.named({ text_color: T_TEXT, bgcolor: phase_bg_final }));
      }
      if (is_ltf_15) {
        table.cell(info_table.v, 0, 1, "Indication Level:", $.named({ text_color: T_TEXT, bgcolor: T_ENTRY_BG }));
        table.cell(info_table.v, 1, 1, "N/A", $.named({ text_color: T_TEXT, bgcolor: T_ENTRY_BG }));
      } else {
        table.cell(info_table.v, 0, 1, "Indication Level:", $.named({ text_color: T_TEXT, bgcolor: T_HDR_BG }));
        let indication_color = ($.na(indication_type.v) ? T_NEUTRAL_BG : ((indication_type.v === "bullish") ? T_BULL_BG : T_BEAR_BG));
        table.cell(info_table.v, 1, 1, ($.na(indication_level.v) ? "None" : str.tostring(indication_level.v, "#.####")), $.named({ text_color: T_TEXT, bgcolor: indication_color }));
      }
      table.cell(info_table.v, 0, 2, "Last Swing High:", $.named({ text_color: T_TEXT, bgcolor: T_HDR_BG }));
      table.cell(info_table.v, 1, 2, str.tostring(last_swing_high.v, "#.####"), $.named({ text_color: T_TEXT, bgcolor: T_VAL_BG }));
      table.cell(info_table.v, 0, 3, "Last Swing Low:", $.named({ text_color: T_TEXT, bgcolor: T_HDR_BG }));
      table.cell(info_table.v, 1, 3, str.tostring(last_swing_low.v, "#.####"), $.named({ text_color: T_TEXT, bgcolor: T_VAL_BG }));
      table.cell(info_table.v, 0, 4, "Swing Length:", $.named({ text_color: T_TEXT, bgcolor: T_HDR_BG }));
      table.cell(info_table.v, 1, 4, str.tostring(swing_length), $.named({ text_color: T_TEXT, bgcolor: T_VAL_BG }));
      table.cell(info_table.v, 0, 5, "Last Signal:", $.named({ text_color: T_TEXT, bgcolor: T_HDR_BG }));
      if (is_ltf_15) {
        let ztxt = ($.na(last_zone_edge_entry.v) ? "N/A" : ((last_zone_edge_entry.v === "BULL") ? "BULL ENTRY" : "BEAR ENTRY"));
        let zbg = ($.na(last_zone_edge_entry.v) ? T_NEUTRAL_BG : ((last_zone_edge_entry.v === "BULL") ? T_BULL_BG : T_BEAR_BG));
        table.cell(info_table.v, 1, 5, ztxt, $.named({ text_color: T_TEXT, bgcolor: zbg }));
      } else {
        let last_sig_bull = (!($.na(last_visible_bull_flag_bar.v)) && ($.na(last_visible_bear_flag_bar.v) || (last_visible_bull_flag_bar.v > last_visible_bear_flag_bar.v)));
        let last_sig_bear = (!($.na(last_visible_bear_flag_bar.v)) && ($.na(last_visible_bull_flag_bar.v) || (last_visible_bull_flag_bar.v > last_visible_bull_flag_bar.v)));
        let last_signal_text = (last_sig_bull ? "Bullish (BUY)" : (last_sig_bear ? "Bearish (SELL)" : "None"));
        let last_signal_bg = (last_sig_bull ? T_BULL_BG : (last_sig_bear ? T_BEAR_BG : T_NEUTRAL_BG));
        table.cell(info_table.v, 1, 5, last_signal_text, $.named({ text_color: T_TEXT, bgcolor: last_signal_bg }));
      }
      let htfPretty = f_tfPretty($c.child(98), resolved_htf);
      let htfPhaseHeader = (("HTF Phase (" + htfPretty) + "):");
      table.cell(info_table.v, 0, 6, htfPhaseHeader, $.named({ text_color: T_TEXT, bgcolor: T_HDR_BG }));
      let $v10 = NaN;
      const $v11 = htf_market_structure;
      if ($v11 === "no_setup") {
        $v10 = "No Setup";
      } else if ($v11 === "bullish_indication") {
        $v10 = "Bullish Indication";
      } else if ($v11 === "bullish_correction") {
        $v10 = "Bullish Correction";
      } else if ($v11 === "bearish_indication") {
        $v10 = "Bearish Indication";
      } else if ($v11 === "bearish_correction") {
        $v10 = "Bearish Correction";
      } else if ($v11 === "consolidation") {
        $v10 = "Neutral Range";
      } else {
        $v10 = ($.na(htf_market_structure) ? "None" : htf_market_structure);
      }
      let htf_phase_display = $v10;
      let htf_is_bull = (!($.na(htf_market_structure)) && str.contains(htf_market_structure, "bullish"));
      let htf_is_bear = (!($.na(htf_market_structure)) && str.contains(htf_market_structure, "bearish"));
      let htf_phase_bg = f_phase_bg($c.child(99), htf_is_bull, htf_is_bear);
      table.cell(info_table.v, 1, 6, htf_phase_display, $.named({ text_color: T_TEXT, bgcolor: htf_phase_bg }));
    }
    const alert_trigger_price = $c.cell(100);
    if (!alert_trigger_price.ready) {
      alert_trigger_price.set(NaN);
    }
    const alert_bar_time = $c.cell(101);
    if (!alert_bar_time.ready) {
      alert_bar_time.set(NaN);
    }
    const prev_entry_fire = $c.cell(102);
    if (!prev_entry_fire.ready) {
      prev_entry_fire.set(false);
    }
    let entry_alert_fire = (any_bullish_flag_vis || any_bearish_flag_vis);
    if (($.na(alert_bar_time.v) || $.ne($.time, alert_bar_time.v))) {
      alert_bar_time.set($.time);
      alert_trigger_price.set(NaN);
      prev_entry_fire.set(false);
    }
    let fire_edge = (entry_alert_fire && !(prev_entry_fire.v));
    if ((fire_edge && $.na(alert_trigger_price.v))) {
      alert_trigger_price.set($.close);
    }
    prev_entry_fire.set(entry_alert_fire);
    let entry_dir = (bullish_dark_vis ? (is_ltf_15 ? "BULL ENTRY+" : "BUY+") : (bullish_light_vis ? (is_ltf_15 ? "BULL ENTRY" : "BUY") : (bullish_reversal_vis ? "⚠BUY" : (bearish_dark_vis ? (is_ltf_15 ? "BEAR ENTRY+" : "SELL+") : (bearish_light_vis ? (is_ltf_15 ? "BEAR ENTRY" : "SELL") : (bearish_reversal_vis ? "⚠SELL" : "NONE"))))));
    let alert_freq = "freq_once_per_bar";
    if ((alert_freq_opt === "Every Tick")) {
      alert_freq = "freq_all";
    } else if ((alert_freq_opt === "Once Per Bar")) {
      alert_freq = "freq_once_per_bar";
    } else {
      alert_freq = "freq_once_per_bar_close";
    }
    let is_close_mode = (alert_freq_opt === "Once Per Bar Close");
    let do_alert = (is_close_mode ? (entry_alert_fire && $.barstate.isconfirmed) : fire_edge);
    if (do_alert) {
      let ts$2 = (is_close_mode ? $.time_close : ($.barstate.isrealtime ? $.timenow : $.time));
      let px = (is_close_mode ? $.close : alert_trigger_price.v);
      let time_txt = f_ts($c.child(103), ts$2);
      let price_txt = str.tostring(px, "mintick");
      let msg = ((((("ICC " + entry_dir) + " @ ") + price_txt) + " ") + time_txt);
      $.alert(msg, alert_freq);
    }
    const prev_correction_phase = $c.cell(104);
    if (!prev_correction_phase.ready) {
      prev_correction_phase.set(false);
    }
    let entered_correction = (correction_phase.v && !(prev_correction_phase.v));
    prev_correction_phase.set(correction_phase.v);
    $.alertcondition(entered_correction, "ICC Phase: Entered Correction", "ICC ENTERED CORRECTION | {{ticker}} {{interval}} | Close={{close}}");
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
