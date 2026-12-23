import Link from "next/link";
import { Suspense } from "react";
import { apiFetch, describeApiError } from "@/lib/api";
import type { DocumentRecord } from "@/lib/types";
import { DocumentList } from "./DocumentList";
import { Card, ListSkeleton, secondaryButtonClass } from "./ui";

/** Documents card for a client or matter page, with a shortcut to upload one already scoped to it. */
export function RelatedDocuments({ scope }: { scope: { client_id: string } | { matter_id: string } }) {
  const query = new URLSearchParams(scope).toString();
  return (
    <Card>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="font-display text-xl font-semibold">Documentos</h2>
        <Link href={`/documentos?${query}`} className={secondaryButtonClass}>
          Subir documento
        </Link>
      </div>
      <Suspense fallback={<ListSkeleton />}>
        <DocumentsFor query={query} showOwner={"client_id" in scope} />
      </Suspense>
    </Card>
  );
}

async function DocumentsFor({ query, showOwner }: { query: string; showOwner: boolean }) {
  let documents: DocumentRecord[] = [];
  try {
    documents = await apiFetch<DocumentRecord[]>(`/api/documents?${query}`);
  } catch (error) {
    return <p className="text-sm text-danger">{describeApiError(error)}</p>;
  }
  if (documents.length === 0) return <p className="text-sm text-ink-600">Todavía no hay documentos.</p>;
  // On a client page, show which matter each document belongs to; on a matter page that is implied.
  return <DocumentList documents={documents} showOwner={showOwner} />;
}
