"use client";

import Link from "next/link";
import { useActionState } from "react";
import { LegalSources } from "@/components/LegalSources";
import { Card, FormError, primaryButtonClass } from "@/components/ui";
import { formatLongDate, type AiReading, type ProposedDeadline } from "@/lib/types";
import { addProposedDeadline, readDocument, type ReadingState } from "./reading-actions";

export function AiReadingPanel({
  documentId,
  readable,
  savedReading,
}: {
  documentId: string;
  readable: boolean;
  savedReading: AiReading | null;
}) {
  const [state, readAction, reading] = useActionState<ReadingState>(readDocument.bind(null, documentId), {
    error: null,
    reading: savedReading,
    proposed: null,
  });

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-label text-xs tracking-[0.24em] text-forest uppercase">Asistente IA</p>
          <h2 className="font-display text-xl font-semibold">Lectura del documento</h2>
        </div>
        {readable && (
          <form action={readAction}>
            <button type="submit" disabled={reading} className={primaryButtonClass}>
              {reading ? "Leyendo…" : state.reading ? "Volver a leer" : "Leer con IA"}
            </button>
          </form>
        )}
      </div>

      {!readable && <p className="text-sm text-ink-600">La IA solo puede leer documentos PDF o de texto.</p>}
      {reading && (
        <p role="status" className="text-sm text-ink-600">
          Leyendo el documento… suele tardar unos segundos.
        </p>
      )}
      <FormError message={state.error} />

      {state.reading ? (
        <ReadingView reading={state.reading} />
      ) : (
        readable &&
        !reading && (
          <p className="text-sm text-ink-600">
            La IA resume el documento, identifica partes y fechas y, si hay un plazo, te propone el vencimiento
            calculado. Nada se guarda en el expediente sin tu confirmación.
          </p>
        )
      )}

      {state.proposed && <ProposedDeadlineCard key={state.proposed.due_on} proposed={state.proposed} />}
    </Card>
  );
}

function ReadingView({ reading }: { reading: AiReading }) {
  return (
    <div className="space-y-4 text-sm">
      <p>
        <span className="rounded-full bg-paper-2 px-2.5 py-0.5 text-xs font-semibold text-ink-800">
          {reading.document_type}
        </span>
      </p>
      <p className="leading-relaxed text-ink-800">{reading.summary}</p>
      {reading.parties.length > 0 && (
        <div>
          <h3 className="font-semibold text-ink-900">Partes</h3>
          <ul className="mt-1 list-disc pl-5 text-ink-600">
            {reading.parties.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      {reading.key_dates.length > 0 && (
        <div>
          <h3 className="font-semibold text-ink-900">Fechas clave</h3>
          <ul className="mt-1 space-y-1 text-ink-600">
            {reading.key_dates.map((d) => (
              <li key={d.date + d.description}>
                <span className="font-semibold text-ink-800 first-letter:uppercase">{formatLongDate(d.date)}</span>
                {" · "}
                {d.description}
              </li>
            ))}
          </ul>
        </div>
      )}
      <LegalSources citations={reading.citations ?? []} title="Leyes citadas" />
    </div>
  );
}

function ProposedDeadlineCard({ proposed }: { proposed: ProposedDeadline }) {
  const [state, addAction, adding] = useActionState(addProposedDeadline.bind(null, proposed), {
    error: null,
    added: null,
  });

  return (
    <div className="mt-6 rounded-2xl border border-gold-muted/40 bg-paper p-5">
      <p className="font-label text-xs tracking-[0.24em] text-gold-deep uppercase">Plazo propuesto</p>
      <p className="mt-1 font-semibold text-ink-900">{proposed.title}</p>
      <p className="mt-2 text-ink-800">
        Vence el <strong className="first-letter:uppercase">{formatLongDate(proposed.due_on)}</strong>
        {proposed.grace_until && <> (día de gracia {formatLongDate(proposed.grace_until)})</>}
      </p>
      {proposed.rules_applied.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-xs text-ink-600">
          {proposed.rules_applied.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-ink-500">
        La fecha la calcula el sistema con las reglas procesales, no la IA. Revísala antes de añadirla.
      </p>
      <FormError message={state.error} />
      {state.added ? (
        <p role="status" className="mt-4 text-sm text-forest">
          Plazo añadido.{" "}
          <Link href={`/expedientes/${proposed.matter_id}`} className="font-semibold underline">
            Ver el expediente
          </Link>
        </p>
      ) : (
        <form action={addAction} className="mt-4">
          <button type="submit" disabled={adding} className={primaryButtonClass}>
            {adding ? "Añadiendo…" : "Añadir plazo"}
          </button>
        </form>
      )}
    </div>
  );
}
