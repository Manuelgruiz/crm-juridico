import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RelatedDocuments } from "@/components/RelatedDocuments";
import { BackLink, Card, EmptyState, ListSkeleton, Notice, StatusBadge, secondaryButtonClass } from "@/components/ui";
import { ApiError, apiFetch, describeApiError } from "@/lib/api";
import { areaLabels, kindLabels, type Client, type Matter } from "@/lib/types";
import { ClientForm } from "../ClientForm";

export const metadata: Metadata = { title: "Ficha de cliente" };

type Params = Promise<{ id: string }>;
type Search = Promise<{ guardado?: string }>;

export default function ClientPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <div className="space-y-6">
      <BackLink href="/clientes">Clientes</BackLink>
      <Suspense fallback={<ListSkeleton />}>
        <ClientDetail params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ClientDetail({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { id } = await params;
  const saved = (await searchParams).guardado === "1";

  let data: { client: Client; matters: Matter[] } | null = null;
  let failure: string | null = null;
  try {
    data = await apiFetch<{ client: Client; matters: Matter[] }>(`/api/clients/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 422)) notFound();
    failure = describeApiError(error);
  }
  if (!data) return <Notice message={failure ?? "No se pudo cargar el cliente."} />;

  const { client, matters } = data;
  return (
    <>
      <div>
        <p className="font-label text-xs tracking-[0.24em] text-gold-deep uppercase">
          {kindLabels[client.kind]}
          {client.tax_id ? ` · ${client.tax_id}` : ""}
        </p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-ink-900">{client.full_name}</h1>
      </div>

      {saved && (
        <p role="status" className="rounded-xl border border-forest/30 bg-forest/5 px-4 py-3 text-sm text-forest">
          Cambios guardados.
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <h2 className="mb-5 font-display text-xl font-semibold">Datos del cliente</h2>
          <ClientForm key={client.updated_at} client={client} cancelHref="/clientes" />
        </Card>

        <Card>
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-semibold">Expedientes</h2>
            <Link href={`/expedientes/nuevo?client_id=${client.id}`} className={secondaryButtonClass}>
              Nuevo expediente
            </Link>
          </div>
          {matters.length === 0 ? (
            <EmptyState title="Sin expedientes" text="Este cliente todavía no tiene asuntos abiertos." />
          ) : (
            <ul className="divide-y divide-ink-200">
              {matters.map((m) => (
                <li key={m.id} className="py-3">
                  <Link href={`/expedientes/${m.id}`} className="group block">
                    <span className="flex items-center justify-between gap-3">
                      <span className="font-label text-xs tracking-wider text-ink-500">{m.reference}</span>
                      <StatusBadge status={m.status} />
                    </span>
                    <span className="mt-1 block font-semibold text-ink-900 group-hover:text-gold-link group-hover:underline">
                      {m.title}
                    </span>
                    <span className="text-sm text-ink-600">{areaLabels[m.area]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <RelatedDocuments scope={{ client_id: client.id }} />
    </>
  );
}
