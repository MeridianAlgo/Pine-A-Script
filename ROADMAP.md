# PineScript Converter Roadmap

Current version: 2.0.0

## Done

- Rewritten lexer, parser and code generator with real scope analysis
- Bar-by-bar engine with per-call-site state and history
- `if` / `for` / `switch` as values, user types, methods, enums, maps, matrices
- `request.security` on higher timeframes, including recalculation of script variables
- Bar-level strategy emulator
- Behaviour tests with hand-computed values; every example converts and runs

## Next

- Compare indicator output against TradingView exports
- Report more than one syntax error per run
- Resolve `import` for common public libraries
- Share one runtime module between converted files (optional, smaller output)

## Phase 3 -- Strategy Engine
- Commission and slippage modeling
- Intrabar price path for orders that could fill in either order
- Performance metrics (win rate, profit factor, max drawdown, Sharpe ratio)
- Backtest report output (JSON and human-readable)

## Phase 4 -- Testing and Reliability (ongoing)
- Comprehensive edge case test suite (operator precedence, nesting, multiline)
- Regression tests for every fixed bug
- Fuzz testing with randomized PineScript inputs
- Parallel batch conversion for large codebases
- Performance benchmarks

## Phase 5 -- Ecosystem (v2.1.0+)
- TypeScript type definitions for generated output
- Web-based converter UI (pine-paster tool)
- CSV/JSON export of plot() and plotshape() output
- VSCode extension for inline conversion
- npm package publication
- Documentation site

## Contributing

See CONTRIBUTING.md for how to help with any of these items. The most useful contributions right now are comparisons with TradingView output.
