// AST -> JavaScript.
//
// Two passes: resolve() binds every name to a symbol and records which symbols
// are read with `[n]`; emit*() then writes code that keeps history only where it
// is needed. Built-ins are checked against a real runtime instance, so there is
// no separate list of what is supported.

import { createRuntime } from './runtime.js';
import { installObjects } from './runtime-objects.js';
import { installStrategy } from './runtime-strategy.js';
import { SIGNATURES } from './signatures.js';

const library = createRuntime();
installObjects(library);
installStrategy(library);

// Runtime namespaces that generated code refers to by name.
const NAMESPACES = ['ta', 'math', 'str', 'array', 'map', 'matrix', 'color', 'line', 'box', 'label',
  'linefill', 'polyline', 'table', 'chart', 'strategy', 'timeframe', 'input', 'log', 'runtime'];
// Namespaces whose members are only option constants, e.g. `shape.circle`.
const CONSTANTS = new Set(['adjustment', 'alert', 'backadjustment', 'barmerge', 'currency', 'display', 'dividends', 'earnings',
  'extend', 'font', 'format', 'hline', 'location', 'order', 'plot', 'position', 'scale', 'session', 'settlement_as_close', 'shape',
  'size', 'splits', 'text', 'xloc', 'yloc']);
const DRAWINGS = new Set(['line', 'box', 'label', 'table', 'linefill', 'polyline']);
const SERIES = new Set(['open', 'high', 'low', 'close', 'volume', 'time', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'time_close']);
const VARIABLES = new Set(['bar_index', 'last_bar_index', 'last_bar_time', 'timenow']);
const TIME_PARTS = new Set(['year', 'month', 'weekofyear', 'dayofmonth', 'dayofweek', 'hour', 'minute', 'second']);
const PLOTS = new Set(['plot', 'plotshape', 'plotchar', 'plotarrow', 'plotcandle', 'plotbar', 'bgcolor', 'barcolor', 'hline']);
// v4 `input(type = ...)` constants, written bare or as `input.<name>`.
const INPUT_TYPES = new Set(['bool', 'float', 'integer', 'resolution', 'source', 'string', 'symbol']);
const CONTROL = new Set(['If', 'For', 'ForIn', 'While', 'Switch']);
// Pine v4 names that now live in a namespace.
const LEGACY = {
  tostring: 'str', tonumber: 'str', security: 'request', rgb: 'color',
  ...Object.fromEntries(Object.keys(library.ta).map((name) => [name, 'ta'])),
  ...Object.fromEntries(Object.keys(library.math).map((name) => [name, 'math'])),
};

const RESERVED = new Set([
  ...NAMESPACES,
  ...('arguments await break case catch class const continue debugger default delete do else enum eval export extends ' +
    'false finally for function if implements import in instanceof interface let new null package private protected ' +
    'public return static super switch this throw true try typeof var void while with yield undefined NaN Infinity ' +
    'Number String Boolean Math Object Array Map Set Date JSON Error Symbol Intl WeakMap ' +
    'main run script createScript createRuntime installObjects installStrategy').split(' '),
]);

class Scope {
  constructor(parent = null) {
    this.parent = parent;
    this.names = new Map();
  }
  lookup(name) {
    return this.names.get(name) ?? this.parent?.lookup(name) ?? null;
  }
}

// Library lookups must not fall through to inherited JavaScript members.
const own = (object, key) => (object && Object.hasOwn(object, key) ? object[key] : undefined);

class CodeGenerator {
  constructor() {
    this.lines = [];
    this.depth = 0;
    this.ids = 0;
    this.temps = 0;
    this.used = new Map();
    this.functions = new Map();
    this.types = new Map();
    this.enums = new Map();
    this.imports = new Set();
    this.warnings = new Set();
    this.line = 0;
  }

  warn(message) {
    this.warnings.add(this.line ? `line ${this.line}: ${message}` : message);
  }

  fail(message) {
    const error = new Error(this.line ? `${message} at line ${this.line}` : message);
    error.stage = 'generator';
    throw error;
  }

