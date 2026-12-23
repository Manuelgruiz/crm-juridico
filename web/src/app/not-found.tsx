import Link from "next/link";
import { ColumnMark } from "@/components/Logo";
import { primaryButtonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <ColumnMark className="h-14 w-14" />
      <p className="mt-6 font-label text-xs tracking-[0.24em] text-gold-deep uppercase">Error 404</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-ink-900">No encontramos esta página</h1>
      <p className="mt-3 max-w-md text-ink-600">
        Puede que el cliente o el expediente ya no exista, o que el enlace esté mal escrito.
      </p>
      <Link href="/" className={`mt-8 ${primaryButtonClass}`}>
        Volver al inicio
      </Link>
    </main>
  );
}
