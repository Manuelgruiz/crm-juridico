"use server";

import { redirect } from "next/navigation";
import { apiFetch, describeApiError } from "@/lib/api";
import type { Client } from "@/lib/types";

export type ClientFormValues = {
  kind: string;
  full_name: string;
  tax_id: string;
  email: string;
  phone: string;
  address: string;
  notes: string;
};

export type ClientFormState = { error: string | null; values: ClientFormValues | null };

function readForm(formData: FormData): ClientFormValues {
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  return {
    kind: text("kind") === "company" ? "company" : "person",
    full_name: text("full_name"),
    tax_id: text("tax_id"),
    email: text("email"),
    phone: text("phone"),
    address: text("address"),
    notes: text("notes"),
  };
}

function toPayload(values: ClientFormValues) {
  const orNull = (value: string) => (value === "" ? null : value);
  return {
    kind: values.kind,
    full_name: values.full_name,
    tax_id: orNull(values.tax_id),
    email: orNull(values.email),
    phone: orNull(values.phone),
    address: orNull(values.address),
    notes: orNull(values.notes),
  };
}

export async function saveClient(
  clientId: string | null,
  _prev: ClientFormState,
  formData: FormData,
): Promise<ClientFormState> {
  const values = readForm(formData);
  if (!values.full_name) {
    return { error: "El nombre es obligatorio.", values };
  }

  let saved: Client;
  try {
    saved = await apiFetch<Client>(clientId ? `/api/clients/${clientId}` : "/api/clients", {
      method: clientId ? "PATCH" : "POST",
      body: JSON.stringify(toPayload(values)),
    });
  } catch (error) {
    return { error: describeApiError(error), values };
  }

  redirect(`/clientes/${saved.id}${clientId ? "?guardado=1" : ""}`);
}
