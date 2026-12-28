"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { apiFetch, describeApiError } from "@/lib/api";
import { safeRevalidatePath } from "@/lib/safe-url";
import type { Deadline, DeadlineCalculation, DeadlineUnit } from "@/lib/types";

export type CalculatorInput = {
  notified_on: string;
  amount: string;
  unit: DeadlineUnit;
  andalucia: boolean;
  august_business: boolean;
};

export type CalculatorState = {
  error: string | null;
  input: CalculatorInput | null;
  result: DeadlineCalculation | null;
};

const units: DeadlineUnit[] = ["business_days", "months", "years"];

/** The date arithmetic lives in the API (tested and deterministic); the UI only asks. */
export async function calculateDeadline(_prev: CalculatorState, formData: FormData): Promise<CalculatorState> {
  const unit = String(formData.get("unit") ?? "");
  const input: CalculatorInput = {
    notified_on: String(formData.get("notified_on") ?? ""),
    amount: String(formData.get("amount") ?? "").trim(),
    unit: units.includes(unit as DeadlineUnit) ? (unit as DeadlineUnit) : "business_days",
    andalucia: formData.get("andalucia") === "on",
    august_business: formData.get("august_business") === "on",
  };

  const amount = Number(input.amount);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.notified_on)) {
    return { error: "Indica la fecha de notificación.", input, result: null };
  }
  if (!Number.isInteger(amount) || amount <= 0) {
    return { error: "El plazo debe ser un número entero mayor que cero.", input, result: null };
  }

  try {
    const result = await apiFetch<DeadlineCalculation>("/api/deadlines/calculate", {
      method: "POST",
      body: JSON.stringify({
        notified_on: input.notified_on,
        amount,
        unit: input.unit,
        ...(input.andalucia ? { region: "andalucia" } : {}),
        august_business: input.august_business,
      }),
    });
    return { error: null, input, result };
  } catch (error) {
    return { error: describeApiError(error), input, result: null };
  }
}

export type SaveDeadlineState = { error: string | null };

export async function saveDeadline(_prev: SaveDeadlineState, formData: FormData): Promise<SaveDeadlineState> {
  const matterId = String(formData.get("matter_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const dueOn = String(formData.get("due_on") ?? "");
  const notifiedOn = String(formData.get("notified_on") ?? "");
  const businessDays = Number(formData.get("business_days") ?? "");

  if (!matterId) return { error: "Elige el expediente." };
  if (!title) return { error: "Ponle un título al plazo." };

  try {
    await apiFetch<Deadline>("/api/deadlines", {
      method: "POST",
      body: JSON.stringify({
        matter_id: matterId,
        title,
        kind: "procedural",
        due_on: dueOn,
        notified_on: notifiedOn || null,
        business_days: Number.isInteger(businessDays) && businessDays > 0 ? businessDays : null,
      }),
    });
  } catch (error) {
    return { error: describeApiError(error) };
  }
  redirect(`/expedientes/${matterId}?plazo=1`);
}

/** Marks a deadline as done (or pending again) and refreshes the page that shows it. */
export async function setDeadlineStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const status = formData.get("status") === "done" ? "done" : "pending";
  const back = safeRevalidatePath(String(formData.get("back") ?? "/"));
  await apiFetch<Deadline>(`/api/deadlines/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
  revalidatePath(back);
}
