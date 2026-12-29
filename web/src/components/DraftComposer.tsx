"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { prepareUpload, registerDocument } from "@/app/(app)/documentos/actions";
import { draftFileName, draftKindLabels, type Draft, type DraftKind } from "@/lib/types";
import { generateDraft } from "./draft-actions";
import { LegalSources } from "./LegalSources";
import { Field, FormError, inputClass, primaryButtonClass, secondaryButtonClass } from "./ui";

type Option = { id: string; label: string };

const suggestions: Record<DraftKind, string[]> = {
  escrito: ["Impugnar la oposición al monitorio", "Solicitar la suspensión de la vista", "Aportar documentación requerida"],
  correo_cliente: ["Explicar al cliente en qué punto está su asunto", "Pedir al cliente la documentación que falta"],
  correo_contraria: ["Proponer un acuerdo extrajudicial", "Requerir el pago de lo adeudado"],
};

/**
 * Drafts a writing or an email from the matter's data. The result is only a draft: the lawyer
 * reviews and edits it, then copies it, downloads it or saves it as a document of the matter.
 */
export function DraftComposer({
  matterId,
  clientId,
  deadlines,
  documents,
}: {
  matterId: string;
  clientId: string;
  deadlines: Option[];
  documents: Option[];
}) {
  const router = useRouter();
  const [kind, setKind] = useState<DraftKind>("escrito");
  const [purpose, setPurpose] = useState("");
  const [deadlineId, setDeadlineId] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState<"draft" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function draftIt(event: React.FormEvent) {
    event.preventDefault();
    setBusy("draft");
    setError(null);
    setNotice(null);
    const result = await generateDraft(matterId, {
      kind,
      purpose,
      deadline_id: deadlineId || null,
      document_id: documentId || null,
    });
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setDraft(result.draft);
    setTitle(result.draft.title);
    setBody(result.draft.body);
  }

  async function copy() {
    await navigator.clipboard.writeText(`${title}\n\n${body}`);
    setNotice("Copiado al portapapeles.");
  }

  function download() {
    const url = URL.createObjectURL(new Blob([`${title}\n\n${body}\n`], { type: "text/plain;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: draftFileName(title) });
    a.click();
    URL.revokeObjectURL(url);
  }

  async function saveToMatter() {
    setBusy("save");
    setError(null);
    setNotice(null);
    const file = new Blob([`${title}\n\n${body}\n`], { type: "text/plain" });
    const name = draftFileName(title);
    const prepared = await prepareUpload({
      client_id: clientId,
      matter_id: matterId,
      file_name: name,
      mime_type: "text/plain",
      size_bytes: file.size,
    });
    if (!prepared.ok) {
      setBusy(null);
      return setError(prepared.error);
    }
    const put = await fetch(prepared.data.upload_url, {
      method: "PUT",
      headers: { "Content-Type": "text/plain" },
      body: file,
    }).catch(() => null);
    if (!put?.ok) {
      setBusy(null);
      return setError("No se pudo guardar el borrador. Inténtalo de nuevo.");
    }
    const saved = await registerDocument({
      storage_path: prepared.data.storage_path,
      client_id: clientId,
      matter_id: matterId,
      name,
    });
    setBusy(null);
    if (!saved.ok) return setError(saved.error);
    setNotice(`Guardado en el expediente como «${name}».`);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <form onSubmit={draftIt} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Qué quieres redactar">
            <select value={kind} onChange={(e) => setKind(e.target.value as DraftKind)} className={inputClass}>
              {Object.entries(draftKindLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          {deadlines.length > 0 && (
            <Field label="Plazo relacionado (opcional)">
              <select value={deadlineId} onChange={(e) => setDeadlineId(e.target.value)} className={inputClass}>
                <option value="">Ninguno</option>
                {deadlines.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {documents.length > 0 && (
            <Field label="Basarse en el documento (opcional)">
              <select value={documentId} onChange={(e) => setDocumentId(e.target.value)} className={inputClass}>
                <option value="">Ninguno</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <Field label="Para qué es" hint="Una frase basta. Los datos del expediente y del cliente se añaden solos.">
          <input
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            maxLength={500}
            placeholder={suggestions[kind][0]}
            className={inputClass}
          />
        </Field>
        <ul className="flex flex-wrap gap-2" aria-label="Sugerencias">
          {suggestions[kind].map((s) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => setPurpose(s)}
                className="rounded-full border border-gold-muted/40 bg-paper px-3 py-1 text-xs text-ink-800 hover:border-gold-deep"
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
        <FormError message={error} />
        <button type="submit" disabled={busy !== null} className={primaryButtonClass}>
          {busy === "draft" ? "Redactando… (unos segundos)" : draft ? "Volver a redactar" : "Redactar borrador"}
        </button>
      </form>

      {draft && (
        <section aria-live="polite" className="space-y-4 rounded-2xl border border-gold-muted/40 bg-paper p-5">
          <p className="text-xs text-ink-500">
            Borrador generado por IA con los datos del expediente. <strong>Revísalo antes de usarlo</strong>: no se
            envía ni se guarda nada sin que tú lo decidas.
          </p>
          {draft.warnings.length > 0 && (
            <ul role="alert" className="space-y-1 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
              {draft.warnings.map((w) => (
                <li key={w}>⚠️ {w}</li>
              ))}
            </ul>
          )}
          <Field label="Título del borrador">
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Texto del borrador">
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={16}
              className={`${inputClass} font-[inherit] leading-relaxed`}
            />
          </Field>
          <LegalSources citations={draft.citations} title="Artículos citados" />
          {notice && (
            <p role="status" className="text-sm font-semibold text-forest">
              {notice}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={saveToMatter}
              disabled={busy !== null || !body.trim()}
              className={primaryButtonClass}
            >
              {busy === "save" ? "Guardando…" : "Guardar en el expediente"}
            </button>
            <button type="button" onClick={copy} className={secondaryButtonClass}>
              Copiar
            </button>
            <button type="button" onClick={download} className={secondaryButtonClass}>
              Descargar .txt
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
