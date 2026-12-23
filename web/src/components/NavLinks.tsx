"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; ready: boolean };

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function NavLinks({ items }: { items: NavItem[] }) {
  return <NavList items={items} pathname={usePathname()} />;
}

/** Plain list; also the Suspense fallback while the current path is not known yet. */
export function NavList({ items, pathname }: { items: NavItem[]; pathname: string }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-6 gap-y-1 whitespace-nowrap">
      {items.map((item) => {
        if (!item.ready) {
          return (
            <li key={item.href}>
              <span className="cursor-not-allowed font-semibold text-ink-500" title="Próximamente">
                {item.label}
              </span>
            </li>
          );
        }
        const active = isActive(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`border-b-2 py-1 font-semibold transition-colors ${
                active ? "border-gold-muted text-ink-900" : "border-transparent text-gold-link hover:text-ink-900"
              }`}
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