  jsName(name) {
    let base = name.replace(/[^\p{L}\p{N}_]/gu, '_');
    if (RESERVED.has(base)) base += '_';
    const count = (this.used.get(base) ?? 0) + 1;
    this.used.set(base, count);
    return count === 1 ? base : `${base}$${count}`;
  }

  // --- Pass 1: scopes and history use ---------------------------------------

  declare(scope, name, props = {}) {
    const symbol = { name, js: this.jsName(name), history: false, persist: false, ...props };
    scope.names.set(name, symbol);
    return symbol;
  }

  resolveBlock(statements, scope) {
    for (const statement of statements) this.resolve(statement, scope);
  }

  resolve(node, scope) {
    if (!node) return;
    if (node.line) this.line = node.line;
    switch (node.type) {
      case 'Literal':
      case 'Break':
      case 'Continue':
      case 'Import':
        return;
      case 'Identifier':
        node.symbol = scope.lookup(node.name);
        return;
      case 'VarDecl': {
        this.resolve(node.value, scope);
        const existing = scope.names.get(node.name);
        node.redeclared = Boolean(existing);
        node.symbol = existing ?? this.declare(scope, node.name, { persist: node.persist, constant: isConstant(node.value) });
        node.topLevel = !scope.parent;
        if (!scope.parent) node.symbol.global = true;
        return;
      }
      case 'TupleDecl':
        this.resolve(node.value, scope);
        node.symbols = node.names.map((name) => (name === '_' ? null : this.declare(scope, name, { global: !scope.parent })));
        return;
      case 'FunctionDecl': {
        const entry = { node, js: this.jsName(node.name) };
        if (!this.functions.has(node.name)) this.functions.set(node.name, []);
        this.functions.get(node.name).push(entry);
        node.entry = entry;
        const inner = new Scope(scope);
        for (const param of node.params) {
          this.resolve(param.value, scope);
          param.symbol = this.declare(inner, param.name);
        }
        this.resolveBlock(node.body, inner);
        return;
      }
      case 'TypeDecl':
        this.types.set(node.name, { fields: node.fields, js: this.jsName(node.name) });
        for (const field of node.fields) this.resolve(field.value, scope);
        return;
      case 'EnumDecl':
        this.enums.set(node.name, node.members);
        return;
      case 'History':
        this.resolve(node.target, scope);
        this.resolve(node.offset, scope);
        if (node.target.type === 'Identifier' && node.target.symbol) node.target.symbol.history = true;
        return;
      case 'If':
        this.resolve(node.condition, scope);
        this.resolveBlock(node.then, new Scope(scope));
        if (node.else) this.resolveBlock(node.else, new Scope(scope));
        return;
      case 'For': {
        for (const part of [node.from, node.to, node.step]) this.resolve(part, scope);
        const inner = new Scope(scope);
        node.symbol = this.declare(inner, node.name);
        this.resolveBlock(node.body, inner);
        return;
      }
      case 'ForIn': {
        this.resolve(node.iterable, scope);
        const inner = new Scope(scope);
        node.indexSymbol = node.index ? this.declare(inner, node.index) : null;
        node.valueSymbol = this.declare(inner, node.value);
        this.resolveBlock(node.body, inner);
        return;
      }
      case 'While':
        this.resolve(node.condition, scope);
        this.resolveBlock(node.body, new Scope(scope));
        return;
      case 'Switch':
        this.resolve(node.subject, scope);
        for (const c of node.cases) {
          this.resolve(c.test, scope);
          this.resolveBlock(c.body, new Scope(scope));
        }
        return;
      case 'Call':
        // A bare callee is a function name, not a variable read.
        if (node.callee.type !== 'Identifier') this.resolve(node.callee, scope);
        for (const arg of node.args) this.resolve(arg.value, scope);
        return;
      default:
        for (const value of Object.values(node)) {
          if (Array.isArray(value)) value.forEach((v) => v?.type && this.resolve(v, scope));
          else if (value?.type) this.resolve(value, scope);
        }
    }
  }

  // --- Pass 2: statements ----------------------------------------------------

  write(text) {
    this.lines.push('  '.repeat(this.depth) + text);
  }

  indented(fn) {
    this.depth++;
    fn();
    this.depth--;
  }

