# Plan — CRM jurídico (1 semana, 100 % gratis)

> Tesis: **la IA propone, el código decide.** El agente usa las mismas reglas y permisos
> que la aplicación; los cálculos de plazos son deterministas y testeados; ninguna
> escritura del agente ocurre sin confirmación del abogado, y todo queda registrado.

## Arquitectura

```
web/  Next.js (UI) ──Bearer JWT──▶ api/  FastAPI
                                     ├─ REST: clientes, expedientes, documentos, plazos
                                     ├─ services/  ← única fuente de reglas
                                     └─ agent/     ← herramientas = llamadas a services/
Supabase: Auth · Postgres con RLS por despacho · Storage privado
Gemini API (free tier): function calling + lectura de documentos
```

- La API reenvía el JWT del usuario a Supabase → **RLS se aplica también al agente**.
- Los archivos suben directo del navegador a Storage con URL firmada (evita el límite de 4,5 MB de las funciones de Vercel).
- Sin base vectorial: los documentos de un expediente caben en el contexto largo de Gemini.

## Coste: 0 €

| Pieza | Servicio gratuito | Ojo con |
|---|---|---|
| Web | Vercel Hobby | — |
| API FastAPI | Vercel Hobby (funciones Python, no se duermen) | Timeout de función; respuestas en streaming |
| BD, Auth, archivos | Supabase Free | Se pausa tras 7 días sin uso → cron de GitHub Actions (gratis) |
| IA | Gemini API free tier | Límite de peticiones por minuto; el free tier puede usar datos para entrenar → solo datos ficticios (lo exige la prueba) y se documenta en el README |

## Semana

| Día | Entrega | Hecho cuando |
|---|---|---|
| D1 | Esqueleto: auth JWT en FastAPI (tests), esquema + RLS (test de aislamiento), UI con login, deploy de ambos | Te logueás en producción y `/api/me` responde |
| D2 | Clientes y expedientes: API + pantallas + búsqueda | Crear, editar y buscar sin errores |
| D3 | Documentos (subir, listar, abrir) + datos demo + usuario de prueba | El mínimo de la prueba, completo |
| D4 | Calculadora de plazos procesales (hábiles, agosto, festivos) + lectura IA de documentos | Subís una notificación y te propone el plazo calculado |
| D5 | Agente: buscar, resumir expediente, calcular plazo, crear plazo/tarea con confirmación, registro | Demo del agente sin trucos |
| D6 | Pulido UX, test E2E del flujo principal, keep-alive, README | Alguien ajeno lo usa sin explicación |
| D7 | Margen, vídeo de 3–5 min, entrega | Correo enviado |

## Configuración de la API

Variables de entorno (en Vercel, o en un `api/.env` local que nunca se commitea):
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GEMINI_API_KEY`, `CORS_ORIGINS` (lista JSON).

## Arranque local

```bash
npx supabase start                 # Postgres, Auth y Storage en Docker; aplica migraciones y supabase/seed.sql
npx supabase status -o env         # URLs y claves locales de desarrollo
cd api
export SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=<PUBLISHABLE_KEY> \
       DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
uv run python scripts/seed_documents.py   # sube los PDFs ficticios de demo
uv run uvicorn app.main:app --reload --port 8000
```

Usuario demo: las credenciales no están en el repositorio (variables `DEMO_EMAIL` / `DEMO_PASSWORD`). `npx supabase db reset` vuelve al estado inicial
(después, repetir `seed_documents.py`).

## Comprobaciones

- `cd api && uv run pytest` — autenticación JWT.
- `./supabase/tests/run.sh` — migraciones + aislamiento RLS entre despachos (Postgres local).

## Fuera de alcance (se cuenta en el README como "con más tiempo")

Servidor MCP con las mismas herramientas, facturación, portal del cliente, sincronización
de agenda, LexNET, festivos autonómicos y locales completos.

## Seguimiento

Especificación y tareas: [`odd/tasks/crm-juridico.md`](odd/tasks/crm-juridico.md).
