import { NextResponse, type NextRequest } from "next/server";
import { ApiError, apiFetch } from "@/lib/api";
import { SIGNED_DOWNLOAD_PATH, isSupabaseStorageUrl } from "@/lib/safe-url";

/**
 * Opens a document: asks the API for a short-lived signed URL (it checks the user's firm)
 * and redirects to it, so storage URLs never sit in the page HTML.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { url } = await apiFetch<{ url: string }>(`/api/documents/${encodeURIComponent(id)}/url`);
    // Only ever redirect to our own storage, whatever the API returns.
    if (!isSupabaseStorageUrl(url, undefined, SIGNED_DOWNLOAD_PATH)) throw new ApiError(502, "Unexpected storage URL");
    return NextResponse.redirect(url);
  } catch (error) {
    const status = error instanceof ApiError && error.status === 404 ? 404 : 502;
    const message =
      status === 404 ? "No se encontró el documento." : "No se pudo abrir el documento. Inténtalo de nuevo.";
    return new NextResponse(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
