# Third-party licenses

Chess Zen's own source code is not covered by this file. This file lists the third-party
software and assets that the deployed web app **distributes to browsers**, explains how
each license is complied with, and states what an operator must keep doing when
deploying Chess Zen.

| What ships | License | Where the notice lives in the deployed app |
| --- | --- | --- |
| Stockfish.js 19.0.1 engine (`public/engine/`) | GPL-3.0 | `/engine/COPYING.txt`, `/engine/SOURCE.md`, `/licenses` page |
| npm runtime packages (bundled JS) | MIT, BSD-2-Clause, ISC, 0BSD | `/third-party-notices.txt`, `/licenses` page |
| Fraunces and Manrope fonts | SIL OFL 1.1 | `/third-party-notices.txt`, `/licenses` page |
| Chess piece artwork ("Klassik", "Fil suyagi", "Gilos" sets) | MIT (part of react-chessboard) | `/third-party-notices.txt` |

Development-only tools (Vite, TypeScript, ESLint, Vitest, Testing Library, PGlite,
Tailwind CSS compiler, etc.) are not shipped to users. Their licenses apply to the
repository's tooling, not to the deployed app.

---

## 1. Stockfish (GPL-3.0)

**Component:** Stockfish.js 19.0.1, "lite, single-threaded" build, by Nathan Rugg and the
Stockfish developers (upstream engine by the Stockfish team). It embeds the NNUE network
`nn-61e7af4bb97d`.

**Files distributed (unmodified):**

| File | SHA-256 |
| --- | --- |
| `public/engine/stockfish-19-lite-single.js` | `ccb130d7ff29408531c47d859a49f91d59d4f482d05a53eb1a3231a4f624c91a` |
| `public/engine/stockfish-19-lite-single.wasm` | `ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de` |
| `public/engine/COPYING.txt` | Full GPL-3.0 text, copied from the package |

They come byte-for-byte from the npm package `stockfish@19.0.1`.
`npm run engine:fetch` (`scripts/fetch-stockfish.mjs`) downloads them again and verifies
the checksums.

### How the GPL-3.0 obligations are met

1. **License text.** The complete GPL-3.0 is distributed next to the engine at
   `/engine/COPYING.txt` and linked from the in-app `/licenses` page.
2. **Notice.** The `/licenses` page says that the computer opponent is Stockfish.js,
   licensed under GPL-3.0 and distributed unmodified.
3. **Corresponding Source (GPL-3.0 §6).** `/engine/SOURCE.md` names the exact release and
   links to its complete source and build scripts:
   - Stockfish.js v19.0.1: <https://github.com/nmrugg/stockfish.js/tree/v19.0.1>
   - Release assets: <https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.1>
   - Upstream Stockfish: <https://github.com/official-stockfish/Stockfish>
   - The NNUE network: <https://tests.stockfishchess.org/nns?network_name=nn-61e7af4bb97d>

   Because Chess Zen points to source hosted by a third party, `SOURCE.md` also commits
   the operator to providing the source on request if those links ever disappear
   (GPL-3.0 §6(d)). **Operators should keep a copy** of the `stockfish.js` v19.0.1
   source archive so they can honour that commitment.
4. **No modification, no additional restrictions.** The engine files are not altered,
   minified or bundled. They are served as static files, and the app adds no terms that
   restrict users' GPL rights.

### Relationship between Chess Zen and Stockfish

Stockfish runs as a separate program in a dedicated Web Worker
(`src/lib/stockfish/engine.ts`). Chess Zen communicates with it only by exchanging UCI
text commands (`postMessage`), the same protocol any chess GUI uses with any engine.
Chess Zen does not link against, import or compile Stockfish code. The engine is
therefore distributed alongside Chess Zen as a separate work ("aggregate", GPL-3.0 §5),
and Chess Zen's own code is not required to be GPL-licensed.

This is the project's engineering assessment, not legal advice. If your legal review
reaches a different conclusion, the simplest alternative is to release Chess Zen itself
under GPL-3.0 (all other dependencies are GPL-compatible). Another option is to remove
the engine and offer only online play.

### When upgrading the engine

Update `VERSION` and checksums in `scripts/fetch-stockfish.mjs`, run
`npm run engine:fetch`, then update `public/engine/SOURCE.md`, `ENGINE_URL` in
`src/lib/stockfish/engine.ts`, the links on the `/licenses` page and this file.

---

## 2. npm runtime packages

