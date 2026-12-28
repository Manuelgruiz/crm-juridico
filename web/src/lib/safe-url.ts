import { supabaseEnv } from "./supabase/env";

/**
 * True only for an https/http URL on the project's own Supabase origin. Signed storage URLs
 * come from the API; checking their origin means a bug or compromise there can never turn
 * "Abrir documento" or an upload into a redirect or a PUT to somebody else's server.
 */
export function isSupabaseStorageUrl(value: string, supabaseUrl = supabaseEnv()?.url): boolean {
  if (!supabaseUrl) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.origin === new URL(supabaseUrl).origin;
  } catch {
    return false;
  }
}

/** A same-site path to refresh after an action: "/" or a known section, never a full URL. */
export function safeRevalidatePath(value: string): string {
  return /^\/(?:(?:clientes|expedientes|documentos|plazos)(?:\/[A-Za-z0-9-]+)?)?$/.test(value) ? value : "/";
}
