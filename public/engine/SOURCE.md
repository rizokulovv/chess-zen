# Stockfish.js — Corresponding Source

The files in this directory are an **unmodified** binary distribution of
**Stockfish.js 19.0.1** ("lite, single-threaded" flavour), licensed under the
**GNU General Public License v3** (see `COPYING.txt` in this directory).

| File | SHA-256 |
| --- | --- |
| `stockfish-19-lite-single.js` | `ccb130d7ff29408531c47d859a49f91d59d4f482d05a53eb1a3231a4f624c91a` |
| `stockfish-19-lite-single.wasm` | `ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de` |

## Where to get the Corresponding Source

- Stockfish.js (engine source, emscripten glue, build scripts — `build.js --single-threaded --lite`):
  <https://github.com/nmrugg/stockfish.js/tree/v19.0.1>
  Release assets: <https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.1>
- Upstream Stockfish: <https://github.com/official-stockfish/Stockfish>
- Embedded NNUE network `nn-61e7af4bb97d` (by Chris Bao / sscg13):
  <https://tests.stockfishchess.org/nns?network_name=nn-61e7af4bb97d>
- npm package these files were extracted from: `stockfish@19.0.1`
  (`npm pack stockfish@19.0.1`, files `bin/stockfish-19-lite-single.{js,wasm}`).

The files are reproduced with `npm run engine:fetch` (see `scripts/fetch-stockfish.mjs`),
which verifies the checksums above.

Chess Zen runs the engine as a separate program inside a Web Worker and talks to it only
through the text-based UCI protocol (`postMessage`).

If any link above stops working, the operator of this deployment will provide the
Corresponding Source on request, as required by GPL-3.0 §6.
