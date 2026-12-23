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
