import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/Logo";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "../login/actions";

const nav = [
  { href: "/", label: "Inicio", ready: true },
  { href: "/clientes", label: "Clientes", ready: false },
  { href: "/expedientes", label: "Expedientes", ready: false },
  { href: "/documentos", label: "Documentos", ready: false },
  { href: "/asistente", label: "Asistente IA", ready: false },
];

async function UserEmail() {
  const supabase = await createClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  const email = typeof claims?.email === "string" ? claims.email : "";
  return email ? <span className="hidden text-sm text-ink-600 lg:inline">{email}</span> : null;
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-gold-muted/20 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-6 py-3">
          <Link href="/" aria-label="Despacho Virtual, inicio">
            <Logo />
          </Link>
          <nav aria-label="Principal" className="hidden md:block">
            <ul className="flex items-center gap-7">
              {nav.map((item) => (
                <li key={item.href}>
                  {item.ready ? (
                    <Link href={item.href} className="font-semibold text-gold-link hover:text-ink-900">
                      {item.label}
                    </Link>
                  ) : (
                    <span className="cursor-not-allowed font-semibold text-ink-500" title="Próximamente">
                      {item.label}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex items-center gap-4">
            <Suspense fallback={null}>
              <UserEmail />
            </Suspense>
            <form action={signOut}>
              <button
                type="submit"
                className="rounded-full border border-gold-muted/45 px-4 py-2 text-sm font-semibold text-gold-link transition-colors hover:border-gold-deep hover:text-ink-900"
              >
                Cerrar sesión
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-10">{children}</main>
    </div>
  );
}
