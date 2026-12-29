import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AgentChat } from "@/components/AgentChat";
import { AgentHistory } from "@/components/AgentHistory";
import { DraftCard } from "@/components/DraftCard";
import { RelatedDeadlines } from "@/components/RelatedDeadlines";
import { RelatedDocuments } from "@/components/RelatedDocuments";
import { BackLink, Card, ListSkeleton, Notice, StatusBadge } from "@/components/ui";
import { ApiError, apiFetch, describeApiError } from "@/lib/api";
import { areaLabels, formatDate, type Matter } from "@/lib/types";
import { MatterForm } from "../MatterForm";

export const metadata: Metadata = { title: "Expediente" };

type Params = Promise<{ id: string }>;
type Search = Promise<{ guardado?: string; plazo?: string }>;

export default function MatterPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <div className="space-y-6">
      <BackLink href="/expedientes">Expedientes</BackLink>
      <Suspense fallback={<ListSkeleton />}>
        <MatterDetail params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function MatterDetail({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { id } = await params;
  const search = await searchParams;
  const saved = search.guardado === "1";
  const deadlineSaved = search.plazo === "1";

  let matter: Matter | null = null;
  let failure: string | null = null;
  try {
    matter = await apiFetch<Matter>(`/api/matters/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 422)) notFound();
    failure = describeApiError(error);
  }
  if (!matter) return <Notice message={failure ?? "No se pudo cargar el expediente."} />;

  const facts: [string, React.ReactNode][] = [
    [
      "Cliente",
      <Link key="c" href={`/clientes/${matter.client_id}`} className="font-semibold text-gold-link hover:underline">
        {matter.client_name}
      </Link>,
    ],
    ["Área", areaLabels[matter.area]],
    ["Juzgado", matter.court ?? "—"],
    ["N.º de autos", matter.case_number ?? "—"],
    ["Parte contraria", matter.opposing_party ?? "—"],
    ["Apertura", formatDate(matter.opened_on)],
  ];

  return (
    <>
      <div>
        <p className="flex items-center gap-3 font-label text-xs tracking-[0.24em] text-gold-deep uppercase">
          Expediente {matter.reference}
          <StatusBadge status={matter.status} />
        </p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-ink-900">{matter.title}</h1>
      </div>

      {deadlineSaved && (
        <p role="status" className="rounded-xl border border-forest/30 bg-forest/5 px-4 py-3 text-sm text-forest">
          Plazo guardado en el expediente.
        </p>
      )}
      {saved && (
        <p role="status" className="rounded-xl border border-forest/30 bg-forest/5 px-4 py-3 text-sm text-forest">
          Cambios guardados.
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <h2 className="mb-4 font-display text-xl font-semibold">Resumen</h2>
          <dl className="space-y-3 text-sm">
            {facts.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[8rem_1fr] gap-3">
                <dt className="text-ink-500">{label}</dt>
                <dd className="text-ink-900">{value}</dd>
              </div>
            ))}
          </dl>
          {matter.description && (
            <p className="mt-5 border-t border-ink-200 pt-4 text-sm leading-relaxed whitespace-pre-line text-ink-600">
              {matter.description}
            </p>
          )}
        </Card>
        <Card>
          <h2 className="mb-5 font-display text-xl font-semibold">Editar expediente</h2>
          <MatterForm key={matter.updated_at} matter={matter} cancelHref={`/clientes/${matter.client_id}`} />
        </Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <RelatedDeadlines matterId={matter.id} />
        <RelatedDocuments scope={{ matter_id: matter.id }} />
      </div>
      <Card>
        <p className="font-label text-xs tracking-[0.24em] text-forest uppercase">Asistente IA</p>
        <h2 className="mb-4 font-display text-xl font-semibold">Pregunta sobre este expediente</h2>
        <AgentChat
          matterId={matter.id}
          suggestions={[
            "Resúmeme el estado de este expediente y sus plazos.",
            "Me han notificado hoy un requerimiento con 5 días hábiles para aportar documentación. Calcula el vencimiento y déjame preparado el plazo.",
          ]}
        />
      </Card>
      <DraftCard matterId={matter.id} clientId={matter.client_id} />
      <AgentHistory matterId={matter.id} />
    </>
  );
}
