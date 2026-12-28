import { supabaseEnv } from "./supabase/env";

/**
 * True only for an https/http URL on the project's own Supabase origin. Signed storage URLs
 * come from the API; checking their origin means a bug or compromise there can never turn
 * "Abrir documento" or an upload into a redirect or a PUT to somebody else's server.
 */
export function isSupabaseStorageUrl(
  value: string,
  supabaseUrl = supabaseEnv()?.url,
  pathPrefix = "/storage/v1/object/",
): boolean {
  if (!supabaseUrl) return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.origin === new URL(supabaseUrl).origin &&
      url.pathname.startsWith(pathPrefix)
    );
  } catch {
    return false;
  }
}

/** Signed download URLs ("Abrir documento") and signed upload URLs live under these paths. */
export const SIGNED_DOWNLOAD_PATH = "/storage/v1/object/sign/";
export const SIGNED_UPLOAD_PATH = "/storage/v1/object/upload/sign/";

/** A same-site path to refresh after an action: "/" or a known section, never a full URL. */
export function safeRevalidatePath(value: string): string {
  return /^\/(?:(?:clientes|expedientes|documentos|plazos)(?:\/[A-Za-z0-9-]+)?)?$/.test(value) ? value : "/";
}
