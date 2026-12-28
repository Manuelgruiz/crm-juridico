import { Suspense } from "react";
import { buildAgentHistory, type AgentOutcome } from "@/lib/agent-history";
import { apiFetch, describeApiError } from "@/lib/api";
import type { AgentAction } from "@/lib/types";
import { Card, ListSkeleton } from "./ui";

const outcomeStyle: Record<AgentOutcome, { label: string; className: string }> = {
  pending: { label: "Pendiente de decidir", className: "bg-gold-400/20 text-gold-link" },
  confirmed: { label: "Confirmado", className: "bg-forest/10 text-forest" },
  rejected: { label: "Descartado", className: "bg-ink-200/60 text-ink-600" },
  failed: { label: "No se pudo aplicar", className: "bg-danger/10 text-danger" },
};

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Madrid",
  });
}

/**
 * Audit trail of the assistant on one matter: every change it proposed, whether a lawyer
 * confirmed or discarded it, who and when. The AI never writes without that decision.
 */
export function AgentHistory({ matterId }: { matterId: string }) {
  return (
    <Card>
      <p className="font-label text-xs tracking-[0.24em] text-forest uppercase">Trazabilidad</p>
      <h2 className="mb-1 font-display text-xl font-semibold">Historial del asistente</h2>
      <p className="mb-4 text-sm text-ink-600">
        Lo que la IA propuso en este expediente y la decisión que se tomó sobre cada propuesta.
      </p>
      <Suspense fallback={<ListSkeleton />}>
        <HistoryList matterId={matterId} />
      </Suspense>
    </Card>
  );
}

async function HistoryList({ matterId }: { matterId: string }) {
  let actions: AgentAction[] = [];
  try {
    actions = await apiFetch<AgentAction[]>(`/api/agent/actions?matter_id=${encodeURIComponent(matterId)}&limit=200`);
  } catch (error) {
    return <p className="text-sm text-danger">{describeApiError(error)}</p>;
  }

  const history = buildAgentHistory(actions);
  if (history.length === 0) {
    return <p className="text-sm text-ink-600">El asistente todavía no ha propuesto cambios en este expediente.</p>;
  }

  return (
    <ol className="space-y-4 border-l-2 border-ink-200 pl-5">
      {history.map((entry) => {
        const style = outcomeStyle[entry.outcome];
        return (
          <li key={entry.id} className="relative">
            <span
              aria-hidden="true"
              className="absolute top-1.5 -left-[27px] h-3 w-3 rounded-full border-2 border-white bg-gold-muted"
            />
            <p className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${style.className}`}>{style.label}</span>
              {entry.proposedAt && (
                <span className="text-xs text-ink-500">Propuesto el {formatDateTime(entry.proposedAt)}</span>
              )}
            </p>
            <p className="mt-1 text-sm font-semibold text-ink-900">{entry.summary}</p>
            {entry.decidedAt && (
              <p className="mt-0.5 text-xs text-ink-600">
                {entry.outcome === "rejected" ? "Descartado" : entry.outcome === "failed" ? "Intentado" : "Confirmado"}
                {entry.decidedBy ? ` por ${entry.decidedBy}` : ""} el {formatDateTime(entry.decidedAt)}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
