# ⚖️ CRM jurídico con IA

[![CI](https://github.com/Manuelgruiz/crm-juridico/actions/workflows/ci.yml/badge.svg)](https://github.com/Manuelgruiz/crm-juridico/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js_16-000?logo=nextdotjs)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)
![IA](https://img.shields.io/badge/IA-gpt--oss--20b-6E56CF)

Clientes, expedientes, documentos y plazos de un despacho, con una IA que **lee notificaciones,
propone plazos y cita el BOE**. Prueba técnica para Derecho Virtual · datos ficticios.

| 🌐 [**Abrir la demo**](https://crm-juridico-web-gold.vercel.app) | 🔑 Usuario y contraseña de prueba: en el correo de entrega |
|---|---|

## ✨ Qué hace

| | |
|---|---|
| 📁 **Despacho** | Clientes, expedientes y documentos enlazados; búsqueda sin tildes y por NIF |
| ⏰ **Plazos** | Calendario procesal: hábiles, festivos, agosto, 24/31 dic y día de gracia |
| 📄 **Lectura con IA** | Resume una notificación, detecta partes y leyes citadas, **propone el plazo** |
| 📜 **Fuente oficial** | El artículo citado, con su texto vigente del BOE, al lado |
| 💬 **Asistente** | Pregúntale por plazos, expedientes o normas; **propone, tú confirmas** |

## 🧭 La IA propone, el código decide

- 🧮 **Fechas:** la IA extrae "notificado el 15/12, diez días hábiles"; el vencimiento lo calcula el código.
- ✋ **Cambios:** el asistente solo deja *propuestas*; nada se guarda sin confirmación, y queda registrado quién y cuándo.
- 📚 **Leyes:** se citan desde el BOE, no de memoria del modelo.

## 🏗️ Arquitectura

```mermaid
flowchart LR
    U(["👩‍⚖️ Abogado"]) --> W["Next.js<br/>Vercel"]
    W -->|"REST + JWT"| A["FastAPI<br/>Vercel"]
    A -->|"SQL como el usuario · RLS"| DB[("Supabase<br/>Postgres · Auth · Storage")]
    A -->|"lectura y herramientas"| L["LLM<br/>Groq · LM Studio"]
    A -->|"artículos vigentes"| B["BOE<br/>datos abiertos"]
    W -->|login| DB
```

🔒 **Cada despacho aislado en la propia base de datos** (RLS, con test que lo demuestra) · archivos
privados con enlaces de 5 minutos · **IA gratuita y sin atarse a un proveedor**: el mismo modelo abierto
en local (los datos no salen del despacho) y en Groq en producción.

<details>
<summary>📄 Cómo se lee una notificación</summary>

```mermaid
sequenceDiagram
    actor A as Abogado
    participant API
    participant M as LLM
    participant C as Calendario procesal
    A->>API: Leer con IA
    API->>API: texto del PDF · fechas · citas (código)
    API->>M: texto + fechas detectadas
    M-->>API: tipo, resumen, partes, "10 días hábiles"
    API->>C: calcular(15/12/2026, 10 hábiles)
    C-->>API: vence 04/01/2027 + reglas aplicadas
    API-->>A: lectura + plazo propuesto + enlaces al BOE
    A->>API: Añadir plazo (confirma)
```
</details>

<details>
<summary>💬 Cómo decide el asistente</summary>

```mermaid
flowchart LR
    Q["Pregunta"] --> L{"LLM"}
    L -->|consulta| R["buscar · ver expediente<br/>calcular plazo · BOE"] -->|al momento| L
    L -->|cambio| P["📝 Propuesta"] --> D{"Abogado"}
    D -->|Confirmar| OK["✅ se ejecuta"]
    D -->|Descartar| KO["❌ rechazada"]
```
</details>

<details>
<summary>🗂️ Modelo de datos</summary>

```mermaid
erDiagram
    firms ||--o{ clients : tiene
    clients ||--o{ matters : tiene
    clients ||--o{ documents : "ficha"
    matters |o--o{ documents : "expediente"
    matters ||--o{ deadlines : "plazos y vistas"
    matters |o--o{ agent_actions : "historial IA"
    agent_actions |o--o| agent_actions : "decide propuesta"
```
</details>

## 🤖 Hecho con IA

```mermaid
flowchart LR
    M(["🧑‍💻 Manuel<br/>producto · arquitectura · criterio"]) --> S["📋 Especificación<br/>+ tests"]
    S --> B["🤖 Agente backend<br/>API · datos · IA"]
    S --> F["🤖 Agente interfaz<br/>web · UX"]
    B <-->|"contrato de API"| F
    B --> V{"✔ tests · revisión"}
    F --> V
    V --> M
```

- **Dos agentes de Claude trabajando en paralelo**, uno en el backend y otro en la interfaz, que se
  coordinaban entre ellos con un contrato de API.
- **Yo puse el rumbo:** producto, arquitectura y decisiones clave (stack 100 % gratuito, IA local por
  secreto profesional, fuentes del BOE). Validé cada entrega con tests y en el navegador.
- **Tests primero:** 112 en la API, más el CI de la web. Encontraron fallos reales antes de que llegaran
  a la demo.

## 🚀 En local

```bash
npx supabase start                                  # Postgres, Auth y Storage con datos demo
cd api && uv run uvicorn app.main:app --port 8000   # variables en DEPLOY.md
cd web && npm install && npm run dev
```

Despliegue paso a paso: [`DEPLOY.md`](DEPLOY.md).

## 🔭 Con más tiempo

OCR para escaneos · festivos autonómicos y locales · jurisprudencia (CENDOJ no tiene API) ·
servidor MCP para usarlo desde Claude o ChatGPT · facturación y portal del cliente.
