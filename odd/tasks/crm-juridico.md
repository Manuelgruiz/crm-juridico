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
- S10 (PDF, guiding principle): "Preferimos pocas funciones que funcionen bien a muchas a medias."
- S11 (user, web look): "quiero que este inspirada que les resulte familiar https://derechovirtual.org/"

## Tasks

| ID | Day | Specs | Task | Route | Commit |
|----|-----|-------|------|-------|--------|
| T1 | D1 | S1, S7, S8 | Monorepo skeleton: FastAPI with Supabase JWT auth + tests, schema with RLS, PLAN.md | inline | — |
| T2 | D1 | S1, S5 | Next.js UI skeleton with Supabase login; deploy web + api on Vercel (free) | inline | — |
| T3 | D2 | S2, S3 | Clients and matters: API + UI, search | inline | — |
| T4 | D3 | S4, S5 | Documents (direct signed upload to Storage, list, open) + seed data + demo user | inline | — |
| T5 | D4 | S8 | Deterministic procedural-deadline calculator (tested) + AI document reading (structured extraction) | inline | — |
| T6 | D5 | S8 | Agent: tools over the service layer, human confirmation for writes, action log | inline | — |
| T7 | D6 | S5, S6, S10 | UX polish, smoke E2E, keep-alive cron, README | inline | — |
| T8 | D7 | S5 | Buffer, demo video, delivery | user | — |

## Log

- L1 (user, original request): "Buenas he creado una carpeta llamada derecho-virtual donde tengo la prueba para una entrevista dentro tienes un archivo de prueba quiero que me hagas un plan y una recomendacion de como actuar"
- L2 (user): "algo que me molaria es montar la ia agentica y tener un back con fastapi algo que de verdad de valor como lo ves"
- L3 (user): "claro la idea es hacerlo todo gratuito y tengo unaa semana en total no un mes"
- L4 (decision): FastAPI deployed on Vercel (free, Python functions, no sleeping) instead of Render/Railway. LLM: Gemini API free tier. No vector DB: matter documents fit in Gemini's long context. MCP, invoicing, portal and agenda sync are out of scope.
- L5 (user): "recuerda la pagina web del crm quiero que este inspirada que les resulte familiar https://derechovirtual.org/" -> S11 added; applies to T2 (web skeleton) and T7 (polish). Visual identity extraction pending.
