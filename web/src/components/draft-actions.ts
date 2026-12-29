"use server";

import { apiFetch, describeApiError } from "@/lib/api";
import type { Draft, DraftKind } from "@/lib/types";

export type DraftRequest = {
  kind: DraftKind;
  purpose: string;
  deadline_id: string | null;
  document_id: string | null;
};

export type DraftResult = { ok: true; draft: Draft } | { ok: false; error: string };

const kinds: DraftKind[] = ["escrito", "correo_cliente", "correo_contraria"];

/** Asks the API for a draft built from the matter's data. Nothing is stored: the lawyer edits it. */
export async function generateDraft(matterId: string, request: DraftRequest): Promise<DraftResult> {
  const purpose = request.purpose.trim();
  if (!kinds.includes(request.kind)) return { ok: false, error: "Elige qué quieres redactar." };
  if (purpose.length < 3) return { ok: false, error: "Explica en una frase para qué es el escrito." };
  if (purpose.length > 500) return { ok: false, error: "Resume la finalidad en menos de 500 caracteres." };

  try {
    const draft = await apiFetch<Draft>(`/api/matters/${encodeURIComponent(matterId)}/drafts`, {
      method: "POST",
      body: JSON.stringify({
        kind: request.kind,
        purpose,
        ...(request.deadline_id ? { deadline_id: request.deadline_id } : {}),
        ...(request.document_id ? { document_id: request.document_id } : {}),
      }),
    });
    return { ok: true, draft: { ...draft, citations: draft.citations ?? [], warnings: draft.warnings ?? [] } };
  } catch (error) {
    return { ok: false, error: describeApiError(error) };
  }
}
