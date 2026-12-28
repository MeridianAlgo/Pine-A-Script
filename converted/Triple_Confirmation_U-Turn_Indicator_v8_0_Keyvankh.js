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
    $.declare("indicator", { title: "Triple Confirmation U-Turn Indicator v8.0 [Keyvankh]", shorttitle: "Triple U-Turn", overlay: true, behind_chart: false, max_labels_count: 500, max_polylines_count: 100 });
    let R_AUTO = "Recommended for this market";
    let R_OWN = "My own settings below";
    let M_MIX = "Slow buy, fast exit";
    let M_NORMAL = "Normal 2H 4H 6H";
    let M_FAST = "Fast 1H 2H 3H";
    let gSys = "U-turn system";
    let rules = input.string(R_AUTO, "Rules");
    let modeIn = input.string(M_MIX, "Own: mode");
    let failIn = input.bool(true, "Own: close failed BUYs early");
    let btcIn = input.bool(false, "Own: coins buy only while Bitcoin is over its daily EMA 50");
    let volIn = input.float(0, "High volume, times the average (0 = automatic)");
    let W_OFF = "Off";
    let W_ANGLE = "Angle only";
    let W_BOTH = "Angle and strength (ADX)";
    let gWeak = "Weak turns";
    let weakIn = input.string(W_ANGLE, "Leave out weak turns");
    let angleIn = input.float(10, "EMA 50 may fall, degrees");
    let adxIn = input.float(17.7, "ADX at least");
    let showWeak = input.bool(true, "Grey marks: BUYs left out");
    let gSafe = "Safety stop";
    let stopOn = input.bool(false, "Far safety stop as a line with an alert");
    let stopDays = input.float(4, "Distance, average days");
    let gLook = "Look";
    let T_NEON = "Neon";
    let T_FIRE = "Ice and fire (color-blind safe)";
    let T_GOLD = "Gold";
    let T_CLASSIC = "Classic";
    let themeIn = input.string(T_NEON, "Colors");
    let showRibbon = input.bool(true, "6H trend ribbon");
    let showGlow = input.bool(true, "Glow");
    let drawU = input.string("BUY and EXIT ALL", "Draw the U");
    let showNext = input.bool(true, "Dotted U: a turn that is building");
    let showDepth = input.bool(true, "Length and depth under the U");
    let showZone = input.bool(true, "Profit zone from the average BUY price");
    let showTags = input.bool(true, "Price tags on the right");
    let showBars = input.bool(true, "Color the candles by the parts that are in");
    let showLabels = input.bool(true, "BUY and EXIT labels");
    let showTrend = input.bool(true, "TREND UP / TREND DN");
    let showEarly = input.bool(true, "Diamonds: line turned, volume missing");
    let showLevel = input.bool(true, "Bottom of the U as a level");
    let P_FULL = "Full";
    let P_SMALL = "Small (phone)";
    let P_OFF = "Off";
    let C_TR = "Top right";
    let C_TL = "Top left";
    let C_BR = "Bottom right";
    let C_BL = "Bottom left";
    let gTab = "Tables";
    let panelSize = input.string(P_FULL, "Panel");
    let panelAt = input.string(C_TR, "Panel position");
    let recordOn = input.bool(true, "Track record");
    let recordAt = input.string(C_BL, "Track record position");
    let textIn = input.string("Small", "Text");
    let costPct = input.float(0.1, "Cost, % each way");
    let fromTime = input.time($.timestamp("01 Jan 2018 00:00 +0000"), "Track record from");
    let gRisk = "Trade plan";
    let account = input.float(10000, "Account");
    let riskPct = input.float(1, "Risk for a trade, % of the account");
    let gAlert = "Alerts";
    let webhook = input.bool(false, "Alert text as JSON for a webhook");
    let goldToken = (($.syminfo.basecurrency === "PAXG") || ($.syminfo.basecurrency === "XAUT"));
    let isCoin = (($.syminfo.type === "crypto") && !(goldToken));
    let isBtc = (($.syminfo.basecurrency === "BTC") || ($.syminfo.basecurrency === "XBT"));
    let mode = ((rules === R_OWN) ? modeIn : (isCoin ? M_MIX : M_NORMAL));
    let closeFailed = ((rules === R_OWN) ? failIn : isCoin);
    let btcFilter = ((isCoin && !(isBtc)) && ((rules === R_OWN) ? btcIn : true));
    let weakOn = ($.ne(weakIn, W_OFF) && $.ne(mode, M_FAST));
    let volTimes = ((volIn > 0) ? volIn : ((mode === M_NORMAL) ? 1.5 : 2.5));
    let name1 = ((mode === M_MIX) ? "1H + 2H" : ((mode === M_FAST) ? "1H" : "2H"));
    let name2 = ((mode === M_MIX) ? "2H + 4H" : ((mode === M_FAST) ? "2H" : "4H"));
    let name3 = ((mode === M_MIX) ? "3H + 6H" : ((mode === M_FAST) ? "3H" : "6H"));
    function f_uturn($c) {
      const slow$h = $c.hist(0);
      let slow = slow$h.set(ta.ema($c.state(1), $.close, 200));
      const fast$h = $c.hist(2);
      let fast = fast$h.set(ta.ema($c.state(3), $.close, 50));
      let slope = $.nz((((slow - slow$h.past(slow, 3)) / 3) / ta.atr($c.state(4), 14)));
      let avgVol = $c.past(6, ta.sma($c.state(5), $.volume, 20), 1);
      let ratio = (($.nz(avgVol) > 0) ? ($.volume / avgVol) : 0);
      let highVol = (($.nz(avgVol) > 0) && ($.volume >= (volTimes * avgVol)));
      let bull = (highVol && ($.close > $.open));
      let bear = (highVol && ($.close < $.open));
      let [diPlus, diMinus, adx] = $.tuple(ta.dmi($c.state(7), 14, 14));
      const adx$h = $c.hist(8);
      adx$h.set(adx);
      let adxFalls = ($.nz(adx) < $.nz(adx$h.past(adx, 1)));
      let angle50 = math.todegrees(math.atan((10 * $.nz((((fast - fast$h.past(fast, 3)) / 3) / ta.atr($c.state(9), 14))))));
      let firm = ((angle50 < -(angleIn)) ? 0 : (((weakIn === W_BOTH) && ($.nz(adx, 100) < adxIn)) ? -(1) : 1));
      const on = $c.cell(10);
      if (!on.ready) {
        on.set(false);
      }
      const leg = $c.cell(11);
      if (!leg.ready) {
        leg.set(false);
      }
      const neck = $c.cell(12);
      if (!neck.ready) {
        neck.set(NaN);
      }
      const price = $c.cell(13);
      if (!price.ready) {
        price.set(NaN);
      }
      const since = $c.cell(14);
      if (!since.ready) {
        since.set(NaN);
      }
      const best = $c.cell(15);
      if (!best.ready) {
        best.set(0);
      }
      const lineLow = $c.cell(16);
      if (!lineLow.ready) {
        lineLow.set(NaN);
      }
      lineLow.set(math.min($.nz(lineLow.v, slow), slow));
      let change = 0;
      if (on.v) {
        if ((slope >= 0.01)) {
          leg.set(true);
        }
        best.set(math.max(best.v, (($.close / price.v) - 1)));
        let failed = (((closeFailed && (slow < neck.v)) && (best.v <= 0.002)) && adxFalls);
        if (((((slope <= 0) && (leg.v || (slope <= -(0.01)))) && bear) || failed)) {
          change = -(1);
          leg.set((slope <= -(0.01)));
        }
      } else {
        if ((slope <= -(0.01))) {
          leg.set(true);
        }
        if ((((slope >= 0) && leg.v) && bull)) {
          change = 1;
          leg.set((slope >= 0.01));
        }
      }
      if ($.ne(change, 0)) {
        on.set((change === 1));
        neck.set(lineLow.v);
        price.set($.close);
        since.set($.time_close);
        best.set(0);
        lineLow.set(slow);
      }
      let state = (on.v ? 1 : 0);
      let ready = (((!(on.v) && leg.v) && (slope >= 0)) ? 1 : (((on.v && leg.v) && (slope <= 0)) ? -(1) : 0));
      return [$.time_close, state, ready, fast, slow, slope, ratio, adx, since.v, price.v, firm];
    }
    function f_state($c) {
      let [t, c, r, f, s, sl, vo, ad, si, pr, fi] = $.tuple(f_uturn($c.child(17)));
      const c$h = $c.hist(18);
      c$h.set(c);
      return [t, c, c$h.past(c, 1)];
    }
    function f_four($c) {
      let [t$2, c$2, r$2, f$2, s$2, sl$2, vo$2, ad$2, si$2, pr$2, fi$2] = $.tuple(f_uturn($c.child(19)));
      const c$2$h = $c.hist(20);
      c$2$h.set(c$2);
      const fi$2$h = $c.hist(21);
      fi$2$h.set(fi$2);
      return [t$2, c$2, c$2$h.past(c$2, 1), fi$2, fi$2$h.past(fi$2, 1)];
    }
    function f_two($c) {
      let [t$3, c$3, r$3, f$3, s$3, sl$3, vo$3, ad$3, si$3, pr$3, fi$3] = $.tuple(f_uturn($c.child(22)));
      const c$3$h = $c.hist(23);
      c$3$h.set(c$3);
      const r$3$h = $c.hist(24);
      r$3$h.set(r$3);
      const fi$3$h = $c.hist(25);
      fi$3$h.set(fi$3);
      return [t$3, c$3, c$3$h.past(c$3, 1), r$3, r$3$h.past(r$3, 1), fi$3, fi$3$h.past(fi$3, 1)];
    }
    function f_six($c) {
      let [t$4, c$4, r$4, f$4, s$4, sl$4, vo$4, ad$4, si$4, pr$4, fi$4] = $.tuple(f_uturn($c.child(26)));
      const c$4$h = $c.hist(27);
      c$4$h.set(c$4);
      const f$4$h = $c.hist(28);
      f$4$h.set(f$4);
      const s$4$h = $c.hist(29);
      s$4$h.set(s$4);
      const fi$4$h = $c.hist(30);
      fi$4$h.set(fi$4);
      return [t$4, c$4, c$4$h.past(c$4, 1), f$4, f$4$h.past(f$4, 1), s$4, s$4$h.past(s$4, 1), fi$4, fi$4$h.past(fi$4, 1)];
    }
    function f_info($c) {
      let [t$5, c$5, r$5, f$5, s$5, sl$5, vo$5, ad$5, si$5, pr$5, fi$5] = $.tuple(f_uturn($c.child(31)));
      const c$5$h = $c.hist(32);
      c$5$h.set(c$5);
      const r$5$h = $c.hist(33);
      r$5$h.set(r$5);
      const si$5$h = $c.hist(34);
      si$5$h.set(si$5);
      const pr$5$h = $c.hist(35);
      pr$5$h.set(pr$5);
      let rs = ta.rsi($c.state(36), $.close, 14);
      const steep = $c.cell(37);
      if (!steep.ready) {
        steep.set(0);
      }
      steep.set(((sl$5 >= 0) ? 0 : math.min(steep.v, sl$5)));
      let built = ((steep.v < 0) ? (1 - (sl$5 / steep.v)) : 1);
      return [t$5, c$5, c$5$h.past(c$5, 1), r$5, r$5$h.past(r$5, 1), si$5, si$5$h.past(si$5, 1), pr$5, pr$5$h.past(pr$5, 1), sl$5, vo$5, ad$5, rs, built];
    }
    function f_votes($c) {
      let [t1, c1, p1] = $.tuple($.security($c.state(38), $.syminfo.tickerid, "60", ($c) => (f_state($c.child(39))), "gaps_off", "lookahead_off", true));
      let [t2, c2, p2, r2, q2, g2, h2] = $.tuple($.security($c.state(40), $.syminfo.tickerid, "120", ($c) => (f_two($c.child(41))), "gaps_off", "lookahead_off", true));
      let [t3, c3, p3] = $.tuple($.security($c.state(42), $.syminfo.tickerid, "180", ($c) => (f_state($c.child(43))), "gaps_off", "lookahead_off", true));
      let [t4, c4, p4, g4, h4] = $.tuple($.security($c.state(44), $.syminfo.tickerid, "240", ($c) => (f_four($c.child(45))), "gaps_off", "lookahead_off", true));
      let [t6, c6, p6, f6, pf6, s6, ps6, g6, h6] = $.tuple($.security($c.state(46), $.syminfo.tickerid, "360", ($c) => (f_six($c.child(47))), "gaps_off", "lookahead_off", true));
      let done2 = (!($.na(t2)) && ($.time_close >= t2));
      let done6 = (!($.na(t6)) && ($.time_close >= t6));
      let v1 = ((!($.na(t1)) && ($.time_close >= t1)) ? c1 : p1);
      let v2 = (done2 ? c2 : p2);
      let v3 = ((!($.na(t3)) && ($.time_close >= t3)) ? c3 : p3);
      let done4 = (!($.na(t4)) && ($.time_close >= t4));
      let v4 = (done4 ? c4 : p4);
      let v6 = (done6 ? c6 : p6);
      let a = ((mode === M_FAST) ? v1 : ((mode === M_NORMAL) ? v2 : math.min(v1, v2)));
      let b = ((mode === M_FAST) ? v2 : ((mode === M_NORMAL) ? v4 : math.min(v2, v4)));
      let d = ((mode === M_FAST) ? v3 : ((mode === M_NORMAL) ? v6 : math.min(v3, v6)));
      return [$.time_close, a, b, d, (done6 ? f6 : pf6), (done6 ? s6 : ps6), (done2 ? r2 : q2), (done2 ? g2 : h2), (done4 ? g4 : h4), (done6 ? g6 : h6)];
    }
    let voteBase = ((timeframe.in_seconds() <= 3600) ? timeframe.period : "60");
    let [aClose, aA, aB, aD, aFast, aSlow, aReady, aG2, aG4, aG6] = $.tuple($.security_lower_tf($c.state(48), $.syminfo.tickerid, voteBase, ($c) => (f_votes($c.child(49)))));
    const vote = $c.cell(50);
    if (!vote.ready) {
      vote.set(array.from(-(1), -(1), -(1)));
    }
    let turned = array.from(false, false, false);
    const firmNow = $c.cell(51);
    if (!firmNow.ready) {
      firmNow.set(array.from(1, 1, 1));
    }
    const fastLine = $c.cell(52);
    if (!fastLine.ready) {
      fastLine.set(NaN);
    }
    const slowLine = $c.cell(53);
    if (!slowLine.ready) {
      slowLine.set(NaN);
    }
    const ready2 = $c.cell(54);
    if (!ready2.ready) {
      ready2.set(0);
    }
    let readyBefore = ready2.v;
    if (($.barstate.isconfirmed && (array.size(aClose) > 0))) {
      let iLast = -(1);
      for (let i = 0, $step1 = $.loopStep(i, (array.size(aClose) - 1), 1); $step1 > 0 ? i <= (array.size(aClose) - 1) : i >= (array.size(aClose) - 1); i += $step1) {
        if ((array.get(aClose, i) <= $.time_close)) {
          iLast = i;
        }
      }
      if ((iLast >= 0)) {
        let now = array.from(array.get(aA, iLast), array.get(aB, iLast), array.get(aD, iLast));
        for (let k = 0, $step2 = $.loopStep(k, 2, 1); $step2 > 0 ? k <= 2 : k >= 2; k += $step2) {
          let n = array.get(now, k);
          if (!($.na(n))) {
            array.set(turned, k, ((array.get(vote.v, k) >= 0) && $.ne(n, array.get(vote.v, k))));
            array.set(vote.v, k, n);
          }
        }
        fastLine.set($.nz(array.get(aFast, iLast), fastLine.v));
        slowLine.set($.nz(array.get(aSlow, iLast), slowLine.v));
        ready2.set($.nz(array.get(aReady, iLast), 0));
        if (weakOn) {
          array.set(firmNow.v, 0, $.nz(array.get(aG2, iLast), 1));
          array.set(firmNow.v, 1, $.nz(array.get(aG4, iLast), 1));
          array.set(firmNow.v, 2, $.nz(array.get(aG6, iLast), 1));
        }
      }
    }
    function f_day($c) {
      const up$h = $c.hist(55);
      let up = up$h.set(((ta.ema($c.state(56), $.close, 50) > ta.ema($c.state(57), $.close, 200)) ? 1 : 0));
      const range14$h = $c.hist(58);
      let range14 = range14$h.set(ta.atr($c.state(59), 14));
      return [$.time_close, up, up$h.past(up, 1), range14, range14$h.past(range14, 1)];
    }
    let [dayT, dayC, dayP, dayR, dayQ] = $.tuple($.security($c.state(60), $.syminfo.tickerid, "D", ($c) => (f_day($c.child(61))), "gaps_off", "lookahead_off", true));
    let dayUp = (((!($.na(dayT)) && ($.time_close >= dayT)) ? dayC : dayP) === 1);
    let dayRange = ((!($.na(dayT)) && ($.time_close >= dayT)) ? dayR : dayQ);
    function f_btc_day($c) {
      return [$.series("close", 1), $c.past(63, ta.ema($c.state(62), $.close, 50), 1)];
    }
    let [btcClose, btcEma] = $.tuple($.security($c.state(64), "BINANCE:BTCUSDT", "D", ($c) => (f_btc_day($c.child(65))), "gaps_off", "lookahead_on", true));
    let btcUp = (btcClose > btcEma);
    const parts = $c.cell(66);
    if (!parts.ready) {
      parts.set(array.from({ __type: "Part", held: false, waits: false, price: NaN, since: NaN, money: (1 / 3), stop: NaN }, { __type: "Part", held: false, waits: false, price: NaN, since: NaN, money: (1 / 3), stop: NaN }, { __type: "Part", held: false, waits: false, price: NaN, since: NaN, money: (1 / 3), stop: NaN }));
    }
    const rec = $c.cell(67);
    if (!rec.ready) {
      rec.set({ __type: "Record", trades: 0, left: 0, won: 0, total: 0, best: 0, worst: 0, peak: 1, fall: 0, holdPeak: NaN, holdFall: 0, inside: 0, bars: 0, first: NaN, start: NaN });
    }
    let cost = (costPct / 100);
    let partsBefore = 0;
    for (const p of $.iterate(parts.v)) {
      partsBefore = partsBefore + ((p.held ? 1 : 0));
    }
    let boughtNames = "";
    let soldNames = "";
    let weakNames = "";
    const tripSum = $c.cell(68);
    if (!tripSum.ready) {
      tripSum.set(0);
    }
    const tripParts = $c.cell(69);
    if (!tripParts.ready) {
      tripParts.set(0);
    }
    let recordRuns = (($.barstate.isconfirmed && ($.time_close >= fromTime)) && (array.get(vote.v, 2) >= 0));
    if ((recordRuns && $.na(rec.v.first))) {
      rec.v.first = $.close;
      rec.v.holdPeak = $.close;
      rec.v.start = $.time_close;
    }
    if ($.barstate.isconfirmed) {
      for (const [k$2, p$2] of $.entries(parts.v)) {
        let nm = ((k$2 === 0) ? name1 : ((k$2 === 1) ? name2 : name3));
        if (((p$2.held && !($.na(rec.v.first))) && (rec.v.start < $.time_close))) {
          p$2.money *= ($.close / $.series("close", 1));
        }
        if (array.get(turned, k$2)) {
          if ((array.get(vote.v, k$2) === 1)) {
            p$2.waits = ($.time_close >= fromTime);
          } else {
            p$2.waits = false;
            if (p$2.held) {
              let result = (((($.close / p$2.price) * (1 - cost)) / (1 + cost)) - 1);
              p$2.held = false;
              p$2.money *= (1 - cost);
              soldNames = soldNames + ((((((((soldNames === "") ? "" : ", ") + nm) + " (") + ((result > 0) ? "+" : "")) + str.tostring((100 * result), "0.0")) + "%)"));
              tripSum.set(tripSum.v + (result));
              tripParts.set(tripParts.v + (1));
              if (recordRuns) {
                rec.v.trades += 1;
                rec.v.won += ((result > 0) ? 1 : 0);
                rec.v.total += result;
                rec.v.best = math.max(rec.v.best, result);
                rec.v.worst = math.min(rec.v.worst, result);
              }
            }
          }
        }
        if (((p$2.waits && !(p$2.held)) && (!(btcFilter) || btcUp))) {
          p$2.waits = false;
          let firm$2 = array.get(firmNow.v, k$2);
          if ((firm$2 === 1)) {
            p$2.held = true;
            p$2.price = $.close;
            p$2.since = $.time_close;
            p$2.stop = ($.close - (stopDays * dayRange));
            p$2.money *= (1 - cost);
            boughtNames = boughtNames + ((((boughtNames === "") ? "" : ", ") + nm));
          } else {
            weakNames = weakNames + (((((weakNames === "") ? "" : ", ") + nm) + ((firm$2 === 0) ? " (EMA 50 falls)" : " (ADX low)")));
            rec.v.left += 1;
          }
        }
      }
    }
    let partsIn = 0;
    let equity = 0;
    let avgPrice = 0;
    const safety$h = $c.hist(70);
    let safety = safety$h.set(0);
    for (const p$3 of $.iterate(parts.v)) {
      partsIn = partsIn + ((p$3.held ? 1 : 0));
      equity = equity + (p$3.money);
      avgPrice = avgPrice + ((p$3.held ? p$3.price : 0));
      safety = safety$h.set(safety + ((p$3.held ? p$3.stop : 0)));
    }
    avgPrice = ((partsIn > 0) ? (avgPrice / partsIn) : NaN);
    safety = safety$h.set(((partsIn > 0) ? (safety / partsIn) : NaN));
    let safetyHit = (((((stopOn && $.barstate.isconfirmed) && (partsBefore > 0)) && (partsIn > 0)) && ($.low <= safety)) && !(($.series("low", 1) <= safety$h.past(safety, 1))));
    let weakTurn = $.ne(weakNames, "");
    if (recordRuns) {
      rec.v.bars += 1;
      rec.v.inside += (partsIn / 3);
      rec.v.peak = math.max(rec.v.peak, equity);
      rec.v.fall = math.max(rec.v.fall, (1 - (equity / rec.v.peak)));
      rec.v.holdPeak = math.max(rec.v.holdPeak, $.close);
      rec.v.holdFall = math.max(rec.v.holdFall, (1 - ($.close / rec.v.holdPeak)));
    }
    let buy = $.ne(boughtNames, "");
    let sell = $.ne(soldNames, "");
    let firstBuy = (buy && (partsBefore === 0));
    let sellAll = (sell && (partsIn === 0));
    let tripResult = ((sellAll && (tripParts.v > 0)) ? ((100 * tripSum.v) / tripParts.v) : NaN);
    if (sellAll) {
      tripSum.set(0);
      tripParts.set(0);
    }
    const tripStart = $c.cell(71);
    if (!tripStart.ready) {
      tripStart.set(NaN);
    }
    const outSince = $c.cell(72);
    if (!outSince.ready) {
      outSince.set(NaN);
    }
    if (firstBuy) {
      tripStart.set($.time_close);
    }
    if (sellAll) {
      outSince.set($.time_close);
    }
    let earlyBuy = ((($.barstate.isconfirmed && (ready2.v === 1)) && $.ne(readyBefore, 1)) && (partsIn < 3));
    let earlySell = ((($.barstate.isconfirmed && (ready2.v === -(1))) && $.ne(readyBefore, -(1))) && (partsIn > 0));
    const trendUp$h = $c.hist(73);
    let trendUp = trendUp$h.set((fastLine.v >= slowLine.v));
    let trendUpNow = ((($.barstate.isconfirmed && trendUp) && !(trendUp$h.past(trendUp, 1))) && !($.na(slowLine.past(slowLine.v, 1))));
    let trendDownNow = ((($.barstate.isconfirmed && !(trendUp)) && trendUp$h.past(trendUp, 1)) && !($.na(slowLine.past(slowLine.v, 1))));
    const uLow = $c.cell(74);
    if (!uLow.ready) {
      uLow.set(NaN);
    }
    const uLowBar = $c.cell(75);
    if (!uLowBar.ready) {
      uLowBar.set(NaN);
    }
    const uHigh = $c.cell(76);
    if (!uHigh.ready) {
      uHigh.set(NaN);
    }
    const uHighBar = $c.cell(77);
    if (!uHighBar.ready) {
      uHighBar.set(NaN);
    }
    if (((partsBefore === 0) && ($.na(uLow.v) || ($.low <= uLow.v)))) {
      uLow.set($.low);
      uLowBar.set($.bar_index);
    }
    if (((partsBefore > 0) && ($.na(uHigh.v) || ($.high >= uHigh.v)))) {
      uHigh.set($.high);
      uHighBar.set($.bar_index);
    }
    let drawLow = uLow.v;
    let drawLowBar = uLowBar.v;
    let drawHigh = uHigh.v;
    let drawHighBar = uHighBar.v;
    if (firstBuy) {
      uHigh.set($.high);
      uHighBar.set($.bar_index);
    }
    if (sellAll) {
      uLow.set($.low);
      uLowBar.set($.bar_index);
    }
    let atr = ta.atr($c.state(78), 14);
    let [macdLine, macdSignal, macdHist] = $.tuple(ta.macd($c.state(79), $.close, 12, 26, 9));
    let rsi = ta.rsi($c.state(80), $.close, 14);
    let vwDay = ta.vwap($c.state(81), $.hlc3);
    let vwLong = ta.vwma($c.state(82), $.close, 20);
    let vw = ((timeframe.isintraday && !($.na(vwDay))) ? vwDay : vwLong);
    let [dPlus, dMinus, adxHere] = $.tuple(ta.dmi($c.state(83), 14, 14));
    const adxHere$h = $c.hist(84);
    adxHere$h.set(adxHere);
    let adxUp = (adxHere > adxHere$h.past(adxHere, 2));
    let active = (atr >= (0.8 * ta.sma($c.state(85), atr, 30)));
    let avgHere = $c.past(87, ta.sma($c.state(86), $.volume, 20), 1);
    let volHere = (($.nz(avgHere) > 0) ? ($.volume / avgHere) : 0);
    let hasVolume = (ta.cum($c.state(88), $.nz($.volume)) > 0);
    let rng = math.max(($.high - $.low), $.syminfo.mintick);
    let body = math.abs(($.close - $.open));
    let lowerWick = (math.min($.open, $.close) - $.low);
    let upperWick = ($.high - math.max($.open, $.close));
    let hammer = ((((body <= (rng * 0.45)) && (lowerWick >= (rng * 0.35))) && (lowerWick >= (body * 1.5))) && ((($.close - $.low) / rng) >= 0.6));
    let star = ((((body <= (rng * 0.45)) && (upperWick >= (rng * 0.35))) && (upperWick >= (body * 1.5))) && ((($.close - $.low) / rng) <= 0.4));
    let bullEngulf = (((($.series("close", 1) < $.series("open", 1)) && ($.close > $.open)) && ($.open <= $.series("close", 1))) && ($.close >= $.series("open", 1)));
    let bearEngulf = (((($.series("close", 1) > $.series("open", 1)) && ($.close < $.open)) && ($.open >= $.series("close", 1))) && ($.close <= $.series("open", 1)));
    const candleName = $c.cell(89);
    if (!candleName.ready) {
      candleName.set("none");
    }
    const candleSide = $c.cell(90);
    if (!candleSide.ready) {
      candleSide.set(0);
    }
    const candleBar = $c.cell(91);
    if (!candleBar.ready) {
      candleBar.set(0);
    }
    if ((((hammer || bullEngulf) || star) || bearEngulf)) {
      candleName.set((bullEngulf ? "engulf ▲" : (bearEngulf ? "engulf ▼" : (hammer ? "hammer ▲" : "star ▼"))));
      candleSide.set(((bullEngulf || (hammer && !(bearEngulf))) ? 1 : -(1)));
      candleBar.set($.bar_index);
    }
    let candleFresh = ($.ne(candleSide.v, 0) && (($.bar_index - candleBar.v) <= 3));
    let $v3 = NaN;
    const $v4 = themeIn;
    if ($v4 === T_FIRE) {
      $v3 = color.rgb(64, 170, 255);
    } else if ($v4 === T_GOLD) {
      $v3 = color.rgb(255, 200, 70);
    } else if ($v4 === T_CLASSIC) {
      $v3 = color.rgb(38, 166, 154);
    } else {
      $v3 = color.rgb(0, 240, 165);
    }
    let cUp = $v3;
    let $v5 = NaN;
    const $v6 = themeIn;
    if ($v6 === T_FIRE) {
      $v5 = color.rgb(20, 95, 190);
    } else if ($v6 === T_GOLD) {
      $v5 = color.rgb(165, 115, 15);
    } else if ($v6 === T_CLASSIC) {
      $v5 = color.rgb(18, 115, 105);
    } else {
      $v5 = color.rgb(0, 140, 100);
    }
    let cUpDeep = $v5;
    let $v7 = NaN;
    const $v8 = themeIn;
    if ($v8 === T_FIRE) {
      $v7 = color.rgb(255, 145, 40);
    } else if ($v8 === T_GOLD) {
      $v7 = color.rgb(175, 115, 255);
    } else if ($v8 === T_CLASSIC) {
      $v7 = color.rgb(239, 83, 80);
    } else {
      $v7 = color.rgb(255, 55, 105);
    }
    let cDown = $v7;
    let $v9 = NaN;
    const $v10 = themeIn;
    if ($v10 === T_FIRE) {
      $v9 = color.rgb(190, 85, 10);
    } else if ($v10 === T_GOLD) {
      $v9 = color.rgb(105, 55, 190);
    } else if ($v10 === T_CLASSIC) {
      $v9 = color.rgb(180, 45, 45);
    } else {
      $v9 = color.rgb(185, 20, 75);
    }
    let cDownDeep = $v9;
    let cGold = ((themeIn === T_GOLD) ? color.rgb(255, 235, 170) : color.rgb(255, 205, 60));
    let cBlue = color.rgb(95, 180, 255);
    let dark = (((color.r(chart.bg_color) + color.g(chart.bg_color)) + color.b(chart.bg_color)) < 384);
    let cText = (dark ? color.rgb(232, 238, 250) : color.rgb(20, 28, 48));
    let cSoft = (dark ? color.rgb(135, 150, 180) : color.rgb(95, 108, 135));
    let cBack = (dark ? color.new(color.rgb(9, 13, 27), 6) : color.new(color.rgb(252, 253, 255), 4));
    let cHead = (dark ? color.new(color.rgb(20, 29, 56), 4) : color.new(color.rgb(230, 235, 246), 4));
    let cUpText = (dark ? cUp : cUpDeep);
    let cDownText = (dark ? cDown : cDownDeep);
    let cGoldText = (dark ? cGold : color.rgb(170, 115, 0));
    function f_heat($c, v) {
      let x = math.max(-(1), math.min(1, $.nz(v)));
      let deep = ((x >= 0) ? cUpDeep : cDownDeep);
      return color.new(deep, (92 - (67 * math.abs(x))));
    }
    function f_side($c, v$2) {
      return ((v$2 >= 0) ? cUpText : cDownText);
    }
    let soft = math.max(3, math.min(36, (2 * Math.trunc(math.round((21600 / timeframe.in_seconds()))))));
    let eyeFast = ta.wma($c.state(93), ta.wma($c.state(92), fastLine.v, soft), soft);
    let eyeSlow = ta.wma($c.state(95), ta.wma($c.state(94), slowLine.v, soft), soft);
    let rFast = (showRibbon ? $.nz(eyeFast, fastLine.v) : NaN);
    let rSlow = (showRibbon ? $.nz(eyeSlow, slowLine.v) : NaN);
    let eyeUp = (rFast >= rSlow);
    let cFast = (eyeUp ? cUp : cDown);
    let cSlow = (eyeUp ? cUpDeep : cDownDeep);
    $.plot(96, (showGlow ? rFast : NaN), "Glow wide", color.new(cFast, 93), 14);
    $.plot(97, (showGlow ? rFast : NaN), "Glow", color.new(cFast, 84), 6);
    let pF = $.plot(98, rFast, "6H EMA 50, smoothed", color.new(cFast, 0), 2);
    $.plot(99, (rFast + ((rSlow - rFast) * 0.2)), "Silk 1", color.new(cFast, 72));
    $.plot(100, (rFast + ((rSlow - rFast) * 0.4)), "Silk 2", color.new(cFast, 78));
    $.plot(101, (rFast + ((rSlow - rFast) * 0.6)), "Silk 3", color.new(cFast, 84));
    $.plot(102, (rFast + ((rSlow - rFast) * 0.8)), "Silk 4", color.new(cFast, 89));
    let pS = $.plot(103, rSlow, "6H EMA 200, smoothed", color.new(cSlow, 35), 1);
    $.fill();
    let inside = ((partsIn > 0) && !(firstBuy));
    let pAvg = $.plot(104, ((showZone && inside) ? avgPrice : NaN), "Average BUY price", color.new(cBlue, 15), 1, "style_linebr");
    let pNow = $.plot(105, ((showZone && inside) ? $.close : NaN), "Price", color.new(color.white, 100), undefined, "style_linebr");
    $.fill();
    $.plot(106, ((showLevel && inside) ? drawLow : NaN), "Bottom of the U", color.new(cGold, 35), 1, "style_linebr");
    $.plot(107, ((stopOn && inside) ? safety : NaN), "Safety stop", color.new(cDown, 20), 2, "style_linebr");
    let upCandle = ($.close >= $.open);
    let candle = ((partsIn === 3) ? (upCandle ? cUp : cUpDeep) : ((partsIn === 2) ? color.new((upCandle ? cUp : cUpDeep), 22) : ((partsIn === 1) ? color.new((upCandle ? cUp : cUpDeep), 45) : (upCandle ? color.rgb(150, 165, 200) : color.rgb(84, 96, 130)))));
    $.barcolor(108, (showBars ? candle : NaN), undefined, undefined, undefined, "Candles by parts");
    $.bgcolor(109, (((btcFilter && !(btcUp)) && (partsIn < 3)) ? color.new(color.orange, 96) : NaN), undefined, undefined, undefined, "Bitcoin filter holds BUYs back");
    $.plotshape(110, (showEarly && earlyBuy), "Line turned up, volume missing", "diamond", "belowbar", color.new(cGold, 10));
    $.plotshape(111, (showEarly && earlySell), "Line turned down, volume missing", "diamond", "abovebar", color.new(cGold, 10));
    undefined;
    undefined;
    const drawings = $c.cell(112);
    if (!drawings.ready) {
      drawings.set(array.new());
    }
    const nextU = $c.cell(113);
    if (!nextU.ready) {
      nextU.set(array.new());
    }
    function f_shape($c, atBar, atPrice, isBottom) {
      let s$6 = { __type: "Shape", left: 0, base: NaN, arm: NaN, bend: 2.4 };
      let back = ($.bar_index - atBar);
      if ((back <= 3000)) {
        s$6.base = (atPrice + ((isBottom ? -(0.4) : 0.4) * atr));
        s$6.arm = (isBottom ? math.max($.close, (s$6.base + (2 * atr))) : math.min($.close, (s$6.base - (2 * atr))));
        let most = math.min($.bar_index, (back + math.min(math.max(20, (2 * back)), 1500)));
        let left = back;
        let $guard11 = 0;
        while (((left < most) && (isBottom ? ($.series("high", left) < s$6.arm) : ($.series("low", left) > s$6.arm)))) {
          if (++$guard11 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
          left = left + (1);
        }
        s$6.left = math.min(math.max(left, 8), $.bar_index);
        let half = (s$6.left / 2);
        let step = math.max(1, Math.trunc((s$6.left / 200)));
        for (let i$2 = 0, $step12 = $.loopStep(i$2, 4, 1); $step12 > 0 ? i$2 <= 4 : i$2 >= 4; i$2 += $step12) {
          s$6.bend = (2.4 + (0.5 * i$2));
          let seen = 0;
          let out = 0;
          for (let k$3 = 0, $step13 = $.loopStep(k$3, s$6.left, step); $step13 > 0 ? k$3 <= s$6.left : k$3 >= s$6.left; k$3 += $step13) {
            let y = (s$6.base + ((s$6.arm - s$6.base) * math.pow((math.abs((k$3 - half)) / half), s$6.bend)));
            seen = seen + (1);
            out = out + (((isBottom ? ($.series("low", k$3) < y) : ($.series("high", k$3) > y)) ? 1 : 0));
          }
          if ((out <= (0.08 * seen))) {
            break;
          }
        }
      }
      return s$6;
    }
    function f_curve($c, s$7, part) {
      let pts = array.new();
      let half$2 = (s$7.left / 2);
      let wide = (half$2 * math.pow(part, (1 / s$7.bend)));
      let n$2 = math.max(8, math.min(Math.trunc((2 * wide)), 240));
      for (let i$3 = 0, $step14 = $.loopStep(i$3, n$2, 1); $step14 > 0 ? i$3 <= n$2 : i$3 >= n$2; i$3 += $step14) {
        let k$4 = ((half$2 + wide) - (((2 * wide) * i$3) / n$2));
        let kk = Math.trunc(math.round(k$4));
        array.push(pts, chart.point.from_index(($.bar_index - kk), (s$7.base + ((s$7.arm - s$7.base) * math.pow((math.abs((kk - half$2)) / half$2), s$7.bend)))));
      }
      return pts;
    }
    function f_draw_u($c, atBar$2, atPrice$2, isBottom$2, c$6) {
      let s$8 = f_shape($c.child(114), atBar$2, atPrice$2, isBottom$2);
      if ((s$8.left > 0)) {
        let whole = f_curve($c.child(115), s$8, 1);
        let round = (array.size(whole) < 40);
        let d$2 = { __type: "Drawing", glow: array.new() };
        polyline.new(whole, $.named({ closed: true, line_color: color.new(c$6, 100), fill_color: color.new(c$6, 94), line_width: 1 }));
        polyline.new(whole, $.named({ curved: round, line_color: color.new(c$6, 5), line_width: 2 }));
        if (showGlow) {
          for (const h of $.iterate(array.from(0.6, 0.32, 0.14, 0.04))) {
            array.push(d$2.glow, polyline.new(f_curve($c.child(116), s$8, h), $.named({ closed: true, line_color: color.new(c$6, 100), fill_color: color.new(c$6, 92), line_width: 1 })));
          }
          array.push(d$2.glow, polyline.new(whole, $.named({ curved: round, line_color: color.new(c$6, 90), line_width: 14 })));
          array.push(d$2.glow, polyline.new(whole, $.named({ curved: round, line_color: color.new(c$6, 78), line_width: 7 })));
          array.push(drawings.v, d$2);
          if ((array.size(drawings.v) > 6)) {
            let old = array.shift(drawings.v);
            for (const p$4 of $.iterate(old.glow)) {
              polyline.delete(p$4);
            }
          }
        }
      }
      return s$8;
    }
    function f_days($c, candles) {
      let d$3 = (((candles * timeframe.in_seconds()) / 86400) * (($.syminfo.type === "crypto") ? 1 : 1.4));
      return ((d$3 < 2) ? (str.tostring((d$3 * 24), "#") + " hours") : (str.tostring(d$3, "#") + " days"));
    }
    if ((($.ne(drawU, "Off") && firstBuy) && !($.na(drawLowBar)))) {
      let s$9 = f_draw_u($c.child(117), drawLowBar, drawLow, true, cUp);
      if ((showDepth && (s$9.left >= 30))) {
        label.new(($.bar_index - Math.trunc((s$9.left / 2))), s$9.base, (((f_days($c.child(118), s$9.left) + "  ·  ") + str.tostring((100 * ((s$9.arm / drawLow) - 1)), "#.#")) + "% deep"), $.named({ style: label.style_label_up, color: color.new(cUp, 100), textcolor: color.new(cUp, 25), size: 10, text_formatting: "format_bold" }));
      }
    }
    if ((((drawU === "BUY and EXIT ALL") && sellAll) && !($.na(drawHighBar)))) {
      f_draw_u($c.child(119), drawHighBar, drawHigh, false, cDown);
    }
    function f_pct($c, v$3) {
      return ($.na(v$3) ? "-" : ((((v$3 > 0) ? "+" : "") + str.tostring(v$3, ((math.abs(v$3) >= 100) ? "#,###" : "0.0"))) + "%"));
    }
    function f_px($c, v$4) {
      return ($.na(v$4) ? "-" : ((v$4 >= 1000) ? str.tostring(v$4, "#,###.##") : str.tostring(v$4, "mintick")));
    }
    function f_ago($c, t$6) {
      let hours = ($.na(t$6) ? NaN : (math.max(0, ($.timenow - t$6)) / 3600000));
      return ($.na(hours) ? "-" : ((hours < 48) ? (str.tostring(hours, "#") + "h") : (str.tostring((hours / 24), "#") + "d")));
    }
    const logText = $c.cell(120);
    if (!logText.ready) {
      logText.set(array.new());
    }
    const logTime = $c.cell(121);
    if (!logTime.ready) {
      logTime.set(array.new());
    }
    const logPrice = $c.cell(122);
    if (!logPrice.ready) {
      logPrice.set(array.new());
    }
    const logSide = $c.cell(123);
    if (!logSide.ready) {
      logSide.set(array.new());
    }
    function f_log($c, t$7, sideOf) {
      array.unshift(logText.v, t$7);
      array.unshift(logTime.v, $.time_close);
      array.unshift(logPrice.v, $.close);
      array.unshift(logSide.v, sideOf);
      let $result = NaN;
      if ((array.size(logText.v) > 5)) {
        array.pop(logText.v);
        array.pop(logTime.v);
        array.pop(logPrice.v);
        $result = array.pop(logSide.v);
      }
      return $result;
    }
    let sellText = (sellAll ? "EXIT ALL" : (("EXIT, " + str.tostring(partsIn)) + "/3 left"));
    let buyText = (("BUY " + str.tostring(partsIn)) + "/3");
    if (sell) {
      f_log($c.child(124), sellText, -(1));
      if (showLabels) {
        label.new($.bar_index, $.high, ((sellAll && !($.na(tripResult))) ? (((sellText + "\n") + ((tripResult > 0) ? "TRADE WON " : "TRADE LOST ")) + f_pct($c.child(125), tripResult)) : sellText), $.named({ yloc: "abovebar", style: label.style_label_down, color: (sellAll ? color.new(cBack, 0) : color.new(cDownDeep, 55)), textcolor: (sellAll ? f_side($c.child(126), $.nz(tripResult)) : color.white), size: (sellAll ? 12 : 9), text_formatting: "format_bold", tooltip: ((((((("Closed, with the result of each part after costs: " + soldNames) + "\nStill in: ") + str.tostring(partsIn)) + " of 3\nPrice: ") + f_px($c.child(127), $.close)) + (sellAll ? ((("\n\nTHE WHOLE TRADE " + ((tripResult > 0) ? "WON " : "LOST ")) + f_pct($c.child(128), tripResult)) + "\nAverage of its parts after costs. The red U upside down marks the EXIT, on winning and on losing trades.") : "")) + "\n\nAn EXIT closes what was bought. It is not a short.") }));
      }
    }
    if (buy) {
      f_log($c.child(129), buyText, 1);
      if (showLabels) {
        label.new($.bar_index, $.low, buyText, $.named({ yloc: "belowbar", style: label.style_label_up, color: color.new(cUpDeep, ((partsIn === 3) ? 0 : ((partsIn === 2) ? 20 : 38))), textcolor: color.white, size: ((partsIn === 3) ? 12 : 10), text_formatting: "format_bold", tooltip: (((((((((((((("U-turn: " + boughtNames) + "\nIn now: ") + str.tostring(partsIn)) + " of 3\nPrice: ") + f_px($c.child(130), $.close)) + "\nBottom of the U: ") + f_px($c.child(131), drawLow)) + " (") + f_pct($c.child(132), (100 * ((drawLow / $.close) - 1)))) + ")\n6H trend: ") + (trendUp ? "UP" : "DOWN")) + "\nVolume on this chart: ") + str.tostring(volHere, "#.#")) + "x") }));
      }
    }
    if ((showWeak && weakTurn)) {
      label.new($.bar_index, $.low, "weak", $.named({ yloc: "belowbar", style: label.style_label_up, color: color.new(cSoft, 65), textcolor: cText, size: "tiny", tooltip: ((("BUY left out: " + weakNames) + "\nThe part waits for its next U-turn.\nPrice: ") + f_px($c.child(133), $.close)) }));
    }
    if ((showTrend && trendUpNow)) {
      label.new($.bar_index, $.nz(slowLine.v, $.low), "TREND UP", $.named({ yloc: "price", style: label.style_label_up, color: color.new(cBlue, 30), textcolor: color.white, size: 9, text_formatting: "format_bold" }));
    }
    if ((showTrend && trendDownNow)) {
      label.new($.bar_index, $.nz(slowLine.v, $.high), "TREND DN", $.named({ yloc: "price", style: label.style_label_down, color: color.new(color.purple, 20), textcolor: color.white, size: 9, text_formatting: "format_bold" }));
    }
    function f_pick($c, t$8, now$2, before) {
      return ((!($.na(t$8)) && ($.time_close >= t$8)) ? now$2 : before);
    }
    function f_pickf($c, t$9, now$3, before$2) {
      return ((!($.na(t$9)) && ($.time_close >= t$9)) ? now$3 : before$2);
    }
    let [t1$2, c1$2, p1$2, r1, q1, s1, z1, x1, y1, l1, v1$2, a1, i1, b1] = $.tuple($.security($c.state(134), $.syminfo.tickerid, "60", ($c) => (f_info($c.child(135))), "gaps_off", "lookahead_off", true));
    let [t2$2, c2$2, p2$2, r2$2, q2$2, s2, z2, x2, y2, l2, v2$2, a2, i2, b2] = $.tuple($.security($c.state(136), $.syminfo.tickerid, "120", ($c) => (f_info($c.child(137))), "gaps_off", "lookahead_off", true));
    let [t4$2, c4$2, p4$2, r4, q4, s4, z4, x4, y4, l4, v4$2, a4, i4, b4] = $.tuple($.security($c.state(138), $.syminfo.tickerid, "240", ($c) => (f_info($c.child(139))), "gaps_off", "lookahead_off", true));
    let [t6$2, c6$2, p6$2, r6, q6, s6$2, z6, x6, y6, l6, v6$2, a6, i6, b6] = $.tuple($.security($c.state(140), $.syminfo.tickerid, "360", ($c) => (f_info($c.child(141))), "gaps_off", "lookahead_off", true));
    let [t9, c9, p9, r9, q9, s9, z9, x9, y9, l9, v9, a9, i9, b9] = $.tuple($.security($c.state(142), $.syminfo.tickerid, "D", ($c) => (f_info($c.child(143))), "gaps_off", "lookahead_off", true));
    let k1 = f_pick($c.child(144), t1$2, c1$2, p1$2);
    let k2 = f_pick($c.child(145), t2$2, c2$2, p2$2);
    let k4 = f_pick($c.child(146), t4$2, c4$2, p4$2);
    let k6 = f_pick($c.child(147), t6$2, c6$2, p6$2);
    let k9 = f_pick($c.child(148), t9, c9, p9);
    let w2 = f_pick($c.child(149), t2$2, r2$2, q2$2);
    let checks = ((((((((((($.nz(k1) + $.nz(k2)) + $.nz(k4)) + $.nz(k6)) + $.nz(k9)) + (trendUp ? 1 : 0)) + (dayUp ? 1 : 0)) + ((macdLine > macdSignal) ? 1 : 0)) + ((rsi > 50) ? 1 : 0)) + (($.close > vw) ? 1 : 0)) + ((dPlus > dMinus) ? 1 : 0)) + ((isCoin && btcUp) ? 1 : 0));
    let allChecks = (isCoin ? 12 : 11);
    let built$2 = Math.trunc(math.round((100 * math.max(0, math.min(1, $.nz(b2))))));
    const tagLine1 = $c.cell(150);
    if (!tagLine1.ready) {
      tagLine1.set(NaN);
    }
    const tagLine2 = $c.cell(151);
    if (!tagLine2.ready) {
      tagLine2.set(NaN);
    }
    const tag1 = $c.cell(152);
    if (!tag1.ready) {
      tag1.set(NaN);
    }
    const tag2 = $c.cell(153);
    if (!tag2.ready) {
      tag2.set(NaN);
    }
    const tagNow = $c.cell(154);
    if (!tagNow.ready) {
      tagNow.set(NaN);
    }
    const nextTag = $c.cell(155);
    if (!nextTag.ready) {
      nextTag.set(NaN);
    }
    function f_tag_line($c, l, y$2, c$7) {
      line.delete(l);
      return ($.na(y$2) ? NaN : line.new($.bar_index, y$2, ($.bar_index + 2), y$2, $.named({ color: color.new(c$7, 30), style: line.style_dotted, width: 1 })));
    }
    function f_tag($c, l$2, y$3, t$10, c$8, tc, s$10) {
      label.delete(l$2);
      return ($.na(y$3) ? NaN : label.new(($.bar_index + 2), y$3, t$10, $.named({ style: label.style_label_left, color: c$8, textcolor: tc, size: s$10, textalign: "align_left", text_formatting: "format_bold" })));
    }
    if ($.barstate.islast) {
      let $guard15 = 0;
      while ((array.size(nextU.v) > 0)) {
        if (++$guard15 > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');
        polyline.delete(array.pop(nextU.v));
      }
      label.delete(nextTag.v);
      if ((((((showNext && $.ne(drawU, "Off")) && (partsIn === 0)) && !($.na(uLowBar.v))) && ($.close > (uLow.v + (1 * atr)))) && (($.bar_index - uLowBar.v) >= 4))) {
        let s$11 = f_shape($c.child(156), uLowBar.v, uLow.v, true);
        if ((s$11.left > 0)) {
          let pts$2 = f_curve($c.child(157), s$11, 1);
          array.push(nextU.v, polyline.new(pts$2, $.named({ closed: true, line_color: color.new(cGold, 100), fill_color: color.new(cGold, 96), line_width: 1 })));
          array.push(nextU.v, polyline.new(pts$2, $.named({ line_color: color.new(cGold, 25), line_style: line.style_dotted, line_width: 2 })));
          nextTag.set(label.new(($.bar_index - Math.trunc((s$11.left / 2))), s$11.base, (("U building  " + str.tostring(built$2)) + "%"), $.named({ style: label.style_label_up, color: color.new(cGold, 100), textcolor: cGoldText, size: 11, text_formatting: "format_bold", tooltip: (((("No signal. The 2H line has come " + str.tostring(built$2)) + "% of the way from its steepest fall to flat. A BUY also needs a rising candle with ") + str.tostring(volTimes, "#.#")) + "x volume.") })));
        }
      }
      if (showTags) {
        let isIn = (partsIn > 0);
        let level = (isIn ? drawLow : uLow.v);
        let buyTag = ((isIn && (math.abs(($.close - avgPrice)) > (1.5 * atr))) ? avgPrice : NaN);
        tagLine1.set(f_tag_line($c.child(158), tagLine1.v, buyTag, cBlue));
        tag1.set(f_tag($c.child(160), tag1.v, buyTag, ("BUY  " + f_px($c.child(159), avgPrice)), color.new(cBlue, 78), (dark ? cBlue : color.rgb(20, 85, 160)), 10));
        tagLine2.set(f_tag_line($c.child(161), tagLine2.v, level, cGold));
        tag2.set(f_tag($c.child(164), tag2.v, level, ((((isIn ? "U bottom  " : "Low  ") + f_px($c.child(162), level)) + "   ") + f_pct($c.child(163), (100 * ((level / $.close) - 1)))), color.new(cGold, 82), cGoldText, 10));
        tagNow.set(f_tag($c.child(166), tagNow.v, (isIn ? $.close : NaN), (((f_pct($c.child(165), (100 * (($.close / avgPrice) - 1))) + "  ·  ") + str.tostring(partsIn)) + "/3 in"), color.new((($.close >= avgPrice) ? cUpDeep : cDownDeep), 5), color.white, 13));
      }
    }
    function f_at($c, p$5) {
      return ((p$5 === C_TR) ? "top_right" : ((p$5 === C_TL) ? "top_left" : ((p$5 === C_BR) ? "bottom_right" : "bottom_left")));
    }
    let fs = ((textIn === "Tiny") ? 8 : ((textIn === "Small") ? 10 : ((textIn === "Normal") ? 12 : 15)));
    let fsBig = Math.trunc(math.round((fs * 1.35)));
    let fsKey = Math.trunc(math.round((fs * 1.9)));
    let full = (panelSize === P_FULL);
    const panel = $c.cell(167);
    if (!panel.ready) {
      panel.set(table.new(f_at($c.child(168), panelAt), 12, 25, $.named({ bgcolor: cBack, frame_color: color.new(cBlue, 70), frame_width: 1, border_color: color.new((dark ? color.black : color.white), 60), border_width: 1 })));
    }
    function f_join($c, r$6, starts) {
      let n$3 = array.size(starts);
      let $result = NaN;
      for (let i$4 = 0, $step16 = $.loopStep(i$4, (n$3 - 1), 1); $step16 > 0 ? i$4 <= (n$3 - 1) : i$4 >= (n$3 - 1); i$4 += $step16) {
        let c1st = array.get(starts, i$4);
        let cEnd = ((i$4 === (n$3 - 1)) ? 11 : (array.get(starts, (i$4 + 1)) - 1));
        if ((cEnd > c1st)) {
          $result = table.merge_cells(panel.v, c1st, r$6, cEnd, r$6);
        }
      }
      return $result;
    }
    function f_c($c, c$9, r$7, v$5, x$2, bg, s$12, bold, tip = "") {
      return table.cell(panel.v, c$9, r$7, v$5, $.named({ text_color: x$2, text_size: s$12, text_halign: "align_center", bgcolor: bg, tooltip: tip, text_formatting: (bold ? "format_bold" : "format_none") }));
    }
    function f_l($c, r$8, v$6, tip$2 = "") {
      return table.cell(panel.v, 0, r$8, v$6, $.named({ text_color: cSoft, text_size: fs, text_halign: "align_left", bgcolor: cBack, tooltip: tip$2 }));
    }
    function f_head($c, r$9, v$7, tip$3 = "") {
      return table.cell(panel.v, 0, r$9, v$7, $.named({ text_color: cSoft, text_size: fs, text_halign: "align_left", bgcolor: cHead, tooltip: tip$3, text_formatting: "format_bold" }));
    }
    function f_map($c, c$10, nm$2, state$2, ready$2, since$2, price$2, slope$2, vol, adxv, rsiv) {
      let up$2 = (state$2 === 1);
      let deg = math.todegrees(math.atan((10 * $.nz(slope$2))));
      f_c($c.child(169), c$10, 7, nm$2, cText, cHead, fs, true);
      f_c($c.child(171), c$10, 8, ((ready$2 === 1) ? "◆ turning" : ((ready$2 === -(1)) ? "◆ topping" : (up$2 ? "▲ UP" : "▼ DOWN"))), ($.ne(ready$2, 0) ? cGoldText : (up$2 ? cUpText : cDownText)), f_heat($c.child(170), (up$2 ? 0.8 : -(0.8))), fs, true);
      f_c($c.child(173), c$10, 9, ((((deg > 0) ? "+" : "") + str.tostring(deg, "#")) + "°"), cText, f_heat($c.child(172), (deg / 45)), fs, false);
      f_c($c.child(174), c$10, 10, (str.tostring(vol, "0.0") + "x"), cText, color.new(cGold, (97 - (57 * math.min(1, (vol / volTimes))))), fs, (vol >= volTimes));
      f_c($c.child(176), c$10, 11, ($.na(rsiv) ? "-" : str.tostring(rsiv, "#")), cText, f_heat($c.child(175), (($.nz(rsiv, 50) - 50) / 25)), fs, false);
      f_c($c.child(177), c$10, 12, ($.na(adxv) ? "-" : str.tostring(adxv, "#")), cText, color.new(cBlue, (97 - (47 * math.min(1, ($.nz(adxv) / 45))))), fs, false);
      return f_c($c.child(180), c$10, 13, ($.na(price$2) ? "-" : f_pct($c.child(178), (100 * (($.close / price$2) - 1)))), ($.na(price$2) ? cSoft : f_side($c.child(179), (($.close / price$2) - 1))), cBack, fs, false);
    }
    function f_chip($c, c$11, r$10, nm$3, up$3, tip$4) {
      return f_c($c.child(182), c$11, r$10, (nm$3 + (up$3 ? " ▲" : " ▼")), (up$3 ? cUpText : cDownText), f_heat($c.child(181), (up$3 ? 0.55 : -(0.55))), fs, false, tip$4);
    }
    if (($.barstate.isfirst && $.ne(panelSize, P_OFF))) {
      f_join($c.child(183), 0, array.from(0, 8));
      f_join($c.child(184), 1, array.from(0));
      f_join($c.child(185), 2, array.from(0, 4, 8));
      f_join($c.child(186), 3, array.from(0, 4, 8));
      f_join($c.child(187), 5, array.from(0));
      f_join($c.child(188), 6, array.from(0));
      if (full) {
        for (let r$11 = 7, $step17 = $.loopStep(r$11, 13, 1); $step17 > 0 ? r$11 <= 13 : r$11 >= 13; r$11 += $step17) {
          f_join($c.child(189), r$11, array.from(0, 2, 4, 6, 8, 10));
        }
        for (let r$12 = 14, $step18 = $.loopStep(r$12, 17, 1); $step18 > 0 ? r$12 <= 17 : r$12 >= 17; r$12 += $step18) {
          f_join($c.child(190), r$12, array.from(0, 3, 5, 8, 10));
        }
        f_join($c.child(191), 18, array.from(0));
        f_join($c.child(192), 19, array.from(0, 2, 4, 6, 8, 10));
        f_join($c.child(193), 20, array.from(0, 2, 4, 6, 8, 10));
        f_join($c.child(194), 21, array.from(0));
        f_join($c.child(195), 22, array.from(0, 3, 6, 9));
        f_join($c.child(196), 23, array.from(0, 3, 6, 9));
      }
    }
    if (($.ne(panelSize, P_OFF) && $.barstate.islast)) {
      let isIn$2 = (partsIn > 0);
      let level$2 = (isIn$2 ? drawLow : uLow.v);
      let tipChecks = (("How many checks point up now:\n1 to 5: the U-turn on 1H, 2H, 4H, 6H and 1D is UP\n6: the 6H EMA 50 is over the 6H EMA 200\n7: the daily EMA 50 is over the daily EMA 200\n8: MACD is over its signal line\n9: RSI is over 50\n10: the price is over VWAP\n11: buyers are stronger (+DI over -DI)" + (isCoin ? "\n12: Bitcoin is over its daily EMA 50" : "")) + "\n\nMore green means more agreement. It is a picture of the market, not a signal: BUY and EXIT do not use this count.");
      let dots = ((((((partsIn >= 1) ? "●" : "○") + " ") + ((partsIn >= 2) ? "●" : "○")) + " ") + ((partsIn === 3) ? "●" : "○"));
      table.cell(panel.v, 0, 0, "TRIPLE U-TURN", $.named({ text_color: cText, text_size: fsBig, text_halign: "align_left", bgcolor: cHead, text_formatting: "format_bold" }));
      table.cell(panel.v, 8, 0, (($.syminfo.ticker + "  ") + (timeframe.isminutes ? ((timeframe.multiplier >= 60) ? (str.tostring((timeframe.multiplier / 60)) + "H") : (str.tostring(timeframe.multiplier) + "m")) : timeframe.period)), $.named({ text_color: cSoft, text_size: fs, text_halign: "align_right", bgcolor: cHead }));
      f_c($c.child(197), 0, 1, (((((((partsIn === 0) ? "OUT" : ((partsIn === 3) ? "ALL IN" : "IN")) + "    ") + dots) + "    ") + str.tostring(partsIn)) + " of 3 parts"), color.white, ((partsIn === 3) ? cUpDeep : (isIn$2 ? color.new(cUpDeep, 25) : cDownDeep)), fsBig, true, "Each part is one third of the position.\nIN: at least one part has made its U-turn. ALL IN: all three. OUT: none.");
      let gain = (isIn$2 ? (100 * (($.close / avgPrice) - 1)) : NaN);
      f_c($c.child(200), 0, 2, (isIn$2 ? f_pct($c.child(198), gain) : (str.tostring(built$2) + "%")), (isIn$2 ? f_side($c.child(199), gain) : cGoldText), cBack, fsKey, true);
      f_c($c.child(201), 0, 3, (isIn$2 ? "profit now" : "U built"), cSoft, cBack, fs, false, (isIn$2 ? "The price now against the average BUY price of the parts that are in, before costs." : "How far the 2H slow line has come from its steepest fall to flat. At 100% it is flat or rising. A BUY still needs a rising candle with high volume."));
      f_c($c.child(203), 4, 2, f_pct($c.child(202), (100 * ((level$2 / $.close) - 1))), cGoldText, cBack, fsKey, true);
      f_c($c.child(204), 4, 3, (isIn$2 ? "to the U bottom" : "to the low"), cSoft, cBack, fs, false, (isIn$2 ? "How far the price is over the bottom of the U. Under the bottom the idea is wrong." : "How far the price is over the lowest price so far."));
      f_c($c.child(206), 8, 2, f_ago($c.child(205), (isIn$2 ? tripStart.v : outSince.v)), cText, cBack, fsKey, true);
      f_c($c.child(207), 8, 3, (isIn$2 ? "in the trade" : "since EXIT ALL"), cSoft, cBack, fs, false, (isIn$2 ? "Time since the first part bought." : "Time since the last part was closed."));
      for (let k$5 = 0, $step19 = $.loopStep(k$5, 11, 1); $step19 > 0 ? k$5 <= 11 : k$5 >= 11; k$5 += $step19) {
        let lit = (k$5 < math.round(((12 * checks) / allChecks)));
        let step$2 = ((k$5 < 6) ? color.from_gradient(k$5, 0, 6, cDown, cGold) : color.from_gradient(k$5, 5, 11, cGold, cUp));
        f_c($c.child(208), k$5, 4, "  ", cText, color.new(step$2, (lit ? 5 : 85)), math.max(6, (fs - 4)), false, tipChecks);
      }
      f_c($c.child(209), 0, 5, (((str.tostring(checks) + " of ") + str.tostring(allChecks)) + " checks point up"), (((checks * 2) >= allChecks) ? cUpText : cDownText), cBack, fs, true, tipChecks);
      let next = "";
      let need = (str.tostring(volTimes, "#.#") + "x volume");
      if (!(hasVolume)) {
        next = "This market has no volume data here: no signals";
      } else if ((partsIn === 3)) {
        next = ("Next: EXIT when a line turns down with " + need);
      } else if ((btcFilter && !(btcUp))) {
        next = "BUYs wait: Bitcoin is under its daily EMA 50";
      } else if ((w2 === 1)) {
        next = ("The 2H line has turned up: BUY comes with " + need);
      } else if (!(isIn$2)) {
        next = (($.nz(l2) <= -(0.01)) ? "The 2H line still falls: no U yet" : "No U yet");
      } else {
        next = (("Next part: " + (!(array.get(parts.v, 0).held) ? name1 : (!(array.get(parts.v, 1).held) ? name2 : name3))) + " must turn up");
      }
      f_c($c.child(210), 0, 6, next, cGoldText, cBack, fs, false, "What has to happen for the next signal.");
      if (full) {
        f_head($c.child(211), 7, "TREND MAP", "Five timeframes side by side. Green points up, red points down, a stronger color means a stronger reading. All green: the timeframes agree.");
        f_l($c.child(212), 8, "U-turn", "UP: the last turn on this timeframe was a U-turn upward. DOWN: it was a top.\nturning / topping: the line has turned, but the candle with high volume is still missing.");
        f_l($c.child(213), 9, "Slow line", "The angle of the EMA 200. Over 0 it rises, under 0 it falls. 45 degrees is a move of one average candle in ten candles. A U-turn needs this to come from under 0 back to 0.");
        f_l($c.child(214), 10, "Volume", (("Volume of the candle against the average of the 20 candles before it. 1.0x is normal. A turn needs " + str.tostring(volTimes, "#.#")) + "x or more."));
        f_l($c.child(215), 11, "RSI", "RSI 14. Over 50 the buyers lead, under 50 the sellers.");
        f_l($c.child(216), 12, "ADX", "ADX 14: how strong the move is, up or down. Many traders call it a trend over 25 and a sideways market under 20.");
        f_l($c.child(217), 13, "Since turn", "Change of the price since the last turn on this timeframe.");
        f_map($c.child(221), 2, "1H", k1, f_pick($c.child(218), t1$2, r1, q1), f_pick($c.child(219), t1$2, s1, z1), f_pickf($c.child(220), t1$2, x1, y1), l1, v1$2, a1, i1);
        f_map($c.child(224), 4, "2H", k2, w2, f_pick($c.child(222), t2$2, s2, z2), f_pickf($c.child(223), t2$2, x2, y2), l2, v2$2, a2, i2);
        f_map($c.child(228), 6, "4H", k4, f_pick($c.child(225), t4$2, r4, q4), f_pick($c.child(226), t4$2, s4, z4), f_pickf($c.child(227), t4$2, x4, y4), l4, v4$2, a4, i4);
        f_map($c.child(232), 8, "6H", k6, f_pick($c.child(229), t6$2, r6, q6), f_pick($c.child(230), t6$2, s6$2, z6), f_pickf($c.child(231), t6$2, x6, y6), l6, v6$2, a6, i6);
        f_map($c.child(236), 10, "1D", k9, f_pick($c.child(233), t9, r9, q9), f_pick($c.child(234), t9, s9, z9), f_pickf($c.child(235), t9, x9, y9), l9, v9, a9, i9);
        f_head($c.child(237), 14, "THREE PARTS", "Each row is one third of the position with its own timeframes.\nIN: bought. out: not bought. waits: it has turned up, but the Bitcoin filter still holds the BUY back.\nEMA 50 falls or ADX low: a U-turn now would be left out as weak.");
        f_c($c.child(238), 3, 14, "Now", cSoft, cHead, fs, false);
        f_c($c.child(239), 5, 14, "BUY at", cSoft, cHead, fs, false);
        f_c($c.child(240), 8, 14, "Since", cSoft, cHead, fs, false);
        f_c($c.child(241), 10, 14, "Profit", cSoft, cHead, fs, false);
        for (const [k$6, p$6] of $.entries(parts.v)) {
          let r$13 = (15 + k$6);
          let fw = array.get(firmNow.v, k$6);
          let g = (p$6.held ? (100 * (($.close / p$6.price) - 1)) : NaN);
          f_l($c.child(242), r$13, ((k$6 === 0) ? name1 : ((k$6 === 1) ? name2 : name3)));
          f_c($c.child(244), 3, r$13, (p$6.held ? "IN" : (p$6.waits ? "waits" : "out")), (p$6.held ? cUpText : (p$6.waits ? cGoldText : cDownText)), f_heat($c.child(243), (p$6.held ? 0.7 : (p$6.waits ? 0 : -(0.5)))), fs, true);
          f_c($c.child(246), 5, r$13, (p$6.held ? f_px($c.child(245), p$6.price) : ((weakOn && $.ne(fw, 1)) ? ((fw === 0) ? "EMA 50 falls" : "ADX low") : "-")), (p$6.held ? cText : cSoft), cBack, fs, false);
          f_c($c.child(248), 8, r$13, (p$6.held ? f_ago($c.child(247), p$6.since) : "-"), cSoft, cBack, fs, false);
          f_c($c.child(252), 10, r$13, f_pct($c.child(249), g), ($.na(g) ? cSoft : f_side($c.child(250), g)), ($.na(g) ? cBack : f_heat($c.child(251), (g / 15))), fs, true);
        }
        f_head($c.child(253), 18, "CHECKS ON THIS CHART", "First row: checks that count in the bar at the top. Second row: more information about this chart. None of it changes the signals.");
        f_chip($c.child(254), 0, 19, "MACD", (macdLine > macdSignal), "MACD 12 26 9 on this chart: over or under its signal line.");
        f_chip($c.child(255), 2, 19, ("RSI " + str.tostring(rsi, "#")), (rsi > 50), "RSI 14 on this chart: over or under 50.");
        f_chip($c.child(256), 4, 19, "VWAP", ($.close > vw), "The price over or under the average traded price: of the day, on daily and larger charts of 20 candles.");
        f_chip($c.child(257), 6, 19, ((dPlus > dMinus) ? "Buyers" : "Sellers"), (dPlus > dMinus), "Who is stronger on this chart: +DI against -DI, 14 candles.");
        f_chip($c.child(258), 8, 19, "6H", trendUp, "The 6H trend: EMA 50 over or under EMA 200.");
        f_chip($c.child(259), 10, 19, "Daily", dayUp, "The daily trend: EMA 50 over or under EMA 200.");
        f_c($c.child(260), 0, 20, (candleFresh ? candleName.v : "no candle"), (candleFresh ? ((candleSide.v === 1) ? cUpText : cDownText) : cSoft), cBack, fs, false, "The last reversal candle of the past 4 candles: hammer, star or engulfing.");
        f_c($c.child(261), 2, 20, (("ADX " + str.tostring(adxHere, "#")) + (adxUp ? " ↑" : " ↓")), cSoft, cBack, fs, false, "Strength of the move on this chart. Arrow up: it is getting stronger.");
        f_c($c.child(262), 4, 20, (("Vol " + str.tostring(volHere, "0.0")) + "x"), ((volHere >= volTimes) ? cGoldText : cSoft), cBack, fs, false, "Volume of this candle against the average of the 20 candles before it.");
        f_c($c.child(263), 6, 20, (active ? "active" : "quiet"), (active ? cText : cGoldText), cBack, fs, false, "active: the candles are at least 80% of their usual size. quiet: they are smaller.");
        f_c($c.child(264), 8, 20, ((mode === M_MIX) ? "slow buy" : ((mode === M_FAST) ? "fast" : "normal")), cSoft, cBack, fs, false, "The rules in use.\nslow buy: both timeframes of a part must turn up, one that turns down closes the part.\nnormal: 2H, 4H and 6H, each on its own.\nfast: 1H, 2H and 3H.");
        if (isCoin) {
          f_chip($c.child(265), 10, 20, "Bitcoin", btcUp, "Bitcoin over or under its daily EMA 50. Other coins buy only while it is over.");
        } else {
          f_c($c.child(266), 10, 20, "", cSoft, cBack, fs, false);
        }
        let dist = math.max(($.close - level$2), $.syminfo.mintick);
        let units = math.min((((account * riskPct) / 100) / dist), (account / $.close));
        f_head($c.child(267), 21, ((("TRADE PLAN  ·  risk " + str.tostring(riskPct)) + "% of ") + str.tostring(account, "#,###")), "A position size for the account and the risk in the settings. Information, not advice.");
        f_c($c.child(269), 0, 22, f_px($c.child(268), (isIn$2 ? avgPrice : $.close)), cText, cBack, fsBig, true);
        f_c($c.child(270), 0, 23, (isIn$2 ? "average BUY" : "price"), cSoft, cBack, fs, false, (isIn$2 ? "Average BUY price of the parts that are in." : "The price now."));
        f_c($c.child(272), 3, 22, f_px($c.child(271), level$2), cGoldText, cBack, fsBig, true);
        f_c($c.child(273), 3, 23, (isIn$2 ? "U bottom" : "low"), cSoft, cBack, fs, false, (isIn$2 ? "The lowest price of the U. Under it the idea is wrong." : "The lowest price so far."));
        f_c($c.child(274), 6, 22, str.tostring(units, ((units >= 100) ? "#,###" : "#.####")), cText, cBack, fsBig, true);
        f_c($c.child(275), 6, 23, (("size, " + str.tostring((((100 * units) * $.close) / account), "#")) + "% of it"), cSoft, cBack, fs, false, "Units to buy at the price now, so that a fall to the U bottom costs the risk you set. Never more than the whole account.");
        f_c($c.child(276), 9, 22, (str.tostring((((100 * atr) / $.close) * math.sqrt(math.max(1, (86400 / timeframe.in_seconds())))), "0.0") + "%"), cText, cBack, fsBig, true);
        f_c($c.child(278), 9, 23, ((stopOn && isIn$2) ? ("stop " + f_px($c.child(277), safety)) : "daily range"), ((stopOn && isIn$2) ? cDownText : cSoft), cBack, fs, false, "The number above is the average move of one day, in %.");
      }
    }
    const curveTime = $c.cell(279);
    if (!curveTime.ready) {
      curveTime.set(array.new());
    }
    const curveOwn = $c.cell(280);
    if (!curveOwn.ready) {
      curveOwn.set(array.new());
    }
    const curveHold = $c.cell(281);
    if (!curveHold.ready) {
      curveHold.set(array.new());
    }
    if (recordRuns) {
      let gap = Math.trunc(math.max((timeframe.in_seconds() * 1000), (($.timenow - rec.v.start) / 1500)));
      if ((((array.size(curveTime.v) === 0) || (($.time_close - array.last(curveTime.v)) >= gap)) || $.barstate.islastconfirmedhistory)) {
        if (((array.size(curveTime.v) === 0) || ($.time_close > array.last(curveTime.v)))) {
          array.push(curveTime.v, $.time_close);
          array.push(curveOwn.v, (account * equity));
          array.push(curveHold.v, ((account * $.close) / rec.v.first));
        }
      }
    }
    const board = $c.cell(282);
    if (!board.ready) {
      board.set(table.new(f_at($c.child(283), recordAt), 3, 18, $.named({ border_color: color.new((dark ? color.black : color.white), 60), border_width: 1 })));
    }
    function f_b($c, c$12, r$14, v$8, x$3, s$13, bold$2, tip$5 = "") {
      return table.cell(board.v, c$12, r$14, v$8, $.named({ text_color: x$3, text_size: s$13, tooltip: tip$5, text_halign: ((c$12 === 0) ? "align_left" : "align_right"), bgcolor: cBack, text_formatting: (bold$2 ? "format_bold" : "format_none") }));
    }
    function f_rec($c, r$15, nm$4, a$2, ca, b$2, cb, tip$6 = "") {
      f_b($c.child(284), 0, r$15, nm$4, cSoft, fs, false, tip$6);
      f_b($c.child(285), 1, r$15, a$2, ca, fs, true);
      return f_b($c.child(286), 2, r$15, b$2, cb, fs, false);
    }
    function f_spark($c, v$9, points) {
      let t$11 = "";
      let n$4 = array.size(v$9);
      if ((n$4 >= points)) {
        let lo = math.log(array.min(v$9));
        let hi = math.log(array.max(v$9));
        for (let i$5 = 0, $step20 = $.loopStep(i$5, (points - 1), 1); $step20 > 0 ? i$5 <= (points - 1) : i$5 >= (points - 1); i$5 += $step20) {
          let x$4 = math.log(array.get(v$9, Math.trunc(math.round(((i$5 * (n$4 - 1)) / (points - 1))))));
          t$11 = t$11 + (str.substring("▁▂▃▄▅▆▇█", math.min(7, Math.trunc(((8 * (x$4 - lo)) / math.max((hi - lo), 1e-9)))), (math.min(7, Math.trunc(((8 * (x$4 - lo)) / math.max((hi - lo), 1e-9)))) + 1)));
        }
      }
      return t$11;
    }
    if (((recordOn && (panelSize === P_FULL)) && $.barstate.isfirst)) {
      table.merge_cells(board.v, 1, 2, 2, 2);
      table.merge_cells(board.v, 1, 3, 2, 3);
    }
    if (((((recordOn && (panelSize === P_FULL)) && $.barstate.islast) && !($.na(rec.v.first))) && (rec.v.bars > 1))) {
      let yrs = math.max((($.time_close - rec.v.start) / 31557600000), 0.01);
      let total = (100 * (equity - 1));
      let held = (100 * (($.close / rec.v.first) - 1));
      let yearly = ((equity > 0) ? (100 * (math.pow(equity, (1 / yrs)) - 1)) : NaN);
      let heldYear = (100 * (math.pow(($.close / rec.v.first), (1 / yrs)) - 1));
      let used = ((100 * rec.v.inside) / rec.v.bars);
      f_b($c.child(287), 0, 0, ("Since " + str.format_time(rec.v.start, "MMM yyyy")), cSoft, fs, false, "The signals on the candles of this chart: a third of the account in each part, long only, after the cost in the settings. Buy and hold: bought once on the first day.");
      f_b($c.child(288), 1, 0, "U-TURN", cText, fs, true);
      f_b($c.child(289), 2, 0, "BUY & HOLD", cSoft, fs, true);
      f_b($c.child(290), 0, 1, "Total, after costs", cSoft, fs, false, "Growth of the whole account since the start.");
      f_b($c.child(293), 1, 1, f_pct($c.child(291), total), f_side($c.child(292), total), fsKey, true);
      f_b($c.child(295), 2, 1, f_pct($c.child(294), held), cText, fsBig, true);
      f_b($c.child(296), 0, 2, "U-turn", cSoft, fs, false);
      f_b($c.child(298), 1, 2, f_spark($c.child(297), curveOwn.v, 28), cUpText, fs, false);
      f_b($c.child(299), 0, 3, "Buy & hold", cSoft, fs, false);
      f_b($c.child(301), 1, 3, f_spark($c.child(300), curveHold.v, 28), cSoft, fs, false);
      f_rec($c.child(305), 4, "A year", f_pct($c.child(302), yearly), f_side($c.child(303), yearly), f_pct($c.child(304), heldYear), cText, "The same growth as an average per year.");
      f_rec($c.child(306), 5, "Worst fall", (("-" + str.tostring((100 * rec.v.fall), "#")) + "%"), cGoldText, (("-" + str.tostring((100 * rec.v.holdFall), "#")) + "%"), cGoldText, "The deepest fall from a high, at closing prices. Ask yourself if you could sit through it.");
      f_rec($c.child(307), 6, "Money in use", (str.tostring(used, "#") + "%"), cText, "100%", cText, "How much of the account was in the market on average. The rest was free.");
      f_rec($c.child(311), 7, "ROI on it, a year", ((used > 0) ? f_pct($c.child(308), ((100 * yearly) / used)) : "-"), f_side($c.child(309), yearly), f_pct($c.child(310), heldYear), cText, "The growth a year divided by the money in use.");
      f_rec($c.child(312), 8, "Closed parts, won", ((str.tostring(rec.v.trades) + ", ") + ((rec.v.trades > 0) ? (str.tostring(((100 * rec.v.won) / rec.v.trades), "#") + "%") : "-")), cText, (weakOn ? (str.tostring(rec.v.left) + " left out") : ""), cSoft, "Closed parts and how many of them won. Most lose: a few large winners pay for the many small losses. Left out: weak turns that were not bought.");
      f_rec($c.child(317), 9, "Average, best, worst", ((rec.v.trades > 0) ? f_pct($c.child(313), ((100 * rec.v.total) / rec.v.trades)) : "-"), f_side($c.child(314), rec.v.total), ((rec.v.trades > 0) ? ((f_pct($c.child(315), (100 * rec.v.best)) + "  ") + f_pct($c.child(316), (100 * rec.v.worst))) : "-"), cText, "Result of one closed part, after costs: the average, the best and the worst.");
      if ((array.size(logText.v) > 0)) {
        f_rec($c.child(318), 10, "LAST SIGNALS", "Price", cSoft, "Since then", cSoft, "The last five signals, the price at the signal and the move of the price since then. After an EXIT a minus is good.");
        for (let i$6 = 0, $step21 = $.loopStep(i$6, (array.size(logText.v) - 1), 1); $step21 > 0 ? i$6 <= (array.size(logText.v) - 1) : i$6 >= (array.size(logText.v) - 1); i$6 += $step21) {
          let sideOf$2 = array.get(logSide.v, i$6);
          let since$3 = (100 * (($.close / array.get(logPrice.v, i$6)) - 1));
          f_b($c.child(319), 0, (11 + i$6), ((str.format_time(array.get(logTime.v, i$6), "d MMM") + "  ") + array.get(logText.v, i$6)), ((sideOf$2 === 1) ? cUpText : cDownText), fs, true);
          f_b($c.child(321), 1, (11 + i$6), f_px($c.child(320), array.get(logPrice.v, i$6)), cText, fs, false);
          f_b($c.child(323), 2, (11 + i$6), f_pct($c.child(322), since$3), cSoft, fs, false);
        }
      }
      if ((recordAt === C_BL)) {
        table.cell(board.v, 0, 17, " ", $.named({ height: 5, text_size: fs }));
      }
    }
    function f_alert($c, signal) {
      return $.alert((webhook ? (((((((((((("{\"signal\":\"" + signal) + "\",\"symbol\":\"") + $.syminfo.ticker) + "\",\"timeframe\":\"") + timeframe.period) + "\",\"price\":") + str.tostring($.close)) + ",\"parts\":") + str.tostring(partsIn)) + ",\"u_bottom\":") + ($.na(drawLow) ? "null" : str.tostring(drawLow))) + "}") : (((((((signal + "  ") + $.syminfo.ticker) + " at ") + f_px($c.child(324), $.close)) + ", ") + str.tostring(partsIn)) + " of 3 parts in")), "freq_once_per_bar_close");
    }
    if (buy) {
      f_alert($c.child(325), buyText);
    }
    if (sell) {
      f_alert($c.child(326), sellText);
    }
    if (safetyHit) {
      f_alert($c.child(327), "SAFETY STOP reached");
    }
    if ((showTrend && (trendUpNow || trendDownNow))) {
      f_alert($c.child(328), (trendUpNow ? "TREND UP" : "TREND DN"));
    }
    if ((showEarly && (earlyBuy || earlySell))) {
      f_alert($c.child(329), (earlyBuy ? "2H line turned up, volume missing" : "2H line turned down, volume missing"));
    }
    $.alertcondition(buy, "BUY (any part)", "U-TURN BUY {{ticker}} at {{close}}");
    $.alertcondition((buy && (partsIn === 3)), "BUY 3/3", "U-TURN BUY 3/3 {{ticker}} at {{close}}");
    $.alertcondition(sell, "EXIT (any part)", "U-TURN EXIT {{ticker}} at {{close}}");
    $.alertcondition(sellAll, "EXIT ALL", "U-TURN EXIT ALL {{ticker}} at {{close}}");
    $.alertcondition(trendUpNow, "TREND UP", "TREND UP {{ticker}} at {{close}}");
    $.alertcondition(trendDownNow, "TREND DN", "TREND DN {{ticker}} at {{close}}");
    $.alertcondition(safetyHit, "Safety stop reached", "Safety stop reached: {{ticker}} at {{close}}");
    $.alertcondition(weakTurn, "Weak turn left out", "Weak turn, BUY left out: {{ticker}} at {{close}}");
    $.alertcondition(earlyBuy, "2H line turned up", "2H line turned up, volume missing: {{ticker}} at {{close}}");
    $.alertcondition(earlySell, "2H line turned down", "2H line turned down, volume missing: {{ticker}} at {{close}}");
    $.plot(330, partsIn, "Parts in");
    $.plot(331, (array.get(parts.v, 0).held ? 1 : 0), "First part");
    $.plot(332, (array.get(parts.v, 1).held ? 1 : 0), "Second part");
    $.plot(333, (array.get(parts.v, 2).held ? 1 : 0), "Third part");
    $.plot(334, equity, "Track record");
    $.plot(335, checks, "Checks up");
    $.plot(336, rec.v.left, "BUYs left out");
    $.plot(337, rec.v.trades, "Closed parts");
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
