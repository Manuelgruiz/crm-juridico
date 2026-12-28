# CRM jurídico — prueba técnica para Derecho Virtual

Aplicación para que un despacho pequeño gestione **clientes, expedientes, documentos y plazos**,
con una IA que **lee documentos, propone plazos y responde preguntas citando el BOE**.
Inspirada en Despachator. Todos los datos son ficticios.

**Aplicación:** https://crm-juridico-web-gold.vercel.app
**Acceso de prueba:** `demo@example.invalid` / `***REMOVED***`
(despacho "Martín & Vega Abogados", 7 clientes, 8 expedientes, plazos y 7 documentos).
**API:** https://crm-juridico-api-nine.vercel.app · **Código:** https://github.com/Manuelgruiz/crm-juridico

## Qué hace

| Función | Para qué le sirve al abogado |
|---|---|
| Clientes | Crear, editar y buscar fichas (sin tildes, por nombre, NIF, email o teléfono) |
| Expedientes | Cada asunto con su cliente, numeración `2026/0001`, juzgado, autos, contraria y estado |
| Documentos | Subirlos a un cliente o expediente, buscarlos y abrirlos |
| Plazos y agenda | Plazos procesales, tareas y señalamientos con "faltan N días" |
| **Calculadora procesal** | Días hábiles: fines de semana, festivos, 24 y 31 de diciembre, agosto, día de gracia; enlaza a los arts. 130, 133 y 135 LEC |
| **Lectura con IA** | Resumen, partes, fechas, leyes citadas y **plazo propuesto** de una notificación |
| **Fuentes oficiales** | Texto vigente del artículo citado, directamente del BOE, al lado del documento |
| **Asistente** | Preguntas sobre plazos, expedientes y normas; propone acciones que tú confirmas |

## La idea central: la IA propone, el código decide

- **El modelo nunca calcula fechas.** Extrae "notificado el 15/12/2026, diez días hábiles" y el cálculo
  lo hace un calendario procesal determinista con tests.
- **El modelo nunca escribe.** Crear un plazo o cerrar un expediente queda como *propuesta* hasta que
  el abogado la confirma. Cada propuesta y decisión queda en un registro inmutable.
- **El modelo no recita leyes de memoria.** Cita el texto vigente desde la API de datos abiertos del BOE,
  con su enlace oficial.
- **Solo se propone un plazo si su fecha aparece en el documento.** Las fechas las detecta el código.

## Cómo está organizado

```
web/        Next.js 16 (interfaz)          ──Bearer JWT──▶  api/  FastAPI (Python 3.12)
api/app/    routers/ → services/ ← agent (las herramientas del asistente llaman a los mismos servicios)
supabase/   migraciones, RLS, seed           Postgres + Auth + Storage (Supabase)
odd/        especificación y registro de decisiones del desarrollo
```

- **Aislamiento entre despachos en la base de datos (RLS).** La API abre cada petición como el usuario
  (`set local role authenticated` y sus claims), así que ni un error en una consulta ni el agente pueden
  ver datos de otro despacho. Hay un test que lo demuestra.
- **Archivos privados.** Se suben directamente a Storage con URL firmada, en una carpeta por despacho, y
  se abren con enlaces que caducan en 5 minutos.
- **IA sin coste y sin dependencia de un proveedor.** Un único cliente compatible con la API de OpenAI:
  en local, **gpt-oss-20b en LM Studio** (los datos no salen del equipo, que es la opción razonable para
  el secreto profesional); en remoto, el plan gratuito de Gemini o Groq cambiando tres variables de entorno.

## Herramientas de IA usadas para desarrollar

- **Claude (Anthropic), trabajando como agente de programación** dentro del harness *el Gentleman / Pi*,
  con **dos sesiones en paralelo**: una para el backend (API, base de datos, IA) y otra para la interfaz,
  coordinadas por mensajes y con un contrato de API compartido.
- Un flujo con especificación (`odd/tasks/crm-juridico.md`): requisitos citados literalmente, tareas,
  y un registro de decisiones y evidencias.
- **Tests primero** en el backend (102 tests). Encontraron errores reales: un 500 en vez de 401, rutas
  de Storage con tildes, un modelo que "perdía" plazos con salida JSON forzada…
- Yo dirigí el producto, las decisiones (stack gratuito, IA local, fuentes del BOE) y revisé cada paso.

## Ejecutarlo en local

```bash
npx supabase start                         # Docker: Postgres, Auth y Storage; aplica migraciones y seed
cd api && export SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=<publishable key> \
  DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  LLM_BASE_URL=http://localhost:1234/v1 LLM_MODEL=openai/gpt-oss-20b
uv run python scripts/seed_documents.py    # documentos de demo
uv run uvicorn app.main:app --port 8000
cd ../web && npm install && npm run dev    # ver web/README.md
```

Comprobaciones: `cd api && uv run pytest` (102 tests) y `./supabase/tests/run.sh` (aislamiento RLS).

## Limitaciones y qué haría con más tiempo

- **Festivos:** nacionales y de Andalucía; faltan los autonómicos y locales del resto de España y el
  traslado de festivos que caen en domingo.
- **Lectura de escaneos:** solo PDF con texto y TXT; añadiría OCR para fotos y escaneos.
- **Jurisprudencia:** el CENDOJ no tiene API pública, así que no está incluida.
- **Modelo local:** un modelo de 20B a veces resume con menos precisión que uno grande. Por eso las
  fechas y los filtros los hace el código. En producción usaría un modelo mayor alojado en la UE.
- **Servidor MCP** con las mismas herramientas para usarlas desde Claude o ChatGPT, como hace Despachator.
- Roles dentro del despacho, facturación, portal del cliente, y conexión con LexNET y el calendario.
