import type { Metadata } from "next";
import { Logo } from "@/components/Logo";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Acceder" };

const highlights = [
  "Fichas de clientes y expedientes, siempre a mano.",
  "Documentos guardados en su expediente y listos para abrir.",
  "Plazos procesales calculados, nunca adivinados.",
];

export default function LoginPage() {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="surface-ink relative hidden flex-col justify-between p-12 text-paper lg:flex">
        <Logo tone="light" />
        <div className="max-w-lg">
          <h1 className="font-display text-5xl leading-tight font-semibold tracking-tight">
            Tu despacho, <span className="accent-underline">en orden.</span>
          </h1>
          <ul className="mt-8 space-y-4 text-lg text-paper/85">
            {highlights.map((text) => (
              <li key={text} className="flex gap-3">
                <span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-gold-400" />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-paper/60">CRM jurídico con asistente de IA · Datos ficticios</p>
      </section>

      <section className="flex items-center justify-center bg-white px-6 py-16">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Logo />
          </div>
          <p className="font-label text-xs tracking-[0.24em] text-gold-deep uppercase">
            Área privada
          </p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-ink-900">Accede a tu despacho</h2>
          <p className="mt-2 text-ink-600">Entra con tu correo y tu contraseña.</p>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
