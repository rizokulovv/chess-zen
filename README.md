# Chess Zen

Calm, modern chess in the browser. Play the Stockfish engine on five difficulty levels,
or challenge a friend in real time using their Chess ID. The interface is in Uzbek
(Latin script) and structured for adding more languages.

- **Against the computer:**
  - Stockfish 19 runs locally in a Web Worker, with five levels from Beginner to Master
    and no timer ("relax mode").
  - Play white, black or a random colour.
  - Undo, hints, restart and resign; resuming after a reload; local game history with
    PGN export.
- **With friends:**
  - Google sign-in gives every player a unique Chess ID such as `CH-739281`. Exact-ID
    lookup never exposes email addresses.
  - Invitations expire after two minutes and are accepted or declined in real time.
  - Colours are random. Moves are validated on the server.
  - Presence, reconnection, draw offers, resignation, rematches and PGN download.
- **Everywhere:**
  - drag-and-drop or click-to-move, keyboard move entry, and highlights for the last
    move, check and legal moves;
  - promotion picker, move list and captured pieces;
  - dark and light themes, board and piece themes, synthesised sounds;
  - reduced-motion support and a mobile-first layout.

## Quick start

Requires Node.js 22.22 or newer.

```bash
npm ci
npm run dev            # http://localhost:5173
```

That is enough for the AI mode. To enable online play:

```bash
cp .env.example .env.local   # then fill in VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
```

Then follow [SUPABASE_SETUP.md](SUPABASE_SETUP.md) and
[GOOGLE_OAUTH_SETUP.md](GOOGLE_OAUTH_SETUP.md). If the variables are empty, the online
pages show a clear "not configured" notice and everything else keeps working.

| Variable | Where it comes from | Public? |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Supabase → Project Settings → API Keys | Yes |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Same page, the `sb_publishable_…` key | Yes (protected by RLS) |

No other variable is read by the frontend. The Supabase secret key and the Google
Client Secret are **server-side only**:
- the secret key lives in Edge Function environment variables;
- the Google Client Secret lives in Supabase Auth settings.

Neither belongs in this repository or any `VITE_*` variable.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check (`tsc -b`) and production build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` / `npm run lint` | TypeScript project check / ESLint |
| `npm test` | All tests: unit, component, database and real-engine integration |
| `npm run test:db` | Database tests only (migrations + RLS on in-process Postgres) |
| `npm run check:functions` | Type-check the Supabase Edge Functions with Deno |
| `npm run verify` | typecheck + lint + test + build |
| `npm run engine:fetch` | Re-download the vendored Stockfish files and verify their checksums |
| `npm run licenses` | Audit runtime dependency licenses (`-- --notices` regenerates `public/third-party-notices.txt`) |

## Architecture

```
Browser (React SPA, static on Vercel)
 ├─ AI mode ─────────► Web Worker: Stockfish.js 19 (WASM, UCI over postMessage)
 │                     game state + history in localStorage
 └─ Online mode
     ├─ reads ───────► Supabase Postgres (RLS: players see only their own games/invites)
     ├─ realtime ────► private channels  game:<id> (moves + presence), user:<id> (invites)
     └─ writes ──────► Edge Functions ──► service-role RPCs (row lock + revision check)
                       lookup-player · send-invitation · respond-invitation · submit-move
                       resign-game · draw-offer · rematch
