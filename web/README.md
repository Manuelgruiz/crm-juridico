# web — Despacho Virtual (Next.js)

User interface of the legal CRM. Its look borrows the Derecho Virtual identity (warm brown ink,
gold accents, cream paper, Fraunces headlines, uppercase Oswald calls to action) so it feels
familiar to that team.

## Run locally

Create `.env.local` (never commit it; in Vercel, set the same variables in Project Settings):

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon (publishable) key |
| `API_URL` | FastAPI base URL, called only from the Next.js server (default `http://localhost:8000`) |

```bash
npm install
npm run dev                  # http://localhost:3000
```

The API (`../api`) must be running at `API_URL` for the home page to verify the session.

## Deploy on Vercel

The API and the Supabase project come first (see `../DEPLOY.md`). Then create a second Vercel
project from the same repository:

1. **Root Directory:** `web` (Next.js is detected automatically).
2. **Environment variables, before the first build:**

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase publishable key (`sb_publishable_…`) |
   | `API_URL` | Production URL of the API project, without a trailing slash |

   The Content Security Policy is fixed at build time from `NEXT_PUBLIC_SUPABASE_URL`: if it is
   missing, the build warns and browser uploads to Storage are blocked. `NEXT_PUBLIC_*` values are
   inlined at build time, so **redeploy after changing any of them**.
3. **After the first deploy:** set the web URL in the API's `CORS_ORIGINS` (a JSON list) and in
   Supabase *Authentication → URL Configuration* (Site URL and Redirect URLs).
4. **Check:** sign in with the demo user, open a client, and read a document with the AI.

## How it is organised

- `src/proxy.ts`: refreshes the Supabase session cookies and sends signed-out visitors to `/login`.
- `src/app/login/`: email and password sign-in (Server Action) and sign-out.
- `src/app/(app)/`: signed-in area. Its layout holds the header and navigation.
- `src/lib/api.ts`: server-side calls to FastAPI with the user's Bearer token.
- `src/lib/supabase/`: Supabase clients for the server and the browser.
- `src/app/globals.css`: design tokens (`ink-*`, `gold-*`, `paper`) and shared styles.

## Checks

| Command | What it checks |
|---|---|
| `npm run lint` | ESLint |
| `npm run typecheck` | Generates Next route types, then `tsc` |
| `npm test` | Unit tests (Vitest): Markdown safety, date helpers, API error messages, auth guard, storage URL checks |
| `npm run test:e2e` | End-to-end tests (Playwright, desktop and phone) against the production build and `e2e/mock-server.mjs`, an offline stand-in for Supabase Auth and the API: auth guard, login errors, client search and creation, sign-out, security headers, no sideways scrolling on any page |
| `npm run build` | Production build |

First run of the end-to-end tests: `npx playwright install chromium`.

## Security

- Every page except `/login` requires a session (`src/proxy.ts`); the API verifies the token again and Row Level Security isolates each firm.
- Security headers on every response (`next.config.ts`): Content Security Policy (no framing, scripts and connections only to this site and Supabase), `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS; the `X-Powered-By` header is off.
- Signed storage URLs from the API are only followed or uploaded to when they point at the project's Supabase (`src/lib/safe-url.ts`).
- Agent replies are rendered without raw HTML and only link http(s) URLs (`src/components/Markdown.tsx`).
- The AI and the agent only propose changes; nothing is written until the lawyer confirms.
