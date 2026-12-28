/**
 * The main entry point that ties together lexing, parsing, and code generation
 * to convert PineScript into JavaScript.
 */

import { Lexer } from './lexer.js';
import { Parser } from './parser.js';
import { CodeGenerator } from './generator.js';

class Transpiler {
  // Returns { success, code, ast, tokens, warnings } or { success, error, stage }.
  transpile(source) {
    let stage = 'lexer';
    try {
      const tokens = this.tokenize(source);
      stage = 'parser';
      const ast = this.parse(tokens);
      stage = 'generator';
      const generator = new CodeGenerator();
      const code = generator.generate(ast);
      return { success: true, code, ast, tokens, warnings: [...generator.warnings] };
    } catch (error) {
      return { success: false, error: error.message, stage: error.stage || stage };
    }
  }

  tokenize(source) {
    return new Lexer(source).tokenize();
  }

  parse(tokens) {
    return new Parser(tokens).parse();
  }

  generate(ast) {
    return new CodeGenerator().generate(ast);
  }

  async transpileFile(filePath) {
    const fs = await import('node:fs');
    return this.transpile(fs.readFileSync(filePath, 'utf-8'));
  }

  transpileString(source) {
    return this.transpile(source);
  }
}

function transpile(source) {
  return new Transpiler().transpile(source);
}

export { Transpiler, transpile };

if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('transpiler.js')) {
  const [file] = process.argv.slice(2);
  if (!file) {
    console.log('Usage: node transpiler.js <file.pine>');
    process.exit(1);
  }
  const result = await new Transpiler().transpileFile(file);
  if (result.success) {
    console.log(result.code);
  } else {
    console.error('Error:', result.error);
    process.exit(1);
  }
}
