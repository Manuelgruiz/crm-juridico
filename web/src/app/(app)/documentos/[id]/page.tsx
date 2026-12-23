import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, Card, ListSkeleton, Notice, secondaryButtonClass } from "@/components/ui";
import { ApiError, apiFetch, describeApiError } from "@/lib/api";
import {
  allowedDocumentTypes,
  formatBytes,
  formatDate,
  readableDocumentTypes,
  type AiReading,
  type DocumentRecord,
} from "@/lib/types";
import { AiReadingPanel } from "./AiReadingPanel";

export const metadata: Metadata = { title: "Documento" };

type Params = Promise<{ id: string }>;

export default function DocumentPage({ params }: { params: Params }) {
  return (
    <div className="space-y-6">
      <BackLink href="/documentos">Documentos</BackLink>
      <Suspense fallback={<ListSkeleton />}>
        <DocumentDetail params={params} />
      </Suspense>
    </div>
  );
}

/** A stored reading is shown only when it has the expected shape. */
function asReading(value: unknown): AiReading | null {
  const r = value as Partial<AiReading> | null;
  return r && typeof r.summary === "string" && Array.isArray(r.parties) && Array.isArray(r.key_dates)
    ? (r as AiReading)
    : null;
}

async function DocumentDetail({ params }: { params: Params }) {
  const { id } = await params;
  let doc: DocumentRecord | null = null;
  let failure: string | null = null;
  try {
    doc = await apiFetch<DocumentRecord>(`/api/documents/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 422)) notFound();
    failure = describeApiError(error);
  }
  if (!doc) return <Notice message={failure ?? "No se pudo cargar el documento."} />;

  const owner = doc.matter_id ? `/expedientes/${doc.matter_id}` : `/clientes/${doc.client_id}`;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="font-label text-xs tracking-[0.24em] text-gold-deep uppercase">
            {allowedDocumentTypes[doc.mime_type] ?? "Archivo"} · {formatBytes(doc.size_bytes)}
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold break-words text-ink-900">{doc.name}</h1>
          <p className="mt-2 text-ink-600">
            Subido el {formatDate(doc.created_at)} ·{" "}
            <Link href={owner} className="font-semibold text-gold-link hover:underline">
              {doc.client_name}
              {doc.matter_reference ? ` · ${doc.matter_reference} ${doc.matter_title ?? ""}` : ""}
            </Link>
          </p>
        </div>
        <a href={`/documentos/${doc.id}/abrir`} target="_blank" rel="noopener noreferrer" className={secondaryButtonClass}>
          Abrir documento<span className="sr-only"> (se abre en otra pestaña)</span>
        </a>
      </div>

      {doc.matter_id ? (
        <AiReadingPanel
          documentId={doc.id}
          readable={readableDocumentTypes.includes(doc.mime_type)}
          savedReading={asReading(doc.ai_reading)}
        />
      ) : (
        <Card>
          <p className="text-sm text-ink-600">
            Asocia el documento a un expediente para que la IA pueda proponer plazos sobre él.
          </p>
        </Card>
      )}
    </>
  );
}