  // Emits statements; with `target`, stores the block's value (its last
  // statement's) there.
  block(statements, target = null) {
    statements.forEach((statement, i) => this.statement(statement, i === statements.length - 1 ? target : null));
  }

  statement(node, target = null) {
    if (node.line) this.line = node.line;
    switch (node.type) {
      case 'ExprStmt': {
        if (CONTROL.has(node.expr.type)) return this.control(node.expr, target);
        const code = this.expr(node.expr);
        this.write(target ? `${target} = ${code};` : `${code};`);
        return;
      }
      case 'VarDecl':
        this.varDecl(node);
        if (target) this.write(`${target} = ${this.read(node.symbol)};`);
        return;
      case 'Assign':
        this.assign(node, target);
        return;
      case 'TupleDecl': {
        const value = this.value(node.value);
        const names = node.symbols.map((s) => s?.js ?? '');
        this.write(`let [${names.join(', ')}] = $.tuple(${value});`);
        for (const s of node.symbols) {
          if (s?.history) {
            this.write(`const ${s.js}$h = $c.hist(${this.ids++});`);
            this.write(`${s.js}$h.set(${s.js});`);
          }
        }
        if (target) this.write(`${target} = [${node.symbols.map((s, i) => s?.js ?? `$.tuple(${value})[${i}]`).join(', ')}];`);
        return;
      }
      case 'FunctionDecl':
        return this.functionDecl(node);
      case 'Break':
        return this.write('break;');
      case 'Continue':
        return this.write('continue;');
      case 'TypeDecl':
      case 'EnumDecl':
        return;
      case 'Import':
        this.warn(`import "${node.path}" is not resolved; calls into the library return na`);
        this.imports.add(node.alias ?? node.path.split('/')[1]);
        return;
      default:
        this.fail(`Unsupported statement ${node.type}`);
    }
  }

  varDecl(node) {
    const s = node.symbol;
    if (node.redeclared) {
      this.store(s, this.value(node.value));
      return;
    }
    if (s.persist) {
      this.write(`const ${s.js} = $c.cell(${this.ids++});`);
      this.write(`if (!${s.js}.ready) {`);
      this.indented(() => this.write(`${s.js}.set(${this.value(node.value)});`));
      this.write('}');
    } else if (s.history) {
      // Declared first so the initializer can read `name[1]`.
      this.write(`const ${s.js}$h = $c.hist(${this.ids++});`);
      const value = this.value(node.value);
      this.write(`let ${s.js} = ${s.js}$h.set(${value});`);
    } else {
      this.write(`let ${s.js} = ${this.value(node.value)};`);
    }
  }

  read(symbol) {
    return symbol.persist ? `${symbol.js}.v` : symbol.js;
  }

  store(symbol, value) {
    if (symbol.persist) this.write(`${symbol.js}.set(${value});`);
    else if (symbol.history) this.write(`${symbol.js} = ${symbol.js}$h.set(${value});`);
    else this.write(`${symbol.js} = ${value};`);
  }

  assign(node, target) {
    const op = node.op === ':=' ? null : node.op[0];
    const value = this.value(node.value);
    let result;
    if (node.target.type === 'Identifier') {
      const s = node.target.symbol;
      if (!s) this.fail(`"${node.target.name}" is assigned before it is declared`);
      this.store(s, op ? `${this.read(s)} ${op} (${value})` : value);
      result = this.read(s);
    } else {
      result = this.expr(node.target);
      this.write(`${result} ${op ? `${op}=` : '='} ${value};`);
    }
    if (target) this.write(`${target} = ${result};`);
  }

  // An expression in a position where `if`/`for`/`switch` are allowed.
  value(node) {
    if (!CONTROL.has(node.type)) return this.expr(node);
    const temp = `$v${++this.temps}`;
    this.write(`let ${temp} = NaN;`);
    this.control(node, temp);
    return temp;
  }

