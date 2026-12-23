import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/Logo";
import { NavLinks, NavList, type NavItem } from "@/components/NavLinks";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "../login/actions";

const nav: NavItem[] = [
  { href: "/", label: "Inicio", ready: true },
  { href: "/clientes", label: "Clientes", ready: true },
  { href: "/expedientes", label: "Expedientes", ready: true },
  { href: "/documentos", label: "Documentos", ready: true },
  { href: "/plazos", label: "Plazos", ready: true },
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
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-3">
          <Link href="/" aria-label="Despacho Virtual, inicio">
            <Logo />
          </Link>
          <nav aria-label="Principal" className="order-last w-full md:order-none md:w-auto">
            <Suspense fallback={<NavList items={nav} pathname="" />}>
              <NavLinks items={nav} />
            </Suspense>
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
