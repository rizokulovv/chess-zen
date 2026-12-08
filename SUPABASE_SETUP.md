# Supabase setup

Online play needs Supabase for:
- Google sign-in;
- player profiles and Chess IDs;
- invitations;
- authoritative game state;
- Realtime updates.

Playing against the computer works without any of this. If the two `VITE_SUPABASE_*`
variables are empty, the online pages show a "not configured" notice instead of failing.

This guide sets up a **hosted** Supabase project. Local development with the Supabase
CLI is covered at the end.

**Contents of `supabase/`**

| Path | Purpose |
| --- | --- |
| `migrations/20261208000100_schema.sql` | Tables `profiles`, `games`, `game_invitations`, `game_moves`, `private.rate_limits`; triggers that make Chess IDs immutable and moves append-only |
| `migrations/20261208000200_profiles.sql` | Profile + unique Chess ID (`CH-123456`) created automatically on first sign-in; `ensure_profile()` fallback |
| `migrations/20261208000300_rls.sql` | RLS on every table, column-level grants, `get_my_stats()` |
| `migrations/20261208000400_game_rpc.sql` | Atomic, service-role-only RPCs: invitations, moves (revision check), resign, draw, rematch, rate limiting |
| `migrations/20261208000500_realtime.sql` | Adds `games` and `game_invitations` to the Realtime publication; authorises the private `game:<id>` / `user:<id>` channels |
| `functions/*` | Edge Functions: `lookup-player`, `send-invitation`, `respond-invitation`, `submit-move`, `resign-game`, `draw-offer`, `rematch` |
| `config.toml` | CLI config (local stack + `verify_jwt` settings used on deploy) |

---

## 1. Create the project

1. Sign in at <https://supabase.com/dashboard> and create a new project. Pick the region
   closest to most of your players, because every move goes through an Edge Function.
2. Note the **project ref**, the `<ref>` part of `https://<ref>.supabase.co`.

## 2. Frontend keys

In **Project Settings → API Keys**, copy:

- the **Project URL** → `VITE_SUPABASE_URL`
- the **publishable key** (`sb_publishable_…`) → `VITE_SUPABASE_PUBLISHABLE_KEY`. The
  legacy `anon` key also works.

Put them in `.env.local` for local development:

```bash
cp .env.example .env.local
# then fill in the two values
```

Put them in Vercel's environment variables for production (see
`VERCEL_DEPLOYMENT.md`).

> **Never** put a secret key (`sb_secret_…`) or the legacy `service_role` key in any
> `VITE_*` variable, in `.env.local`, or in the repository. Vite embeds every `VITE_*`
> value in the public JavaScript bundle. The secret key is only ever read inside Edge
> Functions (step 4).

## 3. Apply the database migrations

Use the Supabase CLI through `npx`; it does not need a global install:

```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push
```

`db push` applies the five migrations in order. To check the result, open
**Database → Tables** and confirm that the four public tables exist with RLS enabled.
You can also run this in the SQL editor:

```sql
select tablename from pg_publication_tables where pubname = 'supabase_realtime';
-- expected: games, game_invitations
```

If you prefer not to use the CLI, paste each migration file, in filename order, into the
SQL editor and run it.

## 4. Deploy the Edge Functions

```bash
npx supabase functions deploy
```

This deploys all seven functions. The `_shared` folder is code that the functions
import; it is not a function itself. `config.toml` sets `verify_jwt = false` for each
function on purpose:
- every function verifies the caller's access token itself with `auth.getClaims()`
  (`supabase/functions/_shared/supabase.ts`);
- `auth.getClaims()` works with both legacy and asymmetric JWT signing keys, whereas
  the platform-level check does not survive signing-key rotation;
- requests without a valid user token get `401`.

### Function secrets

The platform injects these automatically. **Do not set them yourself:**

| Variable | Used for |
| --- | --- |
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SECRET_KEYS` (new API keys) or `SUPABASE_SERVICE_ROLE_KEY` (legacy) | Server-side client that calls the service-role-only RPCs |

Optional secrets:

```bash
# Recommended in production: restrict browser CORS to your own origins
npx supabase secrets set ALLOWED_ORIGINS="https://chess.example.com,http://localhost:5173"