  control(node, target) {
    switch (node.type) {
      case 'If': {
        this.write(`if (${this.expr(node.condition)}) {`);
        this.indented(() => this.block(node.then, target));
        let otherwise = node.else;
        // `else if` chains stay flat.
        while (otherwise?.length === 1 && otherwise[0].type === 'ExprStmt' && otherwise[0].expr.type === 'If') {
          const next = otherwise[0].expr;
          this.write(`} else if (${this.expr(next.condition)}) {`);
          this.indented(() => this.block(next.then, target));
          otherwise = next.else;
        }
        if (otherwise) {
          this.write('} else {');
          this.indented(() => this.block(otherwise, target));
        }
        this.write('}');
        return;
      }
      case 'Switch': {
        let subject = null;
        if (node.subject) {
          subject = `$v${++this.temps}`;
          this.write(`const ${subject} = ${this.expr(node.subject)};`);
        }
        const cases = node.cases.filter((c) => c.test);
        const fallback = node.cases.find((c) => !c.test);
        cases.forEach((c, i) => {
          const test = subject ? `${subject} === ${this.expr(c.test)}` : this.expr(c.test);
          this.write(`${i ? '} else ' : ''}if (${test}) {`);
          this.indented(() => this.block(c.body, target));
        });
        if (fallback) {
          this.write(cases.length ? '} else {' : '{');
          this.indented(() => this.block(fallback.body, target));
        }
        if (cases.length || fallback) this.write('}');
        return;
      }
      case 'For': {
        const i = node.symbol.js;
        const n = ++this.temps;
        const from = this.expr(node.from);
        let to = this.expr(node.to);
        const step = node.step ? this.expr(node.step) : '1';
        // v6 re-reads the end value on every iteration; earlier versions do not.
        if (this.version < 6 && node.to.type !== 'Literal') {
          this.write(`const $end${n} = ${to};`);
          to = `$end${n}`;
        }
        this.write(`for (let ${i} = ${from}, $step${n} = $.loopStep(${i}, ${to}, ${step}); $step${n} > 0 ? ${i} <= ${to} : ${i} >= ${to}; ${i} += $step${n}) {`);
        this.loopBody(node, target, [node.symbol]);
        return;
      }
      case 'ForIn': {
        const iterable = this.expr(node.iterable);
        this.write(node.indexSymbol
          ? `for (const [${node.indexSymbol.js}, ${node.valueSymbol.js}] of $.entries(${iterable})) {`
          : `for (const ${node.valueSymbol.js} of $.iterate(${iterable})) {`);
        this.loopBody(node, target, [node.indexSymbol, node.valueSymbol]);
        return;
      }
      case 'While':
      {
        // Pine stops runaway loops; without this a bad condition hangs the host.
        const guard = `$guard${++this.temps}`;
        this.write(`let ${guard} = 0;`);
        this.write(`while (${this.expr(node.condition)}) {`);
        this.indented(() => this.write(`if (++${guard} > 1e6) throw new Error('while loop exceeded 1,000,000 iterations');`));
        this.loopBody(node, target, []);
        return;
      }
      default:
        this.fail(`Unsupported block ${node.type}`);
    }
  }

  loopBody(node, target, variables) {
    this.indented(() => {
      for (const s of variables) {
        if (s?.history) {
          this.write(`const ${s.js}$h = $c.hist(${this.ids++});`);
          this.write(`${s.js}$h.set(${s.js});`);
        }
      }
      this.block(node.body, target);
    });
    this.write('}');
  }

  functionDecl(node) {
    const params = node.params.map((p) => (p.value ? `${p.symbol.js} = ${this.expr(p.value)}` : p.symbol.js));
    this.write(`function ${node.entry.js}(${['$c', ...params].join(', ')}) {`);
    this.indented(() => {
      for (const { symbol } of node.params) {
        if (symbol.history) {
          this.write(`const ${symbol.js}$h = $c.hist(${this.ids++});`);
          this.write(`${symbol.js}$h.set(${symbol.js});`);
        }
      }
      const last = node.body[node.body.length - 1];
      this.block(node.body.slice(0, -1));
      if (!last) return;
      if (last.type === 'ExprStmt' && !CONTROL.has(last.expr.type)) {
        this.line = last.line;
        this.write(`return ${this.expr(last.expr)};`);
      } else {
        this.write('let $result = NaN;');
        this.statement(last, '$result');
        this.write('return $result;');
      }
    });
    this.write('}');
  }

