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
