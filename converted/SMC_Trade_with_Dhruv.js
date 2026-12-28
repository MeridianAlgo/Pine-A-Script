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
    $.declare("indicator", { title: "SMC [Trade with Dhruv]", shorttitle: "Trade with Dhruv - SMC", overlay: true, max_labels_count: 500, max_lines_count: 500, max_boxes_count: 500 });
    let BULLISH_LEG = 1;
    let BEARISH_LEG = 0;
    let BULLISH = 1;
    let BEARISH = -(1);
    let GREEN = "#089981";
    let RED = "#F23645";
    let BLUE = color.rgb(33, 243, 219);
    let GRAY = "#878B94";
    let MONO_BULLISH = color.rgb(255, 255, 255);
    let MONO_BEARISH = color.rgb(255, 255, 255);
    let HISTORICAL = "Historical";
    let PRESENT = "Present";
    let COLORED = "Colored";
    let MONOCHROME = "Monochrome";
    let ALL = "All";
    let BOS = "BOS";
    let CHOCH = "CHoCH";
    let TINY = "tiny";
    let SMALL = "small";
    let NORMAL = "normal";
    let ATR = "Atr";
    let RANGE = "Cumulative Mean Range";
    let CLOSE = "Close";
    let HIGHLOW = "High/Low";
    let SOLID = "⎯⎯⎯";
    let DASHED = "----";
    let DOTTED = "····";
    let SMART_GROUP = "Smart Money Concepts";
    let INTERNAL_GROUP = "Real Time Internal Structure";
    let SWING_GROUP = "Real Time Swing Structure";
    let BLOCKS_GROUP = "Order Blocks";
    let EQUAL_GROUP = "EQH/EQL";
    let GAPS_GROUP = "Fair Value Gaps";
    let LEVELS_GROUP = "Highs & Lows MTF";
    let ZONES_GROUP = "Premium & Discount Zones";
    let modeTooltip = "Allows to display historical Structure or only the recent ones";
    let styleTooltip = "Indicator color theme";
    let showTrendTooltip = "Display additional candles with a color reflecting the current trend detected by structure";
    let showInternalsTooltip = "Display internal market structure";
    let internalFilterConfluenceTooltip = "Filter non significant internal structure breakouts";
    let showStructureTooltip = "Display swing market Structure";
    let showSwingsTooltip = "Display swing point as labels on the chart";
    let showHighLowSwingsTooltip = "Highlight most recent strong and weak high/low points on the chart";
    let showInternalOrderBlocksTooltip = "Display internal order blocks on the chart\n\nNumber of internal order blocks to display on the chart";
    let showSwingOrderBlocksTooltip = "Display swing order blocks on the chart\n\nNumber of internal swing blocks to display on the chart";
    let orderBlockFilterTooltip = "Method used to filter out volatile order blocks \n\nIt is recommended to use the cumulative mean range method when a low amount of data is available";
    let orderBlockMitigationTooltip = "Select what values to use for order block mitigation";
    let showEqualHighsLowsTooltip = "Display equal highs and equal lows on the chart";
    let equalHighsLowsLengthTooltip = "Number of bars used to confirm equal highs and equal lows";
    let equalHighsLowsThresholdTooltip = "Sensitivity threshold in a range (0, 1) used for the detection of equal highs & lows\n\nLower values will return fewer but more pertinent results";
    let showFairValueGapsTooltip = "Display fair values gaps on the chart";
    let fairValueGapsThresholdTooltip = "Filter out non significant fair value gaps";
    let fairValueGapsTimeframeTooltip = "Fair value gaps timeframe";
    let fairValueGapsExtendTooltip = "Determine how many bars to extend the Fair Value Gap boxes on chart";
    let showPremiumDiscountZonesTooltip = "Display premium, discount, and equilibrium zones on chart";
    let modeInput = input.string(HISTORICAL, "Mode");
    let styleInput = input.string(COLORED, "Style");
    let showTrendInput = input(false, "Color Candles");
    let showInternalsInput = input(true, "Show Internal Structure");
    let showInternalBullInput = input.string(ALL, "Bullish Structure");
    let internalBullColorInput = input(GREEN, "");
    let showInternalBearInput = input.string(ALL, "Bearish Structure");
    let internalBearColorInput = input(RED, "");
    let internalFilterConfluenceInput = input(false, "Confluence Filter");
    let internalStructureSize = input.string(TINY, "Internal Label Size");
    let showStructureInput = input(true, "Show Swing Structure");
    let showSwingBullInput = input.string(ALL, "Bullish Structure");
    let swingBullColorInput = input(GREEN, "");
    let showSwingBearInput = input.string(ALL, "Bearish Structure");
    let swingBearColorInput = input(RED, "");
    let swingStructureSize = input.string(SMALL, "Swing Label Size");
    let showSwingsInput = input(false, "Show Swings Points");
    let swingsLengthInput = input.int(50, "");
    let showHighLowSwingsInput = input(true, "Show Strong/Weak High/Low");
    let showInternalOrderBlocksInput = input(true, "Internal Order Blocks");
    let internalOrderBlocksSizeInput = input.int(5, "");
    let showSwingOrderBlocksInput = input(false, "Swing Order Blocks");
    let swingOrderBlocksSizeInput = input.int(5, "");
    let orderBlockFilterInput = input.string("Atr", "Order Block Filter");
    let orderBlockMitigationInput = input.string(HIGHLOW, "Order Block Mitigation");
    let internalBullishOrderBlockColor = input.color(color.rgb(49, 245, 186, 80), "Internal Bullish OB");
    let internalBearishOrderBlockColor = input.color(color.new("#F77C80", 80), "Internal Bearish OB");
    let swingBullishOrderBlockColor = input.color(color.new("#1848CC", 80), "Bullish OB");
    let swingBearishOrderBlockColor = input.color(color.new("#B22833", 80), "Bearish OB");
    let showEqualHighsLowsInput = input(true, "Equal High/Low");
    let equalHighsLowsLengthInput = input.int(3, "Bars Confirmation");
    let equalHighsLowsThresholdInput = input.float(0.1, "Threshold");
    let equalHighsLowsSizeInput = input.string(TINY, "Label Size");
    let showFairValueGapsInput = input(false, "Fair Value Gaps");
    let fairValueGapsThresholdInput = input(true, "Auto Threshold");
    let fairValueGapsTimeframeInput = input.timeframe("", "Timeframe");
    let fairValueGapsBullColorInput = input.color(color.new("#00FF68", 70), "Bullish FVG");
    let fairValueGapsBearColorInput = input.color(color.new("#FF0008", 70), "Bearish FVG");
    let fairValueGapsExtendInput = input.int(1, "Extend FVG");
    let showDailyLevelsInput = input(false, "Daily");
    let dailyLevelsStyleInput = input.string(SOLID, "");
    let dailyLevelsColorInput = input(BLUE, "");
    let showWeeklyLevelsInput = input(false, "Weekly");
    let weeklyLevelsStyleInput = input.string(SOLID, "");
    let weeklyLevelsColorInput = input(BLUE, "");
    let showMonthlyLevelsInput = input(false, "Monthly");
    let monthlyLevelsStyleInput = input.string(SOLID, "");
    let monthlyLevelsColorInput = input(BLUE, "");
    let showPremiumDiscountZonesInput = input(false, "Premium/Discount Zones");
    let premiumZoneColorInput = input.color(RED, "Premium Zone");
    let equilibriumZoneColorInput = input.color(GRAY, "Equilibrium Zone");
    let discountZoneColorInput = input.color(GREEN, "Discount Zone");
    const swingHigh = $c.cell(0);
    if (!swingHigh.ready) {
      swingHigh.set({ __type: "pivot", currentLevel: NaN, lastLevel: NaN, crossed: false, barTime: $.time, barIndex: $.bar_index });
    }
    const swingLow = $c.cell(1);
    if (!swingLow.ready) {
      swingLow.set({ __type: "pivot", currentLevel: NaN, lastLevel: NaN, crossed: false, barTime: $.time, barIndex: $.bar_index });
    }
    const internalHigh = $c.cell(2);
    if (!internalHigh.ready) {
      internalHigh.set({ __type: "pivot", currentLevel: NaN, lastLevel: NaN, crossed: false, barTime: $.time, barIndex: $.bar_index });
    }
    const internalLow = $c.cell(3);
    if (!internalLow.ready) {
      internalLow.set({ __type: "pivot", currentLevel: NaN, lastLevel: NaN, crossed: false, barTime: $.time, barIndex: $.bar_index });
    }
    const equalHigh = $c.cell(4);
    if (!equalHigh.ready) {
      equalHigh.set({ __type: "pivot", currentLevel: NaN, lastLevel: NaN, crossed: false, barTime: $.time, barIndex: $.bar_index });
    }
    const equalLow = $c.cell(5);
    if (!equalLow.ready) {
      equalLow.set({ __type: "pivot", currentLevel: NaN, lastLevel: NaN, crossed: false, barTime: $.time, barIndex: $.bar_index });
    }
    const swingTrend = $c.cell(6);
    if (!swingTrend.ready) {
      swingTrend.set({ __type: "trend", bias: 0 });
    }
    const internalTrend = $c.cell(7);
    if (!internalTrend.ready) {
      internalTrend.set({ __type: "trend", bias: 0 });
    }
    const equalHighDisplay = $c.cell(8);
    if (!equalHighDisplay.ready) {
      equalHighDisplay.set({ __type: "equalDisplay", l_ine: NaN, l_abel: NaN });
    }
    const equalLowDisplay = $c.cell(9);
    if (!equalLowDisplay.ready) {
      equalLowDisplay.set({ __type: "equalDisplay", l_ine: NaN, l_abel: NaN });
    }
    const fairValueGaps = $c.cell(10);
    if (!fairValueGaps.ready) {
      fairValueGaps.set(array.new());
    }
    const parsedHighs = $c.cell(11);
    if (!parsedHighs.ready) {
      parsedHighs.set(array.new());
    }
    const parsedLows = $c.cell(12);
    if (!parsedLows.ready) {
      parsedLows.set(array.new());
    }
    const highs = $c.cell(13);
    if (!highs.ready) {
      highs.set(array.new());
    }
    const lows = $c.cell(14);
    if (!lows.ready) {
      lows.set(array.new());
    }
    const times = $c.cell(15);
    if (!times.ready) {
      times.set(array.new());
    }
    const trailing = $c.cell(16);
    if (!trailing.ready) {
      trailing.set({ __type: "trailingExtremes", top: NaN, bottom: NaN, barTime: NaN, barIndex: NaN, lastTopTime: NaN, lastBottomTime: NaN });
    }
    const swingOrderBlocks = $c.cell(17);
    if (!swingOrderBlocks.ready) {
      swingOrderBlocks.set(array.new());
    }
    const internalOrderBlocks = $c.cell(18);
    if (!internalOrderBlocks.ready) {
      internalOrderBlocks.set(array.new());
    }
    const swingOrderBlocksBoxes = $c.cell(19);
    if (!swingOrderBlocksBoxes.ready) {
      swingOrderBlocksBoxes.set(array.new());
    }
    const internalOrderBlocksBoxes = $c.cell(20);
    if (!internalOrderBlocksBoxes.ready) {
      internalOrderBlocksBoxes.set(array.new());
    }
    const swingBullishColor = $c.cell(21);
    if (!swingBullishColor.ready) {
      swingBullishColor.set(((styleInput === MONOCHROME) ? MONO_BULLISH : swingBullColorInput));
    }
    const swingBearishColor = $c.cell(22);
    if (!swingBearishColor.ready) {
      swingBearishColor.set(((styleInput === MONOCHROME) ? MONO_BEARISH : swingBearColorInput));
    }
    const fairValueGapBullishColor = $c.cell(23);
    if (!fairValueGapBullishColor.ready) {
      fairValueGapBullishColor.set(((styleInput === MONOCHROME) ? color.new(MONO_BULLISH, 70) : fairValueGapsBullColorInput));
    }
    const fairValueGapBearishColor = $c.cell(24);
    if (!fairValueGapBearishColor.ready) {
      fairValueGapBearishColor.set(((styleInput === MONOCHROME) ? color.new(MONO_BEARISH, 70) : fairValueGapsBearColorInput));
    }
    const premiumZoneColor = $c.cell(25);
    if (!premiumZoneColor.ready) {
      premiumZoneColor.set(((styleInput === MONOCHROME) ? MONO_BEARISH : premiumZoneColorInput));
    }
    const discountZoneColor = $c.cell(26);
    if (!discountZoneColor.ready) {
      discountZoneColor.set(((styleInput === MONOCHROME) ? MONO_BULLISH : discountZoneColorInput));
    }
    const currentBarIndex = $c.cell(27);
    if (!currentBarIndex.ready) {
      currentBarIndex.set($.bar_index);
    }
    const lastBarIndex = $c.cell(28);
    if (!lastBarIndex.ready) {
      lastBarIndex.set($.bar_index);
    }
    let currentAlerts = { __type: "alerts", internalBullishBOS: false, internalBearishBOS: false, internalBullishCHoCH: false, internalBearishCHoCH: false, swingBullishBOS: false, swingBearishBOS: false, swingBullishCHoCH: false, swingBearishCHoCH: false, internalBullishOrderBlock: false, internalBearishOrderBlock: false, swingBullishOrderBlock: false, swingBearishOrderBlock: false, equalHighs: false, equalLows: false, bullishFairValueGap: false, bearishFairValueGap: false };
    const initialTime = $c.cell(29);
    if (!initialTime.ready) {
      initialTime.set($.time);
    }
    if ($.barstate.isfirst) {
      if (showSwingOrderBlocksInput) {
        for (let index = 1, $step1 = $.loopStep(index, swingOrderBlocksSizeInput, 1); $step1 > 0 ? index <= swingOrderBlocksSizeInput : index >= swingOrderBlocksSizeInput; index += $step1) {
          $.method(swingOrderBlocksBoxes.v, "push", null, [box.new(NaN, NaN, NaN, NaN, $.named({ xloc: "bar_time", extend: "right" }))]);
        }
      }
      if (showInternalOrderBlocksInput) {
        for (let index$2 = 1, $step2 = $.loopStep(index$2, internalOrderBlocksSizeInput, 1); $step2 > 0 ? index$2 <= internalOrderBlocksSizeInput : index$2 >= internalOrderBlocksSizeInput; index$2 += $step2) {
          $.method(internalOrderBlocksBoxes.v, "push", null, [box.new(NaN, NaN, NaN, NaN, $.named({ xloc: "bar_time", extend: "right" }))]);
        }
      }
    }
    let bearishOrderBlockMitigationSource = ((orderBlockMitigationInput === CLOSE) ? $.close : $.high);
    let bullishOrderBlockMitigationSource = ((orderBlockMitigationInput === CLOSE) ? $.close : $.low);
    let atrMeasure = ta.atr($c.state(30), 200);
    let volatilityMeasure = ((orderBlockFilterInput === ATR) ? atrMeasure : (ta.cum($c.state(32), ta.tr($c.state(31))) / $.bar_index));
    let highVolatilityBar = (($.high - $.low) >= (2 * volatilityMeasure));
    let parsedHigh = (highVolatilityBar ? $.low : $.high);
    let parsedLow = (highVolatilityBar ? $.high : $.low);
    $.method(parsedHighs.v, "push", null, [parsedHigh]);
    $.method(parsedLows.v, "push", null, [parsedLow]);
    $.method(highs.v, "push", null, [$.high]);
    $.method(lows.v, "push", null, [$.low]);
    $.method(times.v, "push", null, [$.time]);
    function leg($c, size) {
      const leg$2 = $c.cell(33);
      if (!leg$2.ready) {
        leg$2.set(0);
      }
      let newLegHigh = ($.series("high", size) > ta.highest($c.state(34), size));
      let newLegLow = ($.series("low", size) < ta.lowest($c.state(35), size));
      if (newLegHigh) {
        leg$2.set(BEARISH_LEG);
      } else if (newLegLow) {
        leg$2.set(BULLISH_LEG);
      }
      return leg$2.v;
    }
    function startOfNewLeg($c, leg$3) {
      return $.ne(ta.change($c.state(36), leg$3), 0);
    }
    function startOfBearishLeg($c, leg$4) {
      return (ta.change($c.state(37), leg$4) === -(1));
    }
    function startOfBullishLeg($c, leg$5) {
      return (ta.change($c.state(38), leg$5) === 1);
    }
    function drawLabel($c, labelTime, labelPrice, tag, labelColor, labelStyle) {
      const l_abel = $c.cell(39);
      if (!l_abel.ready) {
        l_abel.set(NaN);
      }
      if ((modeInput === PRESENT)) {
        $.method(l_abel.v, "delete", null, []);
      }
      let $result = NaN;
      l_abel.set(label.new(chart.point.new(labelTime, NaN, labelPrice), tag, "bar_time", $.named({ color: (NaN), textcolor: labelColor, style: labelStyle, size: "small" })));
      $result = l_abel.v;
      return $result;
    }
    function drawEqualHighLow($c, p_ivot, level, size$2, equalHigh$2) {
      let e_qualDisplay = (equalHigh$2 ? equalHighDisplay.v : equalLowDisplay.v);
      let tag$2 = "EQL";
      let equalColor = swingBullishColor.v;
      let labelStyle$2 = label.style_label_up;
      if (equalHigh$2) {
        tag$2 = "EQH";
        equalColor = swingBearishColor.v;
        labelStyle$2 = label.style_label_down;
      }
      if ((modeInput === PRESENT)) {
        line.delete(e_qualDisplay.l_ine);
        label.delete(e_qualDisplay.l_abel);
      }
      e_qualDisplay.l_ine = line.new(chart.point.new(p_ivot.barTime, NaN, p_ivot.currentLevel), chart.point.new($.series("time", size$2), NaN, level), $.named({ xloc: "bar_time", color: equalColor, style: line.style_dotted }));
      let labelPosition = math.round((0.5 * ((p_ivot.barIndex + $.bar_index) - size$2)));
      let $result = NaN;
      e_qualDisplay.l_abel = label.new(chart.point.new(NaN, labelPosition, level), tag$2, "bar_index", $.named({ color: (NaN), textcolor: equalColor, style: labelStyle$2, size: equalHighsLowsSizeInput }));
      $result = e_qualDisplay.l_abel;
      return $result;
    }
    function getCurrentStructure($c, size$3, equalHighLow = false, internal = false) {
      let currentLeg = leg($c.child(40), size$3);
      let newPivot = startOfNewLeg($c.child(41), currentLeg);
      let pivotLow = startOfBullishLeg($c.child(42), currentLeg);
      let pivotHigh = startOfBearishLeg($c.child(43), currentLeg);
      let $result = NaN;
      if (newPivot) {
        if (pivotLow) {
          let p_ivot$2 = (equalHighLow ? equalLow.v : (internal ? internalLow.v : swingLow.v));
          if ((equalHighLow && (math.abs((p_ivot$2.currentLevel - $.series("low", size$3))) < (equalHighsLowsThresholdInput * atrMeasure)))) {
            drawEqualHighLow($c.child(44), p_ivot$2, $.series("low", size$3), size$3, false);
          }
          p_ivot$2.lastLevel = p_ivot$2.currentLevel;
          p_ivot$2.currentLevel = $.series("low", size$3);
          p_ivot$2.crossed = false;
          p_ivot$2.barTime = $.series("time", size$3);
          p_ivot$2.barIndex = $c.past(45, $.bar_index, size$3);
          if ((!(equalHighLow) && !(internal))) {
            trailing.v.bottom = p_ivot$2.currentLevel;
            trailing.v.barTime = p_ivot$2.barTime;
            trailing.v.barIndex = p_ivot$2.barIndex;
            trailing.v.lastBottomTime = p_ivot$2.barTime;
          }
          if (((showSwingsInput && !(internal)) && !(equalHighLow))) {
            $result = drawLabel($c.child(46), $.series("time", size$3), p_ivot$2.currentLevel, ((p_ivot$2.currentLevel < p_ivot$2.lastLevel) ? "LL" : "HL"), swingBullishColor.v, label.style_label_up);
          }
        } else {
          let p_ivot$3 = (equalHighLow ? equalHigh.v : (internal ? internalHigh.v : swingHigh.v));
          if ((equalHighLow && (math.abs((p_ivot$3.currentLevel - $.series("high", size$3))) < (equalHighsLowsThresholdInput * atrMeasure)))) {
            drawEqualHighLow($c.child(47), p_ivot$3, $.series("high", size$3), size$3, true);
          }
          p_ivot$3.lastLevel = p_ivot$3.currentLevel;
          p_ivot$3.currentLevel = $.series("high", size$3);
          p_ivot$3.crossed = false;
          p_ivot$3.barTime = $.series("time", size$3);
          p_ivot$3.barIndex = $c.past(48, $.bar_index, size$3);
          if ((!(equalHighLow) && !(internal))) {
            trailing.v.top = p_ivot$3.currentLevel;
            trailing.v.barTime = p_ivot$3.barTime;
            trailing.v.barIndex = p_ivot$3.barIndex;
            trailing.v.lastTopTime = p_ivot$3.barTime;
          }
          if (((showSwingsInput && !(internal)) && !(equalHighLow))) {
            $result = drawLabel($c.child(49), $.series("time", size$3), p_ivot$3.currentLevel, ((p_ivot$3.currentLevel > p_ivot$3.lastLevel) ? "HH" : "LH"), swingBearishColor.v, label.style_label_down);
          }
        }
      }
      return $result;
    }
    function drawStructure($c, p_ivot$4, tag$3, structureColor, lineStyle, labelStyle$3, labelSize) {
      const l_ine = $c.cell(50);
      if (!l_ine.ready) {
        l_ine.set(line.new(NaN, NaN, NaN, NaN, $.named({ xloc: "bar_time" })));
      }
      const l_abel$2 = $c.cell(51);
      if (!l_abel$2.ready) {
        l_abel$2.set(label.new(NaN, NaN));
      }
      if ((modeInput === PRESENT)) {
        $.method(l_ine.v, "delete", null, []);
        $.method(l_abel$2.v, "delete", null, []);
      }
      l_ine.set(line.new(chart.point.new(p_ivot$4.barTime, NaN, p_ivot$4.currentLevel), chart.point.new($.time, NaN, p_ivot$4.currentLevel), "bar_time", $.named({ color: structureColor, style: lineStyle })));
      let $result = NaN;
      l_abel$2.set(label.new(chart.point.new(NaN, math.round((0.5 * (p_ivot$4.barIndex + $.bar_index))), p_ivot$4.currentLevel), tag$3, "bar_index", $.named({ color: (NaN), textcolor: structureColor, style: labelStyle$3, size: labelSize })));
      $result = l_abel$2.v;
      return $result;
    }
    function deleteOrderBlocks($c, internal$2 = false) {
      let orderBlocks = (internal$2 ? internalOrderBlocks.v : swingOrderBlocks.v);
      let $result = NaN;
      for (const [index$3, eachOrderBlock] of $.entries(orderBlocks)) {
        let crossedOderBlock = false;
        if (((bearishOrderBlockMitigationSource > eachOrderBlock.barHigh) && (eachOrderBlock.bias === BEARISH))) {
          crossedOderBlock = true;
          if (internal$2) {
            currentAlerts.internalBearishOrderBlock = true;
          } else {
            currentAlerts.swingBearishOrderBlock = true;
          }
        } else if (((bullishOrderBlockMitigationSource < eachOrderBlock.barLow) && (eachOrderBlock.bias === BULLISH))) {
          crossedOderBlock = true;
          if (internal$2) {
            currentAlerts.internalBullishOrderBlock = true;
          } else {
            currentAlerts.swingBullishOrderBlock = true;
          }
        }
        if (crossedOderBlock) {
          $result = $.method(orderBlocks, "remove", null, [index$3]);
        }
      }
      return $result;
    }
    function storeOrdeBlock($c, p_ivot$5, internal$3 = false, bias) {
      let $result = NaN;
      if (((!(internal$3) && showSwingOrderBlocksInput) || (internal$3 && showInternalOrderBlocksInput))) {
        let a_rray = NaN;
        let parsedIndex = NaN;
        if ((bias === BEARISH)) {
          a_rray = $.method(parsedHighs.v, "slice", null, [p_ivot$5.barIndex, $.bar_index]);
          parsedIndex = (p_ivot$5.barIndex + $.method(a_rray, "indexof", null, [$.method(a_rray, "max", null, [])]));
        } else {
          a_rray = $.method(parsedLows.v, "slice", null, [p_ivot$5.barIndex, $.bar_index]);
          parsedIndex = (p_ivot$5.barIndex + $.method(a_rray, "indexof", null, [$.method(a_rray, "min", null, [])]));
        }
        let o_rderBlock = { __type: "orderBlock", barHigh: $.method(parsedHighs.v, "get", null, [parsedIndex]), barLow: $.method(parsedLows.v, "get", null, [parsedIndex]), barTime: $.method(times.v, "get", null, [parsedIndex]), bias: bias };
        let orderBlocks$2 = (internal$3 ? internalOrderBlocks.v : swingOrderBlocks.v);
        if (($.method(orderBlocks$2, "size", null, []) >= 100)) {
          $.method(orderBlocks$2, "pop", null, []);
        }
        $result = $.method(orderBlocks$2, "unshift", null, [o_rderBlock]);
      }
      return $result;
    }
    function drawOrderBlocks($c, internal$4 = false) {
      let orderBlocks$3 = (internal$4 ? internalOrderBlocks.v : swingOrderBlocks.v);
      let orderBlocksSize = $.method(orderBlocks$3, "size", null, []);
      let $result = NaN;
      if ((orderBlocksSize > 0)) {
        let maxOrderBlocks = (internal$4 ? internalOrderBlocksSizeInput : swingOrderBlocksSizeInput);
        let parsedOrdeBlocks = $.method(orderBlocks$3, "slice", null, [0, math.min(maxOrderBlocks, orderBlocksSize)]);
        let b_oxes = (internal$4 ? internalOrderBlocksBoxes.v : swingOrderBlocksBoxes.v);
        for (const [index$4, eachOrderBlock$2] of $.entries(parsedOrdeBlocks)) {
          let orderBlockColor = ((styleInput === MONOCHROME) ? ((eachOrderBlock$2.bias === BEARISH) ? color.new(MONO_BEARISH, 80) : color.new(MONO_BULLISH, 80)) : (internal$4 ? ((eachOrderBlock$2.bias === BEARISH) ? internalBearishOrderBlockColor : internalBullishOrderBlockColor) : ((eachOrderBlock$2.bias === BEARISH) ? swingBearishOrderBlockColor : swingBullishOrderBlockColor)));
          let b_ox = $.method(b_oxes, "get", null, [index$4]);
          $.method(b_ox, "set_top_left_point", null, [chart.point.new(eachOrderBlock$2.barTime, NaN, eachOrderBlock$2.barHigh)]);
          $.method(b_ox, "set_bottom_right_point", null, [chart.point.new($.last_bar_time, NaN, eachOrderBlock$2.barLow)]);
          $.method(b_ox, "set_border_color", null, [(internal$4 ? NaN : orderBlockColor)]);
          $result = $.method(b_ox, "set_bgcolor", null, [orderBlockColor]);
        }
      }
      return $result;
    }
    function displayStructure($c, internal$5 = false) {
      const bullishBar = $c.cell(52);
      if (!bullishBar.ready) {
        bullishBar.set(true);
      }
      const bearishBar = $c.cell(53);
      if (!bearishBar.ready) {
        bearishBar.set(true);
      }
      if (internalFilterConfluenceInput) {
        bullishBar.set((($.high - math.max($.close, $.open)) > math.min($.close, ($.open - $.low))));
        bearishBar.set((($.high - math.max($.close, $.open)) < math.min($.close, ($.open - $.low))));
      }
      let p_ivot$6 = (internal$5 ? internalHigh.v : swingHigh.v);
      let t_rend = (internal$5 ? internalTrend.v : swingTrend.v);
      let lineStyle$2 = (internal$5 ? line.style_dashed : line.style_solid);
      let labelSize$2 = (internal$5 ? internalStructureSize : swingStructureSize);
      let extraCondition = (internal$5 ? ($.ne(internalHigh.v.currentLevel, swingHigh.v.currentLevel) && bullishBar.v) : true);
      let bullishColor = ((styleInput === MONOCHROME) ? MONO_BULLISH : (internal$5 ? internalBullColorInput : swingBullColorInput));
      if (((ta.crossover($c.state(54), $.close, p_ivot$6.currentLevel) && !(p_ivot$6.crossed)) && extraCondition)) {
        let tag$4 = ((t_rend.bias === BEARISH) ? CHOCH : BOS);
        if (internal$5) {
          currentAlerts.internalBullishCHoCH = (tag$4 === CHOCH);
          currentAlerts.internalBullishBOS = (tag$4 === BOS);
        } else {
          currentAlerts.swingBullishCHoCH = (tag$4 === CHOCH);
          currentAlerts.swingBullishBOS = (tag$4 === BOS);
        }
        p_ivot$6.crossed = true;
        t_rend.bias = BULLISH;
        let displayCondition = (internal$5 ? (showInternalsInput && (((showInternalBullInput === ALL) || ((showInternalBullInput === BOS) && $.ne(tag$4, CHOCH))) || ((showInternalBullInput === CHOCH) && (tag$4 === CHOCH)))) : (showStructureInput && (((showSwingBullInput === ALL) || ((showSwingBullInput === BOS) && $.ne(tag$4, CHOCH))) || ((showSwingBullInput === CHOCH) && (tag$4 === CHOCH)))));
        if (displayCondition) {
          drawStructure($c.child(55), p_ivot$6, tag$4, bullishColor, lineStyle$2, label.style_label_down, labelSize$2);
        }
        if (((internal$5 && showInternalOrderBlocksInput) || (!(internal$5) && showSwingOrderBlocksInput))) {
          storeOrdeBlock($c.child(56), p_ivot$6, internal$5, BULLISH);
        }
      }
      p_ivot$6 = (internal$5 ? internalLow.v : swingLow.v);
      extraCondition = (internal$5 ? ($.ne(internalLow.v.currentLevel, swingLow.v.currentLevel) && bearishBar.v) : true);
      let bearishColor = ((styleInput === MONOCHROME) ? MONO_BEARISH : (internal$5 ? internalBearColorInput : swingBearColorInput));
      let $result = NaN;
      if (((ta.crossunder($c.state(57), $.close, p_ivot$6.currentLevel) && !(p_ivot$6.crossed)) && extraCondition)) {
        let tag$5 = ((t_rend.bias === BULLISH) ? CHOCH : BOS);
        if (internal$5) {
          currentAlerts.internalBearishCHoCH = (tag$5 === CHOCH);
          currentAlerts.internalBearishBOS = (tag$5 === BOS);
        } else {
          currentAlerts.swingBearishCHoCH = (tag$5 === CHOCH);
          currentAlerts.swingBearishBOS = (tag$5 === BOS);
        }
        p_ivot$6.crossed = true;
        t_rend.bias = BEARISH;
        let displayCondition$2 = (internal$5 ? (showInternalsInput && (((showInternalBearInput === ALL) || ((showInternalBearInput === BOS) && $.ne(tag$5, CHOCH))) || ((showInternalBearInput === CHOCH) && (tag$5 === CHOCH)))) : (showStructureInput && (((showSwingBearInput === ALL) || ((showSwingBearInput === BOS) && $.ne(tag$5, CHOCH))) || ((showSwingBearInput === CHOCH) && (tag$5 === CHOCH)))));
        if (displayCondition$2) {
          drawStructure($c.child(58), p_ivot$6, tag$5, bearishColor, lineStyle$2, label.style_label_up, labelSize$2);
        }
        if (((internal$5 && showInternalOrderBlocksInput) || (!(internal$5) && showSwingOrderBlocksInput))) {
          $result = storeOrdeBlock($c.child(59), p_ivot$6, internal$5, BEARISH);
        }
      }
      return $result;
    }
    function fairValueGapBox($c, leftTime, rightTime, topPrice, bottomPrice, boxColor) {
      return box.new(chart.point.new(leftTime, NaN, topPrice), chart.point.new((rightTime + (fairValueGapsExtendInput * ($.time - $.series("time", 1)))), NaN, bottomPrice), $.named({ xloc: "bar_time", border_color: boxColor, bgcolor: boxColor }));
    }
    function deleteFairValueGaps($c) {
      let $result = NaN;
      for (const [index$5, eachFairValueGap] of $.entries(fairValueGaps.v)) {
        if (((($.low < eachFairValueGap.bottom) && (eachFairValueGap.bias === BULLISH)) || (($.high > eachFairValueGap.top) && (eachFairValueGap.bias === BEARISH)))) {
          $.method(eachFairValueGap.topBox, "delete", null, []);
          $.method(eachFairValueGap.bottomBox, "delete", null, []);
          $result = $.method(fairValueGaps.v, "remove", null, [index$5]);
        }
      }
      return $result;
    }
    function drawFairValueGaps($c) {
      let [lastClose, lastOpen, lastTime, currentHigh, currentLow, currentTime, last2High, last2Low] = $.tuple($.security($c.state(60), $.syminfo.tickerid, fairValueGapsTimeframeInput, ($c) => ([$.series("close", 1), $.series("open", 1), $.series("time", 1), $.series("high", 0), $.series("low", 0), $.series("time", 0), $.series("high", 2), $.series("low", 2)]), undefined, "lookahead_on", false));
      let barDeltaPercent = ((lastClose - lastOpen) / (lastOpen * 100));
      let newTimeframe = timeframe.change(fairValueGapsTimeframeInput);
      let threshold = (fairValueGapsThresholdInput ? ((ta.cum($c.state(61), math.abs((newTimeframe ? barDeltaPercent : 0))) / $.bar_index) * 2) : 0);
      let bullishFairValueGap = ((((currentLow > last2High) && (lastClose > last2High)) && (barDeltaPercent > threshold)) && newTimeframe);
      let bearishFairValueGap = ((((currentHigh < last2Low) && (lastClose < last2Low)) && (-(barDeltaPercent) > threshold)) && newTimeframe);
      if (bullishFairValueGap) {
        currentAlerts.bullishFairValueGap = true;
        $.method(fairValueGaps.v, "unshift", null, [{ __type: "fairValueGap", top: currentLow, bottom: last2High, bias: BULLISH, topBox: fairValueGapBox($c.child(62), lastTime, currentTime, currentLow, math.avg(currentLow, last2High), fairValueGapBullishColor.v), bottomBox: fairValueGapBox($c.child(63), lastTime, currentTime, math.avg(currentLow, last2High), last2High, fairValueGapBullishColor.v) }]);
      }
      let $result = NaN;
      if (bearishFairValueGap) {
        currentAlerts.bearishFairValueGap = true;
        $result = $.method(fairValueGaps.v, "unshift", null, [{ __type: "fairValueGap", top: currentHigh, bottom: last2Low, bias: BEARISH, topBox: fairValueGapBox($c.child(64), lastTime, currentTime, currentHigh, math.avg(currentHigh, last2Low), fairValueGapBearishColor.v), bottomBox: fairValueGapBox($c.child(65), lastTime, currentTime, math.avg(currentHigh, last2Low), last2Low, fairValueGapBearishColor.v) }]);
      }
      return $result;
    }
    function getStyle($c, style) {
      let $result = NaN;
      const $v3 = style;
      if ($v3 === SOLID) {
        $result = line.style_solid;
      } else if ($v3 === DASHED) {
        $result = line.style_dashed;
      } else if ($v3 === DOTTED) {
        $result = line.style_dotted;
      }
      return $result;
    }
    function drawLevels($c, timeframe_, sameTimeframe, style$2, levelColor) {
      let [topLevel, bottomLevel, leftTime$2, rightTime$2] = $.tuple($.security($c.state(66), $.syminfo.tickerid, timeframe_, ($c) => ([$.series("high", 1), $.series("low", 1), $.series("time", 1), $.time]), undefined, "lookahead_on", false));
      let parsedTop = (sameTimeframe ? $.high : topLevel);
      let parsedBottom = (sameTimeframe ? $.low : bottomLevel);
      let parsedLeftTime = (sameTimeframe ? $.time : leftTime$2);
      let parsedRightTime = (sameTimeframe ? $.time : rightTime$2);
      let parsedTopTime = $.time;
      let parsedBottomTime = $.time;
      if (!(sameTimeframe)) {
        let leftIndex = $.method(times.v, "binary_search_rightmost", null, [parsedLeftTime]);
        let rightIndex = $.method(times.v, "binary_search_rightmost", null, [parsedRightTime]);
        let timeArray = $.method(times.v, "slice", null, [leftIndex, rightIndex]);
        let topArray = $.method(highs.v, "slice", null, [leftIndex, rightIndex]);
        let bottomArray = $.method(lows.v, "slice", null, [leftIndex, rightIndex]);
        parsedTopTime = (($.method(timeArray, "size", null, []) > 0) ? $.method(timeArray, "get", null, [$.method(topArray, "indexof", null, [$.method(topArray, "max", null, [])])]) : initialTime.v);
        parsedBottomTime = (($.method(timeArray, "size", null, []) > 0) ? $.method(timeArray, "get", null, [$.method(bottomArray, "indexof", null, [$.method(bottomArray, "min", null, [])])]) : initialTime.v);
      }
      const topLine = $c.cell(67);
      if (!topLine.ready) {
        topLine.set(line.new(NaN, NaN, NaN, NaN, $.named({ xloc: "bar_time", color: levelColor, style: getStyle($c.child(68), style$2) })));
      }
      const bottomLine = $c.cell(69);
      if (!bottomLine.ready) {
        bottomLine.set(line.new(NaN, NaN, NaN, NaN, $.named({ xloc: "bar_time", color: levelColor, style: getStyle($c.child(70), style$2) })));
      }
      const topLabel = $c.cell(71);
      if (!topLabel.ready) {
        topLabel.set(label.new(NaN, NaN, $.named({ xloc: "bar_time", text: str.format("P{0}H", timeframe_), color: (NaN), textcolor: levelColor, size: "small", style: label.style_label_left })));
      }
      const bottomLabel = $c.cell(72);
      if (!bottomLabel.ready) {
        bottomLabel.set(label.new(NaN, NaN, $.named({ xloc: "bar_time", text: str.format("P{0}L", timeframe_), color: (NaN), textcolor: levelColor, size: "small", style: label.style_label_left })));
      }
      $.method(topLine.v, "set_first_point", null, [chart.point.new(parsedTopTime, NaN, parsedTop)]);
      $.method(topLine.v, "set_second_point", null, [chart.point.new(($.last_bar_time + (20 * ($.time - $.series("time", 1)))), NaN, parsedTop)]);
      $.method(topLabel.v, "set_point", null, [chart.point.new(($.last_bar_time + (20 * ($.time - $.series("time", 1)))), NaN, parsedTop)]);
      $.method(bottomLine.v, "set_first_point", null, [chart.point.new(parsedBottomTime, NaN, parsedBottom)]);
      $.method(bottomLine.v, "set_second_point", null, [chart.point.new(($.last_bar_time + (20 * ($.time - $.series("time", 1)))), NaN, parsedBottom)]);
      return $.method(bottomLabel.v, "set_point", null, [chart.point.new(($.last_bar_time + (20 * ($.time - $.series("time", 1)))), NaN, parsedBottom)]);
    }
    function higherTimeframe($c, timeframe_$2) {
      return (timeframe.in_seconds() > timeframe.in_seconds(timeframe_$2));
    }
    function updateTrailingExtremes($c) {
      trailing.v.top = math.max($.high, trailing.v.top);
      trailing.v.lastTopTime = ((trailing.v.top === $.high) ? $.time : trailing.v.lastTopTime);
      trailing.v.bottom = math.min($.low, trailing.v.bottom);
      let $result = NaN;
      trailing.v.lastBottomTime = ((trailing.v.bottom === $.low) ? $.time : trailing.v.lastBottomTime);
      $result = trailing.v.lastBottomTime;
      return $result;
    }
    function drawHighLowSwings($c) {
      const topLine$2 = $c.cell(73);
      if (!topLine$2.ready) {
        topLine$2.set(line.new(NaN, NaN, NaN, NaN, $.named({ color: swingBearishColor.v, xloc: "bar_time" })));
      }
      const bottomLine$2 = $c.cell(74);
      if (!bottomLine$2.ready) {
        bottomLine$2.set(line.new(NaN, NaN, NaN, NaN, $.named({ color: swingBullishColor.v, xloc: "bar_time" })));
      }
      const topLabel$2 = $c.cell(75);
      if (!topLabel$2.ready) {
        topLabel$2.set(label.new(NaN, NaN, $.named({ color: (NaN), textcolor: swingBearishColor.v, xloc: "bar_time", style: label.style_label_down, size: "tiny" })));
      }
      const bottomLabel$2 = $c.cell(76);
      if (!bottomLabel$2.ready) {
        bottomLabel$2.set(label.new(NaN, NaN, $.named({ color: (NaN), textcolor: swingBullishColor.v, xloc: "bar_time", style: label.style_label_up, size: "tiny" })));
      }
      let rightTimeBar = ($.last_bar_time + (20 * ($.time - $.series("time", 1))));
      $.method(topLine$2.v, "set_first_point", null, [chart.point.new(trailing.v.lastTopTime, NaN, trailing.v.top)]);
      $.method(topLine$2.v, "set_second_point", null, [chart.point.new(rightTimeBar, NaN, trailing.v.top)]);
      $.method(topLabel$2.v, "set_point", null, [chart.point.new(rightTimeBar, NaN, trailing.v.top)]);
      $.method(topLabel$2.v, "set_text", null, [((swingTrend.v.bias === BEARISH) ? "Strong High" : "Weak High")]);
      $.method(bottomLine$2.v, "set_first_point", null, [chart.point.new(trailing.v.lastBottomTime, NaN, trailing.v.bottom)]);
      $.method(bottomLine$2.v, "set_second_point", null, [chart.point.new(rightTimeBar, NaN, trailing.v.bottom)]);
      $.method(bottomLabel$2.v, "set_point", null, [chart.point.new(rightTimeBar, NaN, trailing.v.bottom)]);
      return $.method(bottomLabel$2.v, "set_text", null, [((swingTrend.v.bias === BULLISH) ? "Strong Low" : "Weak Low")]);
    }
    function drawZone($c, labelLevel, labelIndex, top, bottom, tag$6, zoneColor, style$3) {
      const l_abel$3 = $c.cell(77);
      if (!l_abel$3.ready) {
        l_abel$3.set(label.new(NaN, NaN, $.named({ text: tag$6, color: (NaN), textcolor: zoneColor, style: style$3, size: "small" })));
      }
      const b_ox$2 = $c.cell(78);
      if (!b_ox$2.ready) {
        b_ox$2.set(box.new(NaN, NaN, NaN, NaN, $.named({ bgcolor: color.new(zoneColor, 80), border_color: (NaN), xloc: "bar_time" })));
      }
      $.method(b_ox$2.v, "set_top_left_point", null, [chart.point.new(trailing.v.barTime, NaN, top)]);
      $.method(b_ox$2.v, "set_bottom_right_point", null, [chart.point.new($.last_bar_time, NaN, bottom)]);
      return $.method(l_abel$3.v, "set_point", null, [chart.point.new(NaN, labelIndex, labelLevel)]);
    }
    function drawPremiumDiscountZones($c) {
      drawZone($c.child(79), trailing.v.top, math.round((0.5 * (trailing.v.barIndex + $.last_bar_index))), trailing.v.top, ((0.95 * trailing.v.top) + (0.05 * trailing.v.bottom)), "Premium", premiumZoneColor.v, label.style_label_down);
      let equilibriumLevel = math.avg(trailing.v.top, trailing.v.bottom);
      drawZone($c.child(80), equilibriumLevel, $.last_bar_index, ((0.525 * trailing.v.top) + (0.475 * trailing.v.bottom)), ((0.525 * trailing.v.bottom) + (0.475 * trailing.v.top)), "Equilibrium", equilibriumZoneColorInput, label.style_label_left);
      return drawZone($c.child(81), trailing.v.bottom, math.round((0.5 * (trailing.v.barIndex + $.last_bar_index))), ((0.95 * trailing.v.bottom) + (0.05 * trailing.v.top)), trailing.v.bottom, "Discount", discountZoneColor.v, label.style_label_up);
    }
    let parsedOpen = (showTrendInput ? $.open : NaN);
    let candleColor = ((internalTrend.v.bias === BULLISH) ? swingBullishColor.v : swingBearishColor.v);
    $.plotcandle(82, parsedOpen, $.high, $.low, $.close, undefined, candleColor);
    if ((showHighLowSwingsInput || showPremiumDiscountZonesInput)) {
      updateTrailingExtremes($c.child(83));
      if (showHighLowSwingsInput) {
        drawHighLowSwings($c.child(84));
      }
      if (showPremiumDiscountZonesInput) {
        drawPremiumDiscountZones($c.child(85));
      }
    }
    if (showFairValueGapsInput) {
      deleteFairValueGaps($c.child(86));
    }
    getCurrentStructure($c.child(87), swingsLengthInput, false);
    getCurrentStructure($c.child(88), 5, false, true);
    if (showEqualHighsLowsInput) {
      getCurrentStructure($c.child(89), equalHighsLowsLengthInput, true);
    }
    if (((showInternalsInput || showInternalOrderBlocksInput) || showTrendInput)) {
      displayStructure($c.child(90), true);
    }
    if (((showStructureInput || showSwingOrderBlocksInput) || showHighLowSwingsInput)) {
      displayStructure($c.child(91));
    }
    if (showInternalOrderBlocksInput) {
      deleteOrderBlocks($c.child(92), true);
    }
    if (showSwingOrderBlocksInput) {
      deleteOrderBlocks($c.child(93));
    }
    if (showFairValueGapsInput) {
      drawFairValueGaps($c.child(94));
    }
    if (($.barstate.islastconfirmedhistory || $.barstate.islast)) {
      if (showInternalOrderBlocksInput) {
        drawOrderBlocks($c.child(95), true);
      }
      if (showSwingOrderBlocksInput) {
        drawOrderBlocks($c.child(96));
      }
    }
    lastBarIndex.set(currentBarIndex.v);
    currentBarIndex.set($.bar_index);
    let newBar = $.ne(currentBarIndex.v, lastBarIndex.v);
    if (($.barstate.islastconfirmedhistory || ($.barstate.isrealtime && newBar))) {
      if ((showDailyLevelsInput && !(higherTimeframe($c.child(97), "D")))) {
        drawLevels($c.child(98), "D", timeframe.isdaily, dailyLevelsStyleInput, dailyLevelsColorInput);
      }
      if ((showWeeklyLevelsInput && !(higherTimeframe($c.child(99), "W")))) {
        drawLevels($c.child(100), "W", timeframe.isweekly, weeklyLevelsStyleInput, weeklyLevelsColorInput);
      }
      if ((showMonthlyLevelsInput && !(higherTimeframe($c.child(101), "M")))) {
        drawLevels($c.child(102), "M", timeframe.ismonthly, monthlyLevelsStyleInput, monthlyLevelsColorInput);
      }
    }
    $.alertcondition(currentAlerts.internalBullishBOS, "Internal Bullish BOS", "Internal Bullish BOS formed");
    $.alertcondition(currentAlerts.internalBullishCHoCH, "Internal Bullish CHoCH", "Internal Bullish CHoCH formed");
    $.alertcondition(currentAlerts.internalBearishBOS, "Internal Bearish BOS", "Internal Bearish BOS formed");
    $.alertcondition(currentAlerts.internalBearishCHoCH, "Internal Bearish CHoCH", "Internal Bearish CHoCH formed");
    $.alertcondition(currentAlerts.swingBullishBOS, "Bullish BOS", "Internal Bullish BOS formed");
    $.alertcondition(currentAlerts.swingBullishCHoCH, "Bullish CHoCH", "Internal Bullish CHoCH formed");
    $.alertcondition(currentAlerts.swingBearishBOS, "Bearish BOS", "Bearish BOS formed");
    $.alertcondition(currentAlerts.swingBearishCHoCH, "Bearish CHoCH", "Bearish CHoCH formed");
    $.alertcondition(currentAlerts.internalBullishOrderBlock, "Bullish Internal OB Breakout", "Price broke bullish internal OB");
    $.alertcondition(currentAlerts.internalBearishOrderBlock, "Bearish Internal OB Breakout", "Price broke bearish internal OB");
    $.alertcondition(currentAlerts.swingBullishOrderBlock, "Bullish Swing OB Breakout", "Price broke bullish swing OB");
    $.alertcondition(currentAlerts.swingBearishOrderBlock, "Bearish Swing OB Breakout", "Price broke bearish swing OB");
    $.alertcondition(currentAlerts.equalHighs, "Equal Highs", "Equal highs detected");
    $.alertcondition(currentAlerts.equalLows, "Equal Lows", "Equal lows detected");
    $.alertcondition(currentAlerts.bullishFairValueGap, "Bullish FVG", "Bullish FVG formed");
    $.alertcondition(currentAlerts.bearishFairValueGap, "Bearish FVG", "Bearish FVG formed");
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
