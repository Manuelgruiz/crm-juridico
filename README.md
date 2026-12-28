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

## Arquitectura

```mermaid
flowchart LR
    abogado(["👩‍⚖️ Abogado<br/>navegador"])

    subgraph vercel["Vercel · región fra1 (Frankfurt)"]
        web["<b>web/</b> Next.js 16<br/>pantallas y Server Actions"]
        api["<b>api/</b> FastAPI · Python 3.13<br/>routers → services ← agente"]
    end

    subgraph supa["Supabase · Frankfurt"]
        auth["Auth<br/>login, JWT ES256"]
        db[("Postgres<br/>RLS por despacho")]
        storage[("Storage<br/>bucket privado")]
    end

    llm["LLM compatible OpenAI<br/>Groq gpt-oss-20b (prod)<br/>LM Studio (local)"]
    boe["BOE<br/>datos abiertos"]
    gha["GitHub Actions<br/>CI + keep-alive"]

    abogado -->|usa la app| web
    abogado -.->|"sube / abre archivos<br/>(URL firmada)"| storage
    web -->|login| auth
    web -->|"REST + Bearer JWT"| api
    api -->|"verifica el JWT (JWKS)"| auth
    api -->|"SQL como el usuario<br/>(set local role)"| db
    api -->|firma URLs, descarga PDF| storage
    api -->|"lee documentos,<br/>llamadas a herramientas"| llm
    api -->|texto vigente de artículos| boe
    gha -->|"tests · ping programado"| api
```

- **Aislamiento entre despachos en la base de datos (RLS).** La API abre cada petición como el usuario
  (`set local role authenticated` y sus claims), así que ni un error en una consulta ni el agente pueden
  ver datos de otro despacho. Hay un test que lo demuestra. La API no usa la `service_role` key.
- **Archivos privados.** Se suben directamente a Storage con URL firmada, en una carpeta por despacho, y
  se abren con enlaces que caducan en 5 minutos.
- **IA sin coste y sin dependencia de un proveedor.** Un único cliente compatible con la API de OpenAI:
  en local, **gpt-oss-20b en LM Studio** (los datos no salen del equipo, la opción razonable para el
  secreto profesional); en producción, el mismo modelo en el plan gratuito de **Groq**, cambiando tres
  variables de entorno.

### Leer una notificación y proponer el plazo

```mermaid
sequenceDiagram
    actor A as Abogado
    participant W as Web
    participant API as API
    participant S as Storage
    participant M as LLM
    participant C as Calendario procesal

    A->>W: "Leer con IA"
    W->>API: POST /api/documents/{id}/read
    API->>S: descarga el PDF (con el token del usuario)
    API->>API: extrae el texto · detecta fechas dd/mm/aaaa · detecta citas "art. 818.2 LEC"
    API->>M: texto + fechas detectadas
    M-->>API: tipo, resumen, partes, notificación y "10 días hábiles"
    API->>C: calcular(15/12/2026, 10, días hábiles)
    C-->>API: vence 04/01/2027 · día de gracia 05/01 · reglas aplicadas
    API-->>W: lectura + plazo propuesto + citas con enlace al BOE
    A->>W: "Añadir plazo" (lo revisa y confirma)
    W->>API: POST /api/deadlines
```

El modelo **extrae**; el código **calcula** y solo propone el plazo si la fecha de notificación aparece
de verdad en el documento.

### El asistente: consulta solo, escribe con permiso

```mermaid
flowchart TD
    q["Pregunta del abogado"] --> llm{"LLM decide<br/>(máx. 6 pasos)"}
    llm -->|herramienta de lectura| read["buscar clientes / expedientes<br/>ver expediente · listar plazos<br/>calcular plazo · artículo del BOE"]
    read -->|"se ejecuta al momento<br/>y queda en el registro"| llm
    llm -->|herramienta de escritura| prop["crear plazo · marcar hecho<br/>cambiar estado del expediente"]
    prop --> pend["📝 PROPUESTA<br/>no se ejecuta"]
    llm -->|respuesta final| r["Respuesta + tarjetas de propuesta"]
    pend --> r
    r --> d{"El abogado"}
    d -->|Confirmar| ok["✅ se ejecuta con los mismos<br/>servicios y permisos (RLS)"]
    d -->|Descartar| ko["❌ rechazada"]
```

Cada propuesta y cada decisión es una fila nueva en `agent_actions` (quién, qué y cuándo): un registro
de solo inserción en el que una propuesta solo se puede decidir una vez.

### Modelo de datos

```mermaid
erDiagram
    firms ||--o{ firm_members : "tiene"
    firms ||--o{ clients : "tiene"
    clients ||--o{ matters : "tiene"
    clients ||--o{ documents : "ficha del cliente"
    matters |o--o{ documents : "del expediente"
    matters ||--o{ deadlines : "plazos, tareas, vistas"
    documents |o--o{ deadlines : "origen del plazo"
    matters |o--o{ agent_actions : "historial del asistente"
    agent_actions |o--o| agent_actions : "decisión de una propuesta"

    clients { text full_name  text tax_id  text kind }
    matters { text reference  text title  text area  text status }
    documents { text name  text storage_path  jsonb ai_reading }
    deadlines { text kind  date due_on  date notified_on  text status }
    agent_actions { text tool  jsonb arguments  text status  uuid proposal_id }
```

Todas las tablas llevan `firm_id` y políticas RLS; las claves foráneas compuestas impiden, por ejemplo,
colgar un expediente de un cliente de otro despacho.

### Código

```
web/        Next.js 16: pantallas, Server Actions, tests (Vitest y Playwright)
api/app/    routers/ → services/ (clientes, expedientes, documentos, plazos, lectura, BOE) ← services/agent.py
supabase/   migraciones, RLS, seed y test de aislamiento
odd/        especificación, tareas y registro de decisiones y evidencias del desarrollo
```

## Herramientas de IA usadas para desarrollar

- **Claude (Anthropic), trabajando como agente de programación** dentro del harness *el Gentleman / Pi*,
  con **dos sesiones en paralelo**: una para el backend (API, base de datos, IA) y otra para la interfaz,
  coordinadas por mensajes y con un contrato de API compartido.
- Un flujo con especificación (`odd/tasks/crm-juridico.md`): requisitos citados literalmente, tareas,
  y un registro de decisiones y evidencias.
- **Tests primero** en el backend (112 tests). Encontraron errores reales: un 500 en vez de 401, rutas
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

Despliegue en Vercel + Supabase cloud: [`DEPLOY.md`](DEPLOY.md).

Comprobaciones: `cd api && uv run pytest` (112 tests) y `./supabase/tests/run.sh` (aislamiento RLS).

## Limitaciones y qué haría con más tiempo

- **Festivos:** nacionales y de Andalucía; faltan los autonómicos y locales del resto de España y el
  traslado de festivos que caen en domingo.
- **Lectura de escaneos:** solo PDF con texto y TXT; añadiría OCR para fotos y escaneos.
- **Jurisprudencia:** el CENDOJ no tiene API pública, así que no está incluida.
- **Modelo local:** un modelo de 20B a veces resume con menos precisión que uno grande. Por eso las
  fechas y los filtros los hace el código. En producción usaría un modelo mayor alojado en la UE.
- **Servidor MCP** con las mismas herramientas para usarlas desde Claude o ChatGPT, como hace Despachator.
- Roles dentro del despacho, facturación, portal del cliente, y conexión con LexNET y el calendario.
