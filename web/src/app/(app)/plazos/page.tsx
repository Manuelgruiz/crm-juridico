import type { Metadata } from "next";
import { Suspense } from "react";
import { ListSkeleton, Notice, PageHeader } from "@/components/ui";
import { apiFetch, describeApiError } from "@/lib/api";
import type { Matter } from "@/lib/types";
import { DeadlineCalculator } from "./DeadlineCalculator";

export const metadata: Metadata = { title: "Calculadora de plazos" };

type Search = Promise<{ matter_id?: string }>;

export default function DeadlinesPage({ searchParams }: { searchParams: Search }) {
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Plazos procesales" title="Calculadora de plazos" />
      <Suspense fallback={<ListSkeleton />}>
        <Calculator searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Calculator({ searchParams }: { searchParams: Search }) {
  const matterId = (await searchParams).matter_id ?? "";
  let matters: Matter[] = [];
  try {
    matters = await apiFetch<Matter[]>("/api/matters?status=open");
  } catch (error) {
    return <Notice message={describeApiError(error)} />;
  }
  const options = matters.map((m) => ({ id: m.id, label: `${m.reference} · ${m.title} (${m.client_name})` }));
  return (
    <DeadlineCalculator
      matters={options}
      defaultMatterId={options.some((m) => m.id === matterId) ? matterId : ""}
    />
  );
}
