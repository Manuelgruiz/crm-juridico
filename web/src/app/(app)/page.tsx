import { io } from "next/cache";
import Link from "next/link";
import { DeadlineList, madridToday } from "@/components/DeadlineList";
import { ListSkeleton } from "@/components/ui";
import { Suspense } from "react";
import { ApiError, apiFetch, describeApiError } from "@/lib/api";
import type { Deadline } from "@/lib/types";

type Me = { id: string; email: string | null };

const sections: { title: string; text: string; href?: string }[] = [
  { title: "Clientes", text: "Crea, edita y busca fichas de personas y empresas.", href: "/clientes" },
  { title: "Expedientes", text: "Cada asunto vinculado a su cliente, con su estado.", href: "/expedientes" },
  { title: "Documentos", text: "Sube archivos a su expediente y vuelve a abrirlos.", href: "/documentos" },
  { title: "Asistente IA", text: "Lee notificaciones y propone plazos calculados." },
];

/** The API verifies the forwarded Supabase token on its own; this shows its verdict. */
async function ApiStatus() {
  let me: Me | null = null;
  let failure = "";
  try {
    me = await apiFetch<Me>("/api/me");
  } catch (error) {
    failure =
      error instanceof ApiError
        ? `La API rechazó la sesión (${error.status}: ${error.message}).`
        : "La API no responde.";
  }

  if (!me) {
    return (
      <StatusPill tone="warn" role="alert">
        {failure}
      </StatusPill>
    );
  }
  return (
    <StatusPill tone="ok">
      API conectada · sesión verificada para <strong>{me.email ?? "tu usuario"}</strong>
    </StatusPill>
  );
}

function StatusPill({
  tone,
  role,
  children,
}: {
  tone: "ok" | "warn" | "wait";
  role?: "alert";
  children: React.ReactNode;
}) {
  const dot = { ok: "bg-emerald-400", warn: "bg-gold-400", wait: "bg-paper/50" }[tone];
  return (
    <p role={role} className="mt-8 inline-flex items-center gap-3 rounded-full bg-white/10 px-4 py-2 text-sm">
      <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
      <span>{children}</span>
    </p>
  );
}

/** Pending deadlines due in the next 30 days, overdue ones included. */
async function UpcomingDeadlines() {
  await io();
  const today = madridToday();
  const until = new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);

  let deadlines: Deadline[] = [];
  try {
    deadlines = await apiFetch<Deadline[]>(`/api/deadlines?status=pending&until=${until}`);
  } catch (error) {
    return <p className="text-sm text-danger">{describeApiError(error)}</p>;
  }
  if (deadlines.length === 0) {
    return <p className="text-ink-600">No tienes plazos pendientes en los próximos 30 días.</p>;
  }
  return <DeadlineList deadlines={deadlines} today={today} back="/" />;
}

export default function HomePage() {
  return (
    <div className="space-y-10">
      <section className="surface-ink overflow-hidden rounded-3xl px-8 py-12 text-paper shadow-card sm:px-12">
        <p className="font-label text-xs tracking-[0.24em] text-gold-soft uppercase">Tu despacho</p>
        <h1 className="mt-3 max-w-2xl font-display text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
          Hola. Todo tu trabajo, <span className="accent-underline">en un solo sitio.</span>
        </h1>
        <Suspense fallback={<StatusPill tone="wait">Comprobando la sesión con la API…</StatusPill>}>
          <ApiStatus />
        </Suspense>
      </section>

      <section aria-labelledby="vencimientos" className="rounded-2xl border border-ink-200 bg-white p-6 shadow-card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <h2 id="vencimientos" className="font-display text-2xl font-semibold text-ink-900">
            Próximos vencimientos
          </h2>
          <Link href="/plazos" className="text-sm font-semibold text-gold-link hover:underline">
            Calcular un plazo
          </Link>
        </div>
        <Suspense fallback={<ListSkeleton />}>
          <UpcomingDeadlines />
        </Suspense>
      </section>

      <section aria-labelledby="secciones">
        <h2 id="secciones" className="font-display text-2xl font-semibold text-ink-900">
          Tu despacho
        </h2>
        <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {sections.map((item) => (
            <li key={item.title} className="relative rounded-2xl border border-ink-200 bg-white p-6 shadow-card">
              <h3 className="font-display text-lg font-semibold text-ink-900">
                {item.href ? (
                  <Link href={item.href} className="after:absolute after:inset-0 hover:text-gold-link">
                    {item.title}
                  </Link>
                ) : (
                  item.title
                )}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-600">{item.text}</p>
              {!item.href && (
                <p className="mt-3 font-label text-xs tracking-[0.2em] text-ink-500 uppercase">Próximamente</p>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
