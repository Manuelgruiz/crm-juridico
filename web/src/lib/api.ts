import { createClient } from "@/lib/supabase/server";

const API_URL = process.env.API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Seconds to wait, when the API is rate limited (429). */
    public retryAfter?: number,
  ) {
    super(message);
  }
}

/** Server-side call to the FastAPI backend with the signed-in user's token. */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const supabase = await createClient();
  const session = supabase ? (await supabase.auth.getSession()).data.session : null;

  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
      ...init.headers,
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    // FastAPI returns a string detail for handled errors and a list for 422 validation errors.
    const detail = typeof body.detail === "string" ? body.detail : response.statusText;
    const retryAfter = Number(body.retry_after ?? response.headers.get("Retry-After"));
    throw new ApiError(response.status, detail, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined);
  }
  return response.json() as Promise<T>;
}

const knownErrors: Record<string, string> = {
  "User is not a member of any firm": "Tu usuario no pertenece a ningún despacho.",
  "Client not found": "No se encontró el cliente.",
  "Matter not found": "No se encontró el expediente.",
  "A client with this tax ID already exists": "Ya existe un cliente con ese NIF/CIF.",
  "Document not found": "No se encontró el documento.",
  "Deadline not found": "No se encontró el plazo.",
  "AI reading failed": "La IA no pudo leer el documento. Inténtalo de nuevo.",
  "AI provider is not configured": "La lectura con IA no está configurada en este entorno.",
  "Unsupported file type for reading": "La IA solo puede leer documentos PDF o de texto.",
  "Unknown law": "No reconocemos esa ley.",
  "AI assistant failed": "El asistente no pudo responder. Inténtalo de nuevo.",
  "AI drafting failed": "La IA no pudo redactar el borrador. Inténtalo de nuevo.",
  "Action already decided": "Esa propuesta ya estaba confirmada o descartada.",
  "Action not found": "No se encontró la propuesta.",
  "Article not found": "No encontramos ese artículo en la ley.",
  "Official source unavailable": "El BOE no responde ahora mismo. Prueba más tarde o ábrelo en el BOE.",
  "File has not been uploaded": "El archivo no llegó a subirse. Vuelve a intentarlo.",
  "Invalid storage path": "La subida no es válida. Vuelve a intentarlo.",
};

/** Spanish, user-facing text for an error thrown by apiFetch. */
export function describeApiError(error: unknown): string {
  if (!(error instanceof ApiError)) return "No se puede contactar con el servidor. Inténtalo de nuevo.";
  if (knownErrors[error.message]) return knownErrors[error.message];
  if (error.status === 401) return "Tu sesión ha caducado. Vuelve a entrar.";
  if (error.status === 422) return "Revisa los datos del formulario.";
  if (error.status === 503) return "La IA no está configurada en este entorno.";
  if (error.status === 429) {
    const wait = error.retryAfter ? `Vuelve a intentarlo en ${Math.ceil(error.retryAfter)} s.` : "Espera unos segundos y vuelve a intentarlo.";
    return `La IA gratuita ha llegado a su límite de uso por minuto. ${wait}`;
  }
  return `No se pudo completar la operación (error ${error.status}).`;
}
