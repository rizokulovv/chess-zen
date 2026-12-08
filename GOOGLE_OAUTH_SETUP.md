# Google OAuth setup

Chess Zen signs users in with Google through **Supabase Auth**. The browser never sees
the Google Client Secret:
1. Supabase redirects the user to Google.
2. Google redirects back to Supabase.
3. Supabase redirects to Chess Zen's `/auth/callback` with a one-time PKCE code.

```
Browser ──► https://<ref>.supabase.co/auth/v1/authorize?provider=google
        ◄── Google consent ──► https://<ref>.supabase.co/auth/v1/callback   (Google → Supabase)
        ◄── https://your-app/auth/callback?code=…&next=/dashboard            (Supabase → app)
```

You need two URLs:
- **Supabase callback:** `https://<ref>.supabase.co/auth/v1/callback`. `<ref>` is your
  project ref, shown in Project Settings → General and in the project URL.
- **App origins:** `http://localhost:5173` for development, plus your production domain,
  such as `https://chess.example.com`.

---

## 1. Google Cloud: consent screen

1. Open <https://console.cloud.google.com/> and create a project, or pick an existing
   one.
2. Go to **Google Auth Platform**. On older consoles this is **APIs & Services → OAuth
   consent screen**.
3. **Branding:**
   - **App name:** `Chess Zen`, or your deployment's name. Do not use another chess
     site's name or logo.
   - **User support email** and **developer contact email:** your own addresses.
   - **Authorized domains:** your production domain (e.g. `example.com`) and
     `supabase.co`.
   - Optional: app home page, privacy policy and terms URLs. Google requires them
     before you can publish the app.
4. **Audience:** choose **External**.
   - While the app is in **Testing**, only the test users you list can sign in.
   - Click **Publish app** when you are ready for everyone.
5. **Data access (scopes):** Chess Zen needs only the default, non-sensitive scopes:
   `openid`, `.../auth/userinfo.email` and `.../auth/userinfo.profile`. Supabase
   requests these automatically, so no verification review is needed for them.

## 2. Google Cloud: OAuth client

1. **Clients → Create client.** On older consoles: **Credentials → Create credentials →
   OAuth client ID**.
2. **Application type:** Web application. **Name:** e.g. `Chess Zen (Supabase)`.
3. **Authorized JavaScript origins:**
   ```
   http://localhost:5173
   https://chess.example.com
   ```
4. **Authorized redirect URIs.** This is the Supabase callback, not the app:
   ```
   https://<ref>.supabase.co/auth/v1/callback
   ```
   When using the local Supabase CLI stack, also add
   `http://127.0.0.1:54321/auth/v1/callback`.
5. Click **Create**, then copy the **Client ID** and **Client Secret**.

> The **Client Secret is a server-side secret.** Paste it only into the Supabase
> dashboard (step 3), or for the local CLI stack into the gitignored `supabase/.env`.
> Never put it in `.env.local`, any `VITE_*` variable, Vercel's frontend env vars,
> source code, issues or chat.

## 3. Supabase: enable the provider

1. In the Supabase dashboard, go to **Authentication → Sign In / Providers → Google**.
2. Turn it on and paste the **Client ID** and **Client Secret**. Save.
3. Turn off the Email provider and anonymous sign-ins. Chess Zen uses Google only.

## 4. Supabase: allowed redirect URLs

In **Authentication → URL Configuration**:

- **Site URL:** `https://chess.example.com`
- **Redirect URLs:** every exact callback the app may use:
  ```
  http://localhost:5173/auth/callback
  https://chess.example.com/auth/callback
  ```
  Optional, for Vercel preview deployments:
  `https://*-<your-vercel-team>.vercel.app/auth/callback`

The app requests `redirectTo = <current origin>/auth/callback?next=<path>`. `next` is
always a same-site path; anything else falls back to `/dashboard`. URLs missing from
this list are replaced by the Site URL, so the sign-in still works but ends on the home
page.

## 5. Local development

- **Hosted Supabase project (simplest):** set `.env.local` as described in
  `SUPABASE_SETUP.md` §2, run `npm run dev`, and sign in at
  <http://localhost:5173/auth>. Steps 2–4 already include the localhost URLs.
- **Local Supabase CLI stack:** create `supabase/.env` (gitignored):
  ```bash
  SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=<client id>
  SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=<client secret>
  ```
  Then run `npx supabase start`. `supabase/config.toml` reads both values with
  `env(...)` and already allows `http://localhost:5173/auth/callback`.

## 6. Verify

1. Open `/auth` and click **Google orqali davom etish** ("Continue with Google").
2. The browser should return to `/auth/callback` and then to the dashboard, with a
   welcome toast.
3. The dashboard shows your name, avatar and a Chess ID like `CH-739281`.
4. Reload the page. You stay signed in: the session persists in `localStorage` under
   `chesszen-auth` and refreshes automatically.
5. Use **Hisobdan chiqish** ("Sign out") in Settings. You are signed out on this
   browser only; other devices stay signed in.

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Google shows `Error 400: redirect_uri_mismatch` | The Google client's redirect URI must be exactly `https://<ref>.supabase.co/auth/v1/callback` (no trailing slash). |
| After Google, you land on the home page instead of the dashboard | `<origin>/auth/callback` is missing from Supabase **Redirect URLs**. |
| `/auth/callback` shows the sign-in error with "Unable to exchange external code" in parentheses | Wrong Client Secret in Supabase, or the secret was rotated in Google Cloud. Paste it again. |
| `/auth/callback` shows the generic sign-in error with no details | Usually the PKCE code exchange failed because sign-in started on a different origin or browser than it finished on (e.g. `127.0.0.1` vs `localhost`). Use the same origin throughout. |
| "Access blocked: app has not completed verification" | The app is in Testing and the account is not a test user. Add the user, or publish the app. |
| Online pages say "Onlayn rejim sozlanmagan" ("Online mode is not configured") | `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` were empty at build time. Set them and rebuild. |

The Google provider configuration in this repository is complete, but it has **not been
exercised against a real Google client or Supabase project**: no credentials were
available while building it. Run the verification above once you have configured
yours.
