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
    let VERSION = "v6_1_23";
    $.declare("strategy", { title: "XXX", shorttitle: ("XXX " + VERSION), overlay: true, explicit_plot_zorder: true, pyramiding: 0, default_qty_type: strategy.percent_of_equity, default_qty_value: 10, calc_on_every_tick: false, process_orders_on_close: true });
    let G_SCRIPT01 = ("■ " + "SAIYAN OCC");
    let res = input.timeframe("15", "TIMEFRAME");
    let useRes = input(true, "Use Alternate Signals");
    let intRes = input(8, "Multiplier for Alernate Signals");
    let basisType = input.string("ALMA", "MA Type: ");
    let basisLen = input.int(2, "MA Period");
    let offsetSigma = input.int(5, "Offset for LSMA / Sigma for ALMA");
    let offsetALMA = input.float(0.85, "Offset for ALMA");
    let scolor = input(false, "Show coloured Bars to indicate Trend?");
    let delayOffset = input.int(0, "Delay Open/Close MA");
    let tradeType = input.string("BOTH", "What trades should be taken : ");
    let h = input(false, "Signals for Heikin Ashi Candles");
    let swing_length = input.int(10, "Swing High/Low Length");
    let history_of_demand_to_keep = input.int(20, "History To Keep");
    let box_width = input.float(2.5, "Supply/Demand Box Width");
    let show_zigzag = input.bool(false, "Show Zig Zag");
    let show_price_action_labels = input.bool(false, "Show Price Action Labels");
    let supply_color = input.color("#00000000", "Supply");
    let supply_outline_color = input.color("#00000000", "Outline");
    let demand_color = input.color("#00000000", "Demand");
    let demand_outline_color = input.color("#00000000", "Outline");
    let bos_label_color = input.color("#00000000", "BOS Label");
    let poi_label_color = input.color("#00000000", "POI Label");
    let poi_border_color = input.color("#00000000", "POI border");
    let swing_type_color = input.color("#00000000", "Price Action Label");
    let zigzag_color = input.color("#00000000", "Zig Zag");
    function f_array_add_pop($c, array_, new_value_to_add) {
      $.method(array_, "unshift", null, [array_, new_value_to_add]);
      return $.method(array_, "pop", null, [array_]);
    }
    function f_sh_sl_labels($c, array_$2, swing_type) {
      const label_text = $c.cell(0);
      if (!label_text.ready) {
        label_text.set(NaN);
      }
      let $result = NaN;
      if ((swing_type === 1)) {
        if (($.method(array_$2, "get", null, [array_$2, 0]) >= $.method(array_$2, "get", null, [array_$2, 1]))) {
          label_text.set("HH");
        } else {
          label_text.set("LH");
        }
        $result = label.new(($.bar_index - swing_length), $.method(array_$2, "get", null, [array_$2, 0]), $.named({ text: label_text.v, style: label.style_label_down, textcolor: swing_type_color, color: swing_type_color, size: "tiny" }));
      } else if ((swing_type === -(1))) {
        if (($.method(array_$2, "get", null, [array_$2, 0]) >= $.method(array_$2, "get", null, [array_$2, 1]))) {
          label_text.set("HL");
        } else {
          label_text.set("LL");
        }
        $result = label.new(($.bar_index - swing_length), $.method(array_$2, "get", null, [array_$2, 0]), $.named({ text: label_text.v, style: label.style_label_up, textcolor: swing_type_color, color: swing_type_color, size: "tiny" }));
      }
      return $result;
    }
    function f_check_overlapping($c, new_poi, box_array, atrValue) {
      let atr_threshold = (atrValue * 2);
      let okay_to_draw = true;
      for (let i = 0, $step1 = $.loopStep(i, (array.size(box_array) - 1), 1); $step1 > 0 ? i <= (array.size(box_array) - 1) : i >= (array.size(box_array) - 1); i += $step1) {
        let top = box.get_top(array.get(box_array, i));
        let bottom = box.get_bottom(array.get(box_array, i));
        let poi = ((top + bottom) / 2);
        let upper_boundary = (poi + atr_threshold);
        let lower_boundary = (poi - atr_threshold);
        if (((new_poi >= lower_boundary) && (new_poi <= upper_boundary))) {
          okay_to_draw = false;
          break;
        } else {
          okay_to_draw = true;
        }
      }
      return okay_to_draw;
    }
    function f_supply_demand($c, value_array, bn_array, box_array$2, label_array, box_type, atrValue$2) {
      let atr_buffer = (atrValue$2 * (box_width / 10));
      let box_left = array.get(bn_array, 0);
      let box_right = $.bar_index;
      const box_top = $c.cell(1);
      if (!box_top.ready) {
        box_top.set(0);
      }
      const box_bottom = $c.cell(2);
      if (!box_bottom.ready) {
        box_bottom.set(0);
      }
      const poi$2 = $c.cell(3);
      if (!poi$2.ready) {
        poi$2.set(0);
      }
      if ((box_type === 1)) {
        box_top.set(array.get(value_array, 0));
        box_bottom.set((box_top.v - atr_buffer));
        poi$2.set(((box_top.v + box_bottom.v) / 2));
      } else if ((box_type === -(1))) {
        box_bottom.set(array.get(value_array, 0));
        box_top.set((box_bottom.v + atr_buffer));
        poi$2.set(((box_top.v + box_bottom.v) / 2));
      }
      let okay_to_draw$2 = f_check_overlapping($c.child(4), poi$2.v, box_array$2, atrValue$2);
      let $result = NaN;
      if (((box_type === 1) && okay_to_draw$2)) {
        box.delete(array.get(box_array$2, (array.size(box_array$2) - 1)));
        f_array_add_pop($c.child(5), box_array$2, box.new($.named({ left: box_left, top: box_top.v, right: box_right, bottom: box_bottom.v, border_color: supply_outline_color, bgcolor: supply_color, extend: "right", text: "SUPPLY", text_halign: "align_center", text_valign: "align_center", text_color: poi_label_color, text_size: "small", xloc: "bar_index" })));
        box.delete(array.get(label_array, (array.size(label_array) - 1)));
        $result = f_array_add_pop($c.child(6), label_array, box.new($.named({ left: box_left, top: poi$2.v, right: box_right, bottom: poi$2.v, border_color: poi_border_color, bgcolor: poi_border_color, extend: "right", text: "POI", text_halign: "align_left", text_valign: "align_center", text_color: poi_label_color, text_size: "small", xloc: "bar_index" })));
      } else if (((box_type === -(1)) && okay_to_draw$2)) {
        box.delete(array.get(box_array$2, (array.size(box_array$2) - 1)));
        f_array_add_pop($c.child(7), box_array$2, box.new($.named({ left: box_left, top: box_top.v, right: box_right, bottom: box_bottom.v, border_color: demand_outline_color, bgcolor: demand_color, extend: "right", text: "DEMAND", text_halign: "align_center", text_valign: "align_center", text_color: poi_label_color, text_size: "small", xloc: "bar_index" })));
        box.delete(array.get(label_array, (array.size(label_array) - 1)));
        $result = f_array_add_pop($c.child(8), label_array, box.new($.named({ left: box_left, top: poi$2.v, right: box_right, bottom: poi$2.v, border_color: poi_border_color, bgcolor: poi_border_color, extend: "right", text: "POI", text_halign: "align_left", text_valign: "align_center", text_color: poi_label_color, text_size: "small", xloc: "bar_index" })));
      }
      return $result;
    }
    function f_sd_to_bos($c, box_array$3, bos_array, label_array$2, zone_type) {
      if ((zone_type === 1)) {
        for (let i$2 = 0, $step2 = $.loopStep(i$2, (array.size(box_array$3) - 1), 1); $step2 > 0 ? i$2 <= (array.size(box_array$3) - 1) : i$2 >= (array.size(box_array$3) - 1); i$2 += $step2) {
          let level_to_break = box.get_top(array.get(box_array$3, i$2));
          if (($.close >= level_to_break)) {
            let copied_box = box.copy(array.get(box_array$3, i$2));
            f_array_add_pop($c.child(9), bos_array, copied_box);
            let mid = ((box.get_top(array.get(box_array$3, i$2)) + box.get_bottom(array.get(box_array$3, i$2))) / 2);
            box.set_top(array.get(bos_array, 0), mid);
            box.set_bottom(array.get(bos_array, 0), mid);
            box.set_extend(array.get(bos_array, 0), "none");
            box.set_right(array.get(bos_array, 0), $.bar_index);
            box.set_text(array.get(bos_array, 0), "BOS");
            box.set_text_color(array.get(bos_array, 0), bos_label_color);
            box.set_text_size(array.get(bos_array, 0), "small");
            box.set_text_halign(array.get(bos_array, 0), "align_center");
            box.set_text_valign(array.get(bos_array, 0), "align_center");
            box.delete(array.get(box_array$3, i$2));
            box.delete(array.get(label_array$2, i$2));
          }
        }
      }
      let $result = NaN;
      if ((zone_type === -(1))) {
        for (let i$3 = 0, $step3 = $.loopStep(i$3, (array.size(box_array$3) - 1), 1); $step3 > 0 ? i$3 <= (array.size(box_array$3) - 1) : i$3 >= (array.size(box_array$3) - 1); i$3 += $step3) {
          let level_to_break$2 = box.get_bottom(array.get(box_array$3, i$3));
          if (($.close <= level_to_break$2)) {
            let copied_box$2 = box.copy(array.get(box_array$3, i$3));
            f_array_add_pop($c.child(10), bos_array, copied_box$2);
            let mid$2 = ((box.get_top(array.get(box_array$3, i$3)) + box.get_bottom(array.get(box_array$3, i$3))) / 2);
            box.set_top(array.get(bos_array, 0), mid$2);
            box.set_bottom(array.get(bos_array, 0), mid$2);
            box.set_extend(array.get(bos_array, 0), "none");
            box.set_right(array.get(bos_array, 0), $.bar_index);
            box.set_text(array.get(bos_array, 0), "BOS");
            box.set_text_color(array.get(bos_array, 0), bos_label_color);
            box.set_text_size(array.get(bos_array, 0), "small");
            box.set_text_halign(array.get(bos_array, 0), "align_center");
            box.set_text_valign(array.get(bos_array, 0), "align_center");
            box.delete(array.get(box_array$3, i$3));
            $result = box.delete(array.get(label_array$2, i$3));
          }
        }
      }
      return $result;
    }
    function f_extend_box_endpoint($c, box_array$4) {
      let $result = NaN;
      for (let i$4 = 0, $step4 = $.loopStep(i$4, (array.size(box_array$4) - 1), 1); $step4 > 0 ? i$4 <= (array.size(box_array$4) - 1) : i$4 >= (array.size(box_array$4) - 1); i$4 += $step4) {
        $result = box.set_right(array.get(box_array$4, i$4), ($.bar_index + 100));
      }
      return $result;
    }
    let stratRes = (timeframe.ismonthly ? str.tostring((timeframe.multiplier * intRes), "###M") : (timeframe.isweekly ? str.tostring((timeframe.multiplier * intRes), "###W") : (timeframe.isdaily ? str.tostring((timeframe.multiplier * intRes), "###D") : (timeframe.isintraday ? str.tostring((timeframe.multiplier * intRes), "####") : "60"))));
    let src = (h ? $.security($c.state(11), $.syminfo.tickerid, timeframe.period, ($c) => ($.close), undefined, "lookahead_off", false) : $.close);
    let atrValue$3 = ta.atr($c.state(12), 50);
    let swing_high = ta.pivothigh($c.state(13), $.high, swing_length, swing_length);
    let swing_low = ta.pivotlow($c.state(14), $.low, swing_length, swing_length);
    const swing_high_values = $c.cell(15);
    if (!swing_high_values.ready) {
      swing_high_values.set(array.new_float(5, 0));
    }
    const swing_low_values = $c.cell(16);
    if (!swing_low_values.ready) {
      swing_low_values.set(array.new_float(5, 0));
    }
    const swing_high_bns = $c.cell(17);
    if (!swing_high_bns.ready) {
      swing_high_bns.set(array.new_int(5, 0));
    }
    const swing_low_bns = $c.cell(18);
    if (!swing_low_bns.ready) {
      swing_low_bns.set(array.new_int(5, 0));
    }
    const current_supply_box = $c.cell(19);
    if (!current_supply_box.ready) {
      current_supply_box.set(array.new_box(history_of_demand_to_keep, NaN));
    }
    const current_demand_box = $c.cell(20);
    if (!current_demand_box.ready) {
      current_demand_box.set(array.new_box(history_of_demand_to_keep, NaN));
    }
    const current_supply_poi = $c.cell(21);
    if (!current_supply_poi.ready) {
      current_supply_poi.set(array.new_box(history_of_demand_to_keep, NaN));
    }
    const current_demand_poi = $c.cell(22);
    if (!current_demand_poi.ready) {
      current_demand_poi.set(array.new_box(history_of_demand_to_keep, NaN));
    }
    const supply_bos = $c.cell(23);
    if (!supply_bos.ready) {
      supply_bos.set(array.new_box(5, NaN));
    }
    const demand_bos = $c.cell(24);
    if (!demand_bos.ready) {
      demand_bos.set(array.new_box(5, NaN));
    }
    if (!($.na(swing_high))) {
      f_array_add_pop($c.child(25), swing_high_values.v, swing_high);
      f_array_add_pop($c.child(27), swing_high_bns.v, $c.past(26, $.bar_index, swing_length));
      if (show_price_action_labels) {
        f_sh_sl_labels($c.child(28), swing_high_values.v, 1);
      }
      f_supply_demand($c.child(29), swing_high_values.v, swing_high_bns.v, current_supply_box.v, current_supply_poi.v, 1, atrValue$3);
    } else if (!($.na(swing_low))) {
      f_array_add_pop($c.child(30), swing_low_values.v, swing_low);
      f_array_add_pop($c.child(32), swing_low_bns.v, $c.past(31, $.bar_index, swing_length));
      if (show_price_action_labels) {
        f_sh_sl_labels($c.child(33), swing_low_values.v, -(1));
      }
      f_supply_demand($c.child(34), swing_low_values.v, swing_low_bns.v, current_demand_box.v, current_demand_poi.v, -(1), atrValue$3);
    }
    f_sd_to_bos($c.child(35), current_supply_box.v, supply_bos.v, current_supply_poi.v, 1);
    f_sd_to_bos($c.child(36), current_demand_box.v, demand_bos.v, current_demand_poi.v, -(1));
    f_extend_box_endpoint($c.child(37), current_supply_box.v);
    f_extend_box_endpoint($c.child(38), current_demand_box.v);
    let channelBal = input.bool(false, "Channel Balance");
    function lr_slope($c, _src, _len) {
      const _src$h = $c.hist(39);
      _src$h.set(_src);
      let x = 0;
      let y = 0;
      let x2 = 0;
      let xy = 0;
      for (let i$5 = 0, $step5 = $.loopStep(i$5, (_len - 1), 1); $step5 > 0 ? i$5 <= (_len - 1) : i$5 >= (_len - 1); i$5 += $step5) {
        let val = _src$h.past(_src, i$5);
        let per = (i$5 + 1);
        x = x + (per);
        y = y + (val);
        x2 = x2 + ((per * per));
        xy = xy + ((val * per));
      }
      let _slp = (((_len * xy) - (x * y)) / ((_len * x2) - (x * x)));
      let _avg = (y / _len);
      let _int = ((_avg - ((_slp * x) / _len)) + _slp);
      return [_slp, _avg, _int];
    }
    function lr_dev($c, _src$2, _len$2, _slp$2, _avg$2, _int$2) {
      const _src$2$h = $c.hist(40);
      _src$2$h.set(_src$2);
      let upDev = 0;
      let dnDev = 0;
      let val$2 = _int$2;
      for (let j = 0, $step6 = $.loopStep(j, (_len$2 - 1), 1); $step6 > 0 ? j <= (_len$2 - 1) : j >= (_len$2 - 1); j += $step6) {
        let price = ($.series("high", j) - val$2);
        if ((price > upDev)) {
          upDev = price;
        }
        price = (val$2 - $.series("low", j));
        if ((price > dnDev)) {
          dnDev = price;
        }
        price = _src$2$h.past(_src$2, j);
        val$2 = val$2 + (_slp$2);
      }
      return [upDev, dnDev];
    }
    let [, upperKC1, lowerKC1] = $.tuple(ta.kc($c.state(41), $.close, 80, 10.5));
    let [, upperKC2, lowerKC2] = $.tuple(ta.kc($c.state(42), $.close, 80, 9.5));
    let [, upperKC3, lowerKC3] = $.tuple(ta.kc($c.state(43), $.close, 80, 8));
    let [, upperKC4, lowerKC4] = $.tuple(ta.kc($c.state(44), $.close, 80, 3));
    let barsL = 10;
    let barsR = 10;
    let pivotHigh = $.fixnan($c.state(45), $c.past(47, ta.pivothigh($c.state(46), barsL, barsR), 1));
    let pivotLow = $.fixnan($c.state(48), $c.past(50, ta.pivotlow($c.state(49), barsL, barsR), 1));
    let source = $.close;
    let period = 150;
    let [s, a, i$6] = $.tuple(lr_slope($c.child(51), source, period));
    let [upDev$2, dnDev$2] = $.tuple(lr_dev($c.child(52), source, period, s, a, i$6));
    let y1 = ($.low - (ta.atr($c.state(53), 30) * 2));
    let y1B = ($.low - ta.atr($c.state(54), 30));
    let y2 = ($.high + (ta.atr($c.state(55), 30) * 2));
    let y2B = ($.high + ta.atr($c.state(56), 30));
    let x1 = (($.bar_index - period) + 1);
    let _y1 = (i$6 + (s * (period - 1)));
    let x2$2 = $.bar_index;
    let _y2 = i$6;
    function get_line_style($c, style) {
      let $result = NaN;
      let $v7 = NaN;
      const $v8 = style;
      if ($v8 === "???") {
        $v7 = line.style_solid;
      } else if ($v8 === "----") {
        $v7 = line.style_dashed;
      } else if ($v8 === "    ") {
        $v7 = line.style_dotted;
      }
      let out = $v7;
      $result = out;
      return $result;
    }
    function get_coordinates($c, condition, top$2, btm, ob_val) {
      const ob_top = $c.cell(57);
      if (!ob_top.ready) {
        ob_top.set(array.new_float(0));
      }
      const ob_btm = $c.cell(58);
      if (!ob_btm.ready) {
        ob_btm.set(array.new_float(0));
      }
      const ob_avg = $c.cell(59);
      if (!ob_avg.ready) {
        ob_avg.set(array.new_float(0));
      }
      const ob_left = $c.cell(60);
      if (!ob_left.ready) {
        ob_left.set(array.new_int(0));
      }
      let ob = NaN;
      if (condition) {
        let avg = math.avg(top$2, btm);
        array.unshift(ob_top.v, top$2);
        array.unshift(ob_btm.v, btm);
        array.unshift(ob_avg.v, avg);
        ob = ob_val;
      }
      return [ob_top.v, ob_btm.v, ob_avg.v, ob_left.v, ob];
    }
    function remove_mitigated($c, ob_top$2, ob_btm$2, ob_left$2, ob_avg$2, target, bull) {
      let mitigated = false;
      let target_array = (bull ? ob_btm$2 : ob_top$2);
      for (const element of $.iterate(target_array)) {
        let idx = array.indexof(target_array, element);
        if ((bull ? (target < element) : (target > element))) {
          mitigated = true;
          array.remove(ob_top$2, idx);
          array.remove(ob_btm$2, idx);
          array.remove(ob_avg$2, idx);
          array.remove(ob_left$2, idx);
        }
      }
      return mitigated;
    }
    function set_order_blocks($c, ob_top$3, ob_btm$3, ob_left$3, ob_avg$3, ext_last, bg_css, border_css, lvl_css) {
      const ob_box = $c.cell(61);
      if (!ob_box.ready) {
        ob_box.set(array.new_box(0));
      }
      let $result = NaN;
      const ob_lvl = $c.cell(62);
      if (!ob_lvl.ready) {
        ob_lvl.set(array.new_line(0));
      }
      $result = ob_lvl.v;
      return $result;
    }
    const os = $c.cell(63);
    if (!os.ready) {
      os.set(0);
    }
    const target_bull = $c.cell(64);
    if (!target_bull.ready) {
      target_bull.set(0);
    }
    const target_bear = $c.cell(65);
    if (!target_bear.ready) {
      target_bear.set(0);
    }
    function rp_security($c, _symbol, _res, _src$3) {
      const _src$3$h = $c.hist(66);
      _src$3$h.set(_src$3);
      return $.security($c.state(67), _symbol, _res, ($c) => (_src$3$h.past(_src$3, ($.barstate.isrealtime ? 1 : 0))), undefined, undefined, true);
    }
    let htfHigh = rp_security($c.child(68), $.syminfo.tickerid, res, $.high);
    let htfLow = rp_security($c.child(69), $.syminfo.tickerid, res, $.low);
    function smoothrng($c, x$2, t, m) {
      const x$2$h = $c.hist(70);
      x$2$h.set(x$2);
      let wper = ((t * 2) - 1);
      let avrng = ta.ema($c.state(71), math.abs((x$2 - x$2$h.past(x$2, 1))), t);
      let $result = NaN;
      let smoothrng$2 = (ta.ema($c.state(72), avrng, wper) * m);
      $result = smoothrng$2;
      return $result;
    }
    function rngfilt($c, x$3, r) {
      const rngfilt$2$h = $c.hist(73);
      let rngfilt$2 = rngfilt$2$h.set(x$3);
      let $result = NaN;
      rngfilt$2 = rngfilt$2$h.set(((x$3 > $.nz(rngfilt$2$h.past(rngfilt$2, 1))) ? (((x$3 - r) < $.nz(rngfilt$2$h.past(rngfilt$2, 1))) ? $.nz(rngfilt$2$h.past(rngfilt$2, 1)) : (x$3 - r)) : (((x$3 + r) > $.nz(rngfilt$2$h.past(rngfilt$2, 1))) ? $.nz(rngfilt$2$h.past(rngfilt$2, 1)) : (x$3 + r))));
      $result = rngfilt$2;
      return $result;
    }
    function percWidth($c, len, perc) {
      return (((ta.highest($c.state(74), len) - ta.lowest($c.state(75), len)) * perc) / 100);
    }
    function securityNoRep($c, sym, res$2, src$2) {
      return $.security($c.state(76), sym, res$2, ($c) => (src$2), "gaps_off", "lookahead_on", true);
    }
    function swingPoints($c, prd) {
      let pivHi = ta.pivothigh($c.state(77), prd, prd);
      let pivLo = ta.pivotlow($c.state(78), prd, prd);
      let last_pivHi = ta.valuewhen($c.state(79), pivHi, pivHi, 1);
      let last_pivLo = ta.valuewhen($c.state(80), pivLo, pivLo, 1);
      let hh = ((pivHi && (pivHi > last_pivHi)) ? pivHi : NaN);
      let lh = ((pivHi && (pivHi < last_pivHi)) ? pivHi : NaN);
      let hl = ((pivLo && (pivLo > last_pivLo)) ? pivLo : NaN);
      let ll = ((pivLo && (pivLo < last_pivLo)) ? pivLo : NaN);
      return [hh, lh, hl, ll];
    }
    function f_chartTfInMinutes($c) {
      let $result = NaN;
      let _resInMinutes = (timeframe.multiplier * (timeframe.isseconds ? 1 : (timeframe.isminutes ? 1 : (timeframe.isdaily ? (60 * 24) : (timeframe.isweekly ? ((60 * 24) * 7) : (timeframe.ismonthly ? ((60 * 24) * 30.4375) : NaN))))));
      $result = _resInMinutes;
      return $result;
    }
    function f_kc($c, src$3, len$2, sensitivity) {
      let basis = ta.sma($c.state(81), src$3, len$2);
      let span = ta.atr($c.state(82), len$2);
      return [(basis + (span * sensitivity)), (basis - (span * sensitivity))];
    }
    function wavetrend($c, src$4, chlLen, avgLen) {
      let esa = ta.ema($c.state(83), src$4, chlLen);
      let d = ta.ema($c.state(84), math.abs((src$4 - esa)), chlLen);
      let ci = ((src$4 - esa) / (0.015 * d));
      let wt1 = ta.ema($c.state(85), ci, avgLen);
      let wt2 = ta.sma($c.state(86), wt1, 3);
      return [wt1, wt2];
    }
    function f_top_fractal($c, _src$4) {
      const _src$4$h = $c.hist(87);
      _src$4$h.set(_src$4);
      return ((((_src$4$h.past(_src$4, 4) < _src$4$h.past(_src$4, 2)) && (_src$4$h.past(_src$4, 3) < _src$4$h.past(_src$4, 2))) && (_src$4$h.past(_src$4, 2) > _src$4$h.past(_src$4, 1))) && (_src$4$h.past(_src$4, 2) > _src$4$h.past(_src$4, 0)));
    }
    function f_bot_fractal($c, _src$5) {
      const _src$5$h = $c.hist(88);
      _src$5$h.set(_src$5);
      return ((((_src$5$h.past(_src$5, 4) > _src$5$h.past(_src$5, 2)) && (_src$5$h.past(_src$5, 3) > _src$5$h.past(_src$5, 2))) && (_src$5$h.past(_src$5, 2) < _src$5$h.past(_src$5, 1))) && (_src$5$h.past(_src$5, 2) < _src$5$h.past(_src$5, 0)));
    }
    let top_fractal = f_top_fractal($c.child(89), src);
    let bot_fractal = f_bot_fractal($c.child(90), src);
    function f_fractalize($c, _src$6) {
      return (top_fractal ? 1 : (bot_fractal ? -(1) : 0));
    }
    function f_findDivs($c, src$5, topLimit, botLimit) {
      const src$5$h = $c.hist(91);
      src$5$h.set(src$5);
      let fractalTop = (((f_fractalize($c.child(92), src$5) > 0) && (src$5$h.past(src$5, 2) >= topLimit)) ? src$5$h.past(src$5, 2) : NaN);
      let fractalBot = (((f_fractalize($c.child(93), src$5) < 0) && (src$5$h.past(src$5, 2) <= botLimit)) ? src$5$h.past(src$5, 2) : NaN);
      let highPrev = $c.past(95, ta.valuewhen($c.state(94), fractalTop, src$5$h.past(src$5, 2), 0), 2);
      let highPrice = $c.past(97, ta.valuewhen($c.state(96), fractalTop, $.series("high", 2), 0), 2);
      let lowPrev = $c.past(99, ta.valuewhen($c.state(98), fractalBot, src$5$h.past(src$5, 2), 0), 2);
      let lowPrice = $c.past(101, ta.valuewhen($c.state(100), fractalBot, $.series("low", 2), 0), 2);
      let bearSignal = ((fractalTop && ($.series("high", 1) > highPrice)) && (src$5$h.past(src$5, 1) < highPrev));
      let bullSignal = ((fractalBot && ($.series("low", 1) < lowPrice)) && (src$5$h.past(src$5, 1) > lowPrev));
      return [bearSignal, bullSignal];
    }
    let enableSR = input(false, "SR On/Off");
    let colorSup = input("#00000000", "Support Color");
    let colorRes = input("#00000000", "Resistance Color");
    let strengthSR = input.int(2, "S/R Strength", 1);
    let lineStyle = input.string("Dotted", "Line Style", ["Solid", "Dotted", "Dashed"]);
    let lineWidth = input.int(2, "S/R Line Width", 1);
    let useZones = input(true, "Zones On/Off");
    let useHLZones = input(true, "High Low Zones On/Off");
    let zoneWidth = input.int(2, "Zone Width %", 0);
    let expandSR = input(true, "Expand SR");
    let rb = 10;
    let prd$2 = 284;
    let ChannelW = 10;
    let label_loc = 55;
    let style$2 = ((lineStyle === "Solid") ? line.style_solid : ((lineStyle === "Dotted") ? line.style_dotted : line.style_dashed));
    const ph$h = $c.hist(102);
    let ph = ph$h.set(ta.pivothigh($c.state(103), rb, rb));
    const pl$h = $c.hist(104);
    let pl = pl$h.set(ta.pivotlow($c.state(105), rb, rb));
    let sr_levels = array.new_float(21, NaN);
    let prdhighest = ta.highest($c.state(106), prd$2);
    let prdlowest = ta.lowest($c.state(107), prd$2);
    let cwidth = percWidth($c.child(108), prd$2, ChannelW);
    let zonePerc = percWidth($c.child(109), 300, zoneWidth);
    let aas = array.new_bool(41, true);
    const u1$h = $c.hist(110);
    let u1 = u1$h.set(0);
    u1 = u1$h.set($.nz(u1$h.past(u1, 1)));
    const d1$h = $c.hist(111);
    let d1 = d1$h.set(0);
    d1 = d1$h.set($.nz(d1$h.past(d1, 1)));
    const highestph$h = $c.hist(112);
    let highestph = highestph$h.set(0);
    highestph = highestph$h.set(highestph$h.past(highestph, 1));
    const lowestpl$h = $c.hist(113);
    let lowestpl = lowestpl$h.set(0);
    lowestpl = lowestpl$h.set(lowestpl$h.past(lowestpl, 1));
    const sr_levs = $c.cell(114);
    if (!sr_levs.ready) {
      sr_levs.set(array.new_float(21, NaN));
    }
    const hlabel$h = $c.hist(115);
    let hlabel = hlabel$h.set(NaN);
    label.delete(hlabel$h.past(hlabel, 1));
    const llabel$h = $c.hist(116);
    let llabel = llabel$h.set(NaN);
    label.delete(llabel$h.past(llabel, 1));
    const sr_lines = $c.cell(117);
    if (!sr_lines.ready) {
      sr_lines.set(array.new_line(21, NaN));
    }
    const sr_linesH = $c.cell(118);
    if (!sr_linesH.ready) {
      sr_linesH.set(array.new_line(21, NaN));
    }
    const sr_linesL = $c.cell(119);
    if (!sr_linesL.ready) {
      sr_linesL.set(array.new_line(21, NaN));
    }
    const sr_linesF = $c.cell(120);
    if (!sr_linesF.ready) {
      sr_linesF.set(array.new_linefill(21, NaN));
    }
    const sr_labels = $c.cell(121);
    if (!sr_labels.ready) {
      sr_labels.set(array.new_label(21, NaN));
    }
    if ((ph || pl)) {
      for (let x$4 = 0, $step9 = $.loopStep(x$4, (array.size(sr_levels) - 1), 1); $step9 > 0 ? x$4 <= (array.size(sr_levels) - 1) : x$4 >= (array.size(sr_levels) - 1); x$4 += $step9) {
        array.set(sr_levels, x$4, NaN);
      }
      highestph = highestph$h.set(prdlowest);
      lowestpl = lowestpl$h.set(prdhighest);
      let countpp = 0;
      for (let x$5 = 0, $step10 = $.loopStep(x$5, prd$2, 1); $step10 > 0 ? x$5 <= prd$2 : x$5 >= prd$2; x$5 += $step10) {
        if ($.na($.series("close", x$5))) {
          break;
        }
        if ((!($.na(ph$h.past(ph, x$5))) || !($.na(pl$h.past(pl, x$5))))) {
          highestph = highestph$h.set(math.max(highestph, $.nz(ph$h.past(ph, x$5), prdlowest), $.nz(pl$h.past(pl, x$5), prdlowest)));
          lowestpl = lowestpl$h.set(math.min(lowestpl, $.nz(ph$h.past(ph, x$5), prdhighest), $.nz(pl$h.past(pl, x$5), prdhighest)));
          countpp = countpp + (1);
          if ((countpp > 40)) {
            break;
          }
          if (array.get(aas, countpp)) {
            let upl = ((ph$h.past(ph, x$5) ? $.series("high", (x$5 + rb)) : $.series("low", (x$5 + rb))) + cwidth);
            let dnl = ((ph$h.past(ph, x$5) ? $.series("high", (x$5 + rb)) : $.series("low", (x$5 + rb))) - cwidth);
            u1 = u1$h.set(((countpp === 1) ? upl : u1));
            d1 = d1$h.set(((countpp === 1) ? dnl : d1));
            let tmp = array.new_bool(41, true);
            let cnt = 0;
            let tpoint = 0;
            for (let xx = 0, $step11 = $.loopStep(xx, prd$2, 1); $step11 > 0 ? xx <= prd$2 : xx >= prd$2; xx += $step11) {
              if ($.na($.series("close", xx))) {
                break;
              }
              if ((!($.na(ph$h.past(ph, xx))) || !($.na(pl$h.past(pl, xx))))) {
                let chg = false;
                cnt = cnt + (1);
                if ((cnt > 40)) {
                  break;
                }
                if (array.get(aas, cnt)) {
                  if (!($.na(ph$h.past(ph, xx)))) {
                    if ((($.series("high", (xx + rb)) <= upl) && ($.series("high", (xx + rb)) >= dnl))) {
                      tpoint = tpoint + (1);
                      chg = true;
                    }
                  }
                  if (!($.na(pl$h.past(pl, xx)))) {
                    if ((($.series("low", (xx + rb)) <= upl) && ($.series("low", (xx + rb)) >= dnl))) {
                      tpoint = tpoint + (1);
                      chg = true;
                    }
                  }
                }
                if ((chg && (cnt < 41))) {
                  array.set(tmp, cnt, false);
                }
              }
            }
            if ((tpoint >= strengthSR)) {
              for (let g = 0, $step12 = $.loopStep(g, 40, 1); $step12 > 0 ? g <= 40 : g >= 40; g += $step12) {
                if (!(array.get(tmp, g))) {
                  array.set(aas, g, false);
                }
              }
              if ((ph$h.past(ph, x$5) && (countpp < 21))) {
                array.set(sr_levels, countpp, $.series("high", (x$5 + rb)));
              }
              if ((pl$h.past(pl, x$5) && (countpp < 21))) {
                array.set(sr_levels, countpp, $.series("low", (x$5 + rb)));
              }
            }
          }
        }
      }
    }
    const highest_ = $c.cell(122);
    if (!highest_.ready) {
      highest_.set(NaN);
    }
    line.delete(highest_.v);
    const lowest_ = $c.cell(123);
    if (!lowest_.ready) {
      lowest_.set(NaN);
    }
    line.delete(lowest_.v);
    const highest_fill1 = $c.cell(124);
    if (!highest_fill1.ready) {
      highest_fill1.set(NaN);
    }
    line.delete(highest_fill1.v);
    const highest_fill2 = $c.cell(125);
    if (!highest_fill2.ready) {
      highest_fill2.set(NaN);
    }
    line.delete(highest_fill2.v);
    const lowest_fill1 = $c.cell(126);
    if (!lowest_fill1.ready) {
      lowest_fill1.set(NaN);
    }
    line.delete(lowest_fill1.v);
    const lowest_fill2 = $c.cell(127);
    if (!lowest_fill2.ready) {
      lowest_fill2.set(NaN);
    }
    line.delete(lowest_fill2.v);
    let hi_col = (($.close >= highestph) ? colorSup : colorRes);
    let lo_col = (($.close >= lowestpl) ? colorSup : colorRes);
    if (enableSR) {
      highest_.set(line.new(($.bar_index - 311), highestph, $.bar_index, highestph, "bar_index", (expandSR ? "both" : "right"), hi_col, style$2, lineWidth));
      lowest_.set(line.new(($.bar_index - 311), lowestpl, $.bar_index, lowestpl, "bar_index", (expandSR ? "both" : "right"), lo_col, style$2, lineWidth));
      if (useHLZones) {
        highest_fill1.set(line.new(($.bar_index - 311), (highestph + zonePerc), $.bar_index, (highestph + zonePerc), "bar_index", (expandSR ? "both" : "right"), NaN));
        highest_fill2.set(line.new(($.bar_index - 311), (highestph - zonePerc), $.bar_index, (highestph - zonePerc), "bar_index", (expandSR ? "both" : "right"), NaN));
        lowest_fill1.set(line.new(($.bar_index - 311), (lowestpl + zonePerc), $.bar_index, (lowestpl + zonePerc), "bar_index", (expandSR ? "both" : "right"), NaN));
        lowest_fill2.set(line.new(($.bar_index - 311), (lowestpl - zonePerc), $.bar_index, (lowestpl - zonePerc), "bar_index", (expandSR ? "both" : "right"), NaN));
        linefill.new(highest_fill1.v, highest_fill2.v, hi_col);
        linefill.new(lowest_fill1.v, lowest_fill2.v, lo_col);
      }
    }
    if ((ph || pl)) {
      for (let x$6 = 0, $step13 = $.loopStep(x$6, (array.size(sr_lines.v) - 1), 1); $step13 > 0 ? x$6 <= (array.size(sr_lines.v) - 1) : x$6 >= (array.size(sr_lines.v) - 1); x$6 += $step13) {
        array.set(sr_levs.v, x$6, array.get(sr_levels, x$6));
      }
    }
    for (let x$7 = 0, $step14 = $.loopStep(x$7, (array.size(sr_lines.v) - 1), 1); $step14 > 0 ? x$7 <= (array.size(sr_lines.v) - 1) : x$7 >= (array.size(sr_lines.v) - 1); x$7 += $step14) {
      line.delete(array.get(sr_lines.v, x$7));
      line.delete(array.get(sr_linesH.v, x$7));
      line.delete(array.get(sr_linesL.v, x$7));
      linefill.delete(array.get(sr_linesF.v, x$7));
      if ((array.get(sr_levs.v, x$7) && enableSR)) {
        let line_col = (($.close >= array.get(sr_levs.v, x$7)) ? colorSup : colorRes);
        array.set(sr_lines.v, x$7, line.new(($.bar_index - 355), array.get(sr_levs.v, x$7), $.bar_index, array.get(sr_levs.v, x$7), "bar_index", (expandSR ? "both" : "right"), line_col, style$2, lineWidth));
        if (useZones) {
          array.set(sr_linesH.v, x$7, line.new(($.bar_index - 355), (array.get(sr_levs.v, x$7) + zonePerc), $.bar_index, (array.get(sr_levs.v, x$7) + zonePerc), "bar_index", (expandSR ? "both" : "right"), NaN));
          array.set(sr_linesL.v, x$7, line.new(($.bar_index - 355), (array.get(sr_levs.v, x$7) - zonePerc), $.bar_index, (array.get(sr_levs.v, x$7) - zonePerc), "bar_index", (expandSR ? "both" : "right"), NaN));
          array.set(sr_linesF.v, x$7, linefill.new(array.get(sr_linesH.v, x$7), array.get(sr_linesL.v, x$7), line_col));
        }
      }
    }
    for (let x$8 = 0, $step15 = $.loopStep(x$8, (array.size(sr_labels.v) - 1), 1); $step15 > 0 ? x$8 <= (array.size(sr_labels.v) - 1) : x$8 >= (array.size(sr_labels.v) - 1); x$8 += $step15) {
      label.delete(array.get(sr_labels.v, x$8));
      if ((array.get(sr_levs.v, x$8) && enableSR)) {
        let lab_loc = (($.close >= array.get(sr_levs.v, x$8)) ? label.style_label_up : label.style_label_down);
        let lab_col = (($.close >= array.get(sr_levs.v, x$8)) ? colorSup : colorRes);
        array.set(sr_labels.v, x$8, label.new(($.bar_index + label_loc), array.get(sr_levs.v, x$8), str.tostring(math.round_to_mintick(array.get(sr_levs.v, x$8))), $.named({ color: lab_col, textcolor: "#000000", style: lab_loc })));
      }
    }
    hlabel = hlabel$h.set((enableSR ? label.new((($.bar_index + label_loc) + (math.round(math.sign(label_loc)) * 20)), highestph, ("High Level : " + str.tostring(highestph)), $.named({ color: hi_col, textcolor: "#000000", style: label.style_label_down })) : NaN));
    llabel = llabel$h.set((enableSR ? label.new((($.bar_index + label_loc) + (math.round(math.sign(label_loc)) * 20)), lowestpl, ("Low  Level : " + str.tostring(lowestpl)), $.named({ color: lo_col, textcolor: "#000000", style: label.style_label_up })) : NaN));
    let rsi = ta.rsi($c.state(128), $.close, 28);
    let rsiOb = ((rsi > 65) && (rsi > ta.ema($c.state(129), rsi, 10)));
    let rsiOs = ((rsi < 35) && (rsi < ta.ema($c.state(130), rsi, 10)));
    let dHigh = securityNoRep($c.child(131), $.syminfo.tickerid, "D", $.series("high", 1));
    let dLow = securityNoRep($c.child(132), $.syminfo.tickerid, "D", $.series("low", 1));
    let dClose = securityNoRep($c.child(133), $.syminfo.tickerid, "D", $.series("close", 1));
    let ema = ta.ema($c.state(134), $.close, 144);
    let emaBull = ($.close > ema);
    function equal_tf($c, res$3) {
      return ((str.tonumber(res$3) === f_chartTfInMinutes($c.child(135))) && !(timeframe.isseconds));
    }
    function higher_tf($c, res$4) {
      return ((str.tonumber(res$4) > f_chartTfInMinutes($c.child(136))) || timeframe.isseconds);
    }
    function too_small_tf($c, res$5) {
      return ((timeframe.isweekly && (res$5 === "1")) || (timeframe.ismonthly && (str.tonumber(res$5) < 10)));
    }
    function securityNoRep1($c, sym$2, res$6, src$6) {
      let bull_ = NaN;
      bull_ = (equal_tf($c.child(137), res$6) ? src$6 : bull_);
      bull_ = (higher_tf($c.child(138), res$6) ? $.security($c.state(139), sym$2, res$6, ($c) => (src$6), "gaps_off", "lookahead_on", true) : bull_);
      let bull_array = $.security_lower_tf($c.state(140), $.syminfo.tickerid, (higher_tf($c.child(141), res$6) ? (str.tostring(f_chartTfInMinutes($c.child(142))) + (timeframe.isseconds ? "S" : "")) : (too_small_tf($c.child(143), res$6) ? (timeframe.isweekly ? "3" : "10") : res$6)), ($c) => (src$6));
      if ((((array.size(bull_array) > 1) && !(equal_tf($c.child(144), res$6))) && !(higher_tf($c.child(145), res$6)))) {
        bull_ = array.pop(bull_array);
      }
      array.clear(bull_array);
      return bull_;
    }
    function variant($c, type, src$7, len$3, offSig, offALMA) {
      const src$7$h = $c.hist(146);
      src$7$h.set(src$7);
      let v1 = ta.sma($c.state(147), src$7, len$3);
      let v2 = ta.ema($c.state(148), src$7, len$3);
      let v3 = ((2 * v2) - ta.ema($c.state(149), v2, len$3));
      let v4 = ((3 * (v2 - ta.ema($c.state(150), v2, len$3))) + ta.ema($c.state(152), ta.ema($c.state(151), v2, len$3), len$3));
      let v5 = ta.wma($c.state(153), src$7, len$3);
      let v6 = ta.vwma($c.state(154), src$7, len$3);
      const v7$h = $c.hist(155);
      let v7 = v7$h.set(0);
      let sma_1 = ta.sma($c.state(156), src$7, len$3);
      v7 = v7$h.set(($.na(v7$h.past(v7, 1)) ? sma_1 : (((v7$h.past(v7, 1) * (len$3 - 1)) + src$7) / len$3)));
      let v8 = ta.wma($c.state(159), ((2 * ta.wma($c.state(157), src$7, (len$3 / 2))) - ta.wma($c.state(158), src$7, len$3)), math.round(math.sqrt(len$3)));
      let v9 = ta.linreg($c.state(160), src$7, len$3, offSig);
      let v10 = ta.alma($c.state(161), src$7, len$3, offALMA, offSig);
      let v11 = ta.sma($c.state(162), v1, len$3);
      let a1 = math.exp(((-(1.414) * 3.14159) / len$3));
      let b1 = ((2 * a1) * math.cos(((1.414 * 3.14159) / len$3)));
      let c2 = b1;
      let c3 = (-(a1) * a1);
      let c1 = ((1 - c2) - c3);
      const v12$h = $c.hist(163);
      let v12 = v12$h.set(0);
      v12 = v12$h.set(((((c1 * (src$7 + $.nz(src$7$h.past(src$7, 1)))) / 2) + (c2 * $.nz(v12$h.past(v12, 1)))) + (c3 * $.nz(v12$h.past(v12, 2)))));
      return ((type === "EMA") ? v2 : ((type === "DEMA") ? v3 : ((type === "TEMA") ? v4 : ((type === "WMA") ? v5 : ((type === "VWMA") ? v6 : ((type === "SMMA") ? v7 : ((type === "HullMA") ? v8 : ((type === "LSMA") ? v9 : ((type === "ALMA") ? v10 : ((type === "TMA") ? v11 : ((type === "SSMA") ? v12 : v1)))))))))));
    }
    function reso($c, exp, use, res$7) {
      let security_1 = $.security($c.state(164), $.syminfo.tickerid, res$7, ($c) => (exp), "gaps_off", "lookahead_on", true);
      return (use ? security_1 : exp);
    }
    let closeSeries = variant($c.child(165), basisType, $.series("close", delayOffset), basisLen, offsetSigma, offsetALMA);
    let openSeries = variant($c.child(166), basisType, $.series("open", delayOffset), basisLen, offsetSigma, offsetALMA);
    let closeSeriesAlt = reso($c.child(167), closeSeries, useRes, stratRes);
    let openSeriesAlt = reso($c.child(168), openSeries, useRes, stratRes);
    let lxTrigger = false;
    let sxTrigger = false;
    let leTrigger = ta.crossover($c.state(169), closeSeriesAlt, openSeriesAlt);
    let seTrigger = ta.crossunder($c.state(170), closeSeriesAlt, openSeriesAlt);
    let G_RISK = ("■ " + "Risk Management");
    let T_LVL = "(%) Exit Level";
    let T_QTY = "(%) Adjust trade exit volume";
    let T_MSG = "Paste JSON message for your bot";
    let O_LEMSG = "Long Entry";
    let O_LXMSGSL = "Long SL";
    let O_LXMSGTP1 = "Long TP1";
    let O_LXMSGTP2 = "Long TP2";
    let O_LXMSGTP3 = "Long TP3";
    let O_LXMSG = "Long Exit";
    let O_SEMSG = "Short Entry";
    let O_SXMSGSL = "Short SL";
    let O_SXMSGA = "Short TP1";
    let O_SXMSGB = "Short TP2";
    let O_SXMSGC = "Short TP3";
    let O_SXMSGX = "Short Exit";
    let i_lxLvlTP1 = input.float(1, "Level TP1");
    let i_lxQtyTP1 = input.float(50, "Qty   TP1");
    let i_lxLvlTP2 = input.float(1.5, "Level TP2");
    let i_lxQtyTP2 = input.float(30, "Qty   TP2");
    let i_lxLvlTP3 = input.float(2, "Level TP3");
    let i_lxQtyTP3 = input.float(20, "Qty   TP3");
    let i_lxLvlSL = input.float(0.5, "Stop Loss");
    let i_sxLvlTP1 = i_lxLvlTP1;
    let i_sxQtyTP1 = i_lxQtyTP1;
    let i_sxLvlTP2 = i_lxLvlTP2;
    let i_sxQtyTP2 = i_lxQtyTP2;
    let i_sxLvlTP3 = i_lxLvlTP3;
    let i_sxQtyTP3 = i_lxQtyTP3;
    let i_sxLvlSL = i_lxLvlSL;
    let G_MSG = ("■ " + "Webhook Message");
    let i_leMsg = input.string(O_LEMSG, "Long Entry");
    let i_lxMsgSL = input.string(O_LXMSGSL, "Long SL");
    let i_lxMsgTP1 = input.string(O_LXMSGTP1, "Long TP1");
    let i_lxMsgTP2 = input.string(O_LXMSGTP2, "Long TP2");
    let i_lxMsgTP3 = input.string(O_LXMSGTP3, "Long TP3");
    let i_lxMsg = input.string(O_LXMSG, "Long Exit");
    let i_seMsg = input.string(O_SEMSG, "Short Entry");
    let i_sxMsgSL = input.string(O_SXMSGSL, "Short SL");
    let i_sxMsgTP1 = input.string(O_SXMSGA, "Short TP1");
    let i_sxMsgTP2 = input.string(O_SXMSGB, "Short TP2");
    let i_sxMsgTP3 = input.string(O_SXMSGC, "Short TP3");
    let i_sxMsg = input.string(O_SXMSGX, "Short Exit");
    let i_src = $.close;
    let G_DISPLAY = "Display";
    let i_alertOn = input.bool(true, "Alert Labels On/Off");
    let i_barColOn = input.bool(true, "Bar Color On/Off");
    function f_tp($c, _condition, _conditionValue, _leTrigger, _seTrigger, _src$7, _lxLvlTP, _sxLvlTP) {
      const _condition$h = $c.hist(171);
      _condition$h.set(_condition);
      const _tpLine = $c.cell(172);
      if (!_tpLine.ready) {
        _tpLine.set(0);
      }
      let _topLvl = (_src$7 + (_src$7 * (_lxLvlTP / 100)));
      let _botLvl = (_src$7 - (_src$7 * (_sxLvlTP / 100)));
      _tpLine.set((($.ne(_condition$h.past(_condition, 1), _conditionValue) && _leTrigger) ? _topLvl : (($.ne(_condition$h.past(_condition, 1), -(_conditionValue)) && _seTrigger) ? _botLvl : $.nz(_tpLine.past(_tpLine.v, 1)))));
      return [_tpLine.v];
    }
    function f_cross($c, _scr1, _scr2, _over) {
      const _scr1$h = $c.hist(173);
      _scr1$h.set(_scr1);
      const _scr2$h = $c.hist(174);
      _scr2$h.set(_scr2);
      let $result = NaN;
      let _cross = (_over ? ((_scr1 > _scr2) && (_scr1$h.past(_scr1, 1) < _scr2$h.past(_scr2, 1))) : ((_scr1 < _scr2) && (_scr1$h.past(_scr1, 1) > _scr2$h.past(_scr2, 1))));
      $result = _cross;
      return $result;
    }
    const condition$2 = $c.cell(175);
    if (!condition$2.ready) {
      condition$2.set(0);
    }
    const slLine = $c.cell(176);
    if (!slLine.ready) {
      slLine.set(0);
    }
    const entryLine = $c.cell(177);
    if (!entryLine.ready) {
      entryLine.set(0);
    }
    entryLine.set(((leTrigger && (condition$2.past(condition$2.v, 1) <= 0)) ? $.close : ((seTrigger && (condition$2.past(condition$2.v, 1) >= 0)) ? $.close : $.nz(entryLine.past(entryLine.v, 1)))));
    let slTopLvl = (i_src + (i_src * (i_lxLvlSL / 100)));
    let slBotLvl = (i_src - (i_src * (i_sxLvlSL / 100)));
    slLine.set((((condition$2.past(condition$2.v, 1) <= 0) && leTrigger) ? slBotLvl : (((condition$2.past(condition$2.v, 1) >= 0) && seTrigger) ? slTopLvl : $.nz(slLine.past(slLine.v, 1)))));
    let slLong = f_cross($c.child(178), $.low, slLine.v, false);
    let slShort = f_cross($c.child(179), $.high, slLine.v, true);
    let [tp3Line] = $.tuple(f_tp($c.child(180), condition$2.v, 1.2, leTrigger, seTrigger, i_src, i_lxLvlTP3, i_sxLvlTP3));
    let [tp2Line] = $.tuple(f_tp($c.child(181), condition$2.v, 1.1, leTrigger, seTrigger, i_src, i_lxLvlTP2, i_sxLvlTP2));
    let [tp1Line] = $.tuple(f_tp($c.child(182), condition$2.v, 1, leTrigger, seTrigger, i_src, i_lxLvlTP1, i_sxLvlTP1));
    let tp3Long = f_cross($c.child(183), $.high, tp3Line, true);
    let tp3Short = f_cross($c.child(184), $.low, tp3Line, false);
    let tp2Long = f_cross($c.child(185), $.high, tp2Line, true);
    let tp2Short = f_cross($c.child(186), $.low, tp2Line, false);
    let tp1Long = f_cross($c.child(187), $.high, tp1Line, true);
    let tp1Short = f_cross($c.child(188), $.low, tp1Line, false);
    if ((leTrigger && (condition$2.past(condition$2.v, 1) <= 0))) {
      condition$2.set(1);
    } else if ((seTrigger && (condition$2.past(condition$2.v, 1) >= 0))) {
      condition$2.set(-(1));
    } else if ((tp3Long && (condition$2.past(condition$2.v, 1) === 1.2))) {
      condition$2.set(1.3);
    } else if ((tp3Short && (condition$2.past(condition$2.v, 1) === -(1.2)))) {
      condition$2.set(-(1.3));
    } else if ((tp2Long && (condition$2.past(condition$2.v, 1) === 1.1))) {
      condition$2.set(1.2);
    } else if ((tp2Short && (condition$2.past(condition$2.v, 1) === -(1.1)))) {
      condition$2.set(-(1.2));
    } else if ((tp1Long && (condition$2.past(condition$2.v, 1) === 1))) {
      condition$2.set(1.1);
    } else if ((tp1Short && (condition$2.past(condition$2.v, 1) === -(1)))) {
      condition$2.set(-(1.1));
    } else if ((slLong && (condition$2.past(condition$2.v, 1) >= 1))) {
      condition$2.set(0);
    } else if ((slShort && (condition$2.past(condition$2.v, 1) <= -(1)))) {
      condition$2.set(0);
    } else if ((lxTrigger && (condition$2.past(condition$2.v, 1) >= 1))) {
      condition$2.set(0);
    } else if ((sxTrigger && (condition$2.past(condition$2.v, 1) <= -(1)))) {
      condition$2.set(0);
    }
    let longE = ((leTrigger && (condition$2.past(condition$2.v, 1) <= 0)) && (condition$2.v === 1));
    let shortE = ((seTrigger && (condition$2.past(condition$2.v, 1) >= 0)) && (condition$2.v === -(1)));
    let longX = ((lxTrigger && (condition$2.past(condition$2.v, 1) >= 1)) && (condition$2.v === 0));
    let shortX = ((sxTrigger && (condition$2.past(condition$2.v, 1) <= -(1))) && (condition$2.v === 0));
    let longSL = ((slLong && (condition$2.past(condition$2.v, 1) >= 1)) && (condition$2.v === 0));
    let shortSL = ((slShort && (condition$2.past(condition$2.v, 1) <= -(1))) && (condition$2.v === 0));
    let longTP3 = ((tp3Long && (condition$2.past(condition$2.v, 1) === 1.2)) && (condition$2.v === 1.3));
    let shortTP3 = ((tp3Short && (condition$2.past(condition$2.v, 1) === -(1.2))) && (condition$2.v === -(1.3)));
    let longTP2 = ((tp2Long && (condition$2.past(condition$2.v, 1) === 1.1)) && (condition$2.v === 1.2));
    let shortTP2 = ((tp2Short && (condition$2.past(condition$2.v, 1) === -(1.1))) && (condition$2.v === -(1.2)));
    let longTP1 = ((tp1Long && (condition$2.past(condition$2.v, 1) === 1)) && (condition$2.v === 1.1));
    let shortTP1 = ((tp1Short && (condition$2.past(condition$2.v, 1) === -(1))) && (condition$2.v === -(1.1)));
    if ((((strategy.position_size <= 0) && longE) && $.barstate.isconfirmed)) {
      strategy.entry("Long", strategy.long, undefined, undefined, undefined, undefined, undefined, "LE", i_leMsg);
    }
    if (((strategy.position_size > 0) && (condition$2.v === 1))) {
      strategy.exit("LXTP1", "Long", undefined, i_lxQtyTP1, undefined, tp1Line, undefined, slLine.v, undefined, undefined, undefined, undefined, undefined, "LXTP1", "SL", undefined, undefined, i_lxMsgTP1, i_lxMsgSL);
    }
    if (((strategy.position_size > 0) && (condition$2.v === 1.1))) {
      strategy.exit("LXTP2", "Long", undefined, i_lxQtyTP2, undefined, tp2Line, undefined, slLine.v, undefined, undefined, undefined, undefined, undefined, "LXTP2", "SL", undefined, undefined, i_lxMsgTP2, i_lxMsgSL);
    }
    if (((strategy.position_size > 0) && (condition$2.v === 1.2))) {
      strategy.exit("LXTP3", "Long", undefined, i_lxQtyTP3, undefined, tp3Line, undefined, slLine.v, undefined, undefined, undefined, undefined, undefined, "LXTP3", "SL", undefined, undefined, i_lxMsgTP3, i_lxMsgSL);
    }
    if (longX) {
      strategy.close("Long", "LX", undefined, undefined, i_lxMsg);
    }
    if ((((strategy.position_size >= 0) && shortE) && $.barstate.isconfirmed)) {
      strategy.entry("Short", strategy.short, undefined, undefined, undefined, undefined, undefined, "SE", i_leMsg);
    }
    if (((strategy.position_size < 0) && (condition$2.v === -(1)))) {
      strategy.exit("SXTP1", "Short", undefined, i_sxQtyTP1, undefined, tp1Line, undefined, slLine.v, undefined, undefined, undefined, undefined, undefined, "SXTP1", "SL", undefined, undefined, i_sxMsgTP1, i_sxMsgSL);
    }
    if (((strategy.position_size < 0) && (condition$2.v === -(1.1)))) {
      strategy.exit("SXTP2", "Short", undefined, i_sxQtyTP2, undefined, tp2Line, undefined, slLine.v, undefined, undefined, undefined, undefined, undefined, "SXTP2", "SL", undefined, undefined, i_sxMsgTP2, i_sxMsgSL);
    }
    if (((strategy.position_size < 0) && (condition$2.v === -(1.2)))) {
      strategy.exit("SXTP3", "Short", undefined, i_sxQtyTP3, undefined, tp3Line, undefined, slLine.v, undefined, undefined, undefined, undefined, undefined, "SXTP3", "SL", undefined, undefined, i_sxMsgTP3, i_sxMsgSL);
    }
    if (shortX) {
      strategy.close("Short", "SX", undefined, undefined, i_sxMsg);
    }
    let c_tp = ((leTrigger || seTrigger) ? NaN : ((condition$2.v === 0) ? NaN : color.green));
    let c_entry = ((leTrigger || seTrigger) ? NaN : ((condition$2.v === 0) ? NaN : color.blue));
    let c_sl = ((leTrigger || seTrigger) ? NaN : ((condition$2.v === 0) ? NaN : color.red));
    let p_tp1Line = $.plot(189, (((condition$2.v === 1) || (condition$2.v === -(1))) ? tp1Line : NaN), "TP Line 1", c_tp, 1, "style_linebr");
    let p_tp2Line = $.plot(190, (((((condition$2.v === 1) || (condition$2.v === -(1))) || (condition$2.v === 1.1)) || (condition$2.v === -(1.1))) ? tp2Line : NaN), "TP Line 2", c_tp, 1, "style_linebr");
    let p_tp3Line = $.plot(191, (((((((condition$2.v === 1) || (condition$2.v === -(1))) || (condition$2.v === 1.1)) || (condition$2.v === -(1.1))) || (condition$2.v === 1.2)) || (condition$2.v === -(1.2))) ? tp3Line : NaN), "TP Line 3", c_tp, 1, "style_linebr");
    let p_entryLine = $.plot(192, (((condition$2.v >= 1) || (condition$2.v <= -(1))) ? entryLine.v : NaN), "Entry Line", c_entry, 1, "style_linebr");
    let p_slLine = $.plot(193, (((((((condition$2.v === 1) || (condition$2.v === -(1))) || (condition$2.v === 1.1)) || (condition$2.v === -(1.1))) || (condition$2.v === 1.2)) || (condition$2.v === -(1.2))) ? slLine.v : NaN), "SL Line", c_sl, 1, "style_linebr");
    $.fill();
    $.fill();
    $.plotshape(194, (i_alertOn && longE), "Long", "labelup", "belowbar", color.green, undefined, "Long");
    $.plotshape(195, (i_alertOn && shortE), "Short", "labeldown", "abovebar", color.red, undefined, "Short");
    $.plotshape(196, ((i_alertOn && (longX || shortX)) ? $.close : NaN), "Close", "labelup", "absolute", color.gray, undefined, "Close");
    let l_tp = ((i_alertOn && (longTP1 || shortTP1)) ? $.close : NaN);
    $.plotshape(197, l_tp, "TP1 Cross", "labelup", "absolute", color.olive, undefined, "TP1");
    $.plotshape(198, ((i_alertOn && (longTP2 || shortTP2)) ? $.close : NaN), "TP2 Cross", "labelup", "absolute", color.olive, undefined, "TP2");
    $.plotshape(199, ((i_alertOn && (longTP3 || shortTP3)) ? $.close : NaN), "TP3 Cross", "labelup", "absolute", color.olive, undefined, "TP3");
    $.plotshape(200, ((i_alertOn && (longSL || shortSL)) ? $.close : NaN), "SL Cross", "labelup", "absolute", color.maroon, undefined, "SL");
    $.plot(201, NaN, "─── <debug> ───");
    $.plot(202, condition$2.v, "condition");
    $.plot(203, (strategy.position_size * 100), ".position_size");
    function f_qDq($c, _array, _val) {
      array.push(_array, _val);
      let _return = array.shift(_array);
      return _return;
    }
    const a_slLine = $c.cell(204);
    if (!a_slLine.ready) {
      a_slLine.set(array.new_line(1));
    }
    const a_entryLine = $c.cell(205);
    if (!a_entryLine.ready) {
      a_entryLine.set(array.new_line(1));
    }
    const a_tp3Line = $c.cell(206);
    if (!a_tp3Line.ready) {
      a_tp3Line.set(array.new_line(1));
    }
    const a_tp2Line = $c.cell(207);
    if (!a_tp2Line.ready) {
      a_tp2Line.set(array.new_line(1));
    }
    const a_tp1Line = $c.cell(208);
    if (!a_tp1Line.ready) {
      a_tp1Line.set(array.new_line(1));
    }
    const a_slLabel = $c.cell(209);
    if (!a_slLabel.ready) {
      a_slLabel.set(array.new_label(1));
    }
    const a_tp3label = $c.cell(210);
    if (!a_tp3label.ready) {
      a_tp3label.set(array.new_label(1));
    }
    const a_tp2label = $c.cell(211);
    if (!a_tp2label.ready) {
      a_tp2label.set(array.new_label(1));
    }
    const a_tp1label = $c.cell(212);
    if (!a_tp1label.ready) {
      a_tp1label.set(array.new_label(1));
    }
    const a_entryLabel = $c.cell(213);
    if (!a_entryLabel.ready) {
      a_entryLabel.set(array.new_label(1));
    }
    let newEntry = (longE || shortE);
    const entryIndex$h = $c.hist(214);
    let entryIndex = entryIndex$h.set(1);
    entryIndex = entryIndex$h.set((newEntry ? $.bar_index : $.nz(entryIndex$h.past(entryIndex, 1))));
    let lasTrade = ($.bar_index >= entryIndex);
    let l_right = 10;
    line.delete(f_qDq($c.child(215), a_slLine.v, line.new(entryIndex, slLine.v, ($.last_bar_index + l_right), slLine.v, $.named({ style: line.style_solid, color: c_sl }))));
    line.delete(f_qDq($c.child(216), a_entryLine.v, line.new(entryIndex, entryLine.v, ($.last_bar_index + l_right), entryLine.v, $.named({ style: line.style_solid, color: color.blue }))));
    line.delete(f_qDq($c.child(217), a_tp3Line.v, line.new(entryIndex, tp3Line, ($.last_bar_index + l_right), tp3Line, $.named({ style: line.style_solid, color: c_tp }))));
    line.delete(f_qDq($c.child(218), a_tp2Line.v, line.new(entryIndex, tp2Line, ($.last_bar_index + l_right), tp2Line, $.named({ style: line.style_solid, color: c_tp }))));
    line.delete(f_qDq($c.child(219), a_tp1Line.v, line.new(entryIndex, tp1Line, ($.last_bar_index + l_right), tp1Line, $.named({ style: line.style_solid, color: c_tp }))));
    label.delete(f_qDq($c.child(220), a_slLabel.v, label.new(($.last_bar_index + l_right), slLine.v, ("SL: " + str.tostring(slLine.v, "##.###")), $.named({ style: label.style_label_left, textcolor: color.white, color: c_sl }))));
    label.delete(f_qDq($c.child(221), a_entryLabel.v, label.new(($.last_bar_index + l_right), entryLine.v, ("Entry: " + str.tostring(entryLine.v, "##.###")), $.named({ style: label.style_label_left, textcolor: color.white, color: color.blue }))));
    label.delete(f_qDq($c.child(222), a_tp3label.v, label.new(($.last_bar_index + l_right), tp3Line, ("TP3: " + str.tostring(tp3Line, "##.###")), $.named({ style: label.style_label_left, textcolor: color.white, color: c_tp }))));
    label.delete(f_qDq($c.child(223), a_tp2label.v, label.new(($.last_bar_index + l_right), tp2Line, ("TP2: " + str.tostring(tp2Line, "##.###")), $.named({ style: label.style_label_left, textcolor: color.white, color: c_tp }))));
    label.delete(f_qDq($c.child(224), a_tp1label.v, label.new(($.last_bar_index + l_right), tp1Line, ("TP1: " + str.tostring(tp1Line, "##.###")), $.named({ style: label.style_label_left, textcolor: color.white, color: c_tp }))));
    let c_barCol = (($.close > $.open) ? color.rgb(120, 9, 139) : color.rgb(69, 155, 225));
    $.barcolor(225, (i_barColOn ? c_barCol : NaN));
    if ((((longE || shortE) || longX) || shortX)) {
      $.alert("Any Alert", "freq_once_per_bar_close");
    }
    if (longE) {
      $.alert("Long Entry", "freq_once_per_bar_close");
    }
    if (shortE) {
      $.alert("Short Entry", "freq_once_per_bar_close");
    }
    if (longX) {
      $.alert("Long Exit", "freq_once_per_bar_close");
    }
    if (shortX) {
      $.alert("Short Exit", "freq_once_per_bar_close");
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
