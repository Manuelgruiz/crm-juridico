# CRM jurídico — prueba técnica Derecho Virtual

Legal CRM for small law firms (Despachator-style). Next.js UI + FastAPI backend with an agentic AI,
Supabase (Postgres + RLS, Auth, Storage). Constraints: 100 % free tier, one week of work.

## Specs

- S1 (minimum, PDF): "Acceso con usuario y contraseña."
- S2 (minimum, PDF): "Clientes: crear, editar y buscar fichas."
- S3 (minimum, PDF): "Expedientes o asuntos vinculados a cada cliente."
- S4 (minimum, PDF): "Archivos: subir documentos, guardarlos en su cliente o expediente y volver a encontrarlos y abrirlos."
- S5 (delivery, PDF): "Enlace a la aplicación publicada y funcionando, para que podamos entrar y probarla." / "Un usuario y una contraseña de prueba, con algunos clientes, expedientes y archivos ficticios ya cargados." / "Mantén la aplicación accesible hasta que te demos respuesta."
- S6 (delivery, PDF): "Un README breve: qué has construido, cómo está organizado, qué herramientas de IA has usado y para qué, y qué mejorarías con más tiempo."
- S7 (rules, PDF): "Solo datos ficticios." / "Claves a salvo. Si usas servicios externos, utiliza tus propias claves y no las dejes en el repositorio." / "si una función depende de ello, puedes dejarla simulada e indicarlo."
- S8 (user): "montar la ia agentica y tener un back con fastapi algo que de verdad de valor"
- S9 (user): "la idea es hacerlo todo gratuito y tengo unaa semana en total no un mes"
- S12 (user): "no quiero usar apis de pago ya que esto es una demo técnica" / "ya ahora mismo estaría en local pero luego evidentemente estaría en remoto"
- S10 (PDF, guiding principle): "Preferimos pocas funciones que funcionen bien a muchas a medias."
- S11 (user, web look): "quiero que este inspirada que les resulte familiar https://derechovirtual.org/"

## Tasks

| ID | Day | Specs | Task | Route | Commit |
|----|-----|-------|------|-------|--------|
| T1 | D1 | S1, S7, S8 | Monorepo skeleton: FastAPI with Supabase JWT auth + tests, schema with RLS, PLAN.md | inline | d8727bf |
| T2 | D1 | S1 | Next.js UI skeleton with Supabase login (handed over to the web/ session, see L7) | other session | — |
| T3 | D2 | S2, S3 | Clients and matters: REST API with search, RLS-enforced DB access, tests | inline | 855628b |
| T4 | D3 | S4, S5 | Documents (direct signed upload to Storage, list, open) + seed data + demo user | inline | — |
| T5a | D4 | S8 | Deterministic procedural-deadline calculator (pure Python, tested) + POST /api/deadlines/calculate (rules in L10) | inline (worker unavailable, L11) | 7a6daca |
| T5b | D4 | S8 | Deadlines/tasks/hearings CRUD on matters | inline | see git log |
| T5c | D4 | S8, S12 | AI document reading (structured extraction, proposes deadlines via the calculator), provider-agnostic LLM layer | inline | see git log |
| T6 | D5 | S8 | Agent: tools over the service layer, human confirmation for writes, action log | inline | — |
| T7 | D6 | S5, S6, S10 | UX polish, smoke E2E, keep-alive cron, README | inline | — |
| T8 | D7 | S5 | Deploy web + api on Vercel (free), keep-alive, demo video, delivery | user | — |

## Log