  // --- Pass 2: expressions ---------------------------------------------------

  expr(node) {
    switch (node.type) {
      case 'Literal':
        return JSON.stringify(node.value);
      case 'Identifier':
        return this.identifier(node);
      case 'Member':
        return this.member(node);
      case 'Call':
        return this.call(node);
      case 'History':
        return this.history(node);
      case 'Unary': {
        const operand = this.expr(node.operand);
        if (node.op === 'not') return `!(${operand})`;
        return node.op === '-' ? `-(${operand})` : operand;
      }
      case 'Binary': {
        const left = this.expr(node.left);
        const right = this.expr(node.right);
        if (node.op === '!=') return `$.ne(${left}, ${right})`;
        const op = { and: '&&', or: '||', '==': '===' }[node.op] ?? node.op;
        return `(${left} ${op} ${right})`;
      }
      case 'Ternary':
        return `(${this.expr(node.condition)} ? ${this.expr(node.then)} : ${this.expr(node.else)})`;
      case 'Tuple':
        return `[${node.elements.map((e) => this.expr(e)).join(', ')}]`;
      default:
        return CONTROL.has(node.type) ? this.value(node) : this.fail(`Unsupported expression ${node.type}`);
    }
  }

  identifier(node) {
    const { name, symbol } = node;
    if (symbol) return this.read(symbol);
    if (name === 'na') return 'NaN';
    if (name === 'n') return '$.bar_index';
    if (SERIES.has(name) || VARIABLES.has(name)) return `$.${name}`;
    if (TIME_PARTS.has(name)) return `$.${name}()`;
    if (name === 'time_tradingday') return '$.time';
    if (INPUT_TYPES.has(name)) return JSON.stringify(name);
    this.warn(`unknown identifier "${name}" treated as na`);
    return 'NaN';
  }

  history(node) {
    const offset = this.expr(node.offset);
    const { target } = node;
    if (target.type === 'Identifier') {
      const s = target.symbol;
      if (s) return `${s.persist ? s.js : `${s.js}$h`}.past(${this.read(s)}, ${offset})`;
      if (SERIES.has(target.name)) return `$.series(${JSON.stringify(target.name)}, ${offset})`;
    }
    const value = this.expr(target);
    return `$c.past(${this.ids++}, ${value}, ${offset})`;
  }

  // ['ta', 'sma'] for `ta.sma` when `ta` is not a user variable, else null.
  path(node) {
    const parts = [];
    let current = node;
    while (current.type === 'Member') {
      parts.unshift(current.name);
      current = current.object;
    }
    if (current.type !== 'Identifier' || (current.symbol && !this.isShadowedNamespace(current.name, parts))) return null;
    return [current.name, ...parts];
  }

  // A variable or parameter may share a namespace's name (`timeframe`, `line`).
  // `timeframe.in_seconds(x)` and `line.new(x)` still mean the namespace.
  isShadowedNamespace(root, parts) {
    if (DRAWINGS.has(root)) return parts.length === 1 && parts[0] === 'new';
    return ['ta', 'math', 'str', 'timeframe', 'input', 'strategy', 'color'].includes(root) &&
      parts.length > 0 && own(library[root], parts[0]) !== undefined;
  }

