# ⚖️ CRM jurídico con IA

[![CI](https://github.com/Manuelgruiz/crm-juridico/actions/workflows/ci.yml/badge.svg)](https://github.com/Manuelgruiz/crm-juridico/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js_16-000?logo=nextdotjs)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)
![IA](https://img.shields.io/badge/IA-gpt--oss--20b-6E56CF)

Clientes, expedientes, documentos y plazos de un despacho, con una IA que **lee notificaciones,
propone plazos, redacta borradores y cita el BOE**. Prueba técnica para Derecho Virtual · datos ficticios.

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
| ✍️ **Redacción** | Borradores de escritos y correos con los datos del expediente; citas comprobadas en el BOE |
| 🧾 **Trazabilidad** | Historial de lo que propuso la IA en cada expediente y quién lo confirmó |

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

## 🛠️ Cómo lo he desarrollado

Lo he diseñado y desarrollado yo, usando la IA como herramienta de trabajo, igual que un buen IDE.

- **Producto y arquitectura.** Decidí qué construir y qué dejar fuera (pocas funciones que funcionen
  bien), el stack 100 % gratuito, el aislamiento de cada despacho en la propia base de datos y la regla
  que guía todo el proyecto: *la IA propone, el código decide y el abogado confirma*.
- **Desarrollo asistido por IA.** Me apoyé en agentes de Claude para acelerar la escritura de código,
  repartiendo el trabajo entre API e interfaz sobre un contrato que definí y revisé en cada cambio.
- **Calidad antes que velocidad.** Especificación previa y tests primero: 129 en la API, 61 unitarios y
  26 end-to-end (escritorio y móvil) en la web, con CI en cada push. Detectaron fallos reales antes de
  llegar a la demo, y cada entrega la validé también a mano en el navegador.
- **Seguridad desde el principio.** Claves fuera del repositorio, datos de cada despacho aislados con
  RLS, cabeceras de seguridad y enlaces a documentos que caducan en 5 minutos.

## 🧪 Pruébalo en 5 minutos

1. **Busca un cliente:** en *Clientes*, escribe `navarro` (sin tilde ni mayúsculas).
2. **Abre un expediente:** sus documentos, plazos e historial del asistente, en una sola pantalla.
3. **Lee un documento con IA:** en *Documentos*, abre la *Diligencia de ordenación* y pulsa
   **Leer con IA**. Verás el plazo propuesto y el artículo de la LEC con su texto del BOE.
4. **Pregunta al asistente:** «¿Qué plazos tengo pendientes esta semana?», o pídele que te prepare un
   plazo y confírmalo.
5. **Redacta un escrito:** en el expediente, *Redactar escrito* → «Impugnar la oposición al monitorio».
   Revisa el borrador y guárdalo en el expediente con un clic.

## 🚀 En local

```bash
npx supabase start                                  # Postgres, Auth y Storage con datos demo
cd api && uv run uvicorn app.main:app --port 8000   # variables en DEPLOY.md
cd web && npm install && npm run dev
```

Despliegue paso a paso: [`DEPLOY.md`](DEPLOY.md).

## 🔭 Con más tiempo

Alta de despachos e invitación de abogados por email, con roles (los datos ya están separados por
despacho) · OCR para escaneos · festivos autonómicos y locales · jurisprudencia (CENDOJ no tiene API) ·
servidor MCP para usarlo desde Claude o ChatGPT · facturación y portal del cliente.
