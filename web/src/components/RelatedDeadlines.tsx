import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { apiFetch, describeApiError } from "@/lib/api";
import type { Deadline } from "@/lib/types";
import { DeadlineList, madridToday } from "./DeadlineList";
import { Card, ListSkeleton, secondaryButtonClass } from "./ui";

/** Deadlines card for a matter page, with a shortcut to the calculator scoped to it. */
export function RelatedDeadlines({ matterId }: { matterId: string }) {
  return (
    <Card>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="font-display text-xl font-semibold">Plazos</h2>
        <Link href={`/plazos?matter_id=${matterId}`} className={secondaryButtonClass}>
          Calcular plazo
        </Link>
      </div>
      <Suspense fallback={<ListSkeleton />}>
        <DeadlinesFor matterId={matterId} />
      </Suspense>
    </Card>
  );
}

async function DeadlinesFor({ matterId }: { matterId: string }) {
  let deadlines: Deadline[] = [];
  try {
    deadlines = await apiFetch<Deadline[]>(`/api/deadlines?matter_id=${encodeURIComponent(matterId)}`);
  } catch (error) {
    return <p className="text-sm text-danger">{describeApiError(error)}</p>;
  }
  if (deadlines.length === 0) return <p className="text-sm text-ink-600">Este expediente no tiene plazos.</p>;
  await io();
  return (
    <DeadlineList deadlines={deadlines} today={madridToday()} back={`/expedientes/${matterId}`} showMatter={false} />
  );
}
