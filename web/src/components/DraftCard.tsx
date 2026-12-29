import { Suspense } from "react";
import { apiFetch } from "@/lib/api";
import { formatDate, type Deadline, type DocumentRecord } from "@/lib/types";
import { DraftComposer } from "./DraftComposer";
import { Card, ListSkeleton } from "./ui";

/** "Redactar escrito" card for a matter page. */
export function DraftCard({ matterId, clientId }: { matterId: string; clientId: string }) {
  return (
    <Card>
      <p className="font-label text-xs tracking-[0.24em] text-forest uppercase">Asistente IA</p>
      <h2 className="mb-1 font-display text-xl font-semibold">Redactar escrito</h2>
      <p className="mb-4 text-sm text-ink-600">
        Un borrador de escrito o de correo con los datos de este expediente, listo para revisar.
      </p>
      <Suspense fallback={<ListSkeleton />}>
        <ComposerWithOptions matterId={matterId} clientId={clientId} />
      </Suspense>
    </Card>
  );
}

async function ComposerWithOptions({ matterId, clientId }: { matterId: string; clientId: string }) {
  const id = encodeURIComponent(matterId);
  // The selects are optional context: if either list fails to load, drafting still works.
  const [deadlines, documents] = await Promise.all([
    apiFetch<Deadline[]>(`/api/deadlines?matter_id=${id}&status=pending`).catch(() => [] as Deadline[]),
    apiFetch<DocumentRecord[]>(`/api/documents?matter_id=${id}`).catch(() => [] as DocumentRecord[]),
  ]);
  return (
    <DraftComposer
      matterId={matterId}
      clientId={clientId}
      deadlines={deadlines.map((d) => ({ id: d.id, label: `${d.title} · vence ${formatDate(d.due_on)}` }))}
      documents={documents.map((d) => ({ id: d.id, label: d.name }))}
    />
  );
}
