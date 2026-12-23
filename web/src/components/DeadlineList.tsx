import Link from "next/link";
import { setDeadlineStatus } from "@/app/(app)/plazos/actions";
import { daysUntil, deadlineKindLabels, formatLongDate, type Deadline } from "@/lib/types";

function urgency(days: number): { text: string; className: string } {
  if (days < 0) return { text: `Vencido hace ${-days} ${-days === 1 ? "día" : "días"}`, className: "bg-danger/10 text-danger" };
  if (days === 0) return { text: "Vence hoy", className: "bg-danger/10 text-danger" };
  if (days <= 3) return { text: `Faltan ${days} ${days === 1 ? "día" : "días"}`, className: "bg-gold-400/25 text-gold-link" };
  return { text: `Faltan ${days} días`, className: "bg-forest/10 text-forest" };
}

/** Deadlines ordered by due date, with urgency and a button to mark each one done. */
export function DeadlineList({
  deadlines,
  today,
  back,
  showMatter = true,
}: {
  deadlines: Deadline[];
  today: string;
  back: string;
  showMatter?: boolean;
}) {
  return (
    <ul className="divide-y divide-ink-200">
      {deadlines.map((d) => {
        const done = d.status === "done";
        const u = urgency(daysUntil(d.due_on, today));
        return (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2">
                <span className={`font-semibold ${done ? "text-ink-500 line-through" : "text-ink-900"}`}>{d.title}</span>
                {!done && (
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${u.className}`}>{u.text}</span>
                )}
              </p>
              <p className="text-sm text-ink-600">
                <span className="first-letter:uppercase">{formatLongDate(d.due_on)}</span> · {deadlineKindLabels[d.kind]}
                {showMatter && (
                  <>
                    {" · "}
                    <Link href={`/expedientes/${d.matter_id}`} className="text-gold-link hover:underline">
                      {d.matter_reference} · {d.client_name}
                    </Link>
                  </>
                )}
              </p>
            </div>
            <form action={setDeadlineStatus}>
              <input type="hidden" name="id" value={d.id} />
              <input type="hidden" name="status" value={done ? "pending" : "done"} />
              <input type="hidden" name="back" value={back} />
              <button
                type="submit"
                className="rounded-full border border-gold-muted/45 px-4 py-1.5 text-sm font-semibold text-gold-link hover:border-gold-deep hover:text-ink-900"
              >
                {done ? "Reabrir" : "Hecho"}
                <span className="sr-only">: {d.title}</span>
              </button>
            </form>
          </li>
        );
      })}
    </ul>
  );
}

/** Today's date in Madrid as YYYY-MM-DD. Call only after `await io()` (request time). */
export function madridToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
}
