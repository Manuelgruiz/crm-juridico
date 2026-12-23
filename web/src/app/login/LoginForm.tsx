"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "./actions";

const initialState: LoginState = { error: null, email: "" };

const inputClass =
  "mt-1 block w-full rounded-xl border border-ink-200 bg-paper px-4 py-3 text-ink-900 " +
  "placeholder:text-ink-500 focus:border-gold-muted focus:bg-white focus:outline-none " +
  "focus:ring-2 focus:ring-gold-400/40";

export function LoginForm() {
  const [state, formAction, pending] = useActionState(signIn, initialState);

  return (
    <form action={formAction} className="mt-8 space-y-5" noValidate>
      <label className="block">
        <span className="text-sm font-semibold text-ink-800">Correo electrónico</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.email}
          placeholder="tu@despacho.es"
          className={inputClass}
        />
      </label>
      <label className="block">
        <span className="text-sm font-semibold text-ink-800">Contraseña</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={inputClass}
        />
      </label>

      {state.error && (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="btn-gold w-full rounded-xl px-6 py-3.5 font-label text-base font-bold tracking-wide uppercase disabled:opacity-70"
      >
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