- L1 (user, original request): "Buenas he creado una carpeta llamada derecho-virtual donde tengo la prueba para una entrevista dentro tienes un archivo de prueba quiero que me hagas un plan y una recomendacion de como actuar"
- L2 (user): "algo que me molaria es montar la ia agentica y tener un back con fastapi algo que de verdad de valor como lo ves"
- L3 (user): "claro la idea es hacerlo todo gratuito y tengo unaa semana en total no un mes"
- L4 (decision): FastAPI deployed on Vercel (free, Python functions, no sleeping) instead of Render/Railway. LLM: Gemini API free tier. No vector DB: matter documents fit in Gemini's long context. MCP, invoicing, portal and agenda sync are out of scope.
- L5 (evidence, T1): `uv run pytest` 8 passed (JWT ES256 via JWKS: missing, valid, wrong signature, expired, wrong audience, wrong issuer, malformed). `supabase/tests/run.sh` on local Postgres 14 prints `RLS OK` (cross-firm read/insert/update blocked, cross-firm FK rejected, storage folder isolation, append-only agent log). Docker daemon was not running; Homebrew Postgres used. Writing `.env.example` was blocked by the safety policy; env vars are documented in PLAN.md instead.
- L6 (user): "aun no vamos a hacer el despliegue ahora mismo por ahora todo local"
- L7 (decision, user): another session ("Diseño web del CRM inspirado en Derecho Virtual") was writing web/ concurrently. User chose: that session owns web/; this session owns api/ and supabase/ (and odd/). T2 handed over; T3–T6 here are backend-only and expose a REST contract for web/. The other session was messaged the contract (Bearer Supabase JWT, /api/health, /api/me, upcoming /api/clients, /api/matters, /api/documents, /api/deadlines, /api/agent).
- L8 (evidence, T3): API connects straight to Postgres and, per request, runs `set local role authenticated` + JWT claims in one transaction, so RLS (not query filters) isolates firms. `uv run pytest` 21 passed against a throwaway local Postgres: create/edit/search clients (accent-insensitive, by NIF), duplicate NIF 409, 404s, cross-firm read/edit/link blocked with no rows written, user without firm 403, matter references YYYY/NNNN, matter search by title/client/reference, status validation 422. RLS script still `RLS OK`.
- L9 (user): chose "Supabase local con Docker" for local development (Docker Desktop to be started by the user; `npx supabase start`).
- L10 (decision, T5a rules, from LEC arts. 130, 133 and 135; LRJS art. 43): business-day deadlines count from the day after notification; Saturdays, Sundays, 24 and 31 December, national holidays and every day of August are non-business days; optional regional holidays (only `andalucia` + optional extra local dates supplied by the caller); `august_business: true` disables the August rule for urgent matters; month/year deadlines run date to date (same day number, last day of month if missing) and move to the next business day if they end on a non-business day; the response also reports the "día de gracia" (next business day, until 15:00, art. 135 LEC) and the list of skipped days with reasons. National holidays: 1 Jan, 6 Jan, Good Friday (computed from Easter), 1 May, 15 Aug, 12 Oct, 1 Nov, 6 Dec, 8 Dec, 25 Dec. Andalucía adds 28 Feb and Maundy Thursday. Rules are documented as simplified (no year-specific substitution of holidays falling on Sunday).
- L11 (evidence, T5a): delegation to gentle-ai-worker failed ("Writer bootstrap requires the original safe project root": the session started in ~/Desktop, not in the repo); done inline. `uv run pytest -q` 39 passed: Easter 2027/2028, weekends, Epiphany, Good Friday national vs Maundy Thursday Andalucía, August skipped / august_business, 24 and 31 Dec, extra local holidays, grace day Fri->Mon, months ending on Sunday, 31 Jan + 1 month -> 29 Feb 2028, years, 401 without token, 422 for amount 0 / unknown unit / unknown region / extra field. Fixed a real bug found by the 401 test: JWKS client was built before checking for a token (500 when SUPABASE_URL is unset).
- L12 (user): "no hace falta que hagamos el despliegue aun" (deployment stays in T8).
- L13 (evidence, T5b): `uv run pytest -q` 44 passed: create/list deadlines ordered by due date with `until`/`matter_id`/`status` filters, mark done, unknown matter 404 with no rows written, cross-firm list/edit/link blocked, blank title and unknown kind 422.
- L14 (user): "recuerda la pagina web del crm quiero que este inspirada que les resulte familiar https://derechovirtual.org/" -> S11 added; applies to T2 (web skeleton) and T7 (polish). Visual identity extraction pending.
- L15 (decision, S12): one OpenAI-compatible LLM client selected by env (`LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`). Local: LM Studio at http://localhost:1234/v1 with `openai/gpt-oss-20b` (verified: returned a correct `calculate_deadline` tool call, finish_reason tool_calls). Remote later: Gemini free tier (OpenAI-compatible endpoint) with Groq free as fallback. Without a provider the AI features must degrade gracefully (simulated mode, stated in README). The LLM never computes dates: it extracts data and calls tools.
- L16 (evidence, T4): `npx supabase start` (CLI 3.8, Postgres 17) applied both migrations and supabase/seed.sql; local tokens are ES256 via JWKS (accepted unchanged). `scripts/seed_documents.py` uploaded 7 fictitious PDFs after fixing non-ASCII storage keys (Storage rejects accents; script now reuses safe_file_name). Live smoke with uvicorn against local Supabase: /api/me ok, 401 without token, search 'navarro', 8 matters, pending deadlines, document search 'cedula', signed download 200 application/pdf, register before upload 409, signed upload 200, register 201 with size/type from Storage, document listed on its client. uvicorn was missing from dependencies (added).
- L17 (evidence, T5c): POST /api/documents/{id}/read. 65 tests passed (fake LLM + fake storage): extraction, deadline computed by the calculator not the model, nothing saved until confirmed, provider down / invalid JSON fields / invalid date / invalid unit -> 502 with nothing stored, images 422, cross-firm 404, unparseable key dates dropped, dates detected by code are in the prompt, a deadline whose notification date is not in the document is not proposed. Live with LM Studio gpt-oss-20b + local Supabase on 4 demo PDFs (2.7-4.6 s each): diligencia -> 10 business days from 2026-12-15 -> due 2027-01-04 (verified by hand: skips weekends, 24/25/31 Dec, 1 Jan), grace 2027-01-05; cédula/carta/denuncia -> no deadline; proposal confirmed via POST /api/deadlines (201). Root causes fixed on the way: (a) one empty key date invalidated the whole reading; (b) grammar-constrained json_schema with anyOf made gpt-oss drop the deadline and once loop until timeout (180 s x2 retries); now JSON is requested in the prompt, dd/mm/yyyy dates are normalised by code and offered to the model, max_tokens bounds output, single 120 s attempt.
