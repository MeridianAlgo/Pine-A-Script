// Recursive-descent parser: tokens -> AST.
//
// `if`, `for`, `while` and `switch` produce the same node whether they are used
// as statements or as values (`x = if ...`); the generator decides what to do
// with the value.

const QUALIFIERS = new Set(['const', 'simple', 'series', 'input']);
const BLOCK_KEYWORDS = new Set(['if', 'for', 'while', 'switch']);
// Member names that would reach JavaScript internals in the generated code.
const FORBIDDEN_MEMBERS = new Set(['__proto__', 'constructor', 'prototype']);
const ASSIGN_OPS = new Set([':=', '+=', '-=', '*=', '/=', '%=']);
const BINARY_LEVELS = [
  ['or'],
  ['and'],
  ['==', '!='],
  ['<', '>', '<=', '>='],
  ['+', '-'],
  ['*', '/', '%'],
];

const node = (type, props = {}) => ({ type, ...props });

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.pos = 0;
  }

  get tok() {
    return this.tokens[this.pos];
  }

  peek(offset = 1) {
    return this.tokens[this.pos + offset] ?? this.tokens[this.tokens.length - 1];
  }

  next() {
    const t = this.tok;
    if (t.type !== 'eof') this.pos++;
    return t;
  }

  // True when the current token is the given operator or keyword.
  is(value, t = this.tok) {
    return (t.type === 'op' || t.type === 'id') && t.value === value;
  }

  eat(value) {
    if (!this.is(value)) return false;
    this.next();
    return true;
  }

  fail(message, t = this.tok) {
    const found = t.type === 'eof' ? 'end of file' : t.type === 'nl' ? 'end of line' : t.value || t.type;
    const error = new Error(`${message} (found "${found}") at line ${t.line}, column ${t.col}`);
    error.stage = 'parser';
    throw error;
  }

  expect(value) {
    if (!this.is(value)) this.fail(`Expected "${value}"`);
    return this.next();
  }

  identifier() {
    if (this.tok.type !== 'id') this.fail('Expected a name');
    return this.next().value;
  }

  // Runs `fn`; rewinds and returns null if it hits a syntax error.
  attempt(fn) {
    const start = this.pos;
    try {
      return fn();
    } catch (error) {
      if (error.stage !== 'parser') throw error;
      this.pos = start;
      return null;
    }
  }

  parse() {
    const body = [];
    while (this.tok.type !== 'eof') {
      if (this.tok.type === 'nl' || this.tok.type === 'indent' || this.tok.type === 'dedent') {
        this.next();
        continue;
      }
      body.push(...this.line());
    }
    return node('Program', { body });
  }

  // One source line: one or more comma-separated statements. Statements that end
  // with an indented block have already consumed their line break.
  line() {
    const statements = [this.statement()];
    while (this.eat(',')) statements.push(this.statement());
    if (this.tok.type === 'nl') this.next();
    else if (this.tok.type !== 'eof' && this.tok.type !== 'dedent' && this.tokens[this.pos - 1]?.type !== 'dedent') {
      this.fail('Expected end of line');
    }
    return statements;
  }

  block() {
    if (this.tok.type === 'nl') this.next();
    if (this.tok.type !== 'indent') this.fail('Expected an indented block');
    this.next();
    const statements = [];
    while (this.tok.type !== 'dedent' && this.tok.type !== 'eof') {
      if (this.tok.type === 'nl') { this.next(); continue; }
      statements.push(...this.line());
    }
    if (this.tok.type === 'dedent') this.next();
    return statements;
  }

  // The body after `=>`: either an indented block or statements on the same line.
  arrowBody() {
    if (this.tok.type === 'nl') return this.block();
    const statements = [this.statement()];
    while (this.eat(',')) statements.push(this.statement());
    return statements;
  }

  statement() {
    const t = this.tok;
    const after = this.peek();

    if (t.type === 'id') {
      switch (t.value) {
        case 'import':
          if (after.type === 'id') return this.importStatement();
          break;
        case 'export':
          if (after.type === 'id') { this.next(); return this.statement(); }
          break;
        case 'type':
          if (after.type === 'id' && this.peek(2).type === 'nl') return this.typeDeclaration();
          break;
        case 'enum':
          if (after.type === 'id' && this.peek(2).type === 'nl') return this.enumDeclaration();
          break;
        case 'method':
          if (after.type === 'id' && this.is('(', this.peek(2))) { this.next(); return this.functionDeclaration(true); }
          break;
        case 'var':
        case 'varip': {
          this.next();
          const declaredType = this.attempt(() => this.typedName());
          const name = declaredType ? declaredType.name : this.identifier();
          this.expect('=');
          return node('VarDecl', { name, varType: declaredType?.varType ?? null, persist: true, value: this.expression(), line: t.line });
        }
        case 'break':
          this.next();
          return node('Break');
        case 'continue':
          this.next();
          return node('Continue');
      }
      if (this.is('(', after) && this.isFunctionDeclaration()) return this.functionDeclaration(false);

      if (BLOCK_KEYWORDS.has(t.value)) {
        // `for i = ...` is not a declaration of `i` with type `for`.
      } else if (after.type === 'id' || this.is('<', after) || this.is('[', after) || this.is('.', after)) {
        const declared = this.attempt(() => {
          const typed = this.typedName();
          this.expect('=');
          return typed;
        });
        if (declared) {
          return node('VarDecl', { name: declared.name, varType: declared.varType, persist: false, value: this.expression(), line: t.line });
        }
      }
    }

    if (this.is('[', t)) {
      const names = this.attempt(() => {
        this.expect('[');
        const list = [this.identifier()];
        while (this.eat(',')) list.push(this.identifier());
        this.expect(']');
        this.expect('=');
        return list;
      });
      if (names) return node('TupleDecl', { names, value: this.expression(), line: t.line });
    }

    const expr = this.expression();
    if (this.is('=')) {
      if (expr.type !== 'Identifier') this.fail('Use ":=" to assign to a field');
      this.next();
      return node('VarDecl', { name: expr.name, varType: null, persist: false, value: this.expression(), line: t.line });
    }
    if (this.tok.type === 'op' && ASSIGN_OPS.has(this.tok.value)) {
      if (expr.type !== 'Identifier' && expr.type !== 'Member') this.fail('Invalid assignment target');
      const op = this.next().value;
      return node('Assign', { target: expr, op, value: this.expression(), line: t.line });
    }
    return node('ExprStmt', { expr, line: t.line });
  }

  // `[qualifier] type[<...>][[]] name`; returns { varType, name }.
  typedName() {
    while (this.tok.type === 'id' && QUALIFIERS.has(this.tok.value) && this.peek().type === 'id') this.next();
    const varType = this.typeName();
    const name = this.identifier();
    return { varType, name };
  }

  typeName() {
    let name = this.identifier();
    while (this.eat('.')) name += `.${this.identifier()}`;
    if (this.is('<')) name += this.genericArguments();
    while (this.is('[') && this.is(']', this.peek())) {
      this.next();
      this.next();
      name += '[]';
    }
    return name;
  }

  genericArguments() {
    this.expect('<');
    const args = [this.typeName()];
    while (this.eat(',')) args.push(this.typeName());
    this.expect('>');
    return `<${args.join(',')}>`;
  }

  importStatement() {
    this.next();
    let path = '';
    while (this.tok.type !== 'nl' && this.tok.type !== 'eof' && !this.is('as')) path += this.next().value;
    const alias = this.eat('as') ? this.identifier() : null;
    return node('Import', { path, alias });
  }

  typeDeclaration() {
    this.next();
    const name = this.identifier();
    this.next(); // newline
    if (this.tok.type !== 'indent') this.fail('Expected indented type fields');
    this.next();
    const fields = [];
    while (this.tok.type !== 'dedent' && this.tok.type !== 'eof') {
      if (this.tok.type === 'nl') { this.next(); continue; }
      this.eat('varip');
      const field = this.typedName();
      field.value = this.eat('=') ? this.expression() : null;
      fields.push(field);
    }
    if (this.tok.type === 'dedent') this.next();
    return node('TypeDecl', { name, fields });
  }

  enumDeclaration() {
    this.next();
    const name = this.identifier();
    this.next(); // newline
    if (this.tok.type !== 'indent') this.fail('Expected indented enum members');
    this.next();
    const members = [];
    while (this.tok.type !== 'dedent' && this.tok.type !== 'eof') {
      if (this.tok.type === 'nl') { this.next(); continue; }
      const member = { name: this.identifier(), title: null };
      if (this.eat('=')) member.title = this.next().value;
      members.push(member);
    }
    if (this.tok.type === 'dedent') this.next();
    return node('EnumDecl', { name, members });
  }

  // Looks past the matching ")" for "=>".
  isFunctionDeclaration() {
    let depth = 0;
    for (let i = 1; this.peek(i).type !== 'eof'; i++) {
      if (this.is('(', this.peek(i))) depth++;
      else if (this.is(')', this.peek(i)) && --depth === 0) return this.is('=>', this.peek(i + 1));
    }
    return false;
  }

  functionDeclaration(isMethod) {
    const name = this.identifier();
    this.expect('(');
    const params = [];
    while (!this.is(')')) {
      const typed = this.attempt(() => this.typedName());
      const param = typed ?? { varType: null, name: this.identifier() };
      param.value = this.eat('=') ? this.expression() : null;
      params.push(param);
      if (!this.eat(',')) break;
    }
    this.expect(')');
    this.expect('=>');
    return node('FunctionDecl', { name, params, body: this.arrowBody(), isMethod });
  }

  // --- Expressions -----------------------------------------------------------

  expression() {
    const condition = this.binary(0);
    if (!this.eat('?')) return condition;
    const then = this.expression();
    this.expect(':');
    return node('Ternary', { condition, then, else: this.expression() });
  }

  binary(level) {
    if (level === BINARY_LEVELS.length) return this.unary();
    let left = this.binary(level + 1);
    while ((this.tok.type === 'op' || this.tok.type === 'id') && BINARY_LEVELS[level].includes(this.tok.value)) {
      const op = this.next().value;
      left = node('Binary', { op, left, right: this.binary(level + 1) });
    }
    return left;
  }

  unary() {
    if (this.is('not') || this.is('-') || this.is('+')) {
      const op = this.next().value;
      return node('Unary', { op, operand: this.unary() });
    }
    return this.postfix();
  }

  postfix() {
    let expr = this.primary();
    // A block expression ends at its dedent; nothing may follow it.
    if (this.tokens[this.pos - 1]?.type === 'dedent') return expr;
    for (;;) {
      if (this.eat('.')) {
        const name = this.identifier();
        if (FORBIDDEN_MEMBERS.has(name)) this.fail(`"${name}" cannot be used as a member name`);
        expr = node('Member', { object: expr, name });
      } else if (this.is('(')) {
        expr = node('Call', { callee: expr, args: this.callArguments(), typeArgs: null, line: this.tok.line });
      } else if (this.is('<') && expr.type === 'Member' && expr.name === 'new') {
        const typeArgs = this.genericArguments();
        expr = node('Call', { callee: expr, args: this.callArguments(), typeArgs, line: this.tok.line });
      } else if (this.eat('[')) {
        const offset = this.expression();
        this.expect(']');
        expr = node('History', { target: expr, offset });
      } else {
        return expr;
      }
    }
  }

  callArguments() {
    this.expect('(');
    const args = [];
    while (!this.is(')')) {
      if (this.tok.type === 'id' && this.is('=', this.peek())) {
        const name = this.next().value;
        this.next();
        args.push({ name, value: this.expression() });
      } else {
        args.push({ name: null, value: this.expression() });
      }
      if (!this.eat(',')) break;
    }
    this.expect(')');
    return args;
  }

  primary() {
    const t = this.tok;
    if (t.type === 'num') {
      this.next();
      return node('Literal', { value: Number(t.value) });
    }
    if (t.type === 'str') {
      this.next();
      return node('Literal', { value: t.value });
    }
    if (t.type === 'color') {
      this.next();
      return node('Literal', { value: t.value });
    }
    if (this.eat('(')) {
      const expr = this.expression();
      this.expect(')');
      return expr;
    }
    if (this.eat('[')) {
      const elements = [];
      while (!this.is(']')) {
        elements.push(this.expression());
        if (!this.eat(',')) break;
      }
      this.expect(']');
      return node('Tuple', { elements });
    }
    if (t.type === 'id') {
      switch (t.value) {
        case 'true':
        case 'false':
          this.next();
          return node('Literal', { value: t.value === 'true' });
        case 'if':
          return this.ifExpression();
        case 'for':
          return this.forExpression();
        case 'while':
          this.next();
          return node('While', { condition: this.expression(), body: this.block() });
        case 'switch':
          return this.switchExpression();
        default:
          this.next();
          return node('Identifier', { name: t.value, line: t.line });
      }
    }
    this.fail('Unexpected token');
  }

  ifExpression() {
    this.expect('if');
    const condition = this.expression();
    const then = this.block();
    let otherwise = null;
    if (this.is('else')) {
      this.next();
      otherwise = this.is('if') ? [node('ExprStmt', { expr: this.ifExpression() })] : this.block();
    }
    return node('If', { condition, then, else: otherwise });
  }

  forExpression() {
    this.expect('for');
    if (this.eat('[')) {
      const names = [this.identifier()];
      this.expect(',');
      names.push(this.identifier());
      this.expect(']');
      this.expect('in');
      return node('ForIn', { index: names[0], value: names[1], iterable: this.expression(), body: this.block() });
    }
    const name = this.identifier();
    if (this.eat('in')) {
      return node('ForIn', { index: null, value: name, iterable: this.expression(), body: this.block() });
    }
    this.expect('=');
    const from = this.expression();
    this.expect('to');
    const to = this.expression();
    const step = this.eat('by') ? this.expression() : null;
    return node('For', { name, from, to, step, body: this.block() });
  }

  switchExpression() {
    this.expect('switch');
    const subject = this.tok.type === 'nl' ? null : this.expression();
    if (this.tok.type === 'nl') this.next();
    if (this.tok.type !== 'indent') this.fail('Expected indented switch cases');
    this.next();
    const cases = [];
    while (this.tok.type !== 'dedent' && this.tok.type !== 'eof') {
      if (this.tok.type === 'nl') { this.next(); continue; }
      const test = this.is('=>') ? null : this.expression();
      this.expect('=>');
      cases.push({ test, body: this.arrowBody() });
      if (this.tok.type === 'nl') this.next();
    }
    if (this.tok.type === 'dedent') this.next();
    return node('Switch', { subject, cases });
  }
}

export { Parser };
