"use server";

import { redirect } from "next/navigation";
import { apiFetch, describeApiError } from "@/lib/api";
import type { Matter } from "@/lib/types";

export type MatterFormValues = {
  client_id: string;
  title: string;
  area: string;
  status: string;
  court: string;
  case_number: string;
  opposing_party: string;
  description: string;
};

export type MatterFormState = { error: string | null; values: MatterFormValues | null };

function readForm(formData: FormData): MatterFormValues {
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  return {
    client_id: text("client_id"),
    title: text("title"),
    area: text("area") || "otro",
    status: text("status") || "open",
    court: text("court"),
    case_number: text("case_number"),
    opposing_party: text("opposing_party"),
    description: text("description"),
  };
}

export async function saveMatter(
  matterId: string | null,
  _prev: MatterFormState,
  formData: FormData,
): Promise<MatterFormState> {
  const values = readForm(formData);
  if (!matterId && !values.client_id) return { error: "Elige el cliente del expediente.", values };
  if (!values.title) return { error: "El título es obligatorio.", values };

  const orNull = (value: string) => (value === "" ? null : value);
  const common = {
    title: values.title,
    area: values.area,
    court: orNull(values.court),
    case_number: orNull(values.case_number),
    opposing_party: orNull(values.opposing_party),
    description: orNull(values.description),
  };
  // The client of an existing matter is fixed; only new matters choose one.
  const payload = matterId ? { ...common, status: values.status } : { ...common, client_id: values.client_id };

  let saved: Matter;
  try {
    saved = await apiFetch<Matter>(matterId ? `/api/matters/${matterId}` : "/api/matters", {
      method: matterId ? "PATCH" : "POST",
      body: JSON.stringify(payload),
    });
  } catch (error) {
    return { error: describeApiError(error), values };
  }

  redirect(`/expedientes/${saved.id}${matterId ? "?guardado=1" : ""}`);
}
