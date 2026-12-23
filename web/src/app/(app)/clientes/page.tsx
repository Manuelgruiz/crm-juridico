import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SearchBar } from "@/components/SearchBar";
import { EmptyState, ListSkeleton, Notice, PageHeader, primaryButtonClass } from "@/components/ui";
import { apiFetch, describeApiError } from "@/lib/api";
import { kindLabels, type Client } from "@/lib/types";

export const metadata: Metadata = { title: "Clientes" };

type Search = Promise<{ q?: string }>;

export default function ClientsPage({ searchParams }: { searchParams: Search }) {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Fichas"
        title="Clientes"
        action={
          <Link href="/clientes/nuevo" className={primaryButtonClass}>
            Nuevo cliente
          </Link>
        }
      />
      <Suspense fallback={<ListSkeleton />}>
        <ClientsResults searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ClientsResults({ searchParams }: { searchParams: Search }) {
  const q = ((await searchParams).q ?? "").trim();

  let clients: Client[] = [];
  let failure: string | null = null;
  try {
    clients = await apiFetch<Client[]>(`/api/clients?${new URLSearchParams({ q, limit: "100" })}`);
  } catch (error) {
    failure = describeApiError(error);
  }

  return (
    <div className="space-y-6">
      <SearchBar
        label="Buscar clientes"
        placeholder="Busca por nombre, NIF, correo o teléfono"
        defaultValue={q}
      />
      {failure ? (
        <Notice message={failure} />
      ) : clients.length === 0 ? (
        q ? (
          <EmptyState title="Sin resultados" text={`Ningún cliente coincide con «${q}».`} />
        ) : (
          <EmptyState
            title="Todavía no hay clientes"
            text="Crea la primera ficha para empezar a abrir expedientes."
            action={
              <Link href="/clientes/nuevo" className={primaryButtonClass}>
                Nuevo cliente
              </Link>
            }
          />
        )
      ) : (
        <ClientsTable clients={clients} />
      )}
    </div>
  );
}

function ClientsTable({ clients }: { clients: Client[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-ink-200 bg-white shadow-card">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Clientes del despacho</caption>
        <thead className="border-b border-ink-200 bg-paper-2/60 font-label text-xs tracking-wider text-ink-600 uppercase">
          <tr>
            <th scope="col" className="px-5 py-3 font-medium">Nombre</th>
            <th scope="col" className="px-5 py-3 font-medium">Tipo</th>
            <th scope="col" className="px-5 py-3 font-medium">NIF / CIF</th>
            <th scope="col" className="hidden px-5 py-3 font-medium md:table-cell">Correo</th>
            <th scope="col" className="hidden px-5 py-3 font-medium md:table-cell">Teléfono</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-200">
          {clients.map((c) => (
            <tr key={c.id} className="hover:bg-paper">
              <th scope="row" className="px-5 py-3.5 font-semibold">
                <Link href={`/clientes/${c.id}`} className="text-ink-900 hover:text-gold-link hover:underline">
                  {c.full_name}
                </Link>
              </th>
              <td className="px-5 py-3.5 text-ink-600">{kindLabels[c.kind]}</td>
              <td className="px-5 py-3.5 text-ink-600">{c.tax_id ?? "—"}</td>
              <td className="hidden px-5 py-3.5 text-ink-600 md:table-cell">{c.email ?? "—"}</td>
              <td className="hidden px-5 py-3.5 text-ink-600 md:table-cell">{c.phone ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
