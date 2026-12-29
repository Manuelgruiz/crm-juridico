import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DocumentList } from "@/components/DocumentList";
import { SearchBar } from "@/components/SearchBar";
import { Card, EmptyState, ListSkeleton, Notice, PageHeader } from "@/components/ui";
import { apiFetch, describeApiError } from "@/lib/api";
import type { Client, DocumentRecord, Matter } from "@/lib/types";
import { UploadForm } from "./UploadForm";

export const metadata: Metadata = { title: "Documentos" };

type Search = Promise<{ q?: string; client_id?: string; matter_id?: string }>;

export default function DocumentsPage({ searchParams }: { searchParams: Search }) {
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Archivo" title="Documentos" />
      <Suspense fallback={<ListSkeleton />}>
        <DocumentsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function DocumentsContent({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const clientId = params.client_id ?? "";
  const matterId = params.matter_id ?? "";

  const query = new URLSearchParams({ q });
  if (clientId) query.set("client_id", clientId);
  if (matterId) query.set("matter_id", matterId);

  let documents: DocumentRecord[] = [];
  let clients: Client[] = [];
  let matters: Matter[] = [];
  let failure: string | null = null;
  try {
    [documents, clients, matters] = await Promise.all([
      apiFetch<DocumentRecord[]>(`/api/documents?${query}`),
      apiFetch<Client[]>("/api/clients?limit=200"),
      apiFetch<Matter[]>("/api/matters"),
    ]);
  } catch (error) {
    failure = describeApiError(error);
  }
  if (failure) return <Notice message={failure} />;

  const scopedTo =
    matters.find((m) => m.id === matterId)?.reference ?? clients.find((c) => c.id === clientId)?.full_name;

  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="min-w-0 space-y-6">
        <SearchBar label="Buscar documentos" placeholder="Busca por nombre de documento o cliente" defaultValue={q}>
          {clientId && <input type="hidden" name="client_id" value={clientId} />}
          {matterId && <input type="hidden" name="matter_id" value={matterId} />}
        </SearchBar>
        {scopedTo && (
          <p className="text-sm text-ink-600">
            Mostrando documentos de <strong className="text-ink-900">{scopedTo}</strong> ·{" "}
            <Link href="/documentos" className="font-semibold text-gold-link hover:underline">
              ver todos
            </Link>
          </p>
        )}
        {documents.length === 0 ? (
          <EmptyState
            title={q || scopedTo ? "Sin resultados" : "Todavía no hay documentos"}
            text={q || scopedTo ? "Ningún documento coincide con la búsqueda." : "Sube el primero con el formulario."}
          />
        ) : (
          <Card>
            <DocumentList documents={documents} />
          </Card>
        )}
      </div>

      <Card className="h-fit">
        <h2 className="mb-5 font-display text-xl font-semibold">Subir documento</h2>
        <UploadForm
          clients={clients.map((c) => ({ id: c.id, label: c.full_name }))}
          matters={matters.map((m) => ({ id: m.id, client_id: m.client_id, label: `${m.reference} · ${m.title}` }))}
          defaultClientId={clientId || matters.find((m) => m.id === matterId)?.client_id || ""}
          defaultMatterId={matterId}
        />
      </Card>
    </div>
  );
}
