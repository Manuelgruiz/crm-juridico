"use server";

import { apiFetch, describeApiError } from "@/lib/api";
import type { AiReading, Citation, Deadline, ProposedDeadline } from "@/lib/types";

export type ReadingState = {
  error: string | null;
  reading: AiReading | null;
  proposed: ProposedDeadline | null;
};

/** Asks the API to read the document with the AI; the reading is also stored on the document. */
export async function readDocument(documentId: string, prev: ReadingState): Promise<ReadingState> {
  try {
    const res = await apiFetch<{
      reading: AiReading;
      proposed_deadline: ProposedDeadline | null;
      citations?: Citation[];
    }>(
      `/api/documents/${encodeURIComponent(documentId)}/read`,
      { method: "POST" },
    );
    // Citations come next to the reading; keep them on it so a stored reading looks the same.
    const reading = { ...res.reading, citations: res.citations ?? res.reading.citations ?? [] };
    return { error: null, reading, proposed: res.proposed_deadline };
  } catch (error) {
    return { ...prev, error: describeApiError(error) };
  }
}

export type AddDeadlineState = { error: string | null; added: Deadline | null };

/** The AI only proposes; the lawyer confirms here and only then is the deadline saved. */
export async function addProposedDeadline(proposed: ProposedDeadline): Promise<AddDeadlineState> {
  try {
    const added = await apiFetch<Deadline>("/api/deadlines", {
      method: "POST",
      body: JSON.stringify({
        matter_id: proposed.matter_id,
        title: proposed.title,
        kind: proposed.kind,
        due_on: proposed.due_on,
        notified_on: proposed.notified_on,
        business_days: proposed.business_days,
        source_document_id: proposed.source_document_id,
      }),
    });
    return { error: null, added };
  } catch (error) {
    return { error: describeApiError(error), added: null };
  }
}
