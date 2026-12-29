import Link from "next/link";
import type { MatterStatus } from "@/lib/types";
import { statusLabels } from "@/lib/types";

export const inputClass =
  "mt-1 block w-full rounded-xl border border-ink-200 bg-paper px-4 py-2.5 text-ink-900 " +
  "placeholder:text-ink-500 focus:border-gold-muted focus:bg-white focus:outline-none " +
  "focus:ring-2 focus:ring-gold-400/40";

export const primaryButtonClass =
  "btn-gold inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 " +
  "font-label text-sm font-bold tracking-wide uppercase disabled:opacity-70";

export const secondaryButtonClass =
  "inline-flex items-center justify-center rounded-full border border-gold-muted/45 px-4 py-2 " +
  "text-sm font-semibold text-gold-link transition-colors hover:border-gold-deep hover:text-ink-900";

export function PageHeader({
  eyebrow,
  title,
  action,
}: {
  eyebrow: string;
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="font-label text-xs tracking-[0.24em] text-gold-deep uppercase">{eyebrow}</p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-ink-900">{title}</h1>
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 rounded-2xl border border-ink-200 bg-white p-6 shadow-card ${className}`}>{children}</div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-sm font-semibold text-ink-800">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-500">{hint}</span>}
    </label>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
      {message}
    </p>
  );
}

export function Notice({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-2xl border border-danger/30 bg-danger/5 px-5 py-4 text-danger">
      {message}
    </p>
  );
}

export function EmptyState({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-ink-200 bg-white/60 px-6 py-12 text-center">
      <p className="font-display text-xl font-semibold text-ink-900">{title}</p>
      <p className="mt-2 text-ink-600">{text}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

const statusStyles: Record<MatterStatus, string> = {
  open: "bg-forest/10 text-forest",
  on_hold: "bg-gold-400/20 text-gold-link",
  closed: "bg-ink-200/60 text-ink-600",
};

export function StatusBadge({ status }: { status: MatterStatus }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyles[status]}`}>
      {statusLabels[status]}
    </span>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-sm font-semibold text-gold-link hover:text-ink-900">
      ← {children}
    </Link>
  );
}

export function ListSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="space-y-3">
      <span className="sr-only">Cargando…</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-2xl bg-white/70" />
      ))}
    </div>
  );
}
