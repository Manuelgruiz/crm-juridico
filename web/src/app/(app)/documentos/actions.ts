"use server";

import { apiFetch, describeApiError } from "@/lib/api";
import { SIGNED_UPLOAD_PATH, isSupabaseStorageUrl } from "@/lib/safe-url";
import { allowedDocumentTypes, maxDocumentBytes, type DocumentRecord } from "@/lib/types";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export type UploadRequest = {
  client_id: string;
  matter_id: string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number;
};

/** Step 1: the API reserves a storage path and returns a signed upload URL for the browser. */
export async function prepareUpload(
  request: UploadRequest,
): Promise<Result<{ storage_path: string; upload_url: string }>> {
  if (!request.client_id) return { ok: false, error: "Elige el cliente del documento." };
  if (!(request.mime_type in allowedDocumentTypes)) {
    return { ok: false, error: "Ese tipo de archivo no está permitido." };
  }
  if (request.size_bytes <= 0 || request.size_bytes > maxDocumentBytes) {
    return { ok: false, error: "El archivo debe pesar como máximo 20 MB." };
  }
  try {
    const data = await apiFetch<{ storage_path: string; upload_url: string }>("/api/documents/uploads", {
      method: "POST",
      body: JSON.stringify(request),
    });
    // The browser will PUT the file to this URL: it must be our own storage.
    if (!isSupabaseStorageUrl(data.upload_url, undefined, SIGNED_UPLOAD_PATH)) return { ok: false, error: "La subida no es válida. Vuelve a intentarlo." };
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: describeApiError(error) };
  }
}

/** Step 3: once the browser uploaded the file, register it on its client or matter. */
export async function registerDocument(input: {
  storage_path: string;
  client_id: string;
  matter_id: string | null;
  name: string;
}): Promise<Result<DocumentRecord>> {
  try {
    const data = await apiFetch<DocumentRecord>("/api/documents", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: describeApiError(error) };
  }
}
