# Despliegue (API y Supabase)

Todo en planes gratuitos: Supabase Free, Vercel Hobby y Groq (LLM). La API no necesita la
`service_role` key: actúa siempre como el usuario y RLS hace el resto.

## 1. Proyecto de Supabase en la nube

1. En supabase.com crea un proyecto en la región **Central EU (Frankfurt)** (la API se despliega en
   `fra1`, al lado). Guarda la contraseña de la base de datos.
2. **Comprueba las claves JWT asimétricas.** La API solo acepta tokens ES256/RS256 verificados por JWKS:
   ```bash
   curl https://<PROJECT_REF>.supabase.co/auth/v1/.well-known/jwks.json
   ```
   Debe listar una clave (`"alg":"ES256"`). Si sale `{"keys":[]}`, en *Project Settings → JWT Keys*
   migra a "JWT signing keys" y rota a la clave ECC (P-256) antes de seguir.
3. Migraciones y datos de demo (desde la raíz del repo):
   ```bash
   npx supabase login
   npx supabase link --project-ref <PROJECT_REF>        # pide la contraseña de la base de datos
   npx supabase db push --dry-run                       # debe listar las 3 migraciones
   npx supabase db push --include-seed                  # migraciones + bucket + RLS + despacho y usuario demo
   ```
   La migración crea el bucket privado `documents` y sus políticas; no hay que tocar Storage a mano.
4. Documentos de demo (usa el **session pooler, puerto 5432**: el script ejecuta la misma consulta varias
   veces y psycopg la prepara, cosa que el pooler en modo transacción no admite):
   ```bash
   cd api
   SUPABASE_URL=https://<PROJECT_REF>.supabase.co \
   SUPABASE_ANON_KEY=<publishable key> \
   DATABASE_URL='postgresql://postgres.<PROJECT_REF>:<DB_PASSWORD>@<POOLER_HOST>:5432/postgres?sslmode=require' \
   uv run python scripts/seed_documents.py              # debe imprimir 7 "uploaded …"
   ```
   `<POOLER_HOST>` (p. ej. `aws-0-eu-central-1.pooler.supabase.com`) se copia de *Connect* en el dashboard.
5. *Authentication → URL Configuration*: **Site URL** = URL de producción de la web, y añádela también en
   **Redirect URLs**. En *Authentication → Sign In / Providers* desactiva **Allow new users to sign up**
   (solo entra el usuario demo; un usuario nuevo no tendría despacho y vería errores 403).

Las fechas de demo son relativas al día del seed: repite los pasos 3 y 4 (tras `npx supabase db reset
--linked`, que borra todo) justo antes de entregar para que los plazos sigan siendo "próximos".

## 2. API en Vercel

Proyecto de Vercel con **Root Directory = `api`**. Vercel detecta FastAPI (`[tool.vercel] entrypoint =
"app.main:app"`), usa Python 3.13 (`.python-version`) e instala desde `pyproject.toml` + `uv.lock`.
`vercel.json` fija la región `fra1` y 60 s de duración máxima (lectura de documentos y asistente).

Variables de entorno (Production):

| Variable | Valor |
|---|---|
| `SUPABASE_URL` | `https://<PROJECT_REF>.supabase.co` |
| `SUPABASE_ANON_KEY` | publishable key (`sb_publishable_…`) |
| `DATABASE_URL` | `postgresql://postgres.<PROJECT_REF>:<DB_PASSWORD>@<POOLER_HOST>:6543/postgres?sslmode=require` (**transaction pooler, 6543**: conexiones cortas de funciones serverless; la API ya desactiva las sentencias preparadas y solo usa estado local a la transacción) |
| `CORS_ORIGINS` | `["https://<dominio-de-la-web>"]` (lista JSON) |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` |
| `LLM_MODEL` | `openai/gpt-oss-20b` |
| `LLM_API_KEY` | clave de Groq (solo en Vercel, nunca en el repo) |

Comprobación tras desplegar:
```bash
curl https://<api>.vercel.app/api/health                 # {"status":"ok"}
curl -i https://<api>.vercel.app/api/clients             # 401 sin token
```

## 3. Que Supabase no se pause

El plan Free pausa el proyecto tras 7 días sin actividad. Basta con una petición periódica a la base de
datos; por ejemplo, un workflow de GitHub Actions programado (`schedule: cron`) que haga login con el
usuario demo y llame a `GET /api/deadlines`, que consulta Postgres.
