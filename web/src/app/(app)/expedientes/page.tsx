import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SearchBar } from "@/components/SearchBar";
import {
  EmptyState,
  ListSkeleton,
  Notice,
  PageHeader,
  StatusBadge,
  inputClass,
  primaryButtonClass,
} from "@/components/ui";
import { apiFetch, describeApiError } from "@/lib/api";
import {
  areaLabels,
  formatDate,
  statusLabels,
  type Matter,
  type MatterStatus,
} from "@/lib/types";

export const metadata: Metadata = { title: "Expedientes" };

type Search = Promise<{ q?: string; status?: string }>;

export default function MattersPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Asuntos"
        title="Expedientes"
        action={
          <Link href="/expedientes/nuevo" className={primaryButtonClass}>
            Nuevo expediente
          </Link>
        }
      />
      <Suspense fallback={<ListSkeleton />}>
        <MattersResults searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function MattersResults({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const status =
    params.status && params.status in statusLabels
      ? (params.status as MatterStatus)
      : "";

  let matters: Matter[] = [];
  let failure: string | null = null;
  try {
    const query = new URLSearchParams({ q });
    if (status) query.set("status", status);
    matters = await apiFetch<Matter[]>(`/api/matters?${query}`);
  } catch (error) {
    failure = describeApiError(error);
  }

  const filtered = Boolean(q || status);
  return (
    <div className="space-y-6">
      <SearchBar
        label="Buscar expedientes"
        placeholder="Busca por título, cliente, referencia, n.º de autos o contraria"
        defaultValue={q}
      >
        <label>
          <span className="sr-only">Estado</span>
          <select name="status" defaultValue={status} className={inputClass}>
            <option value="">Todos los estados</option>
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </SearchBar>

      {failure ? (
        <Notice message={failure} />
      ) : matters.length === 0 ? (
        filtered ? (
          <EmptyState
            title="Sin resultados"
            text="Ningún expediente coincide con la búsqueda."
          />
        ) : (
          <EmptyState
            title="Todavía no hay expedientes"
            text="Abre el primero desde aquí o desde la ficha de un cliente."
            action={
              <Link href="/expedientes/nuevo" className={primaryButtonClass}>
                Nuevo expediente
              </Link>
            }
          />
        )
      ) : (
        <>
          <ul className="space-y-3 md:hidden">
            {matters.map((m) => (
              <li
                key={m.id}
                className="relative rounded-2xl border border-ink-200 bg-white p-4 shadow-card"
              >
                <p className="flex items-center justify-between gap-3">
                  <span className="font-label text-xs tracking-wider text-ink-500">
                    {m.reference}
                  </span>
                  <StatusBadge status={m.status} />
                </p>
                <Link
                  href={`/expedientes/${m.id}`}
                  className="mt-1 block font-semibold text-ink-900 after:absolute after:inset-0 hover:text-gold-link"
                >
                  {m.title}
                </Link>
                <p className="mt-1 text-sm text-ink-600">
                  {m.client_name} · {areaLabels[m.area]} ·{" "}
                  {formatDate(m.opened_on)}
                </p>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border border-ink-200 bg-white shadow-card md:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Expedientes del despacho</caption>
              <thead className="border-b border-ink-200 bg-paper-2/60 font-label text-xs tracking-wider text-ink-600 uppercase">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">
                    Referencia
                  </th>
                  <th scope="col" className="px-5 py-3 font-medium">
                    Asunto
                  </th>
                  <th scope="col" className="px-5 py-3 font-medium">
                    Cliente
                  </th>
                  <th
                    scope="col"
                    className="hidden px-5 py-3 font-medium md:table-cell"
                  >
                    Área
                  </th>
                  <th scope="col" className="px-5 py-3 font-medium">
                    Estado
                  </th>
                  <th
                    scope="col"
                    className="hidden px-5 py-3 font-medium lg:table-cell"
                  >
                    Apertura
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-200">
                {matters.map((m) => (
                  <tr key={m.id} className="hover:bg-paper">
                    <td className="px-5 py-3.5 font-label tracking-wider text-ink-500">
                      {m.reference}
                    </td>
                    <th scope="row" className="px-5 py-3.5 font-semibold">
                      <Link
                        href={`/expedientes/${m.id}`}
                        className="text-ink-900 hover:text-gold-link hover:underline"
                      >
                        {m.title}
                      </Link>
                    </th>
                    <td className="px-5 py-3.5 text-ink-600">
                      <Link
                        href={`/clientes/${m.client_id}`}
                        className="hover:text-gold-link hover:underline"
                      >
                        {m.client_name}
                      </Link>
                    </td>
                    <td className="hidden px-5 py-3.5 text-ink-600 md:table-cell">
                      {areaLabels[m.area]}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={m.status} />
                    </td>
                    <td className="hidden px-5 py-3.5 text-ink-600 lg:table-cell">
                      {formatDate(m.opened_on)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
