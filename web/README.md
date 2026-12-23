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

## How it is organised

- `src/proxy.ts`: refreshes the Supabase session cookies and sends signed-out visitors to `/login`.
- `src/app/login/`: email and password sign-in (Server Action) and sign-out.
- `src/app/(app)/`: signed-in area. Its layout holds the header and navigation.
- `src/lib/api.ts`: server-side calls to FastAPI with the user's Bearer token.
- `src/lib/supabase/`: Supabase clients for the server and the browser.
- `src/app/globals.css`: design tokens (`ink-*`, `gold-*`, `paper`) and shared styles.

## Checks

`npm run lint` · `npm run typecheck` (generates Next route types first) · `npm run build`