  member(node) {
    const path = this.path(node);
    if (!path) return `${this.expr(node.object)}.${node.name}`;
    const [root, ...rest] = path;
    const dotted = path.join('.');

    if (this.enums.has(root) && rest.length === 1) {
      const member = this.enums.get(root).find((m) => m.name === rest[0]);
      if (!member) this.fail(`Enum "${root}" has no member "${rest[0]}"`);
      return JSON.stringify(member.title ?? `${root}.${member.name}`);
    }
    if (root === 'barmerge') return JSON.stringify(rest[0]);
    if (root === 'input' && INPUT_TYPES.has(rest[0]) && !own(library.input, rest[0])) return JSON.stringify(rest[0]);
    if (root === 'barstate' || root === 'syminfo') return `$.${dotted}`;
    // Built-in variables that are computed per bar, e.g. `ta.tr`, `ta.obv`.
    if (root === 'ta' && typeof library.ta[rest[0]] === 'function' && rest.length === 1) {
      return `ta.${rest[0]}($c.state(${this.ids++}))`;
    }
    if (NAMESPACES.includes(root) || root === 'dayofweek') {
      let owner = root === 'dayofweek' ? library.dayofweek : library[root];
      for (const part of rest) owner = own(owner, part);
      // Some members only exist once a run has started.
      // (`in {}` keeps inherited names such as `valueOf` out.)
      if (owner !== undefined || ((root === 'strategy' || root === 'timeframe') && !(rest[0] in {}))) {
        return root === 'dayofweek' ? `$.${dotted}` : dotted;
      }
    }
    if (CONSTANTS.has(root) || DRAWINGS.has(root)) return JSON.stringify(rest[rest.length - 1]);
    this.warn(`"${dotted}" is not supported; treated as na`);
    return 'NaN';
  }

  // Positional arguments for a built-in, placing named ones by its signature.
  args(node, key, { runtimeNamed = false } = {}) {
    const positional = [];
    const named = [];
    for (const arg of node.args) {
      if (arg.name === null) positional.push(this.expr(arg.value));
      else named.push([arg.name, this.expr(arg.value)]);
    }
    if (!named.length) return positional;
    if (runtimeNamed) return [...positional, `$.named({ ${named.map(([k, v]) => `${k}: ${v}`).join(', ')} })`];

    const signature = SIGNATURES[key];
    if (!signature) {
      this.warn(`named arguments of "${key}" are passed in source order`);
      return [...positional, ...named.map(([, v]) => v)];
    }
    for (const [name, value] of named) {
      const i = signature.indexOf(name);
      // Arguments the runtime does not read (tooltip, group, ...) are dropped.
      if (i >= 0) positional[i] = value;
    }
    return Array.from(positional, (v) => v ?? 'undefined');
  }

  // Arguments of a user function or type, placed by parameter name.
  userArgs(node, params, what) {
    const out = [];
    node.args.forEach((arg, i) => {
      const at = arg.name === null ? i : params.indexOf(arg.name);
      if (at < 0) this.fail(`${what} has no parameter "${arg.name}"`);
      out[at] = this.expr(arg.value);
    });
    return out;
  }

  userCall(node, name) {
    const overloads = this.functions.get(name);
    const count = node.args.length;
    const { node: decl, js } = overloads.find(({ node: fn }) =>
      count <= fn.params.length && count >= fn.params.filter((p) => !p.value).length) ?? overloads[overloads.length - 1];
    const args = this.userArgs(node, decl.params.map((p) => p.name), `Function "${name}"`);
    return `${js}(${[`$c.child(${this.ids++})`, ...Array.from(args, (v) => v ?? 'undefined')].join(', ')})`;
  }

  construct(node, typeName) {
    const { fields } = this.types.get(typeName);
    const args = this.userArgs(node, fields.map((f) => f.name), `Type "${typeName}"`);
    const props = fields.map((f, i) => `${f.name}: ${args[i] ?? (f.value ? this.expr(f.value) : f.varType === 'bool' ? 'false' : 'NaN')}`);
    return `{ __type: ${JSON.stringify(typeName)}, ${props.join(', ')} }`;
  }

  call(node) {
    if (node.line) this.line = node.line;
    const { callee } = node;
    if (callee.type === 'Identifier') return this.globalCall(node, callee.name);
    if (callee.type !== 'Member') this.fail('This expression cannot be called');

    const path = this.path(callee);
    if (path) {
      const [root, ...rest] = path;
      if (this.types.has(root) && rest.length === 1) {
        if (rest[0] === 'new') return this.construct(node, root);
        if (rest[0] === 'copy') return `$.copy(${this.args(node, 'copy').join(', ')})`;
      }
      return this.namespaceCall(node, root, rest);
    }
    return this.methodCall(node, callee);
  }

