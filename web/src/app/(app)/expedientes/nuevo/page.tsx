import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink, Card, EmptyState, ListSkeleton, Notice, PageHeader, primaryButtonClass } from "@/components/ui";
import { apiFetch, describeApiError } from "@/lib/api";
import type { Client } from "@/lib/types";
import { MatterForm } from "../MatterForm";

export const metadata: Metadata = { title: "Nuevo expediente" };

type Search = Promise<{ client_id?: string }>;

export default function NewMatterPage({ searchParams }: { searchParams: Search }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <BackLink href="/expedientes">Expedientes</BackLink>
      <PageHeader eyebrow="Asuntos" title="Nuevo expediente" />
      <Suspense fallback={<ListSkeleton />}>
        <NewMatterForm searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewMatterForm({ searchParams }: { searchParams: Search }) {
  const clientId = (await searchParams).client_id ?? "";

  let clients: Client[] = [];
  try {
    clients = await apiFetch<Client[]>("/api/clients?limit=500");
  } catch (error) {
    return <Notice message={describeApiError(error)} />;
  }

  if (clients.length === 0) {
    return (
      <EmptyState
        title="Primero crea un cliente"
        text="Cada expediente pertenece a un cliente."
        action={
          <Link href="/clientes/nuevo" className={primaryButtonClass}>
            Nuevo cliente
          </Link>
        }
      />
    );
  }

  const options = clients.map(({ id, full_name }) => ({ id, full_name }));
  const preselected = options.some((c) => c.id === clientId) ? clientId : "";
  return (
    <Card>
      <MatterForm
        matter={null}
        clients={options}
        defaultClientId={preselected}
        cancelHref={preselected ? `/clientes/${preselected}` : "/expedientes"}
      />
    </Card>
  );
}