These are the packages in the production dependency tree (`package-lock.json`), which
Vite bundles into `dist/assets/*.js`. The bundler strips license comments, so the full
license texts and copyright notices required by these licenses are shipped separately in
**`public/third-party-notices.txt`** (served at `/third-party-notices.txt` and linked
from `/licenses`).

| Package | Version | License |
| --- | --- | --- |
| `@dnd-kit/accessibility` | 3.1.1 | MIT |
| `@dnd-kit/core` | 6.3.1 | MIT |
| `@dnd-kit/modifiers` | 9.0.0 | MIT |
| `@dnd-kit/utilities` | 3.2.2 | MIT |
| `@fontsource-variable/fraunces` | 5.3.1 | OFL-1.1 |
| `@fontsource-variable/manrope` | 5.3.2 | OFL-1.1 |
| `@remix-run/route-pattern` | 0.22.1 | MIT |
| `@supabase/auth-js` | 2.120.0 | MIT |
| `@supabase/functions-js` | 2.120.0 | MIT |
| `@supabase/phoenix` | 0.4.5 | MIT |
| `@supabase/postgrest-js` | 2.120.0 | MIT |
| `@supabase/realtime-js` | 2.120.0 | MIT |
| `@supabase/storage-js` | 2.120.0 | MIT |
| `@supabase/supabase-js` | 2.120.0 | MIT |
| `chess.js` | 1.4.0 | BSD-2-Clause |
| `cookie-es` | 3.1.1 | MIT |
| `iceberg-js` | 0.8.1 | MIT |
| `lucide-react` | 1.89.0 | ISC |
| `react` | 19.3.1 | MIT |
| `react-chessboard` | 5.12.4 | MIT |
| `react-dom` | 19.3.1 | MIT |
| `react-router` | 8.5.3 | MIT |
| `scheduler` | 0.28.0 | MIT |
| `tslib` | 2.8.1 | 0BSD |

All of these licenses are permissive and GPL-compatible.

**Keeping this list current.** After any dependency change, run:

```bash
npm run licenses                  # lists runtime licenses; fails on anything not allow-listed
npm run licenses -- --notices     # regenerates public/third-party-notices.txt
npm run licenses -- --markdown    # prints the table above
```

The allow-list (MIT, ISC, BSD-2/3-Clause, 0BSD, Apache-2.0, OFL-1.1) lives in
`scripts/list-licenses.mjs`. A package with any other license, or with no license, fails
the check and needs a manual review before it ships.

---

## 3. Fonts (SIL Open Font License 1.1)

- **Fraunces**: Copyright 2020 The Fraunces Project Authors
  (<https://github.com/undercasetype/Fraunces>)
- **Manrope**: Copyright 2019 The Manrope Project Authors
  (<https://github.com/googlefonts/manrope>)

The fonts are bundled unmodified from the `@fontsource-variable/*` packages as `.woff2`
files. The OFL permits bundling fonts with software provided the license and copyright
notice travel with them. Both are included in `/third-party-notices.txt`. The fonts are
not sold on their own, and their Reserved Font Names are not used for any modified
version.

---

## 4. Chess pieces and other artwork

- **Chess pieces:**
  - The default **"Nafis"** set is rendered images (`src/assets/pieces/staunton/*.webp`)
    of Chess Zen's own 3D models of the traditional Staunton pattern, a 19th-century
    design in general use (`design/staunton-render/`). three.js (MIT) is used only offline
    to render them; it is not shipped.
  - The **"Zamonaviy"** (modern) and **"Hajmli"** (volume) sets are original vector artwork
    drawn for Chess Zen (`src/lib/chess/pieces.tsx`, `src/lib/chess/VolumePiece.tsx`).
  - These sets need no third-party notice.
  - The **"Klassik"** set is the vector pieces bundled with `react-chessboard` (MIT, © 2022
    Ryan Gregory). **"Fil suyagi"** and **"Gilos"** re-colour those same pieces at runtime.
  - No other piece artwork is included.
- **Icons:** Lucide (ISC).
- **Chess Zen logo, colour palette and illustrations:** original to this project. No
  Chess.com or Lichess branding, artwork or sounds are used.
- **Sounds:** synthesised at runtime with the Web Audio API (`src/lib/chess/sounds.ts`).
  No audio files are distributed.

---

## 5. Server-side code

The Supabase Edge Functions import `@supabase/supabase-js` (MIT) and `chess.js`
(BSD-2-Clause) through `npm:` specifiers. They run on the operator's Supabase project and
are not distributed to end users.