  methodCall(node, callee) {
    const receiver = this.expr(callee.object);
    // A user method is only a candidate if it accepts every named argument, so
    // that e.g. a `cell` method does not capture `table.cell(text_color=...)`.
    const methods = (this.functions.get(callee.name) ?? []).filter(({ node: fn }) =>
      fn.params.length && node.args.every((a) => a.name === null || fn.params.some((p) => p.name === a.name)));
    const hasNamed = node.args.some((a) => a.name !== null);
    let candidates = 'null';
    let args;
    if (methods.length) {
      const params = methods[0].node.params.slice(1).map((p) => p.name);
      args = Array.from(this.userArgs(node, params, `Method "${callee.name}"`), (v) => v ?? 'undefined');
      const site = this.ids++;
      candidates = `[${methods.map(({ node: fn, js }) =>
        `[${JSON.stringify(this.enums.has(fn.params[0].varType) ? 'string' : fn.params[0].varType)}, (...a) => ${js}($c.child(${site}), ...a)]`).join(', ')}]`;
    } else {
      args = this.args(node, callee.name, { runtimeNamed: hasNamed });
    }
    return `$.method(${receiver}, ${JSON.stringify(callee.name)}, ${candidates}, [${args.join(', ')}])`;
  }

  namespaceCall(node, root, rest) {
    const dotted = [root, ...rest].join('.');
    if (root === 'request') return this.request(node, rest.join('.'));
    if (root === 'ticker') {
      // Alternative chart types are not modelled; they read the chart symbol.
      this.warn(`${dotted} returns the chart symbol`);
      const args = this.args(node, dotted);
      return args[0] ?? '$.syminfo.tickerid';
    }
    if (root === 'input') {
      const source = dotted === 'input.source';
      // v4 spellings.
      const kind = { integer: 'int', resolution: 'timeframe' }[rest[0]] ?? rest[0];
      return `input${source ? '.source' : `.${kind}`}(${this.args(node, `input.${kind}`).join(', ')})`;
    }
    if (root === 'ta' || dotted === 'math.sum') {
      if (typeof library[root][rest[0]] === 'function') {
        const args = this.args(node, dotted);
        return `${dotted}(${[`$c.state(${this.ids++})`, ...args].join(', ')})`;
      }
    } else if (NAMESPACES.includes(root)) {
      // strategy.closedtrades.profit(i) and friends.
      let parts = rest;
      if (root === 'strategy' && (rest[0] === 'closedtrades' || rest[0] === 'opentrades')) parts = [rest.join('_')];
      let target = library[root];
      for (const part of parts) target = own(target, part);
      if (typeof target === 'function') {
        const args = this.args(node, dotted, { runtimeNamed: DRAWINGS.has(root) });
        return `${[root, ...parts].join('.')}(${args.join(', ')})`;
      }
    }
    // An object from a library that is not available: its fields read as na.
    if (this.imports.has(root) && rest[rest.length - 1] === 'new') return '({})';
    if (dotted === 'ta.sum') return this.namespaceCall(node, 'math', ['sum']);
    this.warn(`"${dotted}" is not supported; treated as na`);
    return 'NaN';
  }

  // Whether an expression depends on the script's own variables or functions,
  // as opposed to only built-in series and constants.
  readsScript(node) {
    if (!node || typeof node !== 'object') return false;
    if (Array.isArray(node)) return node.some((n) => this.readsScript(n));
    if (node.type === 'Identifier') return Boolean(node.symbol && !node.symbol.constant);
    if (node.type === 'Call' && this.functions.has(node.callee.name)) return true;
    return Object.entries(node).some(([key, value]) => key !== 'symbol' && this.readsScript(value));
  }

  request(node, name) {
    if (name !== 'security' && name !== 'security_lower_tf') {
      this.warn(`request.${name} needs data that is not available; treated as na`);
      return 'NaN';
    }
    const key = `request.${name}`;
    const signature = SIGNATURES[key];
    const slots = node.args.map((arg, i) => ({ arg, at: arg.name === null ? i : signature.indexOf(arg.name) }));
    const find = (at) => slots.find((s) => s.at === at)?.arg.value;
    const expression = find(2);
    if (!expression) this.fail(`request.${name} needs an expression`);
    const part = (at) => (find(at) ? this.expr(find(at)) : 'undefined');
    const head = `$c.state(${this.ids++}), ${part(0)}, ${part(1)}, ($c) => (${this.expr(expression)})`;
    return name === 'security'
      ? `$.security(${head}, ${part(3)}, ${part(4)}, ${this.readsScript(expression)})`
      : `$.security_lower_tf(${head})`;
  }

