"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { Field, FormError, inputClass } from "@/components/ui";
import type { Client } from "@/lib/types";
import { saveClient, type ClientFormState, type ClientFormValues } from "./actions";

function initialValues(client: Client | null): ClientFormValues {
  return {
    kind: client?.kind ?? "person",
    full_name: client?.full_name ?? "",
    tax_id: client?.tax_id ?? "",
    email: client?.email ?? "",
    phone: client?.phone ?? "",
    address: client?.address ?? "",
    notes: client?.notes ?? "",
  };
}

export function ClientForm({ client, cancelHref }: { client: Client | null; cancelHref: string }) {
  const [state, formAction] = useActionState<ClientFormState, FormData>(
    saveClient.bind(null, client?.id ?? null),
    { error: null, values: null },
  );
  const v = state.values ?? initialValues(client);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <fieldset>
        <legend className="text-sm font-semibold text-ink-800">Tipo de cliente</legend>
        <div className="mt-2 flex gap-6">
          {[
            ["person", "Persona física"],
            ["company", "Empresa"],
          ].map(([value, label]) => (
            <label key={value} className="flex items-center gap-2 text-ink-800">
              <input
                type="radio"
                name="kind"
                value={value}
                defaultChecked={v.kind === value}
                className="h-4 w-4 accent-gold-deep"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Nombre completo o razón social *">
          <input name="full_name" required defaultValue={v.full_name} className={inputClass} />
        </Field>
        <Field label="NIF / CIF">
          <input name="tax_id" defaultValue={v.tax_id} placeholder="12345678Z" className={inputClass} />
        </Field>
        <Field label="Correo electrónico">
          <input name="email" type="email" defaultValue={v.email} className={inputClass} />
        </Field>
        <Field label="Teléfono">
          <input name="phone" type="tel" defaultValue={v.phone} className={inputClass} />
        </Field>
      </div>
      <Field label="Dirección">
        <input name="address" defaultValue={v.address} className={inputClass} />
      </Field>
      <Field label="Notas">
        <textarea name="notes" rows={4} defaultValue={v.notes} className={inputClass} />
      </Field>

      <FormError message={state.error} />

      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton pendingText="Guardando…">{client ? "Guardar cambios" : "Crear cliente"}</SubmitButton>
        <Link href={cancelHref} className="text-sm font-semibold text-ink-600 hover:text-ink-900">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
