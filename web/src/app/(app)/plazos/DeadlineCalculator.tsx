"use client";

import { useActionState } from "react";
import { LegalSources } from "@/components/LegalSources";
import { SubmitButton } from "@/components/SubmitButton";
import { Card, Field, FormError, inputClass } from "@/components/ui";
import { deadlineUnitLabels, formatLongDate, type DeadlineCalculation, type DeadlineUnit } from "@/lib/types";
import { calculateDeadline, saveDeadline, type CalculatorInput, type CalculatorState } from "./actions";

type MatterOption = { id: string; label: string };

export function DeadlineCalculator({ matters, defaultMatterId }: { matters: MatterOption[]; defaultMatterId: string }) {
  const [state, formAction] = useActionState<CalculatorState, FormData>(calculateDeadline, {
    error: null,
    input: null,
    result: null,
  });
  const v = state.input;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <Card className="h-fit">
        <h2 className="mb-5 font-display text-xl font-semibold">Datos del plazo</h2>
        <form action={formAction} className="space-y-5" noValidate>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Fecha de notificación *">
              <input
                type="date"
                name="notified_on"
                required
                defaultValue={v?.notified_on ?? ""}
                className={inputClass}
              />
            </Field>
            <Field label="Plazo *">
              <div className="flex gap-2">
                <input
                  type="number"
                  name="amount"
                  min={1}
                  step={1}
                  required
                  defaultValue={v?.amount ?? "20"}
                  aria-label="Cantidad"
                  className={`${inputClass} w-24`}
                />
                <select
                  name="unit"
                  defaultValue={v?.unit ?? "business_days"}
                  aria-label="Unidad"
                  className={inputClass}
                >
                  {(Object.keys(deadlineUnitLabels) as DeadlineUnit[]).map((u) => (
                    <option key={u} value={u}>
                      {deadlineUnitLabels[u]}
                    </option>
                  ))}
                </select>
              </div>
            </Field>
          </div>
          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-ink-800">Calendario</legend>
            <label className="flex items-start gap-3 text-ink-800">
              <input
                type="checkbox"
                name="andalucia"
                defaultChecked={v?.andalucia ?? false}
                className="mt-1 h-4 w-4 accent-gold-deep"
              />
              <span>Incluir festivos autonómicos de Andalucía</span>
            </label>
            <label className="flex items-start gap-3 text-ink-800">
              <input
                type="checkbox"
                name="august_business"
                defaultChecked={v?.august_business ?? false}
                className="mt-1 h-4 w-4 accent-gold-deep"
              />
              <span>
                Agosto es hábil
                <span className="block text-xs text-ink-500">Por ejemplo, en actuaciones urgentes o en el orden penal.</span>
              </span>
            </label>
          </fieldset>
          <FormError message={state.error} />
          <SubmitButton pendingText="Calculando…">Calcular vencimiento</SubmitButton>
        </form>
      </Card>

      {state.result && v ? (
        <CalculationResult
          key={state.result.due_on + v.notified_on}
          result={state.result}
          input={v}
          matters={matters}
          defaultMatterId={defaultMatterId}
        />
      ) : (
        <div className="rounded-2xl border border-dashed border-ink-200 bg-white/60 px-6 py-12 text-center text-ink-600">
          Introduce la fecha de notificación y el plazo. El cálculo descuenta fines de semana, festivos y agosto, y
          te dice qué días ha saltado.
        </div>
      )}
    </div>
  );
}

function CalculationResult({
  result,
  input,
  matters,
  defaultMatterId,
}: {
  result: DeadlineCalculation;
  input: CalculatorInput;
  matters: MatterOption[];
  defaultMatterId: string;
}) {
  const [saveState, saveAction] = useActionState(saveDeadline, { error: null });

  return (
    <section aria-live="polite" className="space-y-6">
      <div className="surface-ink rounded-2xl px-8 py-8 text-paper shadow-card">
        <p className="font-label text-xs tracking-[0.24em] text-gold-soft uppercase">Vence el</p>
        <p className="mt-2 font-display text-3xl font-semibold first-letter:uppercase">
          {formatLongDate(result.due_on)}
        </p>
        {result.grace_until && (
          <p className="mt-3 text-paper/85">
            Puedes presentar el escrito hasta las 15:00 del{" "}
            <strong className="text-gold-soft">{formatLongDate(result.grace_until)}</strong> (día de gracia).
          </p>
        )}
      </div>

      <Card>
        <h3 className="font-display text-lg font-semibold">Cómo se ha calculado</h3>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-600">
          {result.rules_applied.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
        {result.skipped.length > 0 && (
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer font-semibold text-gold-link">
              {result.skipped.length} días inhábiles descontados
            </summary>
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto text-ink-600">
              {result.skipped.map((s) => (
                <li key={s.date}>
                  <span className="font-semibold text-ink-800 first-letter:uppercase">{formatLongDate(s.date)}</span>
                  {" · "}
                  {s.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="mt-4">
          <LegalSources citations={result.sources ?? []} title="Artículos aplicados" />
        </div>
      </Card>

      <Card>
        <h3 className="mb-4 font-display text-lg font-semibold">Guardar en un expediente</h3>
        <form action={saveAction} className="space-y-4" noValidate>
          <input type="hidden" name="due_on" value={result.due_on} />
          <input type="hidden" name="notified_on" value={input.notified_on} />
          {input.unit === "business_days" && <input type="hidden" name="business_days" value={input.amount} />}
          <Field label="Expediente *">
            <select name="matter_id" defaultValue={defaultMatterId} className={inputClass}>
              <option value="">Elige un expediente…</option>
              {matters.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Título *">
            <input
              name="title"
              defaultValue={`Plazo de ${input.amount} ${deadlineUnitLabels[input.unit]}`}
              className={inputClass}
            />
          </Field>
          <FormError message={saveState.error} />
          <SubmitButton pendingText="Guardando…">Guardar plazo</SubmitButton>
        </form>
      </Card>
    </section>
  );
}