  globalCall(node, name) {
    if (this.functions.has(name)) return this.userCall(node, name);
    const list = (key = name) => this.args(node, key).join(', ');

    switch (name) {
      case 'indicator':
      case 'study':
      case 'strategy':
      case 'library': {
        const signature = SIGNATURES[name];
        const type = name === 'strategy' ? 'strategy' : 'indicator';
        const options = node.args.map((arg, i) => `${arg.name ?? signature[i] ?? `arg${i}`}: ${this.expr(arg.value)}`);
        return `$.declare(${JSON.stringify(type)}, { ${options.join(', ')} })`;
      }
      case 'input': {
        const first = node.args.find((a) => a.name === 'defval') ?? node.args.find((a) => a.name === null);
        const source = first?.value.type === 'Identifier' && !first.value.symbol && SERIES.has(first.value.name);
        return source ? `input.source(${list('input')})` : `input(${list('input')})`;
      }
      case 'na': return `$.na(${list()})`;
      case 'nz': return `$.nz(${list()})`;
      case 'fixnan': return `$.fixnan($c.state(${this.ids++}), ${list()})`;
      case 'int': return `Math.trunc(${list()})`;
      case 'float':
      case 'color':
      case 'line':
      case 'label':
      case 'box':
      case 'table':
      case 'linefill': return `(${list()})`;
      case 'bool': return `$.bool(${list()})`;
      case 'string': return `str.tostring(${list()})`;
      case 'iff': {
        const [c, a, b] = this.args(node, name);
        return `(${c} ? ${a} : ${b})`;
      }
      case 'time': return node.args.length ? `$.time_of(${list('time')})` : '$.time';
      case 'time_close': return '$.time_close';
      case 'timestamp': return `$.timestamp(${list()})`;
      case 'alert':
      case 'alertcondition': return `$.${name}(${list()})`;
      case 'fill': return '$.fill()';
      case 'max_bars_back': return 'undefined';
    }
    if (PLOTS.has(name)) return `$.${name}(${[this.ids++, ...this.args(node, name)].join(', ')})`;
    if (TIME_PARTS.has(name)) return `$.${name}(${list()})`;
    if (name in LEGACY) {
      const namespace = LEGACY[name];
      return this.namespaceCall(node, namespace, [name]);
    }
    this.warn(`function "${name}" is not supported; treated as na`);
    return 'NaN';
  }

  // --- Program ---------------------------------------------------------------

  generate(program) {
    const scope = new Scope();
    this.resolveBlock(program.body, scope);
    this.line = 0;

    this.depth = 2;
    this.block(program.body);

    return [
      '// Generated from PineScript by Pine-A-Script. Do not edit; re-run the converter.',
      '',
      createRuntime.toString(),
      '',
      installObjects.toString(),
      '',
      installStrategy.toString(),
      '',
      '// One isolated instance of the script. Higher-timeframe requests build more.',
      'function createScript() {',
      '  const $ = createRuntime();',
      '  installObjects($);',
      '  installStrategy($);',
      '  $.script = createScript;',
      `  const { ${NAMESPACES.join(', ')} } = $;`,
      '',
      '  // Runs once per bar. $c holds the state of this call site.',
      '  function main($c) {',
      ...this.lines,
      '  }',
      '',
      '  return { $, main };',
      '}',
      '',
      'const script = createScript();',
      'const { main } = script;',
      '',
      '// data: { open, high, low, close, volume, time } as equal-length arrays.',
      'function run(data, options) {',
      '  return script.$.run(main, data, options);',
      '}',
      '',
      'export { run, main };',
      'export default run;',
      '',
    ].join('\n');
  }
}

function isConstant(node) {
  if (node.type === 'Literal') return true;
  if (node.type !== 'Call') return false;
  const { callee } = node;
  return callee.name === 'input' || callee.object?.name === 'input';
}

export { CodeGenerator };
