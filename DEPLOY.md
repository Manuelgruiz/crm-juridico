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
   npx supabase db push --remote --dry-run              # debe listar las 3 migraciones
   npx supabase db push --remote --include-seed         # migraciones + bucket + RLS + despacho y usuario demo
   ```
   Con el CLI 3.x, `db push` y `db reset` apuntan al Supabase **local** por defecto: sin `--remote` no
   llega nada a la nube. Comprueba que la línea `Target:` de la salida nombra tu proyecto, no
   `local stack (127.0.0.1:54322)`.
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

**Recargar la demo** (las fechas son relativas al día del seed; hazlo justo antes de grabar o entregar):
```bash
npx supabase db reset --remote          # borra los datos de la nube y reaplica migraciones + seed
                                        # (la línea "Target:" debe nombrar tu proyecto)
cd api && SUPABASE_URL=… SUPABASE_ANON_KEY=… DATABASE_URL='…:5432/…' uv run python scripts/seed_documents.py
```
No repitas `db push --include-seed` después: el reset ya carga el seed.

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
| `CORS_ORIGINS` | `["https://<dominio-de-la-web>"]` — **tiene que ser una lista JSON**: un texto suelto (`https://…`) hace que la API no arranque. Es defensa en profundidad: el navegador nunca llama a la API directamente, lo hace el servidor de Next |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` |
| `LLM_MODEL` | `openai/gpt-oss-20b` |
| `LLM_API_KEY` | clave de Groq (solo en Vercel, nunca en el repo) |

Comprobación tras desplegar:
```bash
curl https://<api>.vercel.app/api/health                 # {"status":"ok"}
curl -i https://<api>.vercel.app/api/clients             # 401 sin token
```

La web (Root Directory = `web`) se despliega como otro proyecto de Vercel: ver la sección de despliegue
de [`web/README.md`](web/README.md).

## 3. Que Supabase no se pause

El plan Free pausa el proyecto tras 7 días sin actividad. `.github/workflows/keep-alive.yml` se ejecuta
de forma programada: hace login con el usuario demo y llama a `GET /api/deadlines`, que consulta Postgres.

Necesita estos 5 *repository secrets* (GitHub → Settings → Secrets and variables → Actions):

| Nombre | Valor |
|---|---|
| `SUPABASE_URL` | `https://<PROJECT_REF>.supabase.co` |
| `SUPABASE_ANON_KEY` | publishable key |
| `DEMO_EMAIL` | email del usuario demo (no está en el repositorio) |
| `DEMO_PASSWORD` | contraseña del usuario demo |
| `API_URL` | `https://<api>.vercel.app` |

Ojo: en repositorios públicos GitHub **desactiva los workflows programados tras 60 días sin actividad**
en el repo. Si pasa, se reactiva desde la pestaña *Actions* (o con cualquier push).

Comprobado en `api/tests/test_keepalive_contract.py`: `/api/health` responde sin token, `/api/deadlines`
exige token y `CORS_ORIGINS` solo acepta una lista JSON.
