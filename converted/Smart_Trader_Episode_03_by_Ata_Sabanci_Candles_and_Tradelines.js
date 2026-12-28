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
    $.declare("indicator", { title: "Smart Trader, Episode 03, by Ata Sabancı | Candles and Tradelines", shorttitle: "ST-EP03", overlay: true, max_bars_back: 5000, max_labels_count: 500, max_boxes_count: 500, max_lines_count: 500 });
    let G_MAIN = "═══ Main Settings ═══";
    let i_window = input.int(100, "Window Bars");
    let i_groups = input.int(20, "Group Count");
    let i_calcBasis = input.string("Closed (bar[1])", "Calculation Basis");
    let baseOff = ((i_calcBasis === "Current (bar[0])") ? 0 : 1);
    let i_showGroupNums = input.bool(true, "Show Group Numbers");
    let i_showGroupBoxes = input.bool(true, "Show Group Boxes");
    let i_boxColor = input.color(color.gray, "Box Color");
    let i_boxTransp = input.int(85, "Box Transparency");
    let i_globalTextSizeStr = input.string("Small", "Global Text Size");
    let GLOBAL_TEXT_SIZE = ((i_globalTextSizeStr === "Tiny") ? "tiny" : ((i_globalTextSizeStr === "Normal") ? "normal" : ((i_globalTextSizeStr === "Large") ? "large" : "small")));
    let G_ANALYTICS = "═══ Block Analytics ═══";
    let i_showCompositeCandle = input.bool(false, "Show Composite Candle");
    let i_compositeCandleTransp = input.int(50, "Composite Candle Transparency");
    let i_dimOriginalCandles = input.bool(true, "Dim Original Candles");
    let i_originalCandleDimLevel = input.int(95, "Original Candle Dim Level");
    let groupSize = math.max(1, Math.trunc(math.round(((i_window) / i_groups))));
    let effWindow = (groupSize * i_groups);
    let _dimBullish = color.new(color.rgb(34, 197, 94), i_originalCandleDimLevel);
    let _dimBearish = color.new(color.rgb(239, 68, 68), i_originalCandleDimLevel);
    let _dimNeutral = color.new(color.rgb(120, 120, 120), i_originalCandleDimLevel);
    let _originalCandleColor = (($.close > $.open) ? _dimBullish : (($.close < $.open) ? _dimBearish : _dimNeutral));
    $.barcolor(0, ((i_showCompositeCandle && i_dimOriginalCandles) ? _originalCandleColor : NaN));
    function clear($c, this_) {
      if (!($.na(this_.upperLine))) {
        line.delete(this_.upperLine);
      }
      let $result = NaN;
      if (!($.na(this_.lowerLine))) {
        $result = line.delete(this_.lowerLine);
      }
      return $result;
    }
    function init($c, this_$2) {
      this_$2.warnings = array.new();
      return this_$2;
    }
    function syncFromCore($c, this_$3, pocUpP, pocUpBox, pocDnP, pocDnBox, coreUpP, coreUpType, coreUpBox, coreDnP, coreDnType, coreDnBox) {
      this_$3.hasPOCUp = false;
      this_$3.pocUp = NaN;
      this_$3.pocUpBox = NaN;
      this_$3.hasPOCDn = false;
      this_$3.pocDn = NaN;
      this_$3.pocDnBox = NaN;
      this_$3.hasCoreUp = false;
      this_$3.coreUp = NaN;
      this_$3.coreUpType = NaN;
      this_$3.coreUpBox = NaN;
      this_$3.hasCoreDn = false;
      this_$3.coreDn = NaN;
      this_$3.coreDnType = NaN;
      this_$3.coreDnBox = NaN;
      if (!($.na(pocUpP))) {
        this_$3.hasPOCUp = true;
        this_$3.pocUp = pocUpP;
        this_$3.pocUpBox = pocUpBox;
      }
      if (!($.na(pocDnP))) {
        this_$3.hasPOCDn = true;
        this_$3.pocDn = pocDnP;
        this_$3.pocDnBox = pocDnBox;
      }
      if (!($.na(coreUpP))) {
        this_$3.hasCoreUp = true;
        this_$3.coreUp = coreUpP;
        this_$3.coreUpType = coreUpType;
        this_$3.coreUpBox = coreUpBox;
      }
      if (!($.na(coreDnP))) {
        this_$3.hasCoreDn = true;
        this_$3.coreDn = coreDnP;
        this_$3.coreDnType = coreDnType;
        this_$3.coreDnBox = coreDnBox;
      }
      return this_$3;
    }
    const lblNums = $c.cell(1);
    if (!lblNums.ready) {
      lblNums.set(array.new());
    }
    const grpBoxes = $c.cell(2);
    if (!grpBoxes.ready) {
      grpBoxes.set(array.new());
    }
    const analyticsData = $c.cell(3);
    if (!analyticsData.ready) {
      analyticsData.set(array.new());
    }
    const compositeBodies = $c.cell(4);
    if (!compositeBodies.ready) {
      compositeBodies.set(array.new());
    }
    const compositeUpperWicks = $c.cell(5);
    if (!compositeUpperWicks.ready) {
      compositeUpperWicks.set(array.new());
    }
    const compositeLowerWicks = $c.cell(6);
    if (!compositeLowerWicks.ready) {
      compositeLowerWicks.set(array.new());
    }
    const coreBoxes = $c.cell(7);
    if (!coreBoxes.ready) {
      coreBoxes.set(array.new());
    }
    const trendChannels = $c.cell(8);
    if (!trendChannels.ready) {
      trendChannels.set(array.new());
    }
    const lblTrendResist = $c.cell(9);
    if (!lblTrendResist.ready) {
      lblTrendResist.set(NaN);
    }
    const lblTrendSupport = $c.cell(10);
    if (!lblTrendSupport.ready) {
      lblTrendSupport.set(NaN);
    }
    const g_currentBar = $c.cell(11);
    if (!g_currentBar.ready) {
      g_currentBar.set({ __type: "CurrentBarAnalysis", barRange: NaN, bodySize: NaN, upperWick: NaN, lowerWick: NaN, bodyRatio: NaN, upperWickRatio: NaN, lowerWickRatio: NaN, pattern: NaN, patternBias: NaN, isBullishBar: false, rangeVsATR: NaN, rangeStatus: NaN, volumeVsAvg: NaN, volumeStatus: NaN, buyVol: NaN, sellVol: NaN, delta: NaN, pressureStatus: NaN });
    }
    const g_composite = $c.cell(12);
    if (!g_composite.ready) {
      g_composite.set({ __type: "CompositeAnalysis", compRange: NaN, compBodySize: NaN, compUpperWick: NaN, compLowerWick: NaN, compBodyRatio: NaN, compositePattern: NaN, compositeBias: NaN, blockRelation: NaN, blockRelationBias: NaN });
    }
    const g_trendContext = $c.cell(13);
    if (!g_trendContext.ready) {
      g_trendContext.set({ __type: "TrendContext", currentType: NaN, currentBlocks: NaN, currentLabel: NaN, prevType: NaN, prevLabel: NaN, transition: NaN, trendChanges: NaN, qualityScore: NaN, confidenceLevel: NaN, strengthRating: NaN });
    }
    const g_narrative = $c.cell(14);
    if (!g_narrative.ready) {
      g_narrative.set({ __type: "NarrativeData", trendType: NaN, strengthLabel: NaN, qualityScore: NaN, blockRange: NaN, transitionType: NaN, pricePattern: NaN, channelStatus: NaN, upperAngle: NaN, lowerAngle: NaN, blockPatternDesc: NaN, hasDivergence: false, dominance: NaN, trendDeltaPct: NaN, volumeMomentum: NaN, barPattern: NaN, barPatternBias: NaN, barRangeStatus: NaN, barVolumeStatus: NaN, barDelta: NaN, barPressure: NaN, bodyTrend: NaN, upperPinChgPct: NaN, lowerPinChgPct: NaN, pinSignal: NaN, compositeForm: NaN, channelPositionPct: NaN, positionZone: NaN, resistanceLevel1: NaN, resistanceSource1: NaN, resistanceLevel2: NaN, resistanceSource2: NaN, supportLevel1: NaN, supportSource1: NaN, supportLevel2: NaN, supportSource2: NaN, trendAssessment: NaN, contradictionCount: NaN, warnings: NaN });
    }
    const g_pocUpP = $c.cell(15);
    if (!g_pocUpP.ready) {
      g_pocUpP.set(NaN);
    }
    const g_pocDnP = $c.cell(16);
    if (!g_pocDnP.ready) {
      g_pocDnP.set(NaN);
    }
    const g_levels = $c.cell(17);
    if (!g_levels.ready) {
      g_levels.set({ __type: "DisplayedLevels", hasPOCUp: false, pocUp: NaN, pocUpBox: NaN, hasPOCDn: false, pocDn: NaN, pocDnBox: NaN, hasCoreUp: false, coreUp: NaN, coreUpType: NaN, coreUpBox: NaN, hasCoreDn: false, coreDn: NaN, coreDnType: NaN, coreDnBox: NaN });
    }
    const g_binPocPrice = $c.cell(18);
    if (!g_binPocPrice.ready) {
      g_binPocPrice.set(array.new());
    }
    const g_binPocOff = $c.cell(19);
    if (!g_binPocOff.ready) {
      g_binPocOff.set(array.new());
    }
    const g_binPocVol = $c.cell(20);
    if (!g_binPocVol.ready) {
      g_binPocVol.set(array.new());
    }
    function f_ensureLabelCount($c, n) {
      let $guard1 = 0;
      while ((array.size(lblNums.v) < n)) {
        if (++$guard1 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        array.push(lblNums.v, label.new($.bar_index, $.high, "", $.named({ style: label.style_label_down, size: GLOBAL_TEXT_SIZE, textcolor: color.white, color: color.new(color.black, 70) })));
      }
      let $guard2 = 0;
      while ((array.size(lblNums.v) > n)) {
        if (++$guard2 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        label.delete(array.pop(lblNums.v));
      }
      let $result = NaN;
      if ((array.size(lblNums.v) > 0)) {
        for (let j = 0, $step3 = $.loopStep(j, (array.size(lblNums.v) - 1), 1); $step3 > 0 ? j <= (array.size(lblNums.v) - 1) : j >= (array.size(lblNums.v) - 1); j += $step3) {
          $result = label.set_size(array.get(lblNums.v, j), GLOBAL_TEXT_SIZE);
        }
      }
      return $result;
    }
    function f_ensureBoxCount($c, n$2) {
      let $guard4 = 0;
      while ((array.size(grpBoxes.v) < n$2)) {
        if (++$guard4 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        array.push(grpBoxes.v, box.new($.bar_index, $.high, $.bar_index, $.low, $.named({ bgcolor: color.new(i_boxColor, i_boxTransp), border_color: color.new(color.black, 100), border_width: 0 })));
      }
      let $result = NaN;
      let $guard5 = 0;
      while ((array.size(grpBoxes.v) > n$2)) {
        if (++$guard5 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        $result = box.delete(array.pop(grpBoxes.v));
      }
      return $result;
    }
    function f_analyticsEmpty($c) {
      return { __type: "BlockAnalytics", valid: false, totalBuy: NaN, totalSell: NaN, delta: NaN, blockHeight: NaN, blockArea: NaN, avgUpperPin: NaN, avgLowerPin: NaN, avgBody: NaN, newOpen: NaN, newHigh: NaN, newLow: NaN, newClose: NaN, startIdx: NaN, endIdx: NaN, centerIdx: NaN, boxBottom: NaN, trendType: 0, trendLocked: false };
    }
    function f_ensureAnalyticsDataCount($c, n$3) {
      let $guard6 = 0;
      while ((array.size(analyticsData.v) < n$3)) {
        if (++$guard6 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        array.push(analyticsData.v, f_analyticsEmpty($c.child(21)));
      }
      let $result = NaN;
      let $guard7 = 0;
      while ((array.size(analyticsData.v) > n$3)) {
        if (++$guard7 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        $result = array.pop(analyticsData.v);
      }
      return $result;
    }
    function f_ensureCompositeBodyCount($c, n$4) {
      let $guard8 = 0;
      while ((array.size(compositeBodies.v) < n$4)) {
        if (++$guard8 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        array.push(compositeBodies.v, box.new($.bar_index, $.high, $.bar_index, $.low, $.named({ bgcolor: color.new(color.gray, 75), border_color: color.new(color.gray, 60), border_width: 1 })));
      }
      let $result = NaN;
      let $guard9 = 0;
      while ((array.size(compositeBodies.v) > n$4)) {
        if (++$guard9 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        $result = box.delete(array.pop(compositeBodies.v));
      }
      return $result;
    }
    function f_ensureCompositeUpperWickCount($c, n$5) {
      let $guard10 = 0;
      while ((array.size(compositeUpperWicks.v) < n$5)) {
        if (++$guard10 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        array.push(compositeUpperWicks.v, line.new($.bar_index, $.high, $.bar_index, $.high, $.named({ color: color.new(color.gray, 70), width: 1 })));
      }
      let $result = NaN;
      let $guard11 = 0;
      while ((array.size(compositeUpperWicks.v) > n$5)) {
        if (++$guard11 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        $result = line.delete(array.pop(compositeUpperWicks.v));
      }
      return $result;
    }
    function f_ensureCompositeLowerWickCount($c, n$6) {
      let $guard12 = 0;
      while ((array.size(compositeLowerWicks.v) < n$6)) {
        if (++$guard12 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        array.push(compositeLowerWicks.v, line.new($.bar_index, $.low, $.bar_index, $.low, $.named({ color: color.new(color.gray, 70), width: 1 })));
      }
      let $result = NaN;
      let $guard13 = 0;
      while ((array.size(compositeLowerWicks.v) > n$6)) {
        if (++$guard13 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        $result = line.delete(array.pop(compositeLowerWicks.v));
      }
      return $result;
    }
    function f_coreEmpty($c) {
      return { __type: "BoxCore", valid: false, sumBuy: NaN, sumSell: NaN, delta: NaN, pocPrice: NaN, pocOff: NaN, pocVol: NaN, maxBuyVal: NaN, maxBuyOff: NaN, maxBuyHigh: NaN, maxSellVal: NaN, maxSellOff: NaN, maxSellLow: NaN, minBuyVal: NaN, minBuyOff: NaN, minBuyHigh: NaN, minSellVal: NaN, minSellOff: NaN, minSellLow: NaN };
    }
    function f_ensureCoreCount($c, n$7) {
      let $guard14 = 0;
      while ((array.size(coreBoxes.v) < n$7)) {
        if (++$guard14 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        array.push(coreBoxes.v, f_coreEmpty($c.child(22)));
      }
      let $result = NaN;
      let $guard15 = 0;
      while ((array.size(coreBoxes.v) > n$7)) {
        if (++$guard15 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        $result = array.pop(coreBoxes.v);
      }
      return $result;
    }
    let DIR_UP = 1;
    let DIR_DOWN = -(1);
    let DIR_RANGE = 0;
    let G_NARRATIVE = "═══ Market Narrative ═══";
    let i_narrativeEnable = input.bool(true, "Enable Market Narrative");
    let i_narrativeLang = input.string("English", "Narrative Language");
    let i_narrativeShowDisclaimer = input.bool(true, "Show Educational Disclaimer");
    function f_L($c, en, tr, hi, ar) {
      return ((i_narrativeLang === "Türkçe") ? tr : ((i_narrativeLang === "हिन्दी") ? hi : ((i_narrativeLang === "العربية") ? ar : en)));
    }
    function f_trendTypeStr($c, t) {
      return ((t === DIR_UP) ? f_L($c.child(23), "UPTREND", "YÜKSELİŞ TRENDİ", "तेजी का रुझान", "اتجاه صاعد") : ((t === DIR_DOWN) ? f_L($c.child(24), "DOWNTREND", "DÜŞÜŞ TRENDİ", "मंदी का रुझान", "اتجاه هابط") : f_L($c.child(25), "RANGE", "YATAY SEYİR", "दायरा", "نطاق عرضي")));
    }
    function f_strengthStr($c, angle) {
      return ((math.abs(angle) > 45) ? f_L($c.child(26), "VERY STRONG", "ÇOK GÜÇLÜ", "बहुत मजबूत", "قوي جداً") : ((math.abs(angle) > 30) ? f_L($c.child(27), "STRONG", "GÜÇLÜ", "मजबूत", "قوي") : ((math.abs(angle) > 15) ? f_L($c.child(28), "MODERATE", "ORTA", "मध्यम", "متوسط") : f_L($c.child(29), "WEAK", "ZAYIF", "कमजोर", "ضعيف"))));
    }
    function f_confidenceStr($c, q) {
      return ((q >= 80) ? f_L($c.child(30), "HIGH", "YÜKSEK", "उच्च", "مرتفع") : ((q >= 60) ? f_L($c.child(31), "MEDIUM", "ORTA", "मध्यम", "متوسط") : f_L($c.child(32), "LOW", "DÜŞÜK", "निम्न", "منخفض")));
    }
    function f_channelStatusStr($c, upperA, lowerA) {
      let diff = (math.abs(upperA) - math.abs(lowerA));
      return ((diff > 3) ? f_L($c.child(33), "EXPANDING", "GENİŞLEYEN", "विस्तारित", "متوسع") : ((diff < -(3)) ? f_L($c.child(34), "CONTRACTING", "DARALAN", "संकुचित", "متقلص") : f_L($c.child(35), "PARALLEL", "PARALEL", "समानांतर", "متوازي")));
    }
    function f_dominanceStr($c, delta) {
      return ((delta > 0) ? f_L($c.child(36), "BUYERS", "ALICILAR", "खरीदार", "المشترون") : ((delta < 0) ? f_L($c.child(37), "SELLERS", "SATICILAR", "विक्रेता", "البائعون") : f_L($c.child(38), "BALANCED", "DENGELİ", "संतुलित", "متوازن")));
    }
    function f_positionZoneStr($c, pos) {
      return ((pos > 66.67) ? f_L($c.child(39), "UPPER ZONE", "ÜST BÖLGE", "ऊपरी क्षेत्र", "المنطقة العليا") : ((pos < 33.33) ? f_L($c.child(40), "LOWER ZONE", "ALT BÖLGE", "निचला क्षेत्र", "المنطقة السفلى") : f_L($c.child(41), "MIDDLE ZONE", "ORTA BÖLGE", "मध्य क्षेत्र", "المنطقة الوسطى")));
    }
    function f_bodyStatusStr($c, s) {
      return ((s === "EXPANDING") ? f_L($c.child(42), "EXPANDING", "GENİŞLEYEN", "विस्तारित", "متوسع") : ((s === "CONTRACTING") ? f_L($c.child(43), "CONTRACTING", "DARALAN", "संकुचित", "متقلص") : f_L($c.child(44), "STABLE", "STABLE", "स्थिर", "مستقر")));
    }
    function f_volMomentumStr($c, s$2) {
      return (str.contains(s$2, "INCREASING") ? f_L($c.child(45), "INCREASING", "ARTIYOR", "बढ़ रहा है", "متزايد") : f_L($c.child(46), "DECREASING", "AZALIYOR", "घट रहा है", "متناقص"));
    }
    function f_candlePatternStr($c, p) {
      return ((p === "DOJI") ? f_L($c.child(47), "DOJI", "DOJI", "डोजी", "دوجي") : ((p === "SPINNING_TOP") ? f_L($c.child(48), "SPINNING TOP", "TOPAÇ", "स्पिनिंग टॉप", "قمة دوّارة") : ((p === "MARUBOZU") ? f_L($c.child(49), "MARUBOZU", "MARUBOZU", "मारूबोज़ू", "ماروبوزو") : ((p === "HAMMER") ? f_L($c.child(50), "HAMMER", "ÇEKİÇ", "हैमर", "مطرقة") : ((p === "INV_HAMMER") ? f_L($c.child(51), "INVERTED HAMMER", "TERS ÇEKİÇ", "उल्टा हैमर", "مطرقة مقلوبة") : ((p === "DRAGONFLY") ? f_L($c.child(52), "DRAGONFLY DOJI", "YUSUFÇUK DOJI", "ड्रैगनफ्लाई डोजी", "دوجي اليعسوب") : ((p === "GRAVESTONE") ? f_L($c.child(53), "GRAVESTONE DOJI", "MEZAR TAŞI DOJI", "ग्रेवस्टोन डोजी", "دوجي شاهد القبر") : ((p === "LONG_UPPER") ? f_L($c.child(54), "LONG UPPER WICK", "UZUN ÜST FİTİL", "लंबी ऊपरी बत्ती", "فتيل علوي طويل") : ((p === "LONG_LOWER") ? f_L($c.child(55), "LONG LOWER WICK", "UZUN ALT FİTİL", "लंबी निचली बत्ती", "فتيل سفلي طويل") : f_L($c.child(56), "STANDARD", "STANDART", "मानक", "قياسي"))))))))));
    }
    function f_patternBiasStr($c, b) {
      return ((b === "BULLISH") ? f_L($c.child(57), "BULLISH", "BOĞA", "तेजी", "صعودي") : ((b === "BEARISH") ? f_L($c.child(58), "BEARISH", "AYI", "मंदी", "هبوطي") : f_L($c.child(59), "NEUTRAL", "NÖTR", "तटस्थ", "محايد")));
    }
    function f_rangeStatusStr($c, s$3) {
      return ((s$3 === "WIDE") ? f_L($c.child(60), "WIDE RANGE", "GENİŞ ARALIK", "विस्तृत रेंज", "نطاق واسع") : ((s$3 === "NARROW") ? f_L($c.child(61), "NARROW RANGE", "DAR ARALIK", "संकीर्ण रेंज", "نطاق ضيق") : f_L($c.child(62), "NORMAL RANGE", "NORMAL ARALIK", "सामान्य रेंज", "نطاق طبيعي")));
    }
    function f_pressureStr($c, s$4) {
      return ((s$4 === "BUYING") ? f_L($c.child(63), "Buying pressure", "Alım baskısı", "खरीद दबाव", "ضغط شرائي") : ((s$4 === "SELLING") ? f_L($c.child(64), "Selling pressure", "Satış baskısı", "बिक्री दबाव", "ضغط بيعي") : f_L($c.child(65), "Balanced pressure", "Dengeli baskı", "संतुलित दबाव", "ضغط متوازن")));
    }
    function f_transitionStr($c, t$2) {
      return ((t$2 === "REVERSAL_TO_UP") ? f_L($c.child(66), "Reversal from downtrend", "Düşüşten dönüş", "गिरावट से पलटाव", "انعكاس من الاتجاه الهابط") : ((t$2 === "REVERSAL_TO_DOWN") ? f_L($c.child(67), "Reversal from uptrend", "Yükselişten dönüş", "तेजी से पलटाव", "انعكاس من الاتجاه الصاعد") : ((t$2 === "CONTINUATION") ? f_L($c.child(68), "Trend continuation", "Trend devamı", "रुझान जारी", "استمرار الاتجاه") : f_L($c.child(69), "New trend forming", "Yeni trend oluşuyor", "नया रुझान बन रहा है", "تشكّل اتجاه جديد"))));
    }
    function f_blockRelationStr($c, r) {
      return ((r === "ENGULFING") ? f_L($c.child(70), "Engulfing pattern", "Yutan formasyonu", "इंगल्फिंग पैटर्न", "نموذج ابتلاعي") : ((r === "INSIDE") ? f_L($c.child(71), "Inside bar pattern", "İç bar formasyonu", "इनसाइड बार पैटर्न", "نموذج الشمعة الداخلية") : ((r === "OUTSIDE") ? f_L($c.child(72), "Outside bar pattern", "Dış bar formasyonu", "आउटसाइड बार पैटर्न", "نموذج الشمعة الخارجية") : f_L($c.child(73), "Normal structure", "Normal yapı", "सामान्य संरचना", "هيكل طبيعي"))));
    }
    function f_sectionHeader($c, n$8) {
      return ((n$8 === 1) ? f_L($c.child(74), "TREND ANALYSIS", "TREND ANALİZİ", "रुझान विश्लेषण", "تحليل الاتجاه") : ((n$8 === 2) ? f_L($c.child(75), "PRICE STRUCTURE", "FİYAT YAPISI", "मूल्य संरचना", "هيكل السعر") : ((n$8 === 3) ? f_L($c.child(76), "VOLUME ANALYSIS", "HACİM ANALİZİ", "वॉल्यूम विश्लेषण", "تحليل الحجم") : ((n$8 === 4) ? f_L($c.child(77), "CURRENT BAR", "GÜNCEL BAR", "वर्तमान बार", "الشمعة الحالية") : ((n$8 === 5) ? f_L($c.child(78), "MOMENTUM", "MOMENTUM", "गति", "الزخم") : ((n$8 === 6) ? f_L($c.child(79), "CHANNEL POSITION", "KANAL POZİSYONU", "चैनल स्थिति", "موقع القناة") : ((n$8 === 7) ? f_L($c.child(80), "KEY LEVELS", "KRİTİK SEVİYELER", "महत्वपूर्ण स्तर", "المستويات الرئيسية") : ((n$8 === 8) ? f_L($c.child(81), "ASSESSMENT", "DEĞERLENDİRME", "मूल्यांकन", "التقييم") : f_L($c.child(82), "DISCLAIMER", "YASAL UYARI", "अस्वीकरण", "إخلاء المسؤولية")))))))));
    }
    function f_phrase($c, key) {
      return ((key === "DIVERGENCE") ? f_L($c.child(83), "Divergence detected", "Uyumsuzluk tespit edildi", "विचलन पाया गया", "تم رصد تباين") : ((key === "NO_DIVERGENCE") ? f_L($c.child(84), "No divergence", "Uyumsuzluk yok", "कोई विचलन नहीं", "لا يوجد تباين") : ((key === "RESISTANCE") ? f_L($c.child(85), "Resistance", "Direnç", "प्रतिरोध", "مقاومة") : ((key === "SUPPORT") ? f_L($c.child(86), "Support", "Destek", "समर्थन", "دعم") : ((key === "UPPER_CHANNEL") ? f_L($c.child(87), "Upper channel", "Üst kanal", "ऊपरी चैनल", "القناة العليا") : ((key === "LOWER_CHANNEL") ? f_L($c.child(88), "Lower channel", "Alt kanal", "निचला चैनल", "القناة السفلى") : ((key === "HH_HL") ? f_L($c.child(89), "Higher Highs / Higher Lows", "Yükselen Tepeler / Yükselen Dipler", "उच्च ऊंचाई / उच्च निम्न", "قمم أعلى / قيعان أعلى") : ((key === "LH_LL") ? f_L($c.child(90), "Lower Highs / Lower Lows", "Alçalan Tepeler / Alçalan Dipler", "निम्न ऊंचाई / निम्न निम्न", "قمم أدنى / قيعان أدنى") : ((key === "DISCLAIMER_TEXT") ? f_L($c.child(91), "⚠️ IMPORTANT: This analysis is for educational purposes only and does not constitute investment advice. Always conduct your own research and consult with a qualified financial advisor before making investment decisions.", "⚠️ ÖNEMLİ: Bu analiz sadece eğitim amaçlıdır ve yatırım tavsiyesi teşkil etmez. Yatırım kararları vermeden önce her zaman kendi araştırmanızı yapın ve kalifiye bir finansal danışmana danışın.", "⚠️ महत्वपूर्ण: यह विश्लेषण केवल शैक्षिक उद्देश्यों के लिए है और निवेश सलाह नहीं है। निवेश निर्णय लेने से पहले हमेशा अपना शोध करें और योग्य वित्तीय सलाहकार से परामर्श करें।", "⚠️ هام: هذا التحليل لأغراض تعليمية فقط ولا يُشكّل نصيحة استثمارية. قم دائماً بإجراء بحثك الخاص واستشر مستشاراً مالياً مؤهلاً قبل اتخاذ قرارات الاستثمار.") : ((key === "CONTRADICTIONS") ? f_L($c.child(92), "Contradictions", "Çelişkiler", "विरोधाभास", "تناقضات") : ((key === "WARNING") ? f_L($c.child(93), "Warning", "Uyarı", "चेतावनी", "تحذير") : ((key === "QUALITY") ? f_L($c.child(94), "Quality", "Kalite", "गुणवत्ता", "الجودة") : ((key === "BLOCKS") ? f_L($c.child(95), "Blocks", "Bloklar", "ब्लॉक", "الكتل") : "")))))))))))));
    }
    function f_dashVolumeEngine($c) {
      return f_L($c.child(96), "VOLUME ENGINE", "HACİM MOTORU", "वॉल्यूम इंजन", "محرك الحجم");
    }
    function f_dashEngine($c) {
      return f_L($c.child(97), "Engine:", "Motor:", "इंजन:", "المحرك:");
    }
    function f_dashData($c) {
      return f_L($c.child(98), "Data:", "Veri:", "डेटा:", "البيانات:");
    }
    function f_dashBar($c) {
      return f_L($c.child(99), "bar", "bar", "बार", "شمعة");
    }
    function f_dashCurrentCandle($c) {
      return f_L($c.child(100), "CURRENT CANDLE • VOLUMETRIC", "MEVCUT MUM • HACİMSEL", "वर्तमान कैंडल • वॉल्यूमेट्रिक", "الشمعة الحالية • حجمي");
    }
    function f_dashClosedCandle($c) {
      return f_L($c.child(101), "CLOSED CANDLE • VOLUMETRIC", "KAPALI MUM • HACİMSEL", "बंद कैंडल • वॉल्यूमेट्रिक", "الشمعة المغلقة • حجمي");
    }
    function f_dashGeometric($c) {
      return f_L($c.child(102), "(Geometric)", "(Geometrik)", "(ज्यामितीय)", "(هندسي)");
    }
    function f_dashIntrabar($c) {
      return f_L($c.child(103), "(Intrabar • LTF:", "(Intrabar • LTF:", "(इंट्राबार • LTF:", "(داخل الشمعة • LTF:");
    }
    function f_dashBuy($c) {
      return f_L($c.child(104), "▲ Buy", "▲ Alım", "▲ खरीद", "▲ شراء");
    }
    function f_dashSell($c) {
      return f_L($c.child(105), "▼ Sell", "▼ Satış", "▼ बिक्री", "▼ بيع");
    }
    function f_dashTotal($c) {
      return f_L($c.child(106), "◆ Total", "◆ Toplam", "◆ कुल", "◆ الإجمالي");
    }
    function f_dashDelta($c) {
      return f_L($c.child(107), "Delta", "Delta", "डेल्टा", "الدلتا");
    }
    function f_dashTrendVolumetrics($c) {
      return f_L($c.child(108), "TREND VOLUMETRICS", "TREND HACİMSEL", "रुझान वॉल्यूमेट्रिक", "حجم الاتجاه");
    }
    function f_dashType($c) {
      return f_L($c.child(109), "Type", "Tür", "प्रकार", "النوع");
    }
    function f_dashUptrend($c) {
      return f_L($c.child(110), "UPTREND", "YÜKSELİŞ", "तेजी", "صاعد");
    }
    function f_dashDowntrend($c) {
      return f_L($c.child(111), "DOWNTREND", "DÜŞÜŞ", "मंदी", "هابط");
    }
    function f_dashRange($c) {
      return f_L($c.child(112), "RANGE", "YATAY", "दायरा", "عرضي");
    }
    function f_dashPressureMomentum($c) {
      return f_L($c.child(113), "PRESSURE & MOMENTUM", "BASKI & MOMENTUM", "दबाव और गति", "الضغط والزخم");
    }
    function f_dashSellers($c) {
      return f_L($c.child(114), "▲ Sellers", "▲ Satıcılar", "▲ विक्रेता", "▲ البائعون");
    }
    function f_dashBuyers($c) {
      return f_L($c.child(115), "▼ Buyers", "▼ Alıcılar", "▼ खरीदार", "▼ المشترون");
    }
    function f_dashBodyAVG($c) {
      return f_L($c.child(116), "Body AVG", "Gövde ORT", "बॉडी औसत", "متوسط الجسم");
    }
    function f_dashTrend($c) {
      return f_L($c.child(117), "Trend", "Trend", "रुझान", "الاتجاه");
    }
    function f_dashExpanding($c) {
      return f_L($c.child(118), "EXPANDING", "GENİŞLEYEN", "विस्तारित", "متوسع");
    }
    function f_dashContracting($c) {
      return f_L($c.child(119), "CONTRACTING", "DARALAN", "संकुचित", "متقلص");
    }
    function f_dashStable($c) {
      return f_L($c.child(120), "STABLE", "STABLE", "स्थिर", "مستقر");
    }
    function f_dashTrendChannelBoundaries($c) {
      return f_L($c.child(121), "TREND CHANNEL BOUNDARIES", "TREND KANAL SINIRLARI", "रुझान चैनल सीमाएं", "حدود قناة الاتجاه");
    }
    function f_dashUpperChannel($c) {
      return f_L($c.child(122), "▲ Upper Channel @", "▲ Üst Kanal @", "▲ ऊपरी चैनल @", "▲ القناة العليا @");
    }
    function f_dashLowerChannel($c) {
      return f_L($c.child(123), "▼ Lower Channel @", "▼ Alt Kanal @", "▼ निचला चैनल @", "▼ القناة السفلى @");
    }
    function f_dashNeutral($c) {
      return f_L($c.child(124), "NEUTRAL", "NÖTR", "तटस्थ", "محايد");
    }
    function f_dashOverbought($c) {
      return f_L($c.child(125), "OVERBOUGHT", "AŞIRI ALIM", "अधिक खरीद", "تشبّع شرائي");
    }
    function f_dashOversold($c) {
      return f_L($c.child(126), "OVERSOLD", "AŞIRI SATIM", "अधिक बिक्री", "تشبّع بيعي");
    }
    function f_dashTrendIntelligence($c) {
      return f_L($c.child(127), "TREND INTELLIGENCE", "TREND ZEKASI", "रुझान बुद्धि", "ذكاء الاتجاه");
    }
    function f_dashHigh($c) {
      return f_L($c.child(128), "HIGH", "YÜKSEK", "उच्च", "مرتفع");
    }
    function f_dashMedium($c) {
      return f_L($c.child(129), "MEDIUM", "ORTA", "मध्यम", "متوسط");
    }
    function f_dashLow($c) {
      return f_L($c.child(130), "LOW", "DÜŞÜK", "निम्न", "منخفض");
    }
    function f_dashVeryStrong($c) {
      return f_L($c.child(131), "VERY STRONG", "ÇOK GÜÇLÜ", "बहुत मजबूत", "قوي جداً");
    }
    function f_dashStrong($c) {
      return f_L($c.child(132), "STRONG", "GÜÇLÜ", "मजबूत", "قوي");
    }
    function f_dashModerate($c) {
      return f_L($c.child(133), "MODERATE", "ORTA", "मध्यम", "متوسط");
    }
    function f_dashWeak($c) {
      return f_L($c.child(134), "WEAK", "ZAYIF", "कमजोर", "ضعيف");
    }
    function f_dashIncreasing($c) {
      return f_L($c.child(135), "INCREASING ▲", "ARTIYOR ▲", "बढ़ रहा है ▲", "متزايد ▲");
    }
    function f_dashDecreasing($c) {
      return f_L($c.child(136), "DECREASING ▼", "AZALIYOR ▼", "घट रहा है ▼", "متناقص ▼");
    }
    function f_dashTooltipEngine($c) {
      return f_L($c.child(137), "Real-time volume calculation engine", "Gerçek zamanlı hacim hesaplama motoru", "वास्तविक समय वॉल्यूम गणना इंजन", "محرك حساب الحجم في الوقت الفعلي");
    }
    function f_dashTooltipMethod($c) {
      return f_L($c.child(138), "Intrabar: precise LTF data | Geometric: approximation", "Intrabar: kesin LTF verisi | Geometrik: yaklaşık", "इंट्राबार: सटीक LTF डेटा | ज्यामितीय: अनुमान", "داخل الشمعة: بيانات LTF دقيقة | هندسي: تقريبي");
    }
    function f_dashTooltipData($c) {
      return f_L($c.child(139), "Available historical bars", "Mevcut geçmiş barlar", "उपलब्ध ऐतिहासिक बार", "الشموع التاريخية المتاحة");
    }
    function f_dashTooltipScannable($c) {
      return f_L($c.child(140), "Total scannable bars with valid volume data", "Geçerli hacim verisi olan toplam taranabilir barlar", "मान्य वॉल्यूम डेटा वाले कुल स्कैन करने योग्य बार", "إجمالي الشموع القابلة للمسح ببيانات حجم صالحة");
    }
    function f_dashTooltipBuy($c) {
      return f_L($c.child(141), "Buying volume (aggressive buyers)", "Alım hacmi (agresif alıcılar)", "खरीद वॉल्यूम (आक्रामक खरीदार)", "حجم الشراء (مشترون عدوانيون)");
    }
    function f_dashTooltipSell($c) {
      return f_L($c.child(142), "Selling volume (aggressive sellers)", "Satış hacmi (agresif satıcılar)", "बिक्री वॉल्यूम (आक्रामक विक्रेता)", "حجم البيع (بائعون عدوانيون)");
    }
    function f_dashTooltipTotal($c) {
      return f_L($c.child(143), "Total volume (buy + sell)", "Toplam hacim (alım + satış)", "कुल वॉल्यूम (खरीद + बिक्री)", "الحجم الإجمالي (شراء + بيع)");
    }
    function f_dashTooltipDelta($c) {
      return f_L($c.child(144), "Net delta (buy - sell)", "Net delta (alım - satış)", "शुद्ध डेल्टा (खरीद - बिक्री)", "صافي الدلتا (شراء - بيع)");
    }
    function f_dashTooltipTrendVolume($c) {
      return f_L($c.child(145), "Aggregated volume data across latest active trend", "En son aktif trend boyunca toplanan hacim verisi", "नवीनतम सक्रिय रुझान में एकत्रित वॉल्यूम डेटा", "بيانات الحجم المجمّعة عبر أحدث اتجاه نشط");
    }
    function f_dashTooltipTrendBuy($c) {
      return f_L($c.child(146), "Total buy volume across trend blocks", "Trend blokları boyunca toplam alım hacmi", "रुझान ब्लॉकों में कुल खरीद वॉल्यूम", "إجمالي حجم الشراء عبر كتل الاتجاه");
    }
    function f_dashTooltipTrendSell($c) {
      return f_L($c.child(147), "Total sell volume across trend blocks", "Trend blokları boyunca toplam satış hacmi", "रुझान ब्लॉकों में कुल बिक्री वॉल्यूम", "إجمالي حجم البيع عبر كتل الاتجاه");
    }
    function f_dashTooltipTrendDelta($c) {
      return f_L($c.child(148), "Net delta with percentage", "Yüzde ile net delta", "प्रतिशत के साथ शुद्ध डेल्टा", "صافي الدلتا مع النسبة المئوية");
    }
    function f_dashTooltipType($c) {
      return f_L($c.child(149), "Trend direction classification", "Trend yönü sınıflandırması", "रुझान दिशा वर्गीकरण", "تصنيف اتجاه الترند");
    }
    function f_dashTooltipPressure($c) {
      return f_L($c.child(150), "Pin rejection pressure and volume momentum analysis", "Pin reddetme baskısı ve hacim momentum analizi", "पिन अस्वीकृति दबाव और वॉल्यूम गति विश्लेषण", "تحليل ضغط رفض الفتيل وزخم الحجم");
    }
    function f_dashTooltipSellersPin($c) {
      return f_L($c.child(151), "Average upper pin (seller rejection)", "Ortalama üst pin (satıcı reddi)", "औसत ऊपरी पिन (विक्रेता अस्वीकृति)", "متوسط الفتيل العلوي (رفض البائعين)");
    }
    function f_dashTooltipBuyersPin($c) {
      return f_L($c.child(152), "Average lower pin (buyer rejection)", "Ortalama alt pin (alıcı reddi)", "औसत निचली पिन (खरीदार अस्वीकृति)", "متوسط الفتيل السفلي (رفض المشترين)");
    }
    function f_dashTooltipBodyAVG($c) {
      return f_L($c.child(153), "Average candle body size", "Ortalama mum gövdesi boyutu", "औसत कैंडल बॉडी आकार", "متوسط حجم جسم الشمعة");
    }
    function f_dashTooltipBodyTrend($c) {
      return f_L($c.child(154), "Body expansion status", "Gövde genişleme durumu", "बॉडी विस्तार स्थिति", "حالة توسّع الجسم");
    }
    function f_dashTooltipChannelBounds($c) {
      return f_L($c.child(155), "Upper/Lower trend-channel boundaries (display-aligned)", "Üst/Alt trend-kanal sınırları (görüntüye hizalı)", "ऊपरी/निचली रुझान-चैनल सीमाएं (प्रदर्शन-संरेखित)", "الحدود العليا/السفلى لقناة الاتجاه (محاذاة العرض)");
    }
    function f_dashTooltipUpper($c) {
      return f_L($c.child(156), "Upper channel boundary | Δ vs current price", "Üst kanal sınırı | Mevcut fiyat karşısında Δ", "ऊपरी चैनल सीमा | वर्तमान मूल्य बनाम Δ", "حد القناة العليا | Δ مقابل السعر الحالي");
    }
    function f_dashTooltipLower($c) {
      return f_L($c.child(157), "Lower channel boundary | Δ vs current price", "Alt kanal sınırı | Mevcut fiyat karşısında Δ", "निचली चैनल सीमा | वर्तमान मूल्य बनाम Δ", "حد القناة السفلى | Δ مقابل السعر الحالي");
    }
    function f_dashTooltipWidth($c) {
      return f_L($c.child(158), "Channel width (upper - lower)", "Kanal genişliği (üst - alt)", "चैनल चौड़ाई (ऊपरी - निचली)", "عرض القناة (العليا - السفلى)");
    }
    function f_dashTooltipPosition($c) {
      return f_L($c.child(159), "Price position within channel (0%=lower, 100%=upper)", "Kanal içinde fiyat pozisyonu (0%=alt, 100%=üst)", "चैनल के भीतर मूल्य स्थिति (0%=निचला, 100%=ऊपरी)", "موقع السعر داخل القناة (0%=السفلى، 100%=العليا)");
    }
    function f_dashTooltipRR($c) {
      return f_L($c.child(160), "Risk/Reward ratio (distance to upper : distance to lower)", "Risk/Ödül oranı (üste mesafe : alta mesafe)", "जोखिम/इनाम अनुपात (ऊपर की दूरी : नीचे की दूरी)", "نسبة المخاطرة/العائد (المسافة للعليا : المسافة للسفلى)");
    }
    function f_dashTooltipStatus($c) {
      return f_L($c.child(161), "Position status within channel", "Kanal içinde pozisyon durumu", "चैनल के भीतर स्थिति स्थिति", "حالة الموقع داخل القناة");
    }
    function f_dashTooltipQuality($c, q$2, c) {
      return f_L($c.child(162), (((("Trend quality: Score: " + str.tostring(q$2, "#")) + "/100 | Angle(15) + Delta(10) + Volume(10) + Body(10) + Pins(8) - Conflicts(") + str.tostring(c)) + ")"), (((("Trend kalitesi: Puan: " + str.tostring(q$2, "#")) + "/100 | Açı(15) + Delta(10) + Hacim(10) + Gövde(10) + Pinler(8) - Çatışmalar(") + str.tostring(c)) + ")"), (((("रुझान गुणवत्ता: स्कोर: " + str.tostring(q$2, "#")) + "/100 | कोण(15) + डेल्टा(10) + वॉल्यूम(10) + बॉडी(10) + पिन(8) - संघर्ष(") + str.tostring(c)) + ")"), (((("جودة الاتجاه: النقاط: " + str.tostring(q$2, "#")) + "/100 | الزاوية(15) + الدلتا(10) + الحجم(10) + الجسم(10) + الفتيل(8) - التناقضات(") + str.tostring(c)) + ")"));
    }
    function f_dashTooltipConfidence($c) {
      return f_L($c.child(163), "Confidence level based on quality score", "Kalite puanına dayalı güven seviyesi", "गुणवत्ता स्कोर के आधार पर विश्वास स्तर", "مستوى الثقة بناءً على نقاط الجودة");
    }
    function f_dashTooltipStrength($c) {
      return f_L($c.child(164), "Trend strength based on angle steepness", "Açı dikliğine dayalı trend gücü", "कोण तीव्रता के आधार पर रुझान शक्ति", "قوة الاتجاه بناءً على حدّة الزاوية");
    }
    function f_dashTooltipVolMomentum($c) {
      return f_L($c.child(165), "Volume momentum direction across blocks", "Bloklar boyunca hacim momentum yönü", "ब्लॉकों में वॉल्यूम गति दिशा", "اتجاه زخم الحجم عبر الكتل");
    }
    function f_isHigherPosition($c, a, b$2) {
      let $result = NaN;
      if ((!(a.valid) || !(b$2.valid))) {
        $result = DIR_RANGE;
      } else {
        let midA = ((a.newHigh + a.newLow) / 2);
        let midB = ((b$2.newHigh + b$2.newLow) / 2);
        $result = ((midA > midB) ? DIR_UP : ((midA < midB) ? DIR_DOWN : DIR_RANGE));
      }
      return $result;
    }
    function f_yangZhangVolatility($c, period) {
      let sumOvSq = 0;
      let sumOv = 0;
      let sumClSq = 0;
      let sumCl = 0;
      let sumRS = 0;
      let n$9 = math.max(2, period);
      for (let i = 0, $step16 = $.loopStep(i, (n$9 - 1), 1); $step16 > 0 ? i <= (n$9 - 1) : i >= (n$9 - 1); i += $step16) {
        let ov = math.log(($.series("open", i) / $.series("close", (i + 1))));
        sumOv = sumOv + (ov);
        sumOvSq = sumOvSq + ((ov * ov));
        let cl = math.log(($.series("close", i) / $.series("open", i)));
        sumCl = sumCl + (cl);
        sumClSq = sumClSq + ((cl * cl));
        let logHO = math.log(($.series("high", i) / $.series("open", i)));
        let logHC = math.log(($.series("high", i) / $.series("close", i)));
        let logLO = math.log(($.series("low", i) / $.series("open", i)));
        let logLC = math.log(($.series("low", i) / $.series("close", i)));
        sumRS = sumRS + (((logHO * logHC) + (logLO * logLC)));
      }
      let nm1 = ((n$9 - 1));
      let varOv = ((sumOvSq / nm1) - ((sumOv * sumOv) / ((n$9) * nm1)));
      let varCl = ((sumClSq / nm1) - ((sumCl * sumCl) / ((n$9) * nm1)));
      let varRS = (sumRS / (n$9));
      let k = (0.34 / (1.34 + (((n$9 + 1)) / ((n$9 - 1)))));
      let varYZ = ((varOv + (k * varCl)) + ((1 - k) * varRS));
      let sigma = math.sqrt(math.max(0, varYZ));
      return (sigma * $.close);
    }
    function f_calcChannelAngle($c, priceChange, barSpan, yzVolPrice) {
      let $result = NaN;
      if (((barSpan === 0) || (yzVolPrice <= 0))) {
        $result = 0;
      } else {
        let expectedMove = (yzVolPrice * math.sqrt((barSpan)));
        let normalizedChange = ((expectedMove > 0) ? (priceChange / expectedMove) : 0);
        $result = math.todegrees(math.atan(normalizedChange));
      }
      return $result;
    }
    function f_clearAllChannels($c) {
      let n$10 = array.size(trendChannels.v);
      if ((n$10 > 0)) {
        for (let i$2 = 0, $step17 = $.loopStep(i$2, (n$10 - 1), 1); $step17 > 0 ? i$2 <= (n$10 - 1) : i$2 >= (n$10 - 1); i$2 += $step17) {
          let ch = array.get(trendChannels.v, i$2);
          $.method(ch, "clear", [["TrendChannel", (...a) => clear($c.child(166), ...a)]], []);
        }
      }
      return array.clear(trendChannels.v);
    }
    function f_lockBlockTrend($c, blockIdx, trendType) {
      let $result = NaN;
      if ((blockIdx < array.size(analyticsData.v))) {
        let blk = array.get(analyticsData.v, blockIdx);
        if (!(blk.trendLocked)) {
          blk.trendType = trendType;
          blk.trendLocked = true;
          $result = array.set(analyticsData.v, blockIdx, blk);
        }
      }
      return $result;
    }
    function f_findSegmentExtremes($c, segStart, segEnd) {
      let highestHigh = NaN;
      let lowestHigh = NaN;
      let highestLow = NaN;
      let lowestLow = NaN;
      let highestHighIdx = NaN;
      let lowestHighIdx = NaN;
      let highestLowIdx = NaN;
      let lowestLowIdx = NaN;
      for (let i$3 = segStart, $step18 = $.loopStep(i$3, segEnd, 1); $step18 > 0 ? i$3 <= segEnd : i$3 >= segEnd; i$3 += $step18) {
        if ((i$3 < array.size(analyticsData.v))) {
          let blk$2 = array.get(analyticsData.v, i$3);
          if (blk$2.valid) {
            if (($.na(highestHigh) || (blk$2.newHigh > highestHigh))) {
              highestHigh = blk$2.newHigh;
              highestHighIdx = blk$2.centerIdx;
            }
            if (($.na(lowestHigh) || (blk$2.newHigh < lowestHigh))) {
              lowestHigh = blk$2.newHigh;
              lowestHighIdx = blk$2.centerIdx;
            }
            if (($.na(highestLow) || (blk$2.newLow > highestLow))) {
              highestLow = blk$2.newLow;
              highestLowIdx = blk$2.centerIdx;
            }
            if (($.na(lowestLow) || (blk$2.newLow < lowestLow))) {
              lowestLow = blk$2.newLow;
              lowestLowIdx = blk$2.centerIdx;
            }
          }
        }
      }
      return [highestHigh, lowestHigh, highestLow, lowestLow, highestHighIdx, lowestHighIdx, highestLowIdx, lowestLowIdx];
    }
    function f_detectTrendChannels($c, rangeThreshold, yzVol) {
      let numBlocks = array.size(analyticsData.v);
      let $result = NaN;
      if ((numBlocks < 2)) {
        $result = false;
      } else {
        let i$4 = 0;
        let $guard19 = 0;
        while ((i$4 < (numBlocks - 1))) {
          if (++$guard19 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
          let newerBlk = array.get(analyticsData.v, i$4);
          let olderBlk = array.get(analyticsData.v, (i$4 + 1));
          let dir = 0;
          if (newerBlk.trendLocked) {
            dir = newerBlk.trendType;
          } else {
            dir = f_isHigherPosition($c.child(167), newerBlk, olderBlk);
          }
          if ((dir === DIR_RANGE)) {
            f_lockBlockTrend($c.child(168), i$4, DIR_RANGE);
            i$4 = i$4 + (1);
            continue;
          }
          let segStart$2 = i$4;
          let segEnd$2 = (i$4 + 1);
          f_lockBlockTrend($c.child(169), segStart$2, dir);
          let $guard20 = 0;
          while ((segEnd$2 < (numBlocks - 1))) {
            if (++$guard20 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
            let blkNewer = array.get(analyticsData.v, segEnd$2);
            let blkOlder = array.get(analyticsData.v, (segEnd$2 + 1));
            let nextDir = 0;
            if (blkNewer.trendLocked) {
              nextDir = blkNewer.trendType;
            } else {
              nextDir = f_isHigherPosition($c.child(170), blkNewer, blkOlder);
            }
            if (((nextDir === dir) || (blkOlder.trendLocked && (blkOlder.trendType === dir)))) {
              f_lockBlockTrend($c.child(171), segEnd$2, dir);
              segEnd$2 = segEnd$2 + (1);
            } else {
              f_lockBlockTrend($c.child(172), segEnd$2, nextDir);
              break;
            }
          }
          f_lockBlockTrend($c.child(173), segEnd$2, dir);
          let [highestHigh$2, lowestHigh$2, highestLow$2, lowestLow$2, hhIdx, lhIdx, hlIdx, llIdx] = $.tuple(f_findSegmentExtremes($c.child(174), segStart$2, segEnd$2));
          if ((((!($.na(highestHigh$2)) && !($.na(lowestHigh$2))) && !($.na(highestLow$2))) && !($.na(lowestLow$2)))) {
            let blkOldest = array.get(analyticsData.v, segEnd$2);
            let blkNewest = array.get(analyticsData.v, segStart$2);
            let segmentX1 = blkOldest.centerIdx;
            let segmentX2 = blkNewest.centerIdx;
            let upperSlope = NaN;
            let lowerSlope = NaN;
            let upperY1 = NaN;
            let upperY2 = NaN;
            let lowerY1 = NaN;
            let lowerY2 = NaN;
            if ((dir === DIR_DOWN)) {
              let upperSpan = (lhIdx - hhIdx);
              let lowerSpan = (llIdx - hlIdx);
              upperSlope = ($.ne(upperSpan, 0) ? ((lowestHigh$2 - highestHigh$2) / upperSpan) : 0);
              lowerSlope = ($.ne(lowerSpan, 0) ? ((lowestLow$2 - highestLow$2) / lowerSpan) : 0);
              upperY1 = (highestHigh$2 + (upperSlope * (segmentX1 - hhIdx)));
              upperY2 = (highestHigh$2 + (upperSlope * (segmentX2 - hhIdx)));
              lowerY1 = (highestLow$2 + (lowerSlope * (segmentX1 - hlIdx)));
              lowerY2 = (highestLow$2 + (lowerSlope * (segmentX2 - hlIdx)));
            } else if ((dir === DIR_UP)) {
              let upperSpan$2 = (hhIdx - lhIdx);
              let lowerSpan$2 = (hlIdx - llIdx);
              upperSlope = ($.ne(upperSpan$2, 0) ? ((highestHigh$2 - lowestHigh$2) / upperSpan$2) : 0);
              lowerSlope = ($.ne(lowerSpan$2, 0) ? ((highestLow$2 - lowestLow$2) / lowerSpan$2) : 0);
              upperY1 = (lowestHigh$2 + (upperSlope * (segmentX1 - lhIdx)));
              upperY2 = (lowestHigh$2 + (upperSlope * (segmentX2 - lhIdx)));
              lowerY1 = (lowestLow$2 + (lowerSlope * (segmentX1 - llIdx)));
              lowerY2 = (lowestLow$2 + (lowerSlope * (segmentX2 - llIdx)));
            } else {
              upperSlope = 0;
              lowerSlope = 0;
              upperY1 = blkOldest.newHigh;
              upperY2 = blkNewest.newHigh;
              lowerY1 = blkOldest.newLow;
              lowerY2 = blkNewest.newLow;
            }
            let midY1 = ((upperY1 + lowerY1) / 2);
            let midY2 = ((upperY2 + lowerY2) / 2);
            let priceChange$2 = (midY2 - midY1);
            let segmentSpan = math.abs((segmentX2 - segmentX1));
            let angleDeg = f_calcChannelAngle($c.child(175), priceChange$2, segmentSpan, yzVol);
            let upperX1 = segmentX1;
            let upperX2 = segmentX2;
            let lowerX1 = segmentX1;
            let lowerX2 = segmentX2;
            let finalType = dir;
            if ((math.abs(angleDeg) <= rangeThreshold)) {
              finalType = 0;
            }
            let channel = { __type: "TrendChannel", channelType: finalType, startBlock: (segStart$2 + 1), endBlock: (segEnd$2 + 1), angleDeg: angleDeg, upperX1: upperX1, upperX2: upperX2, lowerX1: lowerX1, lowerX2: lowerX2, upperY1: upperY1, upperY2: upperY2, lowerY1: lowerY1, lowerY2: lowerY2, upperLine: NaN, lowerLine: NaN };
            array.push(trendChannels.v, channel);
          }
          i$4 = (segEnd$2 + 1);
        }
        $result = true;
      }
      return $result;
    }
    function f_drawAllChannels($c, projLen, upCol, dnCol, rangeCol, lineWidth, lineStyle, showRange) {
      let lstyle = ((lineStyle === "solid") ? line.style_solid : ((lineStyle === "dashed") ? line.style_dashed : line.style_dotted));
      let n$11 = array.size(trendChannels.v);
      let $result = NaN;
      if ((n$11 > 0)) {
        for (let i$5 = 0, $step21 = $.loopStep(i$5, (n$11 - 1), 1); $step21 > 0 ? i$5 <= (n$11 - 1) : i$5 >= (n$11 - 1); i$5 += $step21) {
          let ch$2 = array.get(trendChannels.v, i$5);
          if (((ch$2.channelType === DIR_RANGE) && !(showRange))) {
            continue;
          }
          let chCol = ((ch$2.channelType === DIR_UP) ? upCol : ((ch$2.channelType === DIR_DOWN) ? dnCol : rangeCol));
          let currentProjLen = ((i$5 === 0) ? projLen : 0);
          let upperBarSpan = (ch$2.upperX2 - ch$2.upperX1);
          let lowerBarSpan = (ch$2.lowerX2 - ch$2.lowerX1);
          let upperSlope$2 = ((upperBarSpan > 0) ? ((ch$2.upperY2 - ch$2.upperY1) / upperBarSpan) : 0);
          let lowerSlope$2 = ((lowerBarSpan > 0) ? ((ch$2.lowerY2 - ch$2.lowerY1) / lowerBarSpan) : 0);
          let upperX2Proj = (ch$2.upperX2 + currentProjLen);
          let lowerX2Proj = (ch$2.lowerX2 + currentProjLen);
          let upperY2Proj = (ch$2.upperY2 + (upperSlope$2 * currentProjLen));
          let lowerY2Proj = (ch$2.lowerY2 + (lowerSlope$2 * currentProjLen));
          let upperLn = line.new(ch$2.upperX1, ch$2.upperY1, upperX2Proj, upperY2Proj, $.named({ xloc: "bar_index", extend: "none", color: chCol, width: lineWidth, style: lstyle }));
          let lowerLn = line.new(ch$2.lowerX1, ch$2.lowerY1, lowerX2Proj, lowerY2Proj, $.named({ xloc: "bar_index", extend: "none", color: chCol, width: lineWidth, style: lstyle }));
          ch$2.upperLine = upperLn;
          ch$2.lowerLine = lowerLn;
          $result = array.set(trendChannels.v, i$5, ch$2);
        }
      }
      return $result;
    }
    let G_VOL = "═══ Volume Engine ═══";
    let G_DASH = "═══ Smart Dashboard ═══";
    let i_calcMethod = input.string("Geometry (Approx)", "Calculation Method");
    let i_useCustomLTF = input.bool(true, "Use custom lower timeframe");
    let i_customLTF = input.timeframe("15S", "Lower timeframe (LTF)");
    let i_globalPeriodBoxes = input.int(5, "Global Period (Boxes)");
    let i_showDash = input.bool(true, "Show Dashboard");
    let i_dashPos = input.string("top_right", "Position");
    let G_TREND = "═══ Multi-Segment Trend ═══";
    let i_trendEnable = input.bool(true, "Enable Trend Detection");
    let i_rangeAngleThreshold = input.float(10, "Range Angle Threshold (°)");
    let i_trendMinBlocks = input.int(2, "Minimum Blocks per Segment");
    let i_showRangeSegments = input.bool(true, "Show Range Segments");
    let i_trendUpColor = input.color(color.rgb(34, 197, 94), "Uptrend Line Color");
    let i_trendDnColor = input.color(color.rgb(239, 68, 68), "Downtrend Line Color");
    let i_trendRangeColor = input.color(color.rgb(148, 163, 184), "Range Line Color");
    let i_trendLineWidth = input.int(2, "Trend Line Width");
    let i_trendLineStyle = input.string("solid", "Trend Line Style");
    let i_trendProject = input.bool(true, "Project to Future");
    let G_CORE = "═══ Core Calculation ═══";
    let i_coreEnable = input.bool(true, "Enable Core Calculation");
    let i_coreDrawLines = input.bool(true, "Draw Core Lines");
    let i_coreProjectFwd = input.bool(true, "Offset / Projection (to Future)");
    let i_coreNearestOnly = input.bool(true, "Nearest Only (1 Up / 1 Down)");
    let i_coreShowMax = input.bool(true, "Include MAX Buy/Sell Levels");
    let i_coreShowMin = input.bool(true, "Include MIN Buy/Sell Levels");
    let i_pocEnable = input.bool(true, "Enable POC");
    let i_pocShowNearest = input.bool(true, "Show POC Nearest Up/Down");
    let i_pocBinProfile = input.bool(true, "POC: Volume Profile Bins (All Plans)");
    let i_pocBinCount = input.int(25, "POC Bin Resolution");
    let i_coreLineWidth = input.int(1, "Line Width");
    let _coreBuyCol = color.rgb(59, 130, 246);
    let _coreSellCol = color.rgb(244, 63, 94);
    let _pocCol = color.rgb(234, 179, 8);
    let _pocColDim = color.new(_pocCol, 25);
    const lnCoreUp = $c.cell(176);
    if (!lnCoreUp.ready) {
      lnCoreUp.set(NaN);
    }
    const lnCoreDn = $c.cell(177);
    if (!lnCoreDn.ready) {
      lnCoreDn.set(NaN);
    }
    const lnPOCUp = $c.cell(178);
    if (!lnPOCUp.ready) {
      lnPOCUp.set(NaN);
    }
    const lnPOCDn = $c.cell(179);
    if (!lnPOCDn.ready) {
      lnPOCDn.set(NaN);
    }
    const lblCoreUp = $c.cell(180);
    if (!lblCoreUp.ready) {
      lblCoreUp.set(NaN);
    }
    const lblCoreDn = $c.cell(181);
    if (!lblCoreDn.ready) {
      lblCoreDn.set(NaN);
    }
    const lblPOCUp = $c.cell(182);
    if (!lblPOCUp.ready) {
      lblPOCUp.set(NaN);
    }
    const lblPOCDn = $c.cell(183);
    if (!lblPOCDn.ready) {
      lblPOCDn.set(NaN);
    }
    let _T_MAX_BUY = 0;
    let _T_MAX_SELL = 1;
    let _T_MIN_BUY = 2;
    let _T_MIN_SELL = 3;
    let _T_POC = 10;
    const _consSrc = $c.cell(184);
    if (!_consSrc.ready) {
      _consSrc.set(array.new_int());
    }
    const _consType = $c.cell(185);
    if (!_consType.ready) {
      _consType.set(array.new_int());
    }
    const _consPrice = $c.cell(186);
    if (!_consPrice.ready) {
      _consPrice.set(array.new_float());
    }
    let _CONS_MAX = 260;
    function f_isConsumed($c, src, typ, prc) {
      let tol = ($.syminfo.mintick * 0.5);
      let hit = false;
      let n$12 = array.size(_consSrc.v);
      if ((n$12 > 0)) {
        for (let i$6 = 0, $step22 = $.loopStep(i$6, (n$12 - 1), 1); $step22 > 0 ? i$6 <= (n$12 - 1) : i$6 >= (n$12 - 1); i$6 += $step22) {
          if ((((array.get(_consSrc.v, i$6) === src) && (array.get(_consType.v, i$6) === typ)) && (math.abs((array.get(_consPrice.v, i$6) - prc)) <= tol))) {
            hit = true;
          }
        }
      }
      return hit;
    }
    function f_markConsumed($c, src$2, typ$2, prc$2) {
      array.push(_consSrc.v, src$2);
      array.push(_consType.v, typ$2);
      array.push(_consPrice.v, prc$2);
      let $result = NaN;
      let $guard23 = 0;
      while ((array.size(_consSrc.v) > _CONS_MAX)) {
        if (++$guard23 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        array.shift(_consSrc.v);
        array.shift(_consType.v);
        $result = array.shift(_consPrice.v);
      }
      return $result;
    }
    function f_pruneConsumed($c, minSrc) {
      let $result = NaN;
      let $guard24 = 0;
      while (((array.size(_consSrc.v) > 0) && (array.get(_consSrc.v, 0) < minSrc))) {
        if (++$guard24 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        array.shift(_consSrc.v);
        array.shift(_consType.v);
        $result = array.shift(_consPrice.v);
      }
      return $result;
    }
    function f_ensureLine($c, l, col, st) {
      let out = l;
      if ($.na(out)) {
        out = line.new($.bar_index, $.close, $.bar_index, $.close, $.named({ xloc: "bar_index", extend: "none", color: col, style: st, width: i_coreLineWidth }));
      } else {
        line.set_width(out, i_coreLineWidth);
        line.set_style(out, st);
        line.set_color(out, col);
      }
      return out;
    }
    function f_hideLine($c, l$2, x, y) {
      let $result = NaN;
      if (!($.na(l$2))) {
        line.set_xy1(l$2, x, y);
        line.set_xy2(l$2, x, y);
        $result = line.set_color(l$2, color.new(color.gray, 100));
      }
      return $result;
    }
    function f_setHLine($c, l$3, x1, x2, y$2, col$2) {
      let $result = NaN;
      if (!($.na(l$3))) {
        line.set_xy1(l$3, x1, y$2);
        line.set_xy2(l$3, x2, y$2);
        line.set_color(l$3, col$2);
        $result = line.set_width(l$3, i_coreLineWidth);
      }
      return $result;
    }
    function f_typeName($c, typ$3) {
      return ((typ$3 === _T_MAX_BUY) ? "MAX BUY" : ((typ$3 === _T_MAX_SELL) ? "MAX SELL" : ((typ$3 === _T_MIN_BUY) ? "MIN BUY" : ((typ$3 === _T_MIN_SELL) ? "MIN SELL" : "LEVEL"))));
    }
    function f_ensureLabel($c, lb, col$3) {
      let out$2 = lb;
      if ($.na(out$2)) {
        out$2 = label.new($.bar_index, $.close, "", $.named({ style: label.style_label_left, size: GLOBAL_TEXT_SIZE, textcolor: col$3, color: color.new(color.black, 85) }));
      } else {
        label.set_size(out$2, GLOBAL_TEXT_SIZE);
      }
      return out$2;
    }
    function f_hideLabel($c, lb$2) {
      let $result = NaN;
      if (!($.na(lb$2))) {
        label.set_text(lb$2, "");
        label.set_xy(lb$2, $.bar_index, $.close);
        $result = label.set_textcolor(lb$2, color.new(color.gray, 100));
      }
      return $result;
    }
    function f_setLineLabel($c, lb$3, x$2, y$3, txt, col$4) {
      let $result = NaN;
      if (!($.na(lb$3))) {
        label.set_xy(lb$3, x$2, y$3);
        label.set_text(lb$3, txt);
        label.set_textcolor(lb$3, col$4);
        label.set_style(lb$3, label.style_label_left);
        $result = label.set_size(lb$3, GLOBAL_TEXT_SIZE);
      }
      return $result;
    }
    function f_pickNearestExt($c, refP) {
      let upP = NaN;
      let upDist = NaN;
      let upSrc = NaN;
      let upTyp = NaN;
      let upBox = NaN;
      let dnP = NaN;
      let dnDist = NaN;
      let dnSrc = NaN;
      let dnTyp = NaN;
      let dnBox = NaN;
      for (let gi = 0, $step25 = $.loopStep(gi, (i_groups - 1), 1); $step25 > 0 ? gi <= (i_groups - 1) : gi >= (i_groups - 1); gi += $step25) {
        let bc = array.get(coreBoxes.v, gi);
        if (bc.valid) {
          if (i_coreShowMax) {
            let p1 = bc.maxBuyHigh;
            let s1 = ($.bar_index - bc.maxBuyOff);
            if ((!($.na(p1)) && !(f_isConsumed($c.child(187), s1, _T_MAX_BUY, p1)))) {
              if ((p1 > refP)) {
                let d1 = (p1 - refP);
                if (($.na(upDist) || (d1 < upDist))) {
                  upDist = d1;
                  upP = p1;
                  upSrc = s1;
                  upTyp = _T_MAX_BUY;
                  upBox = (gi + 1);
                }
              }
              if ((p1 < refP)) {
                let d1d = (refP - p1);
                if (($.na(dnDist) || (d1d < dnDist))) {
                  dnDist = d1d;
                  dnP = p1;
                  dnSrc = s1;
                  dnTyp = _T_MAX_BUY;
                  dnBox = (gi + 1);
                }
              }
            }
            let p2 = bc.maxSellLow;
            let s2 = ($.bar_index - bc.maxSellOff);
            if ((!($.na(p2)) && !(f_isConsumed($c.child(188), s2, _T_MAX_SELL, p2)))) {
              if ((p2 > refP)) {
                let d2 = (p2 - refP);
                if (($.na(upDist) || (d2 < upDist))) {
                  upDist = d2;
                  upP = p2;
                  upSrc = s2;
                  upTyp = _T_MAX_SELL;
                  upBox = (gi + 1);
                }
              }
              if ((p2 < refP)) {
                let d2d = (refP - p2);
                if (($.na(dnDist) || (d2d < dnDist))) {
                  dnDist = d2d;
                  dnP = p2;
                  dnSrc = s2;
                  dnTyp = _T_MAX_SELL;
                  dnBox = (gi + 1);
                }
              }
            }
          }
          if (i_coreShowMin) {
            let p3 = bc.minBuyHigh;
            let s3 = ($.bar_index - bc.minBuyOff);
            if ((!($.na(p3)) && !(f_isConsumed($c.child(189), s3, _T_MIN_BUY, p3)))) {
              if ((p3 > refP)) {
                let d3 = (p3 - refP);
                if (($.na(upDist) || (d3 < upDist))) {
                  upDist = d3;
                  upP = p3;
                  upSrc = s3;
                  upTyp = _T_MIN_BUY;
                  upBox = (gi + 1);
                }
              }
              if ((p3 < refP)) {
                let d3d = (refP - p3);
                if (($.na(dnDist) || (d3d < dnDist))) {
                  dnDist = d3d;
                  dnP = p3;
                  dnSrc = s3;
                  dnTyp = _T_MIN_BUY;
                  dnBox = (gi + 1);
                }
              }
            }
            let p4 = bc.minSellLow;
            let s4 = ($.bar_index - bc.minSellOff);
            if ((!($.na(p4)) && !(f_isConsumed($c.child(190), s4, _T_MIN_SELL, p4)))) {
              if ((p4 > refP)) {
                let d4 = (p4 - refP);
                if (($.na(upDist) || (d4 < upDist))) {
                  upDist = d4;
                  upP = p4;
                  upSrc = s4;
                  upTyp = _T_MIN_SELL;
                  upBox = (gi + 1);
                }
              }
              if ((p4 < refP)) {
                let d4d = (refP - p4);
                if (($.na(dnDist) || (d4d < dnDist))) {
                  dnDist = d4d;
                  dnP = p4;
                  dnSrc = s4;
                  dnTyp = _T_MIN_SELL;
                  dnBox = (gi + 1);
                }
              }
            }
          }
        }
      }
      return [upP, upSrc, upTyp, upBox, dnP, dnSrc, dnTyp, dnBox];
    }
    function f_pickNearestPOC($c, refP$2) {
      let upP$2 = NaN;
      let upSrc$2 = NaN;
      let upDist$2 = NaN;
      let upBox$2 = NaN;
      let dnP$2 = NaN;
      let dnSrc$2 = NaN;
      let dnDist$2 = NaN;
      let dnBox$2 = NaN;
      for (let gi$2 = 0, $step26 = $.loopStep(gi$2, (i_groups - 1), 1); $step26 > 0 ? gi$2 <= (i_groups - 1) : gi$2 >= (i_groups - 1); gi$2 += $step26) {
        let bc$2 = array.get(coreBoxes.v, gi$2);
        if (bc$2.valid) {
          let p$2 = bc$2.pocPrice;
          let src$3 = ($.bar_index - bc$2.pocOff);
          if ((!($.na(p$2)) && !(f_isConsumed($c.child(191), src$3, _T_POC, p$2)))) {
            if ((p$2 > refP$2)) {
              let d = (p$2 - refP$2);
              if (($.na(upDist$2) || (d < upDist$2))) {
                upDist$2 = d;
                upP$2 = p$2;
                upSrc$2 = src$3;
                upBox$2 = (gi$2 + 1);
              }
            }
            if ((p$2 < refP$2)) {
              let d2$2 = (refP$2 - p$2);
              if (($.na(dnDist$2) || (d2$2 < dnDist$2))) {
                dnDist$2 = d2$2;
                dnP$2 = p$2;
                dnSrc$2 = src$3;
                dnBox$2 = (gi$2 + 1);
              }
            }
          }
        }
      }
      return [upP$2, upSrc$2, upBox$2, dnP$2, dnSrc$2, dnBox$2];
    }
    function f_classifyCandlePattern($c, bodyR, upperR, lowerR, isBull) {
      let pattern = "STANDARD";
      let bias = "NEUTRAL";
      if ((bodyR < 10)) {
        if (((lowerR > 65) && (upperR < 15))) {
          pattern = "DRAGONFLY";
          bias = "BULLISH";
        } else if (((upperR > 65) && (lowerR < 15))) {
          pattern = "GRAVESTONE";
          bias = "BEARISH";
        } else {
          pattern = "DOJI";
          bias = "NEUTRAL";
        }
      } else if (((bodyR < 35) && (math.abs((upperR - lowerR)) < 20))) {
        pattern = "SPINNING_TOP";
        bias = "NEUTRAL";
      } else if ((bodyR > 80)) {
        pattern = "MARUBOZU";
        bias = (isBull ? "BULLISH" : "BEARISH");
      } else if ((bodyR < 40)) {
        if (((lowerR > 55) && (upperR < 20))) {
          pattern = "HAMMER";
          bias = "BULLISH";
        } else if (((upperR > 55) && (lowerR < 20))) {
          pattern = "INV_HAMMER";
          bias = (isBull ? "BULLISH" : "BEARISH");
        } else if ((upperR > 45)) {
          pattern = "LONG_UPPER";
          bias = "BEARISH";
        } else if ((lowerR > 45)) {
          pattern = "LONG_LOWER";
          bias = "BULLISH";
        }
      } else {
        pattern = "STANDARD";
        bias = (isBull ? "BULLISH" : "BEARISH");
      }
      return [pattern, bias];
    }
    function f_calcRangeStatus($c, barRange, atr) {
      let ratio = ((atr > 0) ? (barRange / atr) : 1);
      let status = ((ratio > 1.5) ? "WIDE" : ((ratio < 0.6) ? "NARROW" : "NORMAL"));
      return [ratio, status];
    }
    function f_calcVolumeStatus($c, vol, period$2, offset) {
      let sumVol = 0;
      let count = 0;
      for (let i$7 = offset, $step27 = $.loopStep(i$7, ((offset + period$2) - 1), 1); $step27 > 0 ? i$7 <= ((offset + period$2) - 1) : i$7 >= ((offset + period$2) - 1); i$7 += $step27) {
        let v = $.series("volume", i$7);
        if (!($.na(v))) {
          sumVol = sumVol + (v);
          count = count + (1);
        }
      }
      let avgVol = ((count > 0) ? (sumVol / count) : NaN);
      let ratio$2 = ((!($.na(avgVol)) && (avgVol > 0)) ? (vol / avgVol) : 1);
      let status$2 = ((ratio$2 > 2) ? "SPIKE" : ((ratio$2 < 0.5) ? "LOW" : "NORMAL"));
      return [ratio$2, status$2];
    }
    function f_calcPressureStatus($c, buyVol, sellVol) {
      let total = (buyVol + sellVol);
      let $result = NaN;
      if ((total === 0)) {
        $result = "BALANCED";
      } else {
        let buyPct = ((buyVol / total) * 100);
        $result = ((buyPct > 55) ? "BUYING" : ((buyPct < 45) ? "SELLING" : "BALANCED"));
      }
      return $result;
    }
    function f_analyzeCurrentBar($c, offset$2, atr$2, buyV, sellV) {
      let h = $.series("high", offset$2);
      let l$4 = $.series("low", offset$2);
      let o = $.series("open", offset$2);
      let c$2 = $.series("close", offset$2);
      let v$2 = $.series("volume", offset$2);
      let barRange$2 = (h - l$4);
      let bodySize = math.abs((c$2 - o));
      let upperWick = (h - math.max(o, c$2));
      let lowerWick = (math.min(o, c$2) - l$4);
      let bodyR$2 = ((barRange$2 > 0) ? ((bodySize / barRange$2) * 100) : 0);
      let upperR$2 = ((barRange$2 > 0) ? ((upperWick / barRange$2) * 100) : 0);
      let lowerR$2 = ((barRange$2 > 0) ? ((lowerWick / barRange$2) * 100) : 0);
      let isBull$2 = (c$2 > o);
      let [pattern$2, patternBias] = $.tuple(f_classifyCandlePattern($c.child(192), bodyR$2, upperR$2, lowerR$2, isBull$2));
      let [rangeRatio, rangeStatus] = $.tuple(f_calcRangeStatus($c.child(193), barRange$2, atr$2));
      let [volRatio, volStatus] = $.tuple(f_calcVolumeStatus($c.child(194), v$2, 20, offset$2));
      let delta$2 = (buyV - sellV);
      let pressure = f_calcPressureStatus($c.child(195), buyV, sellV);
      return { __type: "CurrentBarAnalysis", barRange: barRange$2, bodySize: bodySize, upperWick: upperWick, lowerWick: lowerWick, bodyRatio: bodyR$2, upperWickRatio: upperR$2, lowerWickRatio: lowerR$2, pattern: pattern$2, patternBias: patternBias, isBullishBar: isBull$2, rangeVsATR: rangeRatio, rangeStatus: rangeStatus, volumeVsAvg: volRatio, volumeStatus: volStatus, buyVol: buyV, sellVol: sellV, delta: delta$2, pressureStatus: pressure };
    }
    function f_analyzeComposite($c, blk1, blk2) {
      let result = { __type: "CompositeAnalysis", compRange: NaN, compBodySize: NaN, compUpperWick: NaN, compLowerWick: NaN, compBodyRatio: NaN, compositePattern: NaN, compositeBias: NaN, blockRelation: NaN, blockRelationBias: NaN };
      if (blk1.valid) {
        let cRange = (blk1.newHigh - blk1.newLow);
        let cBody = math.abs((blk1.newClose - blk1.newOpen));
        let cUpper = (blk1.newHigh - math.max(blk1.newOpen, blk1.newClose));
        let cLower = (math.min(blk1.newOpen, blk1.newClose) - blk1.newLow);
        let cBodyR = ((cRange > 0) ? ((cBody / cRange) * 100) : 0);
        let cUpperR = ((cRange > 0) ? ((cUpper / cRange) * 100) : 0);
        let cLowerR = ((cRange > 0) ? ((cLower / cRange) * 100) : 0);
        let isBull$3 = (blk1.newClose > blk1.newOpen);
        let [pattern$3, bias$2] = $.tuple(f_classifyCandlePattern($c.child(196), cBodyR, cUpperR, cLowerR, isBull$3));
        result.compRange = cRange;
        result.compBodySize = cBody;
        result.compUpperWick = cUpper;
        result.compLowerWick = cLower;
        result.compBodyRatio = cBodyR;
        result.compositePattern = pattern$3;
        result.compositeBias = bias$2;
        if (blk2.valid) {
          let b1High = blk1.newHigh;
          let b1Low = blk1.newLow;
          let b2High = blk2.newHigh;
          let b2Low = blk2.newLow;
          let b1Body = math.abs((blk1.newClose - blk1.newOpen));
          let b2Body = math.abs((blk2.newClose - blk2.newOpen));
          if (((b1High <= b2High) && (b1Low >= b2Low))) {
            result.blockRelation = "INSIDE";
            result.blockRelationBias = "NEUTRAL";
          } else if (((b1High > b2High) && (b1Low < b2Low))) {
            result.blockRelation = "OUTSIDE";
            result.blockRelationBias = (isBull$3 ? "BULLISH" : "BEARISH");
          } else if ((b1Body > (b2Body * 1.3))) {
            result.blockRelation = "ENGULFING";
            result.blockRelationBias = (isBull$3 ? "BULLISH" : "BEARISH");
          } else {
            result.blockRelation = "NORMAL";
            result.blockRelationBias = "NEUTRAL";
          }
        } else {
          result.blockRelation = "NORMAL";
          result.blockRelationBias = "NEUTRAL";
        }
      }
      return result;
    }
    function f_analyzeTrendContext($c, channels, quality) {
      let result$2 = { __type: "TrendContext", currentType: NaN, currentBlocks: NaN, currentLabel: NaN, prevType: NaN, prevLabel: NaN, transition: NaN, trendChanges: NaN, qualityScore: NaN, confidenceLevel: NaN, strengthRating: NaN };
      let numChannels = array.size(channels);
      if ((numChannels > 0)) {
        let current = array.get(channels, 0);
        result$2.currentType = current.channelType;
        result$2.currentBlocks = ((current.endBlock - current.startBlock) + 1);
        result$2.currentLabel = ((current.channelType === DIR_UP) ? "UPTREND" : ((current.channelType === DIR_DOWN) ? "DOWNTREND" : "RANGE"));
        if ((numChannels > 1)) {
          let prev = array.get(channels, 1);
          result$2.prevType = prev.channelType;
          result$2.prevLabel = ((prev.channelType === DIR_UP) ? "UPTREND" : ((prev.channelType === DIR_DOWN) ? "DOWNTREND" : "RANGE"));
          if ($.ne(result$2.prevType, result$2.currentType)) {
            if ((result$2.currentType === DIR_UP)) {
              result$2.transition = "REVERSAL_TO_UP";
            } else if ((result$2.currentType === DIR_DOWN)) {
              result$2.transition = "REVERSAL_TO_DOWN";
            } else {
              result$2.transition = "NEW_TREND";
            }
          } else {
            result$2.transition = "CONTINUATION";
          }
        } else {
          result$2.prevType = NaN;
          result$2.prevLabel = "";
          result$2.transition = "NEW_TREND";
        }
        result$2.trendChanges = 0;
        if ((numChannels > 1)) {
          for (let i$8 = 0, $step28 = $.loopStep(i$8, (numChannels - 2), 1); $step28 > 0 ? i$8 <= (numChannels - 2) : i$8 >= (numChannels - 2); i$8 += $step28) {
            let ch1 = array.get(channels, i$8);
            let ch2 = array.get(channels, (i$8 + 1));
            if ($.ne(ch1.channelType, ch2.channelType)) {
              result$2.trendChanges += 1;
            }
          }
        }
      } else {
        result$2.currentType = DIR_RANGE;
        result$2.currentLabel = "RANGE";
        result$2.transition = "NEW_TREND";
        result$2.trendChanges = 0;
      }
      result$2.qualityScore = quality;
      result$2.confidenceLevel = ((quality >= 80) ? "HIGH" : ((quality >= 60) ? "MEDIUM" : "LOW"));
      if ((numChannels > 0)) {
        let ch$3 = array.get(channels, 0);
        result$2.strengthRating = ((math.abs(ch$3.angleDeg) > 45) ? "VERY_STRONG" : ((math.abs(ch$3.angleDeg) > 30) ? "STRONG" : ((math.abs(ch$3.angleDeg) > 15) ? "MODERATE" : "WEAK")));
      } else {
        result$2.strengthRating = "WEAK";
      }
      return result$2;
    }
    function f_checkProximity($c, price, level, threshold) {
      let $result = NaN;
      if ($.na(level)) {
        $result = [false, 0];
      } else {
        let dist = math.abs((price - level));
        let pct = ($.ne(price, 0) ? ((dist / price) * 100) : 0);
        let isNear = (pct <= threshold);
        $result = [isNear, pct];
      }
      return $result;
    }
    function f_connect($c, key$2) {
      return ((key$2 === "CURRENT_CANDLE") ? f_L($c.child(197), "The current candle presents", "Mevcut mum", "वर्तमान कैंडल", "الشمعة الحالية تُظهر") : ((key$2 === "WITH_RANGE") ? f_L($c.child(198), "with", "ile", "के साथ", "مع") : ((key$2 === "SHOWING") ? f_L($c.child(199), "showing", "gösteriyor", "दिखा रहा है", "تُظهر") : ((key$2 === "BROADER_CONTEXT") ? f_L($c.child(200), "In the broader timeframe, the market is in", "Daha geniş zaman diliminde piyasa", "व्यापक समय सीमा में बाजार", "في الإطار الزمني الأوسع، السوق في") : ((key$2 === "WITH_STRENGTH") ? f_L($c.child(201), "with", "ile", "के साथ", "بقوة") : ((key$2 === "AND_QUALITY") ? f_L($c.child(202), "and quality", "ve kalite", "और गुणवत्ता", "وجودة") : ((key$2 === "STRUCTURE_SHOWS") ? f_L($c.child(203), "The price structure shows", "Fiyat yapısı gösteriyor", "मूल्य संरचना दिखाती है", "هيكل السعر يُظهر") : ((key$2 === "CURRENT_BLOCK") ? f_L($c.child(204), "The current block", "Mevcut blok", "वर्तमान ब्लॉक", "الكتلة الحالية") : ((key$2 === "PREVIOUS_BLOCK") ? f_L($c.child(205), "the previous block", "önceki bloğu", "पिछले ब्लॉक को", "الكتلة السابقة") : ((key$2 === "WHICH_INDICATES") ? f_L($c.child(206), "which indicates", "bu da gösterir", "जो संकेत देता है", "مما يُشير إلى") : ((key$2 === "HOWEVER") ? f_L($c.child(207), "However", "Ancak", "हालांकि", "ومع ذلك") : ((key$2 === "IMPORTANT_CONTRADICTION") ? f_L($c.child(208), "an important contradiction exists", "önemli bir çelişki var", "एक महत्वपूर्ण विरोधाभास है", "يوجد تناقض مهم") : ((key$2 === "WHILE_PRICE") ? f_L($c.child(209), "while price moves", "fiyat hareket ederken", "जबकि मूल्य चलता है", "بينما يتحرك السعر") : ((key$2 === "VOLUME_SHOWS") ? f_L($c.child(210), "volume shows", "hacim gösteriyor", "वॉल्यूम दिखाता है", "الحجم يُظهر") : ((key$2 === "DOMINANCE_WITH") ? f_L($c.child(211), "dominance with", "hakimiyet ile", "के साथ प्रभुत्व", "هيمنة بنسبة") : ((key$2 === "THIS_DIVERGENCE") ? f_L($c.child(212), "This divergence between price direction and volume flow indicates", "Fiyat yönü ile hacim akışı arasındaki bu uyumsuzluk gösterir", "मूल्य दिशा और वॉल्यूम प्रवाह के बीच यह विचलन संकेत देता है", "هذا التباين بين اتجاه السعر وتدفق الحجم يُشير إلى") : ((key$2 === "CONFIRMS_TREND") ? f_L($c.child(213), "Volume also confirms this trend", "Hacim de bu trendi doğruluyor", "वॉल्यूम भी इस रुझान की पुष्टि करता है", "الحجم يؤكد هذا الاتجاه أيضاً") : ((key$2 === "VOLUME_MOMENTUM") ? f_L($c.child(214), "Volume momentum is", "Hacim momentumu", "वॉल्यूम गति", "زخم الحجم") : ((key$2 === "INDICATING") ? f_L($c.child(215), "indicating", "gösteriyor", "संकेत दे रहा है", "مما يُشير إلى") : ((key$2 === "CANDLE_BODIES") ? f_L($c.child(216), "Candle bodies are", "Mum gövdeleri", "कैंडल बॉडी", "أجسام الشموع") : ((key$2 === "UPPER_WICKS") ? f_L($c.child(217), "Upper wicks have", "Üst fitiller", "ऊपरी बत्तियां", "الفتائل العلوية") : ((key$2 === "BY_PERCENT") ? f_L($c.child(218), "by", "ile", "द्वारा", "بنسبة") : ((key$2 === "INDICATING_PRESSURE") ? f_L($c.child(219), "indicating", "göstererek", "संकेत करते हुए", "مما يدل على") : ((key$2 === "SELL_PRESSURE_ABOVE") ? f_L($c.child(220), "selling pressure at higher levels", "üst seviyelerde satış baskısı", "उच्च स्तर पर बिक्री दबाव", "ضغط بيعي عند المستويات العليا") : ((key$2 === "LOWER_WICKS") ? f_L($c.child(221), "Lower wicks have", "Alt fitiller", "निचली बत्तियां", "الفتائل السفلية") : ((key$2 === "BUY_SUPPORT") ? f_L($c.child(222), "buying support strengthening", "alım desteği güçleniyor", "खरीद समर्थन मजबूत हो रहा", "تعزّز دعم الشراء") : ((key$2 === "PRICE_POSITION") ? f_L($c.child(223), "Price is positioned in", "Fiyat konumlanmış", "मूल्य स्थित है", "السعر يتموضع في") : ((key$2 === "OF_CHANNEL") ? f_L($c.child(224), "of the channel", "kanalın", "चैनल का", "من القناة") : ((key$2 === "KEY_NOTE") ? f_L($c.child(225), "Important note", "Önemli not", "महत्वपूर्ण नोट", "ملاحظة مهمة") : ((key$2 === "NEAR_RESISTANCE") ? f_L($c.child(226), "Price has approached the upper channel at", "Fiyat üst kanal sınırına yaklaştı", "मूल्य ऊपरी चैनल सीमा के करीब पहुंच गया है", "السعر اقترب من حد القناة العليا عند") : ((key$2 === "NEAR_SUPPORT") ? f_L($c.child(227), "Price has approached the lower channel at", "Fiyat alt kanal sınırına yaklaştı", "मूल्य निचली चैनल सीमा के करीब पहुंच गया है", "السعر اقترب من حد القناة السفلى عند") : ((key$2 === "DISTANCE") ? f_L($c.child(228), "distance", "mesafe", "दूरी", "المسافة") : ((key$2 === "POC_LEVEL") ? f_L($c.child(229), "Price is near POC level at", "Fiyat POC seviyesine yakın", "मूल्य POC स्तर के पास है", "السعر قريب من مستوى POC عند") : ((key$2 === "HIGH_VOLUME_AREA") ? f_L($c.child(230), "which typically has high trading volume", "ki genellikle yüksek işlem hacmi vardır", "जिसमें आमतौर पर उच्च ट्रेडिंग वॉल्यूम होता है", "والتي عادةً تشهد حجم تداول مرتفع") : ((key$2 === "DISTANCE_TO_LEVELS") ? f_L($c.child(231), "Distance to upper channel", "Üst kanala mesafe", "ऊपरी चैनल की दूरी", "المسافة إلى القناة العليا") : ((key$2 === "TO_SUPPORT") ? f_L($c.child(232), "to lower channel", "alt kanala", "निचले चैनल तक", "إلى القناة السفلى") : ((key$2 === "OVERALL") ? f_L($c.child(233), "Overall", "Genel olarak", "कुल मिलाकर", "بشكل عام") : ((key$2 === "DESPITE") ? f_L($c.child(234), "despite", "rağmen", "के बावजूद", "على الرغم من") : ((key$2 === "CONTRADICTIONS") ? f_L($c.child(235), "technical contradictions", "teknik çelişkiler", "तकनीकी विरोधाभास", "تناقضات فنية") : ((key$2 === "PATTERN_MAINTAINS") ? f_L($c.child(236), "the overall pattern maintains", "genel yapı koruyor", "समग्र पैटर्न बनाए रखता है", "النمط العام يحافظ على") : ((key$2 === "UPTREND_CHAR") ? f_L($c.child(237), "uptrend characteristics", "yükseliş özelliklerini", "तेजी की विशेषताएं", "خصائص الاتجاه الصاعد") : ((key$2 === "DOWNTREND_CHAR") ? f_L($c.child(238), "downtrend characteristics", "düşüş özelliklerini", "मंदी की विशेषताएं", "خصائص الاتجاه الهابط") : ((key$2 === "CONSOLIDATION") ? f_L($c.child(239), "a consolidation phase", "konsolidasyon fazında", "एक समेकन चरण में", "مرحلة تجميع") : ((key$2 === "THESE_CONTRADICTIONS") ? f_L($c.child(240), "but these contradictions suggest potential change in market behavior", "ancak bu çelişkiler piyasa davranışında potansiyel değişim gösteriyor", "लेकिन ये विरोधाभास बाजार व्यवहार में संभावित परिवर्तन का सुझाव देते हैं", "لكن هذه التناقضات تُشير إلى تغيّر محتمل في سلوك السوق") : ((key$2 === "ALL_ALIGNED") ? f_L($c.child(241), "all technical and volume indicators are aligned confirming", "tüm teknik ve hacim göstergeleri uyumlu ve doğruluyor", "सभी तकनीकी और वॉल्यूम संकेतक संरेखित हैं और पुष्टि करते हैं", "جميع المؤشرات الفنية والحجمية متوافقة وتؤكد") : ((key$2 === "NO_CLEAR_DIR") ? f_L($c.child(242), "and has not yet selected a clear direction", "ve henüz net bir yön seçmedi", "और अभी तक स्पष्ट दिशा नहीं चुनी है", "ولم يختر اتجاهاً واضحاً بعد") : ""))))))))))))))))))))))))))))))))))))))))))))));
    }
    function f_patternDesc($c, pattern$4) {
      return ((pattern$4 === "DOJI") ? f_L($c.child(243), "a doji indicating market indecision and uncertainty", "belirsizlik ve kararsızlığı gösteren bir doji", "एक डोजी जो बाजार में अनिश्चितता दर्शाता है", "دوجي يُشير إلى تردد السوق وعدم اليقين") : ((pattern$4 === "HAMMER") ? f_L($c.child(244), "a hammer suggesting rejection at lower levels and potential bullish reversal", "alt seviyelerde reddedilme ve potansiyel yükseliş dönüşünü gösteren bir çekiç", "एक हैमर जो निचले स्तर पर अस्वीकृति और संभावित तेजी उलटफेर का सुझाव देता है", "مطرقة تُشير إلى رفض عند المستويات الدنيا واحتمال انعكاس صعودي") : ((pattern$4 === "INV_HAMMER") ? f_L($c.child(245), "an inverted hammer", "ters çekiç", "एक उल्टा हैमर", "مطرقة مقلوبة") : ((pattern$4 === "DRAGONFLY") ? f_L($c.child(246), "a dragonfly doji showing strong rejection at lows and buying pressure", "güçlü alış baskısı ve dipte reddedilme gösteren yusufçuk doji", "एक ड्रैगनफ्लाई डोजी जो निम्न स्तर पर मजबूत अस्वीकृति दिखाता है", "دوجي اليعسوب يُظهر رفضاً قوياً عند القيعان وضغطاً شرائياً") : ((pattern$4 === "GRAVESTONE") ? f_L($c.child(247), "a gravestone doji showing strong rejection at highs and selling pressure", "güçlü satış baskısı ve tepede reddedilme gösteren mezar taşı doji", "एक ग्रेवस्टोन डोजी जो उच्च स्तर पर मजबूत अस्वीकृति दिखाता है", "دوجي شاهد القبر يُظهر رفضاً قوياً عند القمم وضغطاً بيعياً") : ((pattern$4 === "MARUBOZU") ? f_L($c.child(248), "a marubozu with large body and small wicks indicating one-sided market power", "tek taraflı piyasa gücünü gösteren büyük gövdeli ve küçük fitilli marubozu", "एक मारूबोज़ू जो एकतरफा बाजार शक्ति दर्शाता है", "ماروبوزو بجسم كبير وفتائل صغيرة يدل على قوة سوقية أحادية الاتجاه") : ((pattern$4 === "LONG_UPPER") ? f_L($c.child(249), "a candle with long upper wick indicating selling pressure and rejection at higher levels", "satış baskısı ve üst seviyelerde reddedilmeyi gösteren uzun üst fitilli mum", "एक कैंडल जो बिक्री दबाव दिखाती है", "شمعة بفتيل علوي طويل تدل على ضغط بيعي ورفض عند المستويات العليا") : ((pattern$4 === "LONG_LOWER") ? f_L($c.child(250), "a candle with long lower wick indicating buying pressure and rejection at lower levels", "alım baskısı ve alt seviyelerde reddedilmeyi gösteren uzun alt fitilli mum", "एक कैंडल जो खरीद दबाव दिखाती है", "شمعة بفتيل سفلي طويل تدل على ضغط شرائي ورفض عند المستويات الدنيا") : ((pattern$4 === "SPINNING_TOP") ? f_L($c.child(251), "a spinning top with small body and long wicks indicating imbalance between buyers and sellers", "alıcı ve satıcılar arasındaki dengesizliği gösteren küçük gövdeli topaç", "एक स्पिनिंग टॉप जो खरीदारों और विक्रेताओं के बीच असंतुलन दिखाता है", "قمة دوّارة بجسم صغير وفتائل طويلة تدل على اختلال التوازن بين المشترين والبائعين") : f_L($c.child(252), "a standard candle", "standart bir mum", "एक मानक कैंडल", "شمعة قياسية"))))))))));
    }
    function f_blockRelDesc($c, relation, bias$3) {
      return ((relation === "ENGULFING") ? f_L($c.child(253), "completely encompasses the previous block, indicating increased power in current direction", "önceki bloğu tamamen kapsar ve mevcut yöndeki gücün arttığını gösterir", "पिछले ब्लॉक को पूरी तरह घेरता है, वर्तमान दिशा में बढ़ी शक्ति का संकेत देता है", "تبتلع الكتلة السابقة بالكامل، مما يدل على تزايد القوة في الاتجاه الحالي") : ((relation === "INSIDE") ? f_L($c.child(254), "is completely within the previous block range, indicating reduced volatility and potential accumulation", "tamamen önceki blok aralığında ve azalan oynaklık gösterir", "पिछले ब्लॉक के दायरे में है, कम अस्थिरता का संकेत देता है", "تقع بالكامل ضمن نطاق الكتلة السابقة، مما يدل على انخفاض التذبذب واحتمال التجميع") : ((relation === "OUTSIDE") ? f_L($c.child(255), "exceeds the previous block range, indicating increased volatility and market strength", "önceki blok aralığını aşar ve artan oynaklık gösterir", "पिछले ब्लॉक की सीमा से अधिक है, बढ़ी अस्थिरता का संकेत देता है", "تتجاوز نطاق الكتلة السابقة، مما يدل على تزايد التذبذب وقوة السوق") : "")));
    }
    function f_wrapNarrative($c, txt$2, maxWords, maxChars) {
      let lines = array.new();
      let words = str.split(txt$2, " ");
      let n$13 = array.size(words);
      if ((n$13 > 0)) {
        let line_ = "";
        let wcnt = 0;
        for (let i$9 = 0, $step29 = $.loopStep(i$9, (n$13 - 1), 1); $step29 > 0 ? i$9 <= (n$13 - 1) : i$9 >= (n$13 - 1); i$9 += $step29) {
          let w = array.get(words, i$9);
          if ((str.length(w) === 0)) {
            continue;
          }
          let cand = ((wcnt === 0) ? w : ((line_ + " ") + w));
          let overflow = ((wcnt >= maxWords) || (str.length(cand) > maxChars));
          if ((overflow && (wcnt > 0))) {
            array.push(lines, line_);
            line_ = w;
            wcnt = 1;
          } else {
            line_ = cand;
            wcnt = wcnt + (1);
          }
        }
        if ((wcnt > 0)) {
          array.push(lines, line_);
        }
      }
      return lines;
    }
    function f_buildProfessionalNarrativeParts($c, cBar, comp, ctx, ch$4, trendBuy, trendSell, trendDelta, trendDeltaPct, bodyStatus, upperPinChg, lowerPinChg, volMom, channelPos, posStatus, resistPrice, supportPrice, lvls, contradictions, hasDivergence) {
      let narrative = "";
      let currentPrice = $.series("close", baseOff);
      narrative = narrative + ((((f_connect($c.child(256), "CURRENT_CANDLE") + " ") + f_patternDesc($c.child(257), cBar.pattern)) + " "));
      narrative = narrative + ((((f_connect($c.child(258), "WITH_RANGE") + " ") + f_rangeStatusStr($c.child(259), cBar.rangeStatus)) + ". "));
      if ((cBar.pressureStatus === "BUYING")) {
        narrative = narrative + (((((((f_connect($c.child(260), "SHOWING") + " ") + f_pressureStr($c.child(261), "BUYING")) + " (") + ((cBar.delta > 0) ? "+" : "")) + str.tostring(cBar.delta, "volume")) + "). "));
      } else if ((cBar.pressureStatus === "SELLING")) {
        narrative = narrative + ((((((f_connect($c.child(262), "SHOWING") + " ") + f_pressureStr($c.child(263), "SELLING")) + " (") + str.tostring(cBar.delta, "volume")) + "). "));
      } else {
        narrative = narrative + ((((f_connect($c.child(264), "SHOWING") + " ") + f_pressureStr($c.child(265), "BALANCED")) + ". "));
      }
      narrative = narrative + ((((f_connect($c.child(266), "BROADER_CONTEXT") + " ") + f_trendTypeStr($c.child(267), ctx.currentType)) + " "));
      narrative = narrative + ((((f_connect($c.child(268), "WITH_STRENGTH") + " ") + f_strengthStr($c.child(269), ch$4.angleDeg)) + " "));
      narrative = narrative + ((((((f_connect($c.child(270), "AND_QUALITY") + " ") + f_confidenceStr($c.child(271), ctx.qualityScore)) + " (") + str.tostring(ctx.qualityScore, "#")) + "/100). "));
      narrative = narrative + ((f_connect($c.child(272), "STRUCTURE_SHOWS") + " "));
      if ((ctx.currentType === DIR_UP)) {
        narrative = narrative + ((f_phrase($c.child(273), "HH_HL") + ". "));
      } else if ((ctx.currentType === DIR_DOWN)) {
        narrative = narrative + ((f_phrase($c.child(274), "LH_LL") + ". "));
      } else {
        narrative = narrative + ((f_L($c.child(275), "mixed pattern with no clear direction", "net yön olmayan karışık yapı", "कोई स्पष्ट दिशा नहीं के साथ मिश्रित पैटर्न", "نمط مختلط بدون اتجاه واضح") + ". "));
      }
      if (($.ne(comp.blockRelation, "NORMAL") && $.ne(comp.blockRelation, ""))) {
        narrative = narrative + ((((f_connect($c.child(276), "CURRENT_BLOCK") + " ") + f_blockRelDesc($c.child(277), comp.blockRelation, comp.blockRelationBias)) + ". "));
      }
      let part1 = narrative;
      narrative = "";
      if (hasDivergence) {
        narrative = narrative + ((((f_connect($c.child(278), "HOWEVER") + ", ") + f_connect($c.child(279), "IMPORTANT_CONTRADICTION")) + ": "));
        narrative = narrative + ((f_connect($c.child(280), "WHILE_PRICE") + " "));
        if ((ctx.currentType === DIR_UP)) {
          narrative = narrative + ((f_L($c.child(281), "upward", "yukarı", "ऊपर", "صعوداً") + ", "));
        } else if ((ctx.currentType === DIR_DOWN)) {
          narrative = narrative + ((f_L($c.child(282), "downward", "aşağı", "नीचे", "هبوطاً") + ", "));
        }
        narrative = narrative + ((f_connect($c.child(283), "VOLUME_SHOWS") + " "));
        if ((trendDelta < 0)) {
          narrative = narrative + ((((((f_L($c.child(284), "selling", "satış", "बिक्री", "بيع") + " ") + f_connect($c.child(285), "DOMINANCE_WITH")) + " ") + str.tostring(math.abs(trendDeltaPct), "#.##")) + "%. "));
          narrative = narrative + ((((f_connect($c.child(286), "THIS_DIVERGENCE") + " ") + f_L($c.child(287), "sellers are active despite price rise", "satıcılar fiyat artışına rağmen aktif", "विक्रेता मूल्य वृद्धि के बावजूद सक्रिय हैं", "البائعون نشطون رغم ارتفاع السعر")) + ". "));
        } else {
          narrative = narrative + ((((((f_L($c.child(288), "buying", "alım", "खरीद", "شراء") + " ") + f_connect($c.child(289), "DOMINANCE_WITH")) + " ") + str.tostring(trendDeltaPct, "#.##")) + "%. "));
          narrative = narrative + ((((f_connect($c.child(290), "THIS_DIVERGENCE") + " ") + f_L($c.child(291), "buyers are accumulating despite price decline", "alıcılar fiyat düşüşüne rağmen toplanıyor", "खरीदार मूल्य गिरावट के बावजूद संचय कर रहे हैं", "المشترون يُجمّعون رغم انخفاض السعر")) + ". "));
        }
      } else {
        narrative = narrative + ((f_connect($c.child(292), "CONFIRMS_TREND") + ", "));
        if ((trendDelta > 0)) {
          narrative = narrative + ((((((f_L($c.child(293), "buyers", "alıcılar", "खरीदार", "المشترون") + " ") + f_connect($c.child(294), "DOMINANCE_WITH")) + " ") + str.tostring(trendDeltaPct, "#.##")) + "%. "));
        } else if ((trendDelta < 0)) {
          narrative = narrative + ((((((f_L($c.child(295), "sellers", "satıcılar", "विक्रेता", "البائعون") + " ") + f_connect($c.child(296), "DOMINANCE_WITH")) + " ") + str.tostring(math.abs(trendDeltaPct), "#.##")) + "%. "));
        } else {
          narrative = narrative + ((f_L($c.child(297), "balanced with no dominant side", "dengeli hakimiyet yok", "कोई प्रभावी पक्ष नहीं", "متوازن بدون طرف مهيمن") + ". "));
        }
      }
      narrative = narrative + ((((((f_connect($c.child(298), "VOLUME_MOMENTUM") + " ") + f_volMomentumStr($c.child(299), volMom)) + ", ") + f_connect($c.child(300), "INDICATING")) + " "));
      if ((str.pos(volMom, "INCREASING") >= 0)) {
        narrative = narrative + ((f_L($c.child(301), "increased market participation", "artan piyasa katılımı", "बढ़ती बाजार भागीदारी", "تزايد المشاركة في السوق") + ". "));
      } else {
        narrative = narrative + ((f_L($c.child(302), "decreased market participation", "azalan piyasa katılımı", "घटती बाजार भागीदारी", "تراجع المشاركة في السوق") + ". "));
      }
      let part2 = narrative;
      narrative = "";
      narrative = narrative + (((f_connect($c.child(303), "CANDLE_BODIES") + " ") + f_bodyStatusStr($c.child(304), bodyStatus)));
      if ((bodyStatus === "EXPANDING")) {
        narrative = narrative + (((((", " + f_connect($c.child(305), "INDICATING")) + " ") + f_L($c.child(306), "increasing power and momentum", "artan güç ve momentum", "बढ़ती शक्ति और गति", "تزايد القوة والزخم")) + ". "));
      } else if ((bodyStatus === "CONTRACTING")) {
        narrative = narrative + (((", " + f_L($c.child(307), "which may indicate weakening trend strength", "bu trend gücünün zayıflamasını gösterebilir", "जो रुझान की कमजोरी का संकेत हो सकता है", "مما قد يُشير إلى ضعف قوة الاتجاه")) + ". "));
      } else {
        narrative = narrative + (". ");
      }
      if (((math.abs(upperPinChg) > 15) || (math.abs(lowerPinChg) > 15))) {
        if ((upperPinChg > 15)) {
          narrative = narrative + ((((((((((((f_connect($c.child(308), "UPPER_WICKS") + " ") + f_L($c.child(309), "increased", "arttı", "बढ़ा है", "ازدادت")) + " ") + f_connect($c.child(310), "BY_PERCENT")) + " ") + str.tostring(upperPinChg, "#.##")) + "%, ") + f_connect($c.child(311), "INDICATING_PRESSURE")) + " ") + f_connect($c.child(312), "SELL_PRESSURE_ABOVE")) + ". "));
        }
        if ((lowerPinChg > 15)) {
          narrative = narrative + ((((((((((((f_connect($c.child(313), "LOWER_WICKS") + " ") + f_L($c.child(314), "increased", "arttı", "बढ़ा है", "ازدادت")) + " ") + f_connect($c.child(315), "BY_PERCENT")) + " ") + str.tostring(lowerPinChg, "#.##")) + "%, ") + f_connect($c.child(316), "INDICATING_PRESSURE")) + " ") + f_connect($c.child(317), "BUY_SUPPORT")) + ". "));
        }
        if ((lowerPinChg < -(15))) {
          narrative = narrative + ((((((((((f_connect($c.child(318), "LOWER_WICKS") + " ") + f_L($c.child(319), "decreased", "azaldı", "घटा है", "انخفضت")) + " ") + f_connect($c.child(320), "BY_PERCENT")) + " ") + str.tostring(math.abs(lowerPinChg), "#.##")) + "%, ") + f_L($c.child(321), "which may indicate weakening support", "bu desteğin zayıflamasını gösterebilir", "जो समर्थन कमजोर होने का संकेत हो सकता है", "مما قد يُشير إلى ضعف الدعم")) + ". "));
        }
      }
      if (!($.na(channelPos))) {
        narrative = narrative + ((((((((f_connect($c.child(322), "PRICE_POSITION") + " ") + f_positionZoneStr($c.child(323), channelPos)) + " (") + str.tostring(channelPos, "#.##")) + "% ") + f_connect($c.child(324), "OF_CHANNEL")) + ")"));
        if ((posStatus === "OVERBOUGHT")) {
          narrative = narrative + (((" " + f_L($c.child(325), "in overbought zone", "aşırı alım bölgesinde", "अधिक खरीद क्षेत्र में", "في منطقة التشبّع الشرائي")) + ". "));
        } else if ((posStatus === "OVERSOLD")) {
          narrative = narrative + (((" " + f_L($c.child(326), "in oversold zone", "aşırı satım bölgesinde", "अधिक बिक्री क्षेत्र में", "في منطقة التشبّع البيعي")) + ". "));
        } else {
          narrative = narrative + (". ");
        }
      }
      let part3 = narrative;
      narrative = "";
      let pocUpLevel = (lvls.hasPOCUp ? lvls.pocUp : NaN);
      let pocDnLevel = (lvls.hasPOCDn ? lvls.pocDn : NaN);
      let coreUpLevel = (lvls.hasCoreUp ? lvls.coreUp : NaN);
      let coreDnLevel = (lvls.hasCoreDn ? lvls.coreDn : NaN);
      let [nearResist, resistPct] = $.tuple(f_checkProximity($c.child(327), currentPrice, resistPrice, 2));
      let [nearSupport, supportPct] = $.tuple(f_checkProximity($c.child(328), currentPrice, supportPrice, 2));
      let [nearPOCUp, pocUpPct] = $.tuple(f_checkProximity($c.child(329), currentPrice, pocUpLevel, 1.5));
      let [nearPOCDn, pocDnPct] = $.tuple(f_checkProximity($c.child(330), currentPrice, pocDnLevel, 1.5));
      let [nearCoreUp, coreUpPct] = $.tuple(f_checkProximity($c.child(331), currentPrice, coreUpLevel, 1));
      let [nearCoreDn, coreDnPct] = $.tuple(f_checkProximity($c.child(332), currentPrice, coreDnLevel, 1));
      let hasKeyEvent = (((((nearResist || nearSupport) || nearPOCUp) || nearPOCDn) || nearCoreUp) || nearCoreDn);
      if (hasKeyEvent) {
        narrative = narrative + ((f_connect($c.child(333), "KEY_NOTE") + ": "));
        if (nearResist) {
          narrative = narrative + ((((((((f_connect($c.child(334), "NEAR_RESISTANCE") + " ") + str.tostring(resistPrice, "mintick")) + " (") + f_connect($c.child(335), "DISTANCE")) + " ") + str.tostring(resistPct, "#.##")) + "%). "));
        }
        if (nearSupport) {
          narrative = narrative + ((((((((f_connect($c.child(336), "NEAR_SUPPORT") + " ") + str.tostring(supportPrice, "mintick")) + " (") + f_connect($c.child(337), "DISTANCE")) + " ") + str.tostring(supportPct, "#.##")) + "%). "));
        }
        if (nearPOCUp) {
          narrative = narrative + ((((((((((f_connect($c.child(338), "POC_LEVEL") + " ") + str.tostring(pocUpLevel, "mintick")) + " (") + f_connect($c.child(339), "DISTANCE")) + " ") + str.tostring(pocUpPct, "#.##")) + "%), ") + f_connect($c.child(340), "HIGH_VOLUME_AREA")) + ". "));
        }
        if (nearPOCDn) {
          narrative = narrative + ((((((((((f_connect($c.child(341), "POC_LEVEL") + " ") + str.tostring(pocDnLevel, "mintick")) + " (") + f_connect($c.child(342), "DISTANCE")) + " ") + str.tostring(pocDnPct, "#.##")) + "%), ") + f_connect($c.child(343), "HIGH_VOLUME_AREA")) + ". "));
        }
        if (nearCoreUp) {
          narrative = narrative + (((((((((((f_L($c.child(344), "Price is near ", "Fiyat şu seviyeye yakın: ", "मूल्य इसके पास है: ", "السعر قريب من ") + f_typeName($c.child(345), lvls.coreUpType)) + " | Box ") + str.tostring(lvls.coreUpBox)) + " @ ") + str.tostring(coreUpLevel, "mintick")) + " (") + f_connect($c.child(346), "DISTANCE")) + " ") + str.tostring(coreUpPct, "#.##")) + "%). "));
        }
        if (nearCoreDn) {
          narrative = narrative + (((((((((((f_L($c.child(347), "Price is near ", "Fiyat şu seviyeye yakın: ", "मूल्य इसके पास है: ", "السعر قريب من ") + f_typeName($c.child(348), lvls.coreDnType)) + " | Box ") + str.tostring(lvls.coreDnBox)) + " @ ") + str.tostring(coreDnLevel, "mintick")) + " (") + f_connect($c.child(349), "DISTANCE")) + " ") + str.tostring(coreDnPct, "#.##")) + "%). "));
        }
      } else {
        if ((!($.na(resistPrice)) && !($.na(supportPrice)))) {
          let resistDist = (resistPrice - currentPrice);
          let supportDist = (currentPrice - supportPrice);
          narrative = narrative + ((((((((f_connect($c.child(350), "DISTANCE_TO_LEVELS") + " ") + str.tostring(resistDist, "#.##")) + ", ") + f_connect($c.child(351), "TO_SUPPORT")) + " ") + str.tostring(supportDist, "#.##")) + ". "));
        }
        if ((!($.na(pocUpLevel)) || !($.na(pocDnLevel)))) {
          let dUp = (!($.na(pocUpLevel)) ? math.abs((currentPrice - pocUpLevel)) : NaN);
          let dDn = (!($.na(pocDnLevel)) ? math.abs((currentPrice - pocDnLevel)) : NaN);
          let nearestPOC = ($.na(dUp) ? pocDnLevel : ($.na(dDn) ? pocUpLevel : ((dUp <= dDn) ? pocUpLevel : pocDnLevel)));
          let [, pocPct] = $.tuple(f_checkProximity($c.child(352), currentPrice, nearestPOC, 100));
          narrative = narrative + (((((f_L($c.child(353), " Nearest POC: ", " En yakın POC: ", " निकटतम POC: ", " أقرب POC: ") + str.tostring(nearestPOC, "mintick")) + " (") + str.tostring(pocPct, "#.##")) + "%). "));
        }
        if ((!($.na(coreUpLevel)) || !($.na(coreDnLevel)))) {
          let cdUp = (!($.na(coreUpLevel)) ? math.abs((currentPrice - coreUpLevel)) : NaN);
          let cdDn = (!($.na(coreDnLevel)) ? math.abs((currentPrice - coreDnLevel)) : NaN);
          let nearestCore = ($.na(cdUp) ? coreDnLevel : ($.na(cdDn) ? coreUpLevel : ((cdUp <= cdDn) ? coreUpLevel : coreDnLevel)));
          let [, corePct] = $.tuple(f_checkProximity($c.child(354), currentPrice, nearestCore, 100));
          narrative = narrative + (((((f_L($c.child(355), " Nearest core level: ", " En yakın çekirdek seviye: ", " निकटतम कोर स्तर: ", " أقرب مستوى جوهري: ") + str.tostring(nearestCore, "mintick")) + " (") + str.tostring(corePct, "#.##")) + "%). "));
        }
      }
      let part4 = narrative;
      narrative = "";
      narrative = narrative + ((f_connect($c.child(356), "OVERALL") + ", "));
      if (((contradictions > 0) || hasDivergence)) {
        narrative = narrative + ((((((((f_connect($c.child(357), "DESPITE") + " ") + str.tostring(contradictions)) + " ") + f_connect($c.child(358), "CONTRADICTIONS")) + ", ") + f_connect($c.child(359), "PATTERN_MAINTAINS")) + " "));
        if ((ctx.currentType === DIR_UP)) {
          narrative = narrative + (f_connect($c.child(360), "UPTREND_CHAR"));
        } else if ((ctx.currentType === DIR_DOWN)) {
          narrative = narrative + (f_connect($c.child(361), "DOWNTREND_CHAR"));
        } else {
          narrative = narrative + (f_connect($c.child(362), "CONSOLIDATION"));
        }
        narrative = narrative + (((", " + f_connect($c.child(363), "THESE_CONTRADICTIONS")) + "."));
      } else {
        narrative = narrative + ((f_connect($c.child(364), "ALL_ALIGNED") + " "));
        if ((ctx.currentType === DIR_UP)) {
          narrative = narrative + ((f_connect($c.child(365), "UPTREND_CHAR") + "."));
        } else if ((ctx.currentType === DIR_DOWN)) {
          narrative = narrative + ((f_connect($c.child(366), "DOWNTREND_CHAR") + "."));
        } else {
          narrative = narrative + ((((f_connect($c.child(367), "CONSOLIDATION") + " ") + f_connect($c.child(368), "NO_CLEAR_DIR")) + "."));
        }
      }
      let part5 = narrative;
      let parts = array.new();
      array.push(parts, part1);
      array.push(parts, part2);
      array.push(parts, part3);
      array.push(parts, part4);
      array.push(parts, part5);
      return parts;
    }
    function f_resolveLTF($c, useCustom, customTF) {
      return (useCustom ? customTF : (timeframe.isseconds ? "1S" : (timeframe.isintraday ? "1" : (timeframe.isdaily ? "5" : "60"))));
    }
    function f_ltfVol($c, ltf) {
      let [u, d$2, dl] = $.tuple(NaN);
      return [math.abs(u), math.abs(d$2), dl];
    }
    function f_geoVol($c) {
      let r$2 = ($.high - $.low);
      let b$3 = NaN;
      let s$5 = NaN;
      if ($.na($.volume)) {
        b$3 = NaN;
        s$5 = NaN;
      } else if ((r$2 === 0)) {
        b$3 = ($.volume * 0.5);
        s$5 = ($.volume * 0.5);
      } else {
        b$3 = ($.volume * (($.close - $.low) / r$2));
        s$5 = ($.volume * (($.high - $.close) / r$2));
      }
      return [b$3, s$5, (b$3 - s$5)];
    }
    const vBuy = $c.cell(369);
    if (!vBuy.ready) {
      vBuy.set(NaN);
    }
    const vSell = $c.cell(370);
    if (!vSell.ready) {
      vSell.set(NaN);
    }
    const vDel = $c.cell(371);
    if (!vDel.ready) {
      vDel.set(NaN);
    }
    let ltf$2 = f_resolveLTF($c.child(372), i_useCustomLTF, i_customLTF);
    if ((i_calcMethod === "Intrabar (Precise)")) {
      let [b1, s1$2, d1$2] = $.tuple(f_ltfVol($c.child(373), ltf$2));
      vBuy.set(b1);
      vSell.set(s1$2);
      vDel.set(d1$2);
    } else {
      let [b2, s2$2, d2$3] = $.tuple(f_geoVol($c.child(374)));
      vBuy.set(b2);
      vSell.set(s2$2);
      vDel.set(d2$3);
    }
    function f_binProfilePOC($c, startOff, endOff, numBins) {
      let blockHigh = NaN;
      let blockLow = NaN;
      for (let k$2 = startOff, $step30 = $.loopStep(k$2, endOff, 1); $step30 > 0 ? k$2 <= endOff : k$2 >= endOff; k$2 += $step30) {
        let h$2 = $.series("high", k$2);
        let l$5 = $.series("low", k$2);
        if (($.na(blockHigh) || (h$2 > blockHigh))) {
          blockHigh = h$2;
        }
        if (($.na(blockLow) || (l$5 < blockLow))) {
          blockLow = l$5;
        }
      }
      let resultPrice = NaN;
      let resultOff = NaN;
      let resultVol = 0;
      if (((!($.na(blockHigh)) && !($.na(blockLow))) && (blockHigh > blockLow))) {
        let binSize = ((blockHigh - blockLow) / numBins);
        let binVol = array.new(numBins, 0);
        for (let k$3 = startOff, $step31 = $.loopStep(k$3, endOff, 1); $step31 > 0 ? k$3 <= endOff : k$3 >= endOff; k$3 += $step31) {
          let barH = $.series("high", k$3);
          let barL = $.series("low", k$3);
          let barTotalVol = ($.nz(vBuy.past(vBuy.v, k$3), 0) + $.nz(vSell.past(vSell.v, k$3), 0));
          if (((barTotalVol > 0) && (barH > barL))) {
            let firstBin = math.max(0, Math.trunc(math.floor(((barL - blockLow) / binSize))));
            let lastBin = math.min((numBins - 1), Math.trunc(math.floor((((barH - blockLow) - ($.syminfo.mintick * 0.01)) / binSize))));
            lastBin = math.max(firstBin, lastBin);
            let barRange$3 = (barH - barL);
            for (let b$4 = firstBin, $step32 = $.loopStep(b$4, lastBin, 1); $step32 > 0 ? b$4 <= lastBin : b$4 >= lastBin; b$4 += $step32) {
              let bLow = (blockLow + (b$4 * binSize));
              let bHigh = (bLow + binSize);
              let overlap = (math.min(barH, bHigh) - math.max(barL, bLow));
              let proportion = ((barRange$3 > 0) ? math.max(0, (overlap / barRange$3)) : 0);
              array.set(binVol, b$4, (array.get(binVol, b$4) + (barTotalVol * proportion)));
            }
          }
        }
        let maxVol = 0;
        let maxBin = 0;
        for (let b$5 = 0, $step33 = $.loopStep(b$5, (numBins - 1), 1); $step33 > 0 ? b$5 <= (numBins - 1) : b$5 >= (numBins - 1); b$5 += $step33) {
          let bv = array.get(binVol, b$5);
          if ((bv > maxVol)) {
            maxVol = bv;
            maxBin = b$5;
          }
        }
        resultPrice = (blockLow + ((maxBin + 0.5) * binSize));
        resultVol = maxVol;
        let minDist = NaN;
        for (let k$4 = startOff, $step34 = $.loopStep(k$4, endOff, 1); $step34 > 0 ? k$4 <= endOff : k$4 >= endOff; k$4 += $step34) {
          let dist$2 = math.abs(($.series("hlc3", k$4) - resultPrice));
          if (($.na(minDist) || (dist$2 < minDist))) {
            minDist = dist$2;
            resultOff = k$4;
          }
        }
      }
      return [resultPrice, resultOff, resultVol];
    }
    let globalAvgRange = ta.atr($c.state(375), 20);
    let globalYZVol = f_yangZhangVolatility($c.child(376), 20);
    let histBarsDash = math.max(0, (($.bar_index - baseOff) + 1));
    histBarsDash = math.min(histBarsDash, 5000);
    let scannableBars = 0;
    if ((i_calcMethod === "Intrabar (Precise)")) {
      let probe = math.min(histBarsDash, effWindow);
      for (let off = baseOff, $step35 = $.loopStep(off, ((baseOff + probe) - 1), 1); $step35 > 0 ? off <= ((baseOff + probe) - 1) : off >= ((baseOff + probe) - 1); off += $step35) {
        let ok = ((!($.na(vBuy.past(vBuy.v, off))) && !($.na(vSell.past(vSell.v, off)))) && !($.na(vDel.past(vDel.v, off))));
        if (ok) {
          scannableBars = scannableBars + (1);
        } else {
          break;
        }
      }
    } else {
      scannableBars = math.min(histBarsDash, effWindow);
    }
    const lastAnalyticsBar = $c.cell(377);
    if (!lastAnalyticsBar.ready) {
      lastAnalyticsBar.set(-(1));
    }
    if ($.barstate.islast) {
      let maxOff = ((baseOff + effWindow) - 1);
      let enoughHistory = ($.bar_index >= maxOff);
      let isNewBarForAnalytics = $.ne($.bar_index, lastAnalyticsBar.v);
      let shouldRebuildAnalytics = ((baseOff === 0) || isNewBarForAnalytics);
      if (shouldRebuildAnalytics) {
        lastAnalyticsBar.set($.bar_index);
      }
      if (!(enoughHistory)) {
        f_ensureLabelCount($c.child(378), 0);
        f_ensureBoxCount($c.child(379), 0);
      } else {
        if (i_showGroupNums) {
          f_ensureLabelCount($c.child(380), i_groups);
          for (let gi$3 = 0, $step36 = $.loopStep(gi$3, (i_groups - 1), 1); $step36 > 0 ? gi$3 <= (i_groups - 1) : gi$3 >= (i_groups - 1); gi$3 += $step36) {
            let endOff$2 = ((baseOff + ((gi$3 + 1) * groupSize)) - 1);
            let lb$4 = array.get(lblNums.v, gi$3);
            label.set_xy(lb$4, ($.bar_index - endOff$2), $.series("high", endOff$2));
            label.set_text(lb$4, str.tostring((gi$3 + 1)));
          }
        } else {
          f_ensureLabelCount($c.child(381), 0);
        }
        if (i_showGroupBoxes) {
          f_ensureBoxCount($c.child(382), i_groups);
          f_ensureAnalyticsDataCount($c.child(383), i_groups);
          if (i_showCompositeCandle) {
            f_ensureCompositeBodyCount($c.child(384), i_groups);
            f_ensureCompositeUpperWickCount($c.child(385), i_groups);
            f_ensureCompositeLowerWickCount($c.child(386), i_groups);
          } else {
            f_ensureCompositeBodyCount($c.child(387), 0);
            f_ensureCompositeUpperWickCount($c.child(388), 0);
            f_ensureCompositeLowerWickCount($c.child(389), 0);
          }
          let bullishCol = color.rgb(34, 197, 94);
          let bearishCol = color.rgb(239, 68, 68);
          let neutralCol = color.rgb(156, 163, 175);
          for (let gi$4 = 0, $step37 = $.loopStep(gi$4, (i_groups - 1), 1); $step37 > 0 ? gi$4 <= (i_groups - 1) : gi$4 >= (i_groups - 1); gi$4 += $step37) {
            if (!(shouldRebuildAnalytics)) {
              let startOff$2 = (baseOff + (gi$4 * groupSize));
              let endOff$3 = ((baseOff + ((gi$4 + 1) * groupSize)) - 1);
              let xRight = ($.bar_index - startOff$2);
              let xLeft = ($.bar_index - endOff$3);
              let bx = array.get(grpBoxes.v, gi$4);
              box.set_lefttop(bx, xLeft, $.series("high", endOff$3));
              box.set_rightbottom(bx, xRight, $.series("low", startOff$2));
              continue;
            }
            let startOff$3 = (baseOff + (gi$4 * groupSize));
            let endOff$4 = ((baseOff + ((gi$4 + 1) * groupSize)) - 1);
            let top = NaN;
            let bot = NaN;
            let sumBuyBlock = 0;
            let sumSellBlock = 0;
            let sumUpperPin = 0;
            let sumLowerPin = 0;
            let sumBody = 0;
            let compOpen = NaN;
            let compHigh = NaN;
            let compLow = NaN;
            let compClose = NaN;
            for (let k$5 = startOff$3, $step38 = $.loopStep(k$5, endOff$4, 1); $step38 > 0 ? k$5 <= endOff$4 : k$5 >= endOff$4; k$5 += $step38) {
              let h$3 = $.series("high", k$5);
              let l$6 = $.series("low", k$5);
              let o$2 = $.series("open", k$5);
              let c$3 = $.series("close", k$5);
              if (($.na(top) || (h$3 > top))) {
                top = h$3;
              }
              if (($.na(bot) || (l$6 < bot))) {
                bot = l$6;
              }
              let bVol = vBuy.past(vBuy.v, k$5);
              let sVol = vSell.past(vSell.v, k$5);
              if ((!($.na(bVol)) && !($.na(sVol)))) {
                sumBuyBlock = sumBuyBlock + (bVol);
                sumSellBlock = sumSellBlock + (sVol);
              }
              sumUpperPin = sumUpperPin + ((h$3 - math.max(o$2, c$3)));
              sumLowerPin = sumLowerPin + ((math.min(o$2, c$3) - l$6));
              sumBody = sumBody + (math.abs((c$3 - o$2)));
              if ((k$5 === endOff$4)) {
                compOpen = o$2;
              }
              if ((k$5 === startOff$3)) {
                compClose = c$3;
              }
              if (($.na(compHigh) || (h$3 > compHigh))) {
                compHigh = h$3;
              }
              if (($.na(compLow) || (l$6 < compLow))) {
                compLow = l$6;
              }
            }
            let xRight$2 = ($.bar_index - startOff$3);
            let xLeft$2 = ($.bar_index - endOff$4);
            let xCenter = Math.trunc(math.round(((xLeft$2 + xRight$2) / 2)));
            let bx$2 = array.get(grpBoxes.v, gi$4);
            box.set_lefttop(bx$2, xLeft$2, top);
            box.set_rightbottom(bx$2, xRight$2, bot);
            box.set_bgcolor(bx$2, color.new(i_boxColor, i_boxTransp));
            box.set_border_color(bx$2, color.new(color.black, 100));
            box.set_border_width(bx$2, 0);
            let n$14 = groupSize;
            let blockDelta = (sumBuyBlock - sumSellBlock);
            let blockHeight = (top - bot);
            let blockArea = (blockHeight * n$14);
            let ba = { __type: "BlockAnalytics", valid: true, totalBuy: sumBuyBlock, totalSell: sumSellBlock, delta: blockDelta, blockHeight: blockHeight, blockArea: blockArea, avgUpperPin: ((n$14 > 0) ? (sumUpperPin / n$14) : NaN), avgLowerPin: ((n$14 > 0) ? (sumLowerPin / n$14) : NaN), avgBody: ((n$14 > 0) ? (sumBody / n$14) : NaN), newOpen: compOpen, newHigh: compHigh, newLow: compLow, newClose: compClose, startIdx: xLeft$2, endIdx: xRight$2, centerIdx: xCenter, boxBottom: bot, trendType: NaN, trendLocked: false };
            array.set(analyticsData.v, gi$4, ba);
            if (((((i_showCompositeCandle && !($.na(compOpen))) && !($.na(compHigh))) && !($.na(compLow))) && !($.na(compClose)))) {
              let candleCol = ((blockDelta > 0) ? bullishCol : ((blockDelta < 0) ? bearishCol : neutralCol));
              let wickCol = color.new(candleCol, (i_compositeCandleTransp - 15));
              let bodyCol = color.new(candleCol, i_compositeCandleTransp);
              let borderCol = color.new(candleCol, (i_compositeCandleTransp - 25));
              let bodyTop = math.max(compOpen, compClose);
              let bodyBot = math.min(compOpen, compClose);
              let bodyLeft = (xCenter - 1);
              let bodyRight = (xCenter + 1);
              let bodyBox = array.get(compositeBodies.v, gi$4);
              box.set_lefttop(bodyBox, bodyLeft, bodyTop);
              box.set_rightbottom(bodyBox, bodyRight, bodyBot);
              box.set_bgcolor(bodyBox, bodyCol);
              box.set_border_color(bodyBox, borderCol);
              box.set_border_width(bodyBox, 1);
              let upperWick$2 = array.get(compositeUpperWicks.v, gi$4);
              line.set_xy1(upperWick$2, xCenter, bodyTop);
              line.set_xy2(upperWick$2, xCenter, compHigh);
              line.set_color(upperWick$2, wickCol);
              line.set_width(upperWick$2, 1);
              let lowerWick$2 = array.get(compositeLowerWicks.v, gi$4);
              line.set_xy1(lowerWick$2, xCenter, bodyBot);
              line.set_xy2(lowerWick$2, xCenter, compLow);
              line.set_color(lowerWick$2, wickCol);
              line.set_width(lowerWick$2, 1);
            }
          }
        } else {
          f_ensureBoxCount($c.child(390), 0);
          f_ensureAnalyticsDataCount($c.child(391), 0);
          f_ensureCompositeBodyCount($c.child(392), 0);
          f_ensureCompositeUpperWickCount($c.child(393), 0);
          f_ensureCompositeLowerWickCount($c.child(394), 0);
        }
      }
      let $guard39 = 0;
      while ((array.size(g_binPocPrice.v) < i_groups)) {
        if (++$guard39 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        array.push(g_binPocPrice.v, NaN);
        array.push(g_binPocOff.v, NaN);
        array.push(g_binPocVol.v, NaN);
      }
      let $guard40 = 0;
      while ((array.size(g_binPocPrice.v) > i_groups)) {
        if (++$guard40 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        array.pop(g_binPocPrice.v);
        array.pop(g_binPocOff.v);
        array.pop(g_binPocVol.v);
      }
      for (let _gi = 0, $step41 = $.loopStep(_gi, (i_groups - 1), 1); $step41 > 0 ? _gi <= (i_groups - 1) : _gi >= (i_groups - 1); _gi += $step41) {
        let _sOff = (baseOff + (_gi * groupSize));
        let _eOff = ((baseOff + ((_gi + 1) * groupSize)) - 1);
        let _blockHigh = NaN;
        let _blockLow = NaN;
        for (let k$6 = _sOff, $step42 = $.loopStep(k$6, _eOff, 1); $step42 > 0 ? k$6 <= _eOff : k$6 >= _eOff; k$6 += $step42) {
          let _h = $.series("high", k$6);
          let _l = $.series("low", k$6);
          if (($.na(_blockHigh) || (_h > _blockHigh))) {
            _blockHigh = _h;
          }
          if (($.na(_blockLow) || (_l < _blockLow))) {
            _blockLow = _l;
          }
        }
        let _bp = NaN;
        let _bo = NaN;
        let _bv = 0;
        if (((!($.na(_blockHigh)) && !($.na(_blockLow))) && (_blockHigh > _blockLow))) {
          let _binSize = ((_blockHigh - _blockLow) / i_pocBinCount);
          let _binVol = array.new(i_pocBinCount, 0);
          for (let k$7 = _sOff, $step43 = $.loopStep(k$7, _eOff, 1); $step43 > 0 ? k$7 <= _eOff : k$7 >= _eOff; k$7 += $step43) {
            let _barH = $.series("high", k$7);
            let _barL = $.series("low", k$7);
            let _barTotalVol = ($.nz(vBuy.past(vBuy.v, k$7), 0) + $.nz(vSell.past(vSell.v, k$7), 0));
            if (((_barTotalVol > 0) && (_barH > _barL))) {
              let _firstBin = math.max(0, Math.trunc(math.floor(((_barL - _blockLow) / _binSize))));
              let _lastBin = math.min((i_pocBinCount - 1), Math.trunc(math.floor((((_barH - _blockLow) - ($.syminfo.mintick * 0.01)) / _binSize))));
              _lastBin = math.max(_firstBin, _lastBin);
              let _barRange = (_barH - _barL);
              for (let b$6 = _firstBin, $step44 = $.loopStep(b$6, _lastBin, 1); $step44 > 0 ? b$6 <= _lastBin : b$6 >= _lastBin; b$6 += $step44) {
                let _bLow = (_blockLow + (b$6 * _binSize));
                let _bHigh = (_bLow + _binSize);
                let _overlap = (math.min(_barH, _bHigh) - math.max(_barL, _bLow));
                let _proportion = ((_barRange > 0) ? math.max(0, (_overlap / _barRange)) : 0);
                array.set(_binVol, b$6, (array.get(_binVol, b$6) + (_barTotalVol * _proportion)));
              }
            }
          }
          let _maxVol = 0;
          let _maxBin = 0;
          for (let b$7 = 0, $step45 = $.loopStep(b$7, (i_pocBinCount - 1), 1); $step45 > 0 ? b$7 <= (i_pocBinCount - 1) : b$7 >= (i_pocBinCount - 1); b$7 += $step45) {
            let _bvol = array.get(_binVol, b$7);
            if ((_bvol > _maxVol)) {
              _maxVol = _bvol;
              _maxBin = b$7;
            }
          }
          _bp = (_blockLow + ((_maxBin + 0.5) * _binSize));
          _bv = _maxVol;
          let _minDist = NaN;
          for (let k$8 = _sOff, $step46 = $.loopStep(k$8, _eOff, 1); $step46 > 0 ? k$8 <= _eOff : k$8 >= _eOff; k$8 += $step46) {
            let _dist = math.abs(($.series("hlc3", k$8) - _bp));
            if (($.na(_minDist) || (_dist < _minDist))) {
              _minDist = _dist;
              _bo = k$8;
            }
          }
        }
        array.set(g_binPocPrice.v, _gi, _bp);
        array.set(g_binPocOff.v, _gi, $.nz(_bo, 0));
        array.set(g_binPocVol.v, _gi, $.nz(_bv, 0));
      }
    }
    if ($.barstate.islast) {
      let enoughHistoryCore = ($.bar_index >= ((baseOff + effWindow) - 1));
      let refX = ($.bar_index - baseOff);
      let projLen$2 = (i_coreProjectFwd ? groupSize : 0);
      let x2$2 = (refX + projLen$2);
      let refPrice = $.series("close", baseOff);
      let hiBasis = $.series("high", baseOff);
      let loBasis = $.series("low", baseOff);
      let minKeepSrc = ($.bar_index - ((effWindow + groupSize) + 25));
      f_pruneConsumed($c.child(395), minKeepSrc);
      lnCoreUp.set(f_ensureLine($c.child(396), lnCoreUp.v, _coreBuyCol, line.style_solid));
      lnCoreDn.set(f_ensureLine($c.child(397), lnCoreDn.v, _coreSellCol, line.style_solid));
      lnPOCUp.set(f_ensureLine($c.child(398), lnPOCUp.v, _pocCol, line.style_dashed));
      lnPOCDn.set(f_ensureLine($c.child(399), lnPOCDn.v, _pocColDim, line.style_dashed));
      if (!(enoughHistoryCore)) {
        f_ensureCoreCount($c.child(400), 0);
        f_hideLine($c.child(401), lnCoreUp.v, refX, refPrice);
        f_hideLine($c.child(402), lnCoreDn.v, refX, refPrice);
        f_hideLine($c.child(403), lnPOCUp.v, refX, refPrice);
        f_hideLine($c.child(404), lnPOCDn.v, refX, refPrice);
        g_levels.set($.method(g_levels.v, "syncFromCore", [["DisplayedLevels", (...a) => syncFromCore($c.child(405), ...a)]], [NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN]));
        g_pocUpP.set(NaN);
        g_pocDnP.set(NaN);
      } else {
        f_ensureCoreCount($c.child(406), i_groups);
        let validBarsCore = ((i_calcMethod === "Intrabar (Precise)") ? scannableBars : math.min(histBarsDash, effWindow));
        let validGroupsCore = ((groupSize > 0) ? Math.trunc(math.floor(((validBarsCore) / groupSize))) : 0);
        validGroupsCore = math.min(validGroupsCore, i_groups);
        if (!(i_coreEnable)) {
          for (let gi$5 = 0, $step47 = $.loopStep(gi$5, (i_groups - 1), 1); $step47 > 0 ? gi$5 <= (i_groups - 1) : gi$5 >= (i_groups - 1); gi$5 += $step47) {
            array.set(coreBoxes.v, gi$5, f_coreEmpty($c.child(407)));
          }
        } else {
          for (let gi$6 = 0, $step48 = $.loopStep(gi$6, (i_groups - 1), 1); $step48 > 0 ? gi$6 <= (i_groups - 1) : gi$6 >= (i_groups - 1); gi$6 += $step48) {
            let gActive = (gi$6 < validGroupsCore);
            let startOff$4 = (baseOff + (gi$6 * groupSize));
            let endOff$5 = ((baseOff + ((gi$6 + 1) * groupSize)) - 1);
            let _bpP = array.get(g_binPocPrice.v, gi$6);
            let _bpOff = array.get(g_binPocOff.v, gi$6);
            let _bpV = array.get(g_binPocVol.v, gi$6);
            if (!(gActive)) {
              array.set(coreBoxes.v, gi$6, f_coreEmpty($c.child(408)));
            } else {
              let gValid = true;
              let sumB = 0;
              let sumS = 0;
              let maxB = -(1);
              let maxBOff = NaN;
              let minB = NaN;
              let minBOff = NaN;
              let maxS = -(1);
              let maxSOff = NaN;
              let minS = NaN;
              let minSOff = NaN;
              let pocV = -(1);
              let pocOff = NaN;
              for (let k$9 = startOff$4, $step49 = $.loopStep(k$9, endOff$5, 1); $step49 > 0 ? k$9 <= endOff$5 : k$9 >= endOff$5; k$9 += $step49) {
                let b$8 = vBuy.past(vBuy.v, k$9);
                let s$6 = vSell.past(vSell.v, k$9);
                if (($.na(b$8) || $.na(s$6))) {
                  gValid = false;
                } else {
                  sumB = sumB + (b$8);
                  sumS = sumS + (s$6);
                  if ((b$8 > maxB)) {
                    maxB = b$8;
                    maxBOff = k$9;
                  }
                  if (($.na(minB) || (b$8 < minB))) {
                    minB = b$8;
                    minBOff = k$9;
                  }
                  if ((s$6 > maxS)) {
                    maxS = s$6;
                    maxSOff = k$9;
                  }
                  if (($.na(minS) || (s$6 < minS))) {
                    minS = s$6;
                    minSOff = k$9;
                  }
                  let tv = (b$8 + s$6);
                  if ((tv > pocV)) {
                    pocV = tv;
                    pocOff = k$9;
                  }
                }
              }
              if ((((((!(gValid) || $.na(maxBOff)) || $.na(maxSOff)) || $.na(minBOff)) || $.na(minSOff)) || $.na(pocOff))) {
                array.set(coreBoxes.v, gi$6, f_coreEmpty($c.child(409)));
              } else {
                let finalPocPrice = $.series("hlc3", pocOff);
                let finalPocOff = pocOff;
                let finalPocVol = pocV;
                if ((i_pocBinProfile && !($.na(_bpP)))) {
                  finalPocPrice = _bpP;
                  finalPocOff = $.nz(_bpOff, pocOff);
                  finalPocVol = _bpV;
                }
                let bc$3 = { __type: "BoxCore", valid: true, sumBuy: sumB, sumSell: sumS, delta: (sumB - sumS), pocPrice: finalPocPrice, pocOff: finalPocOff, pocVol: finalPocVol, maxBuyVal: maxB, maxBuyOff: maxBOff, maxBuyHigh: $.series("high", maxBOff), maxSellVal: maxS, maxSellOff: maxSOff, maxSellLow: $.series("low", maxSOff), minBuyVal: minB, minBuyOff: minBOff, minBuyHigh: $.series("high", minBOff), minSellVal: minS, minSellOff: minSOff, minSellLow: $.series("low", minSOff) };
                array.set(coreBoxes.v, gi$6, bc$3);
              }
            }
          }
        }
        let showCoreNearest = ((i_coreDrawLines && i_coreNearestOnly) && (i_coreShowMax || i_coreShowMin));
        let extUpP = NaN;
        let extUpSrc = NaN;
        let extUpTyp = NaN;
        let extUpBox = NaN;
        let extDnP = NaN;
        let extDnSrc = NaN;
        let extDnTyp = NaN;
        let extDnBox = NaN;
        if ((showCoreNearest && i_coreEnable)) {
          let [_eUpP, _eUpSrc, _eUpTyp, _eUpBox, _eDnP, _eDnSrc, _eDnTyp, _eDnBox] = $.tuple(f_pickNearestExt($c.child(410), refPrice));
          extUpP = _eUpP;
          extUpSrc = _eUpSrc;
          extUpTyp = _eUpTyp;
          extUpBox = _eUpBox;
          extDnP = _eDnP;
          extDnSrc = _eDnSrc;
          extDnTyp = _eDnTyp;
          extDnBox = _eDnBox;
        }
        let showPOCNearest = ((i_pocEnable && i_pocShowNearest) && i_coreEnable);
        let pocUpP$2 = NaN;
        let pocUpSrc = NaN;
        let pocUpBox$2 = NaN;
        let pocDnP$2 = NaN;
        let pocDnSrc = NaN;
        let pocDnBox$2 = NaN;
        if (showPOCNearest) {
          let [_pUpP, _pUpSrc, _pUpBox, _pDnP, _pDnSrc, _pDnBox] = $.tuple(f_pickNearestPOC($c.child(411), refPrice));
          pocUpP$2 = _pUpP;
          pocUpSrc = _pUpSrc;
          pocUpBox$2 = _pUpBox;
          pocDnP$2 = _pDnP;
          pocDnSrc = _pDnSrc;
          pocDnBox$2 = _pDnBox;
        } else {
          pocUpP$2 = NaN;
          pocUpSrc = NaN;
          pocUpBox$2 = NaN;
          pocDnP$2 = NaN;
          pocDnSrc = NaN;
          pocDnBox$2 = NaN;
        }
        for (let pass = 0, $step50 = $.loopStep(pass, 1, 1); $step50 > 0 ? pass <= 1 : pass >= 1; pass += $step50) {
          let changed = false;
          if ((((showCoreNearest && !($.na(extUpP))) && (loBasis <= extUpP)) && (extUpP <= hiBasis))) {
            f_markConsumed($c.child(412), extUpSrc, extUpTyp, extUpP);
            changed = true;
          }
          if ((((showCoreNearest && !($.na(extDnP))) && (loBasis <= extDnP)) && (extDnP <= hiBasis))) {
            f_markConsumed($c.child(413), extDnSrc, extDnTyp, extDnP);
            changed = true;
          }
          if ((((showPOCNearest && !($.na(pocUpP$2))) && (loBasis <= pocUpP$2)) && (pocUpP$2 <= hiBasis))) {
            f_markConsumed($c.child(414), pocUpSrc, _T_POC, pocUpP$2);
            changed = true;
          }
          if ((((showPOCNearest && !($.na(pocDnP$2))) && (loBasis <= pocDnP$2)) && (pocDnP$2 <= hiBasis))) {
            f_markConsumed($c.child(415), pocDnSrc, _T_POC, pocDnP$2);
            changed = true;
          }
          if (changed) {
            if (showCoreNearest) {
              let [_extUpP, _extUpSrc, _extUpTyp, _extUpBox, _extDnP, _extDnSrc, _extDnTyp, _extDnBox] = $.tuple(f_pickNearestExt($c.child(416), refPrice));
              extUpP = _extUpP;
              extUpSrc = _extUpSrc;
              extUpTyp = _extUpTyp;
              extUpBox = _extUpBox;
              extDnP = _extDnP;
              extDnSrc = _extDnSrc;
              extDnTyp = _extDnTyp;
              extDnBox = _extDnBox;
            }
            if (showPOCNearest) {
              let [_pocUpP, _pocUpSrc, _pocUpBox, _pocDnP, _pocDnSrc, _pocDnBox] = $.tuple(f_pickNearestPOC($c.child(417), refPrice));
              pocUpP$2 = _pocUpP;
              pocUpSrc = _pocUpSrc;
              pocUpBox$2 = _pocUpBox;
              pocDnP$2 = _pocDnP;
              pocDnSrc = _pocDnSrc;
              pocDnBox$2 = _pocDnBox;
            }
          }
        }
        g_levels.set($.method(g_levels.v, "syncFromCore", [["DisplayedLevels", (...a) => syncFromCore($c.child(418), ...a)]], [pocUpP$2, pocUpBox$2, pocDnP$2, pocDnBox$2, extUpP, extUpTyp, extUpBox, extDnP, extDnTyp, extDnBox]));
        g_pocUpP.set((g_levels.v.hasPOCUp ? g_levels.v.pocUp : NaN));
        g_pocDnP.set((g_levels.v.hasPOCDn ? g_levels.v.pocDn : NaN));
        lblCoreUp.set(f_ensureLabel($c.child(419), lblCoreUp.v, _coreBuyCol));
        lblCoreDn.set(f_ensureLabel($c.child(420), lblCoreDn.v, _coreSellCol));
        lblPOCUp.set(f_ensureLabel($c.child(421), lblPOCUp.v, _pocCol));
        lblPOCDn.set(f_ensureLabel($c.child(422), lblPOCDn.v, _pocColDim));
        if ((showCoreNearest && !($.na(extUpP)))) {
          f_setHLine($c.child(423), lnCoreUp.v, extUpSrc, x2$2, extUpP, _coreBuyCol);
          f_setLineLabel($c.child(425), lblCoreUp.v, x2$2, extUpP, ((((f_typeName($c.child(424), extUpTyp) + " | Box ") + str.tostring(extUpBox)) + " | ") + str.tostring(extUpP, "mintick")), _coreBuyCol);
        } else {
          f_hideLine($c.child(426), lnCoreUp.v, refX, refPrice);
          f_hideLabel($c.child(427), lblCoreUp.v);
        }
        if ((showCoreNearest && !($.na(extDnP)))) {
          f_setHLine($c.child(428), lnCoreDn.v, extDnSrc, x2$2, extDnP, _coreSellCol);
          f_setLineLabel($c.child(430), lblCoreDn.v, x2$2, extDnP, ((((f_typeName($c.child(429), extDnTyp) + " | Box ") + str.tostring(extDnBox)) + " | ") + str.tostring(extDnP, "mintick")), _coreSellCol);
        } else {
          f_hideLine($c.child(431), lnCoreDn.v, refX, refPrice);
          f_hideLabel($c.child(432), lblCoreDn.v);
        }
        if ((showPOCNearest && !($.na(pocUpP$2)))) {
          f_setHLine($c.child(433), lnPOCUp.v, pocUpSrc, x2$2, pocUpP$2, _pocCol);
          f_setLineLabel($c.child(434), lblPOCUp.v, x2$2, pocUpP$2, ((("POC | Box " + str.tostring(pocUpBox$2)) + " | ") + str.tostring(pocUpP$2, "mintick")), _pocCol);
        } else {
          f_hideLine($c.child(435), lnPOCUp.v, refX, refPrice);
          f_hideLabel($c.child(436), lblPOCUp.v);
        }
        if ((showPOCNearest && !($.na(pocDnP$2)))) {
          f_setHLine($c.child(437), lnPOCDn.v, pocDnSrc, x2$2, pocDnP$2, _pocColDim);
          f_setLineLabel($c.child(438), lblPOCDn.v, x2$2, pocDnP$2, ((("POC | Box " + str.tostring(pocDnBox$2)) + " | ") + str.tostring(pocDnP$2, "mintick")), _pocColDim);
        } else {
          f_hideLine($c.child(439), lnPOCDn.v, refX, refPrice);
          f_hideLabel($c.child(440), lblPOCDn.v);
        }
      }
    }
    const lastTrendCalcBar = $c.cell(441);
    if (!lastTrendCalcBar.ready) {
      lastTrendCalcBar.set(-(1));
    }
    if ($.barstate.islast) {
      let isNewBar = $.ne($.bar_index, lastTrendCalcBar.v);
      let shouldUpdateTrends = ((baseOff === 0) || isNewBar);
      if (shouldUpdateTrends) {
        f_clearAllChannels($c.child(442));
        lastTrendCalcBar.set($.bar_index);
        if ((i_trendEnable && (array.size(analyticsData.v) >= i_trendMinBlocks))) {
          f_detectTrendChannels($c.child(443), i_rangeAngleThreshold, globalYZVol);
          let projLen$3 = (i_trendProject ? (groupSize + 2) : 0);
          f_drawAllChannels($c.child(444), projLen$3, i_trendUpColor, i_trendDnColor, i_trendRangeColor, i_trendLineWidth, i_trendLineStyle, i_showRangeSegments);
          if ((array.size(trendChannels.v) > 0)) {
            let latestCh = array.get(trendChannels.v, 0);
            let upperBarSpan$2 = (latestCh.upperX2 - latestCh.upperX1);
            let lowerBarSpan$2 = (latestCh.lowerX2 - latestCh.lowerX1);
            let upperSlope$3 = ((upperBarSpan$2 > 0) ? ((latestCh.upperY2 - latestCh.upperY1) / upperBarSpan$2) : 0);
            let lowerSlope$3 = ((lowerBarSpan$2 > 0) ? ((latestCh.lowerY2 - latestCh.lowerY1) / lowerBarSpan$2) : 0);
            let upperX2Proj$2 = (latestCh.upperX2 + projLen$3);
            let lowerX2Proj$2 = (latestCh.lowerX2 + projLen$3);
            let upperY2Proj$2 = (latestCh.upperY2 + (upperSlope$3 * projLen$3));
            let lowerY2Proj$2 = (latestCh.lowerY2 + (lowerSlope$3 * projLen$3));
            let upperAngleDeg = (((upperBarSpan$2 > 0) && (globalYZVol > 0)) ? math.todegrees(math.atan(((upperSlope$3 * math.sqrt((upperBarSpan$2))) / globalYZVol))) : 0);
            let lowerAngleDeg = (((lowerBarSpan$2 > 0) && (globalYZVol > 0)) ? math.todegrees(math.atan(((lowerSlope$3 * math.sqrt((lowerBarSpan$2))) / globalYZVol))) : 0);
            let currentPrice$2 = $.series("close", baseOff);
            let resistDiff = (upperY2Proj$2 - currentPrice$2);
            let supportDiff = (currentPrice$2 - lowerY2Proj$2);
            let resistPct$2 = ($.ne(currentPrice$2, 0) ? ((resistDiff / currentPrice$2) * 100) : 0);
            let supportPct$2 = ($.ne(currentPrice$2, 0) ? ((supportDiff / currentPrice$2) * 100) : 0);
            let chCol$2 = ((latestCh.channelType === DIR_UP) ? i_trendUpColor : ((latestCh.channelType === DIR_DOWN) ? i_trendDnColor : i_trendRangeColor));
            let blockRange = ((("Blk " + str.tostring(latestCh.startBlock)) + "-") + str.tostring(latestCh.endBlock));
            let upperText = (((((((((("▲ Upper | " + blockRange) + " | ") + str.tostring(upperY2Proj$2, "mintick")) + " (+") + str.tostring(resistDiff, "#.##")) + " | +") + str.tostring(resistPct$2, "#.##")) + "%) | ") + str.tostring(upperAngleDeg, "#.#")) + "°");
            let lowerText = (((((((((("▼ Lower | " + blockRange) + " | ") + str.tostring(lowerY2Proj$2, "mintick")) + " (-") + str.tostring(supportDiff, "#.##")) + " | -") + str.tostring(supportPct$2, "#.##")) + "%) | ") + str.tostring(lowerAngleDeg, "#.#")) + "°");
            if ($.na(lblTrendResist.v)) {
              lblTrendResist.set(label.new(upperX2Proj$2, upperY2Proj$2, upperText, $.named({ style: label.style_label_left, size: GLOBAL_TEXT_SIZE, textcolor: chCol$2, color: color.new(color.black, 85), tooltip: "Upper channel line: Block range | Price | Distance | Angle" })));
            } else {
              label.set_xy(lblTrendResist.v, upperX2Proj$2, upperY2Proj$2);
              label.set_text(lblTrendResist.v, upperText);
              label.set_textcolor(lblTrendResist.v, chCol$2);
              label.set_size(lblTrendResist.v, GLOBAL_TEXT_SIZE);
              label.set_tooltip(lblTrendResist.v, "Upper channel line: Block range | Price | Distance | Angle");
            }
            if ($.na(lblTrendSupport.v)) {
              lblTrendSupport.set(label.new(lowerX2Proj$2, lowerY2Proj$2, lowerText, $.named({ style: label.style_label_left, size: GLOBAL_TEXT_SIZE, textcolor: chCol$2, color: color.new(color.black, 85), tooltip: "Lower channel line: Block range | Price | Distance | Angle" })));
            } else {
              label.set_xy(lblTrendSupport.v, lowerX2Proj$2, lowerY2Proj$2);
              label.set_text(lblTrendSupport.v, lowerText);
              label.set_textcolor(lblTrendSupport.v, chCol$2);
              label.set_size(lblTrendSupport.v, GLOBAL_TEXT_SIZE);
              label.set_tooltip(lblTrendSupport.v, "Lower channel line: Block range | Price | Distance | Angle");
            }
          } else {
            if (!($.na(lblTrendResist.v))) {
              label.set_xy(lblTrendResist.v, $.bar_index, $.close);
              label.set_text(lblTrendResist.v, "");
              label.set_textcolor(lblTrendResist.v, color.new(color.gray, 100));
            }
            if (!($.na(lblTrendSupport.v))) {
              label.set_xy(lblTrendSupport.v, $.bar_index, $.close);
              label.set_text(lblTrendSupport.v, "");
              label.set_textcolor(lblTrendSupport.v, color.new(color.gray, 100));
            }
          }
        }
      }
    }
    let maxBoxesByHist = ((groupSize > 0) ? Math.trunc(math.floor(((math.min(histBarsDash, effWindow)) / groupSize))) : 0);
    let maxBoxesByScan = ((groupSize > 0) ? Math.trunc(math.floor(((scannableBars) / groupSize))) : 0);
    let maxBoxesAllowedDash = math.max(0, math.min(i_groups, maxBoxesByHist));
    if ((i_calcMethod === "Intrabar (Precise)")) {
      maxBoxesAllowedDash = math.min(maxBoxesAllowedDash, maxBoxesByScan);
    }
    let boxesEff = math.max(0, math.min(i_globalPeriodBoxes, maxBoxesAllowedDash));
    let globalPeriodBars = (boxesEff * groupSize);
    function f_fmtVol($c, v$3) {
      return ($.na(v$3) ? "-" : str.tostring(v$3, "volume"));
    }
    function f_fmtPrice($c, v$4) {
      return ($.na(v$4) ? "-" : str.tostring(v$4, "mintick"));
    }
    const dashT = $c.cell(445);
    if (!dashT.ready) {
      dashT.set(NaN);
    }
    let DASH_COLS = 4;
    let DASH_ROWS = 50;
    if (i_showDash) {
      if ($.na(dashT.v)) {
        dashT.set(table.new(i_dashPos, DASH_COLS, DASH_ROWS, $.named({ frame_color: color.new(color.white, 85), frame_width: 1, border_color: color.new(color.white, 92), border_width: 1 })));
      }
    } else if (!($.na(dashT.v))) {
      table.clear(dashT.v, 0, 0, (DASH_COLS - 1), (DASH_ROWS - 1));
      dashT.set(NaN);
    }
    if (((i_showDash && !($.na(dashT.v))) && $.barstate.islast)) {
      table.clear(dashT.v, 0, 0, (DASH_COLS - 1), (DASH_ROWS - 1));
      let latestTrend = ((array.size(trendChannels.v) > 0) ? array.get(trendChannels.v, 0) : NaN);
      let trendValid = (!($.na(latestTrend)) && i_trendEnable);
      let trendBuy$2 = 0;
      let trendSell$2 = 0;
      let sumUpperPin$2 = 0;
      let sumLowerPin$2 = 0;
      let sumBody$2 = 0;
      let firstBlockUpperPin = NaN;
      let lastBlockUpperPin = NaN;
      let firstBlockLowerPin = NaN;
      let lastBlockLowerPin = NaN;
      let firstBlockBody = NaN;
      let lastBlockBody = NaN;
      let firstBlockVol = NaN;
      let lastBlockVol = NaN;
      let firstBlockDelta = NaN;
      let lastBlockDelta = NaN;
      let trendBlocks = 0;
      if (trendValid) {
        let trendStart = (latestTrend.startBlock - 1);
        let trendEnd = (latestTrend.endBlock - 1);
        trendBlocks = ((trendEnd - trendStart) + 1);
        for (let i$10 = trendStart, $step51 = $.loopStep(i$10, trendEnd, 1); $step51 > 0 ? i$10 <= trendEnd : i$10 >= trendEnd; i$10 += $step51) {
          if ((i$10 < array.size(analyticsData.v))) {
            let ba$2 = array.get(analyticsData.v, i$10);
            if (ba$2.valid) {
              trendBuy$2 = trendBuy$2 + (ba$2.totalBuy);
              trendSell$2 = trendSell$2 + (ba$2.totalSell);
              sumUpperPin$2 = sumUpperPin$2 + (ba$2.avgUpperPin);
              sumLowerPin$2 = sumLowerPin$2 + (ba$2.avgLowerPin);
              sumBody$2 = sumBody$2 + (ba$2.avgBody);
              if ((i$10 === trendEnd)) {
                firstBlockUpperPin = ba$2.avgUpperPin;
                firstBlockLowerPin = ba$2.avgLowerPin;
                firstBlockBody = ba$2.avgBody;
                firstBlockVol = (ba$2.totalBuy + ba$2.totalSell);
                firstBlockDelta = ba$2.delta;
              }
              if ((i$10 === trendStart)) {
                lastBlockUpperPin = ba$2.avgUpperPin;
                lastBlockLowerPin = ba$2.avgLowerPin;
                lastBlockBody = ba$2.avgBody;
                lastBlockVol = (ba$2.totalBuy + ba$2.totalSell);
                lastBlockDelta = ba$2.delta;
              }
            }
          }
        }
      }
      let trendDelta$2 = (trendBuy$2 - trendSell$2);
      let trendDeltaPct$2 = (((trendBuy$2 + trendSell$2) > 0) ? ((trendDelta$2 / (trendBuy$2 + trendSell$2)) * 100) : 0);
      let avgUpperPin = ((trendBlocks > 0) ? (sumUpperPin$2 / trendBlocks) : NaN);
      let avgLowerPin = ((trendBlocks > 0) ? (sumLowerPin$2 / trendBlocks) : NaN);
      let avgBody = ((trendBlocks > 0) ? (sumBody$2 / trendBlocks) : NaN);
      let upperPinChg$2 = (((!($.na(firstBlockUpperPin)) && !($.na(lastBlockUpperPin))) && $.ne(firstBlockUpperPin, 0)) ? (((lastBlockUpperPin - firstBlockUpperPin) / firstBlockUpperPin) * 100) : 0);
      let lowerPinChg$2 = (((!($.na(firstBlockLowerPin)) && !($.na(lastBlockLowerPin))) && $.ne(firstBlockLowerPin, 0)) ? (((lastBlockLowerPin - firstBlockLowerPin) / firstBlockLowerPin) * 100) : 0);
      let bodyStatus$2 = ((!($.na(firstBlockBody)) && !($.na(lastBlockBody))) ? ((lastBlockBody > firstBlockBody) ? "EXPANDING" : ((lastBlockBody < firstBlockBody) ? "CONTRACTING" : "STABLE")) : "-");
      let volMom$2 = ((!($.na(firstBlockVol)) && !($.na(lastBlockVol))) ? ((lastBlockVol > firstBlockVol) ? "INCREASING ▲" : "DECREASING ▼") : "-");
      let deltaDir = ((!($.na(firstBlockDelta)) && !($.na(lastBlockDelta))) ? ((lastBlockDelta > firstBlockDelta) ? "POSITIVE ▲" : "NEGATIVE ▼") : "-");
      let pinRatio = (((!($.na(avgUpperPin)) && !($.na(avgLowerPin))) && $.ne(avgLowerPin, 0)) ? (avgUpperPin / avgLowerPin) : 1);
      let control = ((trendDelta$2 > 0) ? "BUYERS" : ((trendDelta$2 < 0) ? "SELLERS" : "BALANCED"));
      let currentPrice$3 = $.series("close", baseOff);
      let projLenCh = ((trendValid && i_trendProject) ? (groupSize + 2) : 0);
      let upperChPrice = NaN;
      let lowerChPrice = NaN;
      if (trendValid) {
        let upperSpanCh = (latestTrend.upperX2 - latestTrend.upperX1);
        let lowerSpanCh = (latestTrend.lowerX2 - latestTrend.lowerX1);
        let upperSlopeCh = ($.ne(upperSpanCh, 0) ? ((latestTrend.upperY2 - latestTrend.upperY1) / upperSpanCh) : 0);
        let lowerSlopeCh = ($.ne(lowerSpanCh, 0) ? ((latestTrend.lowerY2 - latestTrend.lowerY1) / lowerSpanCh) : 0);
        upperChPrice = (latestTrend.upperY2 + (upperSlopeCh * projLenCh));
        lowerChPrice = (latestTrend.lowerY2 + (lowerSlopeCh * projLenCh));
      }
      let resistPrice$2 = upperChPrice;
      let supportPrice$2 = lowerChPrice;
      let resistDiff$2 = (!($.na(resistPrice$2)) ? (resistPrice$2 - currentPrice$3) : NaN);
      let supportDiff$2 = (!($.na(supportPrice$2)) ? (currentPrice$3 - supportPrice$2) : NaN);
      let resistPct$3 = ((!($.na(resistDiff$2)) && $.ne(currentPrice$3, 0)) ? ((resistDiff$2 / currentPrice$3) * 100) : NaN);
      let supportPct$3 = ((!($.na(supportDiff$2)) && $.ne(currentPrice$3, 0)) ? ((supportDiff$2 / currentPrice$3) * 100) : NaN);
      let channelWidth = ((!($.na(resistPrice$2)) && !($.na(supportPrice$2))) ? (resistPrice$2 - supportPrice$2) : NaN);
      let rrRatio = (((!($.na(resistDiff$2)) && !($.na(supportDiff$2))) && $.ne(supportDiff$2, 0)) ? (resistDiff$2 / supportDiff$2) : NaN);
      let channelPos$2 = ((!($.na(channelWidth)) && $.ne(channelWidth, 0)) ? (((currentPrice$3 - supportPrice$2) / channelWidth) * 100) : NaN);
      let posStatus$2 = (!($.na(channelPos$2)) ? ((channelPos$2 > 70) ? "OVERBOUGHT" : ((channelPos$2 < 30) ? "OVERSOLD" : "NEUTRAL")) : "-");
      let quality$2 = 50;
      let contradictions$2 = 0;
      if (trendValid) {
        let absAngle = math.abs(latestTrend.angleDeg);
        let angleRange = (45 - i_rangeAngleThreshold);
        let angleScore = ((angleRange > 0) ? (15 * math.max(0, math.min(1, ((absAngle - i_rangeAngleThreshold) / angleRange)))) : 0);
        quality$2 = quality$2 + (angleScore);
        let totalPairs = 0;
        let consistentPairs = 0;
        for (let i$11 = (latestTrend.startBlock - 1), $step52 = $.loopStep(i$11, (latestTrend.endBlock - 1), 1); $step52 > 0 ? i$11 <= (latestTrend.endBlock - 1) : i$11 >= (latestTrend.endBlock - 1); i$11 += $step52) {
          if (((i$11 < array.size(analyticsData.v)) && ((i$11 + 1) < array.size(analyticsData.v)))) {
            let d1$3 = array.get(analyticsData.v, i$11).delta;
            let d2$4 = array.get(analyticsData.v, (i$11 + 1)).delta;
            if ((!($.na(d1$3)) && !($.na(d2$4)))) {
              totalPairs = totalPairs + (1);
              if ((math.sign(d1$3) === math.sign(d2$4))) {
                consistentPairs = consistentPairs + (1);
              }
            }
          }
        }
        let deltaConsistent = ((totalPairs > 0) && (consistentPairs === totalPairs));
        let deltaRatio = ((totalPairs > 0) ? ((consistentPairs) / (totalPairs)) : 0);
        quality$2 = quality$2 + ((10 * deltaRatio));
        if (((!($.na(firstBlockVol)) && !($.na(lastBlockVol))) && (firstBlockVol > 0))) {
          let volGrowth = ((lastBlockVol - firstBlockVol) / firstBlockVol);
          let volScore = (10 * math.max(0, math.min(1, (volGrowth / 0.5))));
          quality$2 = quality$2 + (volScore);
        }
        if (((!($.na(firstBlockBody)) && !($.na(lastBlockBody))) && (firstBlockBody > 0))) {
          let bodyGrowth = ((lastBlockBody - firstBlockBody) / firstBlockBody);
          let bodyScore = (10 * math.max(0, math.min(1, (bodyGrowth / 0.5))));
          quality$2 = quality$2 + (bodyScore);
        }
        let pinTotal = ($.nz(avgUpperPin, 0) + $.nz(avgLowerPin, 0));
        let pinScore = 0;
        if ((pinTotal > 0)) {
          if ((latestTrend.channelType === DIR_UP)) {
            pinScore = (8 * math.max(0, math.min(1, ((($.nz(avgLowerPin, 0) / pinTotal) - 0.5) / 0.3))));
          } else if ((latestTrend.channelType === DIR_DOWN)) {
            pinScore = (8 * math.max(0, math.min(1, ((($.nz(avgUpperPin, 0) / pinTotal) - 0.5) / 0.3))));
          }
        }
        let pinAligned = (pinScore > 4);
        quality$2 = quality$2 + (pinScore);
        if ((((latestTrend.channelType === DIR_UP) && (trendDelta$2 < 0)) || ((latestTrend.channelType === DIR_DOWN) && (trendDelta$2 > 0)))) {
          contradictions$2 = contradictions$2 + (1);
        }
        if (((((latestTrend.channelType === DIR_UP) && !($.na(firstBlockVol))) && !($.na(lastBlockVol))) && (lastBlockVol < firstBlockVol))) {
          contradictions$2 = contradictions$2 + (1);
        }
        quality$2 = quality$2 - ((contradictions$2 * 5));
        if (((deltaConsistent && pinAligned) && (contradictions$2 === 0))) {
          quality$2 = quality$2 + (5);
        }
      }
      quality$2 = math.max(0, math.min(100, quality$2));
      let confidenceLevel = ((quality$2 >= 80) ? "HIGH" : ((quality$2 >= 60) ? "MEDIUM" : "LOW"));
      let strengthRating = (trendValid ? ((math.abs(latestTrend.angleDeg) > 45) ? "VERY STRONG" : ((math.abs(latestTrend.angleDeg) > 30) ? "STRONG" : ((math.abs(latestTrend.angleDeg) > 15) ? "MODERATE" : "WEAK"))) : "-");
      let trendPrimaryCol = (trendValid ? ((latestTrend.channelType === DIR_UP) ? color.rgb(16, 185, 129) : ((latestTrend.channelType === DIR_DOWN) ? color.rgb(239, 68, 68) : color.rgb(100, 116, 139))) : color.rgb(100, 116, 139));
      let trendAccentCol = (trendValid ? ((latestTrend.channelType === DIR_UP) ? color.rgb(52, 211, 153) : ((latestTrend.channelType === DIR_DOWN) ? color.rgb(248, 113, 113) : color.rgb(148, 163, 184))) : color.rgb(148, 163, 184));
      let qualityCol = ((quality$2 >= 80) ? color.rgb(34, 197, 94) : ((quality$2 >= 60) ? color.rgb(234, 179, 8) : color.rgb(239, 68, 68)));
      let hdrBg = color.new(color.rgb(30, 41, 59), 5);
      let rowBg1 = color.new(color.rgb(51, 65, 85), 15);
      let rowBg2 = color.new(color.rgb(71, 85, 105), 20);
      let txtHdr = color.rgb(248, 250, 252);
      let txtLbl = color.rgb(148, 163, 184);
      let txtVal = color.rgb(226, 232, 240);
      let posCol = color.rgb(34, 197, 94);
      let negCol = color.rgb(239, 68, 68);
      let accentCol = color.rgb(59, 130, 246);
      let cBuy = vBuy.past(vBuy.v, baseOff);
      let cSell = vSell.past(vSell.v, baseOff);
      let cTot = (cBuy + cSell);
      let cDel = (cBuy - cSell);
      let delCol = ($.na(cDel) ? txtVal : ((cDel >= 0) ? posCol : negCol));
      let _alignL = ((i_narrativeLang === "العربية") ? "align_right" : "align_left");
      let basisTitle = ((baseOff === 0) ? f_L($c.child(446), "CURRENT", "MEVCUT", "वर्तमान", "الحالية") : f_L($c.child(447), "CLOSED", "KAPALI", "बंद", "المغلقة"));
      let engTxt = ((i_calcMethod === "Intrabar (Precise)") ? (((f_dashIntrabar($c.child(448)) + " ") + ltf$2) + ")") : f_dashGeometric($c.child(449)));
      table.merge_cells(dashT.v, 0, 0, 3, 0);
      table.cell(dashT.v, 0, 0, f_dashVolumeEngine($c.child(450)), $.named({ text_color: txtHdr, bgcolor: hdrBg, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipEngine($c.child(451)) }));
      table.cell(dashT.v, 0, 1, f_dashEngine($c.child(452)), $.named({ text_color: txtLbl, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_right", tooltip: f_L($c.child(453), "Volume calculation method", "Hacim hesaplama yöntemi", "वॉल्यूम गणना विधि", "طريقة حساب الحجم") }));
      table.cell(dashT.v, 1, 1, engTxt, $.named({ text_color: accentCol, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: _alignL, tooltip: f_dashTooltipMethod($c.child(454)) }));
      table.cell(dashT.v, 2, 1, f_dashData($c.child(455)), $.named({ text_color: txtLbl, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_right", tooltip: f_dashTooltipData($c.child(456)) }));
      table.cell(dashT.v, 3, 1, ((str.tostring(scannableBars) + " ") + f_dashBar($c.child(457))), $.named({ text_color: txtVal, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: _alignL, tooltip: f_dashTooltipScannable($c.child(458)) }));
      table.merge_cells(dashT.v, 0, 2, 3, 2);
      let candleHeader = ((baseOff === 0) ? f_dashCurrentCandle($c.child(459)) : f_dashClosedCandle($c.child(460)));
      let candleTooltip = ((f_L($c.child(461), "Most recent ", "En son ", "सबसे हाल का ", "أحدث ") + ((baseOff === 0) ? f_L($c.child(462), "live", "canlı", "लाइव", "مباشرة") : f_L($c.child(463), "closed", "kapalı", "बंद", "مغلقة"))) + f_L($c.child(464), " candle analysis", " mum analizi", " कैंडल विश्लेषण", " تحليل الشمعة"));
      table.cell(dashT.v, 0, 2, candleHeader, $.named({ text_color: txtHdr, bgcolor: hdrBg, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: candleTooltip }));
      table.cell(dashT.v, 0, 3, f_dashBuy($c.child(465)), $.named({ text_color: posCol, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_right", tooltip: f_dashTooltipBuy($c.child(466)) }));
      table.cell(dashT.v, 1, 3, f_fmtVol($c.child(467), cBuy), $.named({ text_color: posCol, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: _alignL }));
      table.cell(dashT.v, 2, 3, f_dashSell($c.child(468)), $.named({ text_color: negCol, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_right", tooltip: f_dashTooltipSell($c.child(469)) }));
      table.cell(dashT.v, 3, 3, f_fmtVol($c.child(470), cSell), $.named({ text_color: negCol, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: _alignL }));
      table.cell(dashT.v, 0, 4, f_dashTotal($c.child(471)), $.named({ text_color: txtLbl, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_right", tooltip: f_dashTooltipTotal($c.child(472)) }));
      table.cell(dashT.v, 1, 4, f_fmtVol($c.child(473), cTot), $.named({ text_color: txtVal, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: _alignL }));
      let deltaIcon = ($.na(cDel) ? "●" : ((cDel >= 0) ? "▲" : "▼"));
      let deltaSign = ($.na(cDel) ? "" : ((cDel > 0) ? "+" : ""));
      table.cell(dashT.v, 2, 4, ((deltaIcon + " ") + f_dashDelta($c.child(474))), $.named({ text_color: delCol, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_right", tooltip: f_dashTooltipDelta($c.child(475)) }));
      table.cell(dashT.v, 3, 4, (deltaSign + f_fmtVol($c.child(476), cDel)), $.named({ text_color: delCol, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: _alignL }));
      table.merge_cells(dashT.v, 0, 5, 3, 5);
      let trendTitle = (trendValid ? ((((((f_dashTrendVolumetrics($c.child(477)) + " • ") + f_L($c.child(478), "Blk", "Blk", "ब्लॉक", "كتلة")) + " ") + str.tostring(latestTrend.startBlock)) + "-") + str.tostring(latestTrend.endBlock)) : (f_dashTrendVolumetrics($c.child(479)) + " • N/A"));
      table.cell(dashT.v, 0, 5, trendTitle, $.named({ text_color: txtHdr, bgcolor: hdrBg, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipTrendVolume($c.child(480)) }));
      table.cell(dashT.v, 0, 6, f_dashBuy($c.child(481)), $.named({ text_color: posCol, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipTrendBuy($c.child(482)) }));
      table.cell(dashT.v, 1, 6, f_dashSell($c.child(483)), $.named({ text_color: negCol, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipTrendSell($c.child(484)) }));
      table.cell(dashT.v, 2, 6, ("◆ " + f_dashDelta($c.child(485))), $.named({ text_color: ((trendDelta$2 >= 0) ? posCol : negCol), bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipTrendDelta($c.child(486)) }));
      table.cell(dashT.v, 3, 6, f_dashType($c.child(487)), $.named({ text_color: txtLbl, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipType($c.child(488)) }));
      table.cell(dashT.v, 0, 7, f_fmtVol($c.child(489), trendBuy$2), $.named({ text_color: posCol, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center" }));
      table.cell(dashT.v, 1, 7, f_fmtVol($c.child(490), trendSell$2), $.named({ text_color: negCol, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center" }));
      let trendDeltaStr = ((((((trendDelta$2 > 0) ? "+" : "") + f_fmtVol($c.child(491), trendDelta$2)) + " (") + str.tostring(trendDeltaPct$2, "#.##")) + "%)");
      table.cell(dashT.v, 2, 7, trendDeltaStr, $.named({ text_color: ((trendDelta$2 >= 0) ? posCol : negCol), bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center" }));
      let trendTypeName = (trendValid ? ((latestTrend.channelType === DIR_UP) ? f_dashUptrend($c.child(492)) : ((latestTrend.channelType === DIR_DOWN) ? f_dashDowntrend($c.child(493)) : f_dashRange($c.child(494)))) : "-");
      table.cell(dashT.v, 3, 7, trendTypeName, $.named({ text_color: trendPrimaryCol, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center" }));
      table.merge_cells(dashT.v, 0, 8, 3, 8);
      table.cell(dashT.v, 0, 8, f_dashPressureMomentum($c.child(495)), $.named({ text_color: txtHdr, bgcolor: hdrBg, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipPressure($c.child(496)) }));
      let upperPinChgStr = (str.tostring(upperPinChg$2, "#.##") + "%");
      let lowerPinChgStr = (str.tostring(lowerPinChg$2, "#.##") + "%");
      table.cell(dashT.v, 0, 9, f_dashSellers($c.child(497)), $.named({ text_color: negCol, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipSellersPin($c.child(498)) }));
      table.cell(dashT.v, 1, 9, f_dashBuyers($c.child(499)), $.named({ text_color: posCol, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipBuyersPin($c.child(500)) }));
      table.cell(dashT.v, 2, 9, f_dashBodyAVG($c.child(501)), $.named({ text_color: txtLbl, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipBodyAVG($c.child(502)) }));
      table.cell(dashT.v, 3, 9, f_dashTrend($c.child(503)), $.named({ text_color: txtLbl, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipBodyTrend($c.child(504)) }));
      table.cell(dashT.v, 0, 10, (((f_fmtPrice($c.child(505), avgUpperPin) + " (") + upperPinChgStr) + ")"), $.named({ text_color: negCol, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center" }));
      table.cell(dashT.v, 1, 10, (((f_fmtPrice($c.child(506), avgLowerPin) + " (") + lowerPinChgStr) + ")"), $.named({ text_color: posCol, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center" }));
      table.cell(dashT.v, 2, 10, f_fmtPrice($c.child(507), avgBody), $.named({ text_color: txtVal, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center" }));
      let bodyStatusLoc = ((bodyStatus$2 === "EXPANDING") ? f_dashExpanding($c.child(508)) : ((bodyStatus$2 === "CONTRACTING") ? f_dashContracting($c.child(509)) : f_dashStable($c.child(510))));
      let bodyStatusCol = ((bodyStatus$2 === "EXPANDING") ? posCol : ((bodyStatus$2 === "CONTRACTING") ? negCol : txtLbl));
      table.cell(dashT.v, 3, 10, bodyStatusLoc, $.named({ text_color: bodyStatusCol, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center" }));
      table.merge_cells(dashT.v, 0, 11, 3, 11);
      table.cell(dashT.v, 0, 11, f_dashTrendChannelBoundaries($c.child(511)), $.named({ text_color: txtHdr, bgcolor: hdrBg, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipChannelBounds($c.child(512)) }));
      let upDiffSign = ((!($.na(resistDiff$2)) && (resistDiff$2 > 0)) ? "+" : "");
      let upPctSign = ((!($.na(resistPct$3)) && (resistPct$3 > 0)) ? "+" : "");
      let upperStr = (trendValid ? (((((((((f_dashUpperChannel($c.child(513)) + " ") + f_fmtPrice($c.child(514), resistPrice$2)) + " (Δ ") + upDiffSign) + str.tostring(resistDiff$2, "#.##")) + " | ") + upPctSign) + str.tostring(resistPct$3, "#.##")) + "%)") : "-");
      let lowerStr = (trendValid ? (((((((f_dashLowerChannel($c.child(515)) + " ") + f_fmtPrice($c.child(516), supportPrice$2)) + " (Δ -") + str.tostring(supportDiff$2, "#.##")) + " | -") + str.tostring(supportPct$3, "#.##")) + "%)") : "-");
      table.merge_cells(dashT.v, 0, 12, 1, 12);
      table.cell(dashT.v, 0, 12, upperStr, $.named({ text_color: txtVal, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipUpper($c.child(517)) }));
      table.merge_cells(dashT.v, 2, 12, 3, 12);
      table.cell(dashT.v, 2, 12, lowerStr, $.named({ text_color: txtVal, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipLower($c.child(518)) }));
      let widthStr = (trendValid ? f_fmtPrice($c.child(519), channelWidth) : "-");
      let posStr = (!($.na(channelPos$2)) ? (str.tostring(channelPos$2, "#.##") + "%") : "-");
      let rrStr = (!($.na(rrRatio)) ? ("1:" + str.tostring(rrRatio, "#.##")) : "-");
      let posStatusLoc = ((posStatus$2 === "OVERBOUGHT") ? f_dashOverbought($c.child(520)) : ((posStatus$2 === "OVERSOLD") ? f_dashOversold($c.child(521)) : f_dashNeutral($c.child(522))));
      let statusCol = ((posStatus$2 === "OVERBOUGHT") ? negCol : ((posStatus$2 === "OVERSOLD") ? posCol : txtLbl));
      table.cell(dashT.v, 0, 13, widthStr, $.named({ text_color: accentCol, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipWidth($c.child(523)) }));
      table.cell(dashT.v, 1, 13, posStr, $.named({ text_color: txtVal, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipPosition($c.child(524)) }));
      table.cell(dashT.v, 2, 13, rrStr, $.named({ text_color: txtVal, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipRR($c.child(525)) }));
      table.cell(dashT.v, 3, 13, posStatusLoc, $.named({ text_color: statusCol, bgcolor: rowBg2, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipStatus($c.child(526)) }));
      table.merge_cells(dashT.v, 0, 14, 3, 14);
      table.cell(dashT.v, 0, 14, f_dashTrendIntelligence($c.child(527)), $.named({ text_color: txtHdr, bgcolor: hdrBg, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipQuality($c.child(528), quality$2, contradictions$2) }));
      let qualityStr = (str.tostring(quality$2, "#") + "/100");
      let confidenceLoc = ((confidenceLevel === "HIGH") ? f_dashHigh($c.child(529)) : ((confidenceLevel === "MEDIUM") ? f_dashMedium($c.child(530)) : f_dashLow($c.child(531))));
      let strengthLoc = ((strengthRating === "VERY STRONG") ? f_dashVeryStrong($c.child(532)) : ((strengthRating === "STRONG") ? f_dashStrong($c.child(533)) : ((strengthRating === "MODERATE") ? f_dashModerate($c.child(534)) : ((strengthRating === "WEAK") ? f_dashWeak($c.child(535)) : "-"))));
      let volMomLoc = ((str.pos(volMom$2, "INCREASING") >= 0) ? f_dashIncreasing($c.child(536)) : f_dashDecreasing($c.child(537)));
      table.cell(dashT.v, 0, 15, qualityStr, $.named({ text_color: qualityCol, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipQuality($c.child(538), quality$2, contradictions$2) }));
      table.cell(dashT.v, 1, 15, confidenceLoc, $.named({ text_color: qualityCol, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipConfidence($c.child(539)) }));
      table.cell(dashT.v, 2, 15, strengthLoc, $.named({ text_color: trendAccentCol, bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipStrength($c.child(540)) }));
      table.cell(dashT.v, 3, 15, volMomLoc, $.named({ text_color: ((str.pos(volMom$2, "INCREASING") >= 0) ? posCol : negCol), bgcolor: rowBg1, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center", tooltip: f_dashTooltipVolMomentum($c.child(541)) }));
      if ((i_narrativeEnable && trendValid)) {
        g_currentBar.set(f_analyzeCurrentBar($c.child(542), baseOff, globalAvgRange, cBuy, cSell));
        let blk1$2 = ((array.size(analyticsData.v) > 0) ? array.get(analyticsData.v, 0) : f_analyticsEmpty($c.child(543)));
        let blk2$2 = ((array.size(analyticsData.v) > 1) ? array.get(analyticsData.v, 1) : f_analyticsEmpty($c.child(544)));
        g_composite.set(f_analyzeComposite($c.child(545), blk1$2, blk2$2));
        g_trendContext.set(f_analyzeTrendContext($c.child(546), trendChannels.v, quality$2));
        let hasDivergence$2 = (((latestTrend.channelType === DIR_UP) && (trendDelta$2 < 0)) || ((latestTrend.channelType === DIR_DOWN) && (trendDelta$2 > 0)));
        let narrativeParts = f_buildProfessionalNarrativeParts($c.child(547), g_currentBar.v, g_composite.v, g_trendContext.v, latestTrend, trendBuy$2, trendSell$2, trendDelta$2, trendDeltaPct$2, bodyStatus$2, upperPinChg$2, lowerPinChg$2, volMom$2, channelPos$2, posStatus$2, resistPrice$2, supportPrice$2, g_levels.v, contradictions$2, hasDivergence$2);
        let narrHdrBg = color.new(color.rgb(15, 23, 42), 5);
        let narrRowBg = color.new(color.rgb(30, 41, 59), 10);
        let narrTxtHdr = color.rgb(234, 179, 8);
        let narrTxtMain = color.rgb(248, 250, 252);
        let narrTxtSub = color.rgb(148, 163, 184);
        let narrHeader = f_L($c.child(548), "Market Analysis", "Piyasa Analizi", "बाजार विश्लेषण", "تحليل السوق");
        let textAlign = _alignL;
        table.merge_cells(dashT.v, 0, 16, 3, 16);
        table.cell(dashT.v, 0, 16, narrHeader, $.named({ text_color: narrTxtHdr, bgcolor: narrHdrBg, text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center" }));
        let wordsPerLine = 18;
        let maxCharsPerLine = 90;
        let firstNarrRow = 17;
        let narrLines = array.new();
        let partsCount = math.min(5, array.size(narrativeParts));
        if ((partsCount > 0)) {
          for (let pi = 0, $step53 = $.loopStep(pi, (partsCount - 1), 1); $step53 > 0 ? pi <= (partsCount - 1) : pi >= (partsCount - 1); pi += $step53) {
            let wrapped = f_wrapNarrative($c.child(549), array.get(narrativeParts, pi), wordsPerLine, maxCharsPerLine);
            let wn = array.size(wrapped);
            if ((wn > 0)) {
              for (let wi = 0, $step54 = $.loopStep(wi, (wn - 1), 1); $step54 > 0 ? wi <= (wn - 1) : wi >= (wn - 1); wi += $step54) {
                array.push(narrLines, array.get(wrapped, wi));
              }
            }
          }
        }
        let totalLines = array.size(narrLines);
        let narrativeRowsNeeded = math.min(totalLines, ((DASH_ROWS - firstNarrRow) - (i_narrativeShowDisclaimer ? 3 : 0)));
        if ((narrativeRowsNeeded > 0)) {
          for (let r$3 = 0, $step55 = $.loopStep(r$3, (narrativeRowsNeeded - 1), 1); $step55 > 0 ? r$3 <= (narrativeRowsNeeded - 1) : r$3 >= (narrativeRowsNeeded - 1); r$3 += $step55) {
            let row = (firstNarrRow + r$3);
            table.merge_cells(dashT.v, 0, row, 3, row);
            let txt$3 = array.get(narrLines, r$3);
            if (((r$3 === (narrativeRowsNeeded - 1)) && (totalLines > narrativeRowsNeeded))) {
              txt$3 = txt$3 + (" …");
            }
            table.cell(dashT.v, 0, row, txt$3, $.named({ text_color: narrTxtMain, bgcolor: narrRowBg, text_size: GLOBAL_TEXT_SIZE, text_halign: textAlign }));
          }
        }
        if (i_narrativeShowDisclaimer) {
          let disclaimerStartRow = (firstNarrRow + narrativeRowsNeeded);
          let disclaimerLine1 = f_L($c.child(550), "⚠️ IMPORTANT: This analysis is for educational purposes only", "⚠️ ÖNEMLİ: Bu analiz sadece eğitim amaçlıdır", "⚠️ महत्वपूर्ण: यह विश्लेषण केवल शैक्षिक उद्देश्यों के लिए है", "⚠️ هام: هذا التحليل لأغراض تعليمية فقط");
          let disclaimerLine2 = f_L($c.child(551), "and does not constitute investment advice. Always conduct your own research", "ve yatırım tavsiyesi teşkil etmez. Her zaman kendi araştırmanızı yapın", "और निवेश सलाह नहीं है। हमेशा अपना शोध करें", "ولا يُشكّل نصيحة استثمارية. قم دائماً بإجراء بحثك الخاص");
          let disclaimerLine3 = f_L($c.child(552), "and consult with a qualified financial advisor before making investment decisions.", "ve yatırım kararları vermeden önce kalifiye bir finansal danışmana danışın.", "और निवेश निर्णय लेने से पहले योग्य वित्तीय सलाहकार से परामर्श करें।", "واستشر مستشاراً مالياً مؤهلاً قبل اتخاذ قرارات الاستثمار.");
          for (let disclaimerLineNum = 0, $step56 = $.loopStep(disclaimerLineNum, 2, 1); $step56 > 0 ? disclaimerLineNum <= 2 : disclaimerLineNum >= 2; disclaimerLineNum += $step56) {
            let row$2 = (disclaimerStartRow + disclaimerLineNum);
            table.merge_cells(dashT.v, 0, row$2, 3, row$2);
            let lineText = ((disclaimerLineNum === 0) ? disclaimerLine1 : ((disclaimerLineNum === 1) ? disclaimerLine2 : disclaimerLine3));
            table.cell(dashT.v, 0, row$2, lineText, $.named({ text_color: narrTxtSub, bgcolor: color.new(color.rgb(30, 30, 30), 10), text_size: GLOBAL_TEXT_SIZE, text_halign: "align_center" }));
          }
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