```

- **Server-authoritative games.** Clients cannot write to `games`, `game_moves` or
  `game_invitations`. Each Edge Function:
  1. verifies the user's JWT;
  2. applies a per-user rate limit;
  3. validates the input;
  4. replays the game with chess.js to check the move;
  5. commits through an RPC that locks the row and compares the client's expected ply
     with the stored revision. Stale or duplicate moves are rejected and the client
     resyncs.
- **Responsive online play.** Moves are applied optimistically and confirmed by the
  server. Realtime updates are ordered by revision. Polling takes over if the Realtime
  connection drops.
- **No online take-backs.** Undo exists only in the AI mode. An online move can't be
  taken back unilaterally.

```
src/
  app/           router, root layout, route error boundary
  pages/         one file per route (landing, auth, dashboard, play, AI, friends, online game, history, review, settings, licenses)
  components/    board/ (ZenBoard, move list, dialogs), layout/ (navbar, footer), ui/ (button, modal, toast, …)
  features/      ai/ (game state, engine hook), auth/ (provider, route guard), online/ (game sync, invitations), settings/
  lib/           chess/ (rules helpers, themes, sounds), stockfish/ (worker client, UCI, levels), supabase/ (browser client)
  services/      Supabase queries, Edge Function client, error messages
  i18n/          uz.ts dictionary + provider (add en.ts to translate)
supabase/
  migrations/    schema, profiles + Chess IDs, RLS, game RPCs, Realtime authorisation
  functions/     the seven Edge Functions + _shared (HTTP pipeline, validation, game logic)
public/engine/   Stockfish.js (unmodified) + COPYING.txt + SOURCE.md
tests/           unit/, components/, db/, integration/
```

## Tests

`npm test` runs Vitest across four groups:

| Folder | Covers |
| --- | --- |
| `tests/unit` | Chess rules and helpers, server move validation shared with the Edge Functions, UCI parsing and engine lifecycle (mock worker), AI game state/undo/persistence, Chess ID parity, date formatting, preferences, online reconciliation, the Edge Function client and error mapping |
| `tests/components` | Auth provider (session restore, profile fallback, local sign-out, expiry notice, OAuth redirect), protected routes, Supabase client config, modal/confirm-dialog focus handling, radio-group keyboard support |
| `tests/db` | All migrations on PGlite with a Supabase auth/realtime stub. Covers RLS isolation, column grants, Chess ID immutability, invitations (duplicates, self-invites, expiry, recipient-only responses), turn and revision checks, draws, resignations, rematches, rate limits and private-channel authorisation |
| `tests/integration` | The real Stockfish WASM engine in Node: legal replies at every level, mate-in-one, promotion |

These tests do **not** cover hosted Supabase (Auth, Realtime and Edge Functions on the
platform) or Google OAuth, which need real credentials. Use the smoke test in
[SUPABASE_SETUP.md](SUPABASE_SETUP.md#8-smoke-test-after-setup) after configuring a
project.

## Deployment and documentation

- [SUPABASE_SETUP.md](SUPABASE_SETUP.md): database, Edge Functions, Auth, Realtime
- [GOOGLE_OAUTH_SETUP.md](GOOGLE_OAUTH_SETUP.md): Google Cloud OAuth client and
  Supabase provider
- [VERCEL_DEPLOYMENT.md](VERCEL_DEPLOYMENT.md): hosting, env vars, CSP and headers
- [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md): Stockfish (GPL-3.0) compliance
  and dependency licenses

## Licensing

Stockfish is free software under the **GNU GPL v3**. Chess Zen ships it unmodified as a
separate program that it talks to over UCI. The license text, Corresponding Source
pointers and the operator's obligations are in
[THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md). The same information is in the app
at `/licenses`.

All other runtime dependencies use permissive licenses (MIT, BSD-2-Clause, ISC, 0BSD,
OFL-1.1). Their full notices are served at `/third-party-notices.txt`.

The repository does not yet include a license for Chess Zen's own code. Choose one
before publishing the source.

## Known limitations

- Online play has no clocks; games are untimed by design ("relax mode").
- The AI difficulty levels use Stockfish's Skill Level and search limits. They are not
  calibrated Elo ratings.
- Players can be found only by exact Chess ID. There is no friends list, chat or
  matchmaking.
- The drag-and-drop screen-reader instructions come from the board library and are in
  English. Keyboard move entry ("e4", "Nf3") is the fully accessible way to play.
- Only Uzbek (Latin) is translated. Adding a language means adding a dictionary to
  `src/i18n/`.