# Only if neither injected key is available in your project:
# create a secret key under Project Settings → API Keys and set it explicitly
npx supabase secrets set SUPABASE_SECRET_KEY="<paste it here — never commit it>"
```

If `ALLOWED_ORIGINS` is empty, functions answer with `Access-Control-Allow-Origin: *`.
That is safe because requests are authorised by bearer tokens, not cookies, but
restricting it is better hygiene.

Each function has a per-user rate limit (fixed 60-second window), enforced in Postgres:

| Function | Limit / min | Function | Limit / min |
| --- | --- | --- | --- |
| `lookup-player` | 30 | `submit-move` | 120 |
| `send-invitation` | 10 | `resign-game` | 10 |
| `respond-invitation` | 30 | `draw-offer` | 20 |
| `rematch` | 20 | | |

## 5. Authentication

1. **Google provider.** Follow `GOOGLE_OAUTH_SETUP.md`, then enable Google under
   **Authentication → Sign In / Providers** with the Client ID and Client Secret. The
   Client Secret is stored by Supabase Auth only.
2. **Disable sign-up methods you don't use.** Chess Zen signs in with Google only. Under
   **Sign In / Providers**, turn off Email (and anonymous sign-ins) so nobody can create
   accounts another way.
3. **URL configuration** (**Authentication → URL Configuration**):
   - **Site URL:** your production URL, e.g. `https://chess.example.com`
   - **Redirect URLs:** add every origin the app runs on, with the `/auth/callback`
     path:
     ```
     http://localhost:5173/auth/callback
     https://chess.example.com/auth/callback
     https://*-<your-vercel-team>.vercel.app/auth/callback   # optional: preview deployments
     ```
   The app sends users to `<origin>/auth/callback?next=…`. If that URL is not on the
   list, Supabase falls back to the Site URL and the user lands on the home page
   instead of where they started.

Profiles are created by the `on_auth_user_created` trigger on first sign-in. Each user
receives a random, unique, immutable Chess ID such as `CH-739281`. The username defaults
to the Google display name and can be changed in Settings. The email address is never
copied into `public.profiles`.

## 6. Realtime

The migrations already:
- publish `games` and `game_invitations` to `supabase_realtime`;
- authorise private channels through RLS on `realtime.messages`:
  - `game:<uuid>` — the two participants only;
  - `user:<uuid>` — the owner only.

In **Realtime → Settings**, switch **off** "Allow public access". Every channel the app
opens is private, so this blocks unauthorised public channels without affecting Chess
Zen.

Postgres Changes respect the tables' RLS `SELECT` policies, so a subscriber only
receives rows they can read. If Realtime drops, the client falls back to polling:
- every 4 seconds in a game;
- every 15 seconds for invitations.

## 7. Optional: scheduled invitation clean-up

Invitations expire after 2 minutes. No scheduler is needed:
- clients hide anything past `expires_at`;
- responding to an expired invitation returns `invitation_expired`;
- stale rows are marked `expired` lazily whenever either player sends a new invitation.

To also mark them in the background, enable the `pg_cron` extension (**Database →
Extensions**) and run:

```sql
select cron.schedule(
  'chesszen-expire-invitations',
  '* * * * *',
  $$select public.expire_stale_invitations()$$
);
```

## 8. Smoke test after setup

1. `npm run dev`, open <http://localhost:5173>, and sign in with Google. The dashboard
   shows your Chess ID, and **Table Editor → profiles** has your row.
2. In a second browser profile, or a private window, sign in with another Google
   account. Copy its Chess ID and invite it from the first account.
3. Accept the invitation. Both windows should open the same game, with random colours.
   Then play a few moves, offer a draw, resign, and request a rematch.
4. If something fails, check **Edge Functions → Logs** and the browser console. Every
   error has a stable code, such as `not_your_turn`, `revision_conflict` or
   `rate_limited`.

## Security model, in brief

- Browsers can **read only** their own invitations and games and the profiles related to
  them. They can **update only** their own `username`, which is enforced by RLS plus a
  column-level grant.
- Clients can never insert or update invitations, games or moves directly. Every write
  goes through an Edge Function, which:
  1. authenticates the caller;
  2. rate-limits the request;
  3. validates the input;
  4. checks the move with chess.js on the server;
  5. calls a `service_role`-only RPC that locks the row and checks the expected
     revision/ply, so concurrent or replayed moves are rejected.
- `lookup-player` finds players by exact Chess ID only and returns their Chess ID,
  username, avatar and an `isSelf` flag. It never returns email addresses or internal
  user ids.
- `private.*` is not exposed through the Data API (`config.toml` → `[api].schemas`).

## Local development with the Supabase CLI (optional)

This needs Docker.

```bash
npx supabase start                      # local Postgres, Auth, Realtime, Studio
npx supabase status                     # prints the local API URL and publishable key
npx supabase functions serve            # serves the Edge Functions locally
```

- Point `.env.local` at the local stack (`http://127.0.0.1:54321` plus the local
  publishable key).
- For Google sign-in locally, put `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and
  `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` in `supabase/.env`. That file is gitignored and
  read by `config.toml`.
- Add `http://127.0.0.1:54321/auth/v1/callback` to the Google client's redirect URIs.

## Tests for the database layer

`npm run test:db` runs the migrations against an in-process Postgres (PGlite), using a
small stub of Supabase's `auth`, `realtime` and role setup (`tests/db/supabase-stub.sql`).
It checks:
- RLS isolation;
- column grants;
- RPC rules (turns, revisions, draws, rematches, invitations, expiry, rate limits);
- Realtime channel authorisation.

It does not need Docker or credentials. Because it is an emulation, it does not replace
the smoke test above against a real project.
