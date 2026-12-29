/** Shapes returned by the FastAPI backend (see api/app). */

export type ClientKind = "person" | "company";

export type Client = {
  id: string;
  kind: ClientKind;
  full_name: string;
  tax_id: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type MatterStatus = "open" | "on_hold" | "closed";

export type MatterArea =
  | "civil"
  | "laboral"
  | "penal"
  | "familia"
  | "mercantil"
  | "administrativo"
  | "extranjeria"
  | "otro";

export type Matter = {
  id: string;
  client_id: string;
  client_name: string;
  reference: string;
  title: string;
  area: MatterArea;
  status: MatterStatus;
  court: string | null;
  case_number: string | null;
  opposing_party: string | null;
  description: string | null;
  opened_on: string;
  updated_at: string;
};

export const kindLabels: Record<ClientKind, string> = {
  person: "Persona",
  company: "Empresa",
};

export const areaLabels: Record<MatterArea, string> = {
  civil: "Civil",
  laboral: "Laboral",
  penal: "Penal",
  familia: "Familia",
  mercantil: "Mercantil",
  administrativo: "Administrativo",
  extranjeria: "Extranjería",
  otro: "Otro",
};

export const statusLabels: Record<MatterStatus, string> = {
  open: "Abierto",
  on_hold: "En pausa",
  closed: "Cerrado",
};

export function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/Madrid",
  });
}

export type DocumentRecord = {
  id: string;
  client_id: string;
  client_name: string;
  matter_id: string | null;
  matter_reference: string | null;
  matter_title: string | null;
  name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  ai_reading: unknown;
  created_at: string;
};

/** File types the API accepts, with the extension shown to the user. */
export const allowedDocumentTypes: Record<string, string> = {
  "application/pdf": "PDF",
  "application/msword": "DOC",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "application/vnd.oasis.opendocument.text": "ODT",
  "text/plain": "TXT",
  "image/jpeg": "JPG",
  "image/png": "PNG",
  "image/webp": "WEBP",
};

export const maxDocumentBytes = 20 * 1024 * 1024;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export type DeadlineKind = "procedural" | "task" | "hearing";
export type DeadlineStatus = "pending" | "done";

export type Deadline = {
  id: string;
  matter_id: string;
  matter_reference: string;
  matter_title: string;
  client_name: string;
  kind: DeadlineKind;
  title: string;
  due_on: string;
  notified_on: string | null;
  business_days: number | null;
  source_document_id: string | null;
  status: DeadlineStatus;
  created_at: string;
};

export type DeadlineUnit = "business_days" | "months" | "years";

export type DeadlineCalculation = {
  due_on: string;
  grace_until: string | null;
  skipped: { date: string; reason: string }[];
  rules_applied: string[];
  sources?: Citation[];
};

export const deadlineKindLabels: Record<DeadlineKind, string> = {
  procedural: "Plazo procesal",
  task: "Tarea",
  hearing: "Vista o señalamiento",
};

export const deadlineUnitLabels: Record<DeadlineUnit, string> = {
  business_days: "días hábiles",
  months: "meses",
  years: "años",
};

/** Long Spanish date for a YYYY-MM-DD value, e.g. "lunes, 8 de febrero de 2027". */
export function formatLongDate(isoDate: string): string {
  return new Date(`${isoDate}T12:00:00Z`).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Madrid",
  });
}

/** Whole days from `today` to `isoDate` (both YYYY-MM-DD); negative when overdue. */
export function daysUntil(isoDate: string, today: string): number {
  return Math.round((Date.parse(`${isoDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

export type AiReading = {
  document_type: string;
  summary: string;
  parties: string[];
  key_dates: { date: string; description: string }[];
  deadline: { title: string; notified_on: string; amount: number; unit: DeadlineUnit } | null;
  citations?: Citation[];
};

export type ProposedDeadline = {
  matter_id: string;
  title: string;
  kind: DeadlineKind;
  due_on: string;
  grace_until: string | null;
  notified_on: string | null;
  business_days: number | null;
  source_document_id: string;
  rules_applied: string[];
};

/** Only PDF and plain text can be read by the AI. */
export const readableDocumentTypes = ["application/pdf", "text/plain"];

/** A reference to an article of a law, as returned by the API (BOE open data). */
export type Citation = { law: string; article: string; label: string; url: string };

export type LegalArticle = {
  law: string;
  law_title: string;
  article: string;
  title: string;
  text: string;
  in_force_since: string | null;
  boe_id: string;
  url: string;
};

export type AgentActionStatus = "proposed" | "confirmed" | "executed" | "rejected" | "failed";

export type AgentAction = {
  id: string;
  tool: string;
  arguments: Record<string, unknown>;
  status: AgentActionStatus;
  summary: string;
  matter_id: string | null;
  proposal_id: string | null;
  result: unknown;
  created_at: string;
  /** Who made a decision; optional until the API exposes it. */
  user_id?: string | null;
  user_name?: string | null;
};

export type AgentTraceStep = { tool: string; arguments: Record<string, unknown>; ok: boolean };

export type ChatMessage = { role: "user" | "assistant"; content: string };

/** What each agent tool looked at, as shown after "Consultó:" in the trace. */
export const agentToolLabels: Record<string, string> = {
  search_clients: "clientes",
  search_matters: "expedientes",
  get_matter: "ficha del expediente",
  list_deadlines: "plazos",
  calculate_deadline: "calendario procesal",
  get_legal_article: "BOE",
  create_deadline: "nuevo plazo (propuesta)",
  mark_deadline_done: "plazo hecho (propuesta)",
  update_matter_status: "estado del expediente (propuesta)",
};

export type DraftKind = "escrito" | "correo_cliente" | "correo_contraria";

export const draftKindLabels: Record<DraftKind, string> = {
  escrito: "Escrito procesal",
  correo_cliente: "Correo al cliente",
  correo_contraria: "Correo a la parte contraria",
};

export type Draft = {
  kind: DraftKind;
  title: string;
  body: string;
  citations: Citation[];
  /** E.g. a cited article that does not exist in the BOE and was removed from the citations. */
  warnings: string[];
};

/** A safe file name for a draft saved as a text document. */
export function draftFileName(title: string): string {
  const base = title
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^A-Za-z0-9 _-]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 80);
  return `${base || "Borrador"}.txt`;
}
