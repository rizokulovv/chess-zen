# Deploying to Vercel

Chess Zen's frontend is a static single-page app: Vite builds it into `dist/`. The
backend (database, Auth, Realtime, Edge Functions) runs on Supabase, so Vercel only
serves static files. Complete `SUPABASE_SETUP.md` and `GOOGLE_OAUTH_SETUP.md` first if
you want online play. The AI mode works without them.

## 1. Create the Vercel project

Either:
- import the Git repository in the Vercel dashboard (**Add New → Project**), or
- run `npx vercel` from the project folder.

`vercel.json` already configures everything:

| Setting | Value |
| --- | --- |
| Framework | Vite |
| Install | `npm ci` (uses the exact versions in `package-lock.json`) |
| Build | `npm run build` (`tsc -b && vite build`) |
| Output | `dist` |
| SPA routing | Rewrite all paths to `/index.html`. Real files such as `/engine/*` and `/assets/*` are served first. |

Under **Settings → Build and Deployment → Node.js Version**, choose **22.x or newer**
(`package.json` requires Node ≥ 22.22).

## 2. Environment variables

Under **Settings → Environment Variables**, add these for **Production** (and
**Preview**, if previews should support online play):

| Name | Value | Notes |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` | Public |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` (or the legacy anon key) | Public by design; protected by RLS |

These are the **only** variables the frontend uses:
- Vite inlines them at **build time**, so redeploy after changing them;
- leaving them empty produces a working AI-only build;
- **never** add a Supabase secret or service-role key, or the Google Client Secret, to
  Vercel. They would be bundled into public JavaScript. Server-side secrets belong only
  in Supabase (Edge Function secrets and the Auth provider settings).

## 3. Domain and redirect URLs

After adding your domain in **Settings → Domains**, update every allow-list that names
the app's origin:

1. **Supabase → Authentication → URL Configuration**:
   - set **Site URL** to `https://your-domain`;
   - add `https://your-domain/auth/callback` to **Redirect URLs**.
2. **Google Cloud → OAuth client:** add `https://your-domain` to **Authorized JavaScript
   origins**, and your domain to the consent screen's **Authorized domains**.
3. **Edge Function CORS** (recommended):
   ```bash
   npx supabase secrets set ALLOWED_ORIGINS="https://your-domain,http://localhost:5173"
   ```
   Secrets take effect without redeploying the functions.

**Preview deployments.** Each preview has its own URL. To make Google sign-in return to
the preview instead of the Site URL, add a wildcard such as
`https://*-<your-vercel-team>.vercel.app/auth/callback` to Supabase's Redirect URLs. If
`ALLOWED_ORIGINS` is set, also add the preview origins to it, or leave it unset for
preview projects.

## 4. Security headers

`vercel.json` sends these on every response:
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- a restrictive `Permissions-Policy`
- this Content Security Policy:

```
default-src 'self';
script-src 'self' 'wasm-unsafe-eval';        # Stockfish runs as WebAssembly in a worker
worker-src 'self';                           # /engine/stockfish-19-lite-single.js
connect-src 'self' https://*.supabase.co wss://*.supabase.co;   # REST, Functions, Realtime
img-src 'self' data: blob: https://*.googleusercontent.com;     # Google avatars
style-src 'self' 'unsafe-inline';            # style attributes used by the board/animations
font-src 'self' data:;
frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
```

The theme is applied before first paint by `/theme-init.js`, an external file, so no
inline scripts are needed.

**If you use a Supabase custom domain** (e.g. `api.example.com`), add `https://` and
`wss://` entries for it to `connect-src`. Otherwise the browser blocks every API and
Realtime call. Check the browser console for `Content-Security-Policy` violations after
any change.

## 5. Caching

| Path | Cache |
| --- | --- |
| `/assets/*` (hashed JS/CSS/fonts) | `public, max-age=31536000, immutable` |
| `/engine/*` (Stockfish) | `public, max-age=604800` (7 days) |
| Everything else (`index.html`, etc.) | Vercel default (revalidated on each deploy) |

When upgrading Stockfish, give the files a new name, as `stockfish-19-…` already does,
so browsers don't keep a stale cached engine.

## 6. After the first deploy

- [ ] Home page loads in light and dark mode; no CSP errors in the console.
- [ ] **AI mode:** start a game, make a move, and see the engine reply. This also proves
      the worker, WASM and CSP setup.
- [ ] `/licenses`, `/engine/COPYING.txt`, `/engine/SOURCE.md` and
      `/third-party-notices.txt` open. These are required for the GPL-3.0 and MIT/OFL
      notices.
- [ ] Reloading a deep link such as `/play/ai` works (SPA rewrite).
- [ ] **Online:** sign in with Google, see your Chess ID on the dashboard, invite a
      second account, accept, and play a few moves in both browsers.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Online pages say "Onlayn rejim sozlanmagan" ("Online mode is not configured") | The `VITE_SUPABASE_*` variables were missing when the build ran. Add them and **redeploy**. |
| The AI never moves; console shows a CSP error for `wasm` or `worker` | Keep `'wasm-unsafe-eval'` in `script-src` and `worker-src 'self'`. |
| Sign-in ends on the home page instead of the dashboard | `https://your-domain/auth/callback` is missing from Supabase Redirect URLs. |
| Edge Function calls fail with CORS errors | Your origin is not in the `ALLOWED_ORIGINS` function secret. |
| 404 when refreshing a page | `vercel.json` was not deployed with the project. Its `rewrites` entry provides SPA routing. |
