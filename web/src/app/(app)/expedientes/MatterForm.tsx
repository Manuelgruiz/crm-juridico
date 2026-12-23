"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { Field, FormError, inputClass } from "@/components/ui";
import { areaLabels, statusLabels, type Matter } from "@/lib/types";
import { saveMatter, type MatterFormState, type MatterFormValues } from "./actions";

type ClientOption = { id: string; full_name: string };

function initialValues(matter: Matter | null, clientId: string): MatterFormValues {
  return {
    client_id: matter?.client_id ?? clientId,
    title: matter?.title ?? "",
    area: matter?.area ?? "civil",
    status: matter?.status ?? "open",
    court: matter?.court ?? "",
    case_number: matter?.case_number ?? "",
    opposing_party: matter?.opposing_party ?? "",
    description: matter?.description ?? "",
  };
}

export function MatterForm({
  matter,
  clients = [],
  defaultClientId = "",
  cancelHref,
}: {
  matter: Matter | null;
  clients?: ClientOption[];
  defaultClientId?: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<MatterFormState, FormData>(
    saveMatter.bind(null, matter?.id ?? null),
    { error: null, values: null },
  );
  const v = state.values ?? initialValues(matter, defaultClientId);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {!matter && (
        <Field label="Cliente *">
          <select name="client_id" required defaultValue={v.client_id} className={inputClass}>
            <option value="">Elige un cliente…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Field label="Título del asunto *">
        <input
          name="title"
          required
          defaultValue={v.title}
          placeholder="Reclamación de cantidad por impago"
          className={inputClass}
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Área">
          <select name="area" defaultValue={v.area} className={inputClass}>
            {Object.entries(areaLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {matter && (
          <Field label="Estado">
            <select name="status" defaultValue={v.status} className={inputClass}>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Juzgado">
          <input
            name="court"
            defaultValue={v.court}
            placeholder="Juzgado de Primera Instancia n.º 3 de Madrid"
            className={inputClass}
          />
        </Field>
        <Field label="N.º de autos">
          <input name="case_number" defaultValue={v.case_number} placeholder="123/2027" className={inputClass} />
        </Field>
        <Field label="Parte contraria">
          <input name="opposing_party" defaultValue={v.opposing_party} className={inputClass} />
        </Field>
      </div>

      <Field label="Descripción">
        <textarea name="description" rows={4} defaultValue={v.description} className={inputClass} />
      </Field>

      <FormError message={state.error} />

      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton pendingText="Guardando…">{matter ? "Guardar cambios" : "Abrir expediente"}</SubmitButton>
        <Link href={cancelHref} className="text-sm font-semibold text-ink-600 hover:text-ink-900">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
