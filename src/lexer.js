// Turns PineScript source into tokens, including NEWLINE / INDENT / DEDENT.
//
// Pine's layout rules: a local block is indented by 4 spaces (or a tab) per
// level. A line can wrap onto the next one when it is inside brackets, when it
// ends or the next one starts with an operator, or when the next line is
// indented by something that is not a multiple of 4.

const OPERATORS = [
  ':=', '+=', '-=', '*=', '/=', '%=', '==', '!=', '<=', '>=', '=>',
  '+', '-', '*', '/', '%', '<', '>', '=', '?', ':', '(', ')', '[', ']', ',', '.',
];

// Names that would reach JavaScript internals, or the runtime's object tags, if
// they became property names.
const RESERVED = new Set(['constructor', 'prototype', '__proto__', '__defineGetter__',
  '__defineSetter__', '__lookupGetter__', '__lookupSetter__', '__kind', '__type']);

const TRAILING_CONTINUATION = new Set([
  '+', '-', '*', '/', '%', '<', '>', '<=', '>=', '==', '!=', '=', ':=', '+=', '-=',
  '*=', '/=', '%=', '?', ':', ',', '.', 'and', 'or', 'not',
]);

const LEADING_CONTINUATION = /^(?:(?:and|or)\b|==|!=|<=|>=|[?:*/%<>]|[+\-]\s|\.(?!\d))/;

// Rewrites """multiline""" strings as ordinary escaped ones. The removed line
// breaks are re-added at the next newline so later line numbers stay right.
function joinMultilineStrings(source) {
  let pending = 0;
  return source.replace(
    /\/\/[^\n]*|("""|''')([\s\S]*?)\1|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\n/g,
    (match, quote, content) => {
      if (match === '\n') {
        const breaks = '\n'.repeat(pending + 1);
        pending = 0;
        return breaks;
      }
      if (!quote) return match;
      const lines = content.replace(/\r/g, '').split('\n');
      pending += lines.length - 1;
      return `"${lines.map((line) => line.replace(/(?<!\\)"/g, '\\"')).join('\\n')}"`;
    });
}

function syntaxError(message, line, col) {
  const error = new Error(`${message} at line ${line}, column ${col}`);
  error.stage = 'lexer';
  return error;
}

function tokenizeLine(text, line, offset, tokens) {
  let i = 0;
  const push = (type, value, at) => tokens.push({ type, value, line, col: offset + at + 1 });
  while (i < text.length) {
    const c = text[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\u00a0' || c === '\ufeff') { i++; continue; }
    if (c === '/' && text[i + 1] === '/') return;

    const start = i;
    if (/[\p{L}_]/u.test(c)) {
      while (i < text.length && /[\p{L}\p{N}_]/u.test(text[i])) i++;
      const name = text.slice(start, i);
      if (RESERVED.has(name)) {
        throw new Error(`"${name}" is a reserved name (line ${line})`);
      }
      push('id', name, start);
    } else if (/\d/.test(c) || (c === '.' && /\d/.test(text[i + 1] ?? ''))) {
      const m = /^(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(text.slice(i));
      i += m[0].length;
      push('num', m[0], start);
    } else if (c === '"' || c === "'") {
      let value = '';
      i++;
      while (i < text.length && text[i] !== c) {
        if (text[i] === '\\' && i + 1 < text.length) {
          const next = text[++i];
          value += next === 'n' ? '\n' : next === 't' ? '\t' : next;
        } else {
          value += text[i];
        }
        i++;
      }
      if (i >= text.length) throw syntaxError('Unterminated string', line, offset + start + 1);
      i++;
      push('str', value, start);
    } else if (c === '#') {
      const m = /^#([0-9a-fA-F]{8}|[0-9a-fA-F]{6})/.exec(text.slice(i));
      if (!m) throw syntaxError('Invalid color literal', line, offset + start + 1);
      i += m[0].length;
      push('color', m[0].toUpperCase(), start);
    } else {
      const op = OPERATORS.find((o) => text.startsWith(o, i));
      if (!op) throw syntaxError(`Unexpected character "${c}"`, line, offset + start + 1);
      i += op.length;
      push('op', op, start);
    }
  }
}

class Lexer {
  constructor(source) {
    this.source = String(source);
  }

  tokenize() {
    const tokens = [];
    const indents = [0];
    let depth = 0; // open ( and [
    let lastLine = 0;

    const lines = joinMultilineStrings(this.source).split(/\n/);
    for (let n = 0; n < lines.length; n++) {
      const raw = lines[n].replace(/\r$/, '');
      const body = raw.replace(/^[ \t\u00a0\ufeff]+/, '');
      if (!body || body.startsWith('//')) continue;

      const leading = raw.slice(0, raw.length - body.length);
      const indent = [...leading].reduce((w, ch) => w + (ch === '\t' ? 4 : ch === ' ' || ch === '\u00a0' ? 1 : 0), 0);
      const lineTokens = [];
      tokenizeLine(body, n + 1, leading.length, lineTokens);
      if (!lineTokens.length) continue;

      const last = tokens[tokens.length - 1];
      const current = indents[indents.length - 1];
      const continues = last && (
        depth > 0 ||
        (TRAILING_CONTINUATION.has(last.value) && last.type !== 'str') ||
        LEADING_CONTINUATION.test(body) ||
        (indent % 4 !== 0 && indent > current)
      );

      if (!continues) {
        if (last) tokens.push({ type: 'nl', value: '\n', line: lastLine, col: 0 });
        if (indent > current) {
          indents.push(indent);
          tokens.push({ type: 'indent', value: '', line: n + 1, col: 1 });
        } else {
          while (indent < indents[indents.length - 1]) {
            indents.pop();
            tokens.push({ type: 'dedent', value: '', line: n + 1, col: 1 });
          }
        }
      }

      for (const t of lineTokens) {
        if (t.type === 'op' && (t.value === '(' || t.value === '[')) depth++;
        if (t.type === 'op' && (t.value === ')' || t.value === ']')) depth = Math.max(0, depth - 1);
        tokens.push(t);
      }
      lastLine = n + 1;
    }

    if (tokens.length) tokens.push({ type: 'nl', value: '\n', line: lastLine, col: 0 });
    while (indents.length > 1) {
      indents.pop();
      tokens.push({ type: 'dedent', value: '', line: lastLine, col: 0 });
    }
    tokens.push({ type: 'eof', value: '', line: lastLine + 1, col: 0 });
    return tokens;
  }
}

export { Lexer };
