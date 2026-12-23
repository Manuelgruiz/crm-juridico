"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormError, inputClass, primaryButtonClass } from "@/components/ui";
import { allowedDocumentTypes, formatBytes, maxDocumentBytes } from "@/lib/types";
import { prepareUpload, registerDocument } from "./actions";

type Option = { id: string; label: string };
type MatterOption = Option & { client_id: string };

const accept = Object.keys(allowedDocumentTypes).join(",");

/**
 * Uploads go straight from the browser to private storage through a signed URL, so large files
 * never pass through the serverless functions. The API checks the client, matter and file type.
 */
export function UploadForm({
  clients,
  matters,
  defaultClientId = "",
  defaultMatterId = "",
}: {
  clients: Option[];
  matters: MatterOption[];
  defaultClientId?: string;
  defaultMatterId?: string;
}) {
  const router = useRouter();
  const [clientId, setClientId] = useState(defaultClientId);
  const [matterId, setMatterId] = useState(defaultMatterId);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [status, setStatus] = useState<"idle" | "uploading" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const clientMatters = matters.filter((m) => m.client_id === clientId);

  function chooseFile(input: HTMLInputElement) {
    let next = input.files?.[0] ?? null;
    setStatus("idle");
    setError(null);
    if (next && !(next.type in allowedDocumentTypes)) {
      setError("Ese tipo de archivo no está permitido. Usa PDF, Word, ODT, TXT o una imagen.");
      next = null;
      input.value = "";
    } else if (next && next.size > maxDocumentBytes) {
      setError(`El archivo pesa ${formatBytes(next.size)}; el máximo es 20 MB.`);
      next = null;
      input.value = "";
    }
    setFile(next);
    setName(next ? next.name : "");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!clientId) return setError("Elige el cliente del documento.");
    if (!file) return setError("Elige un archivo.");

    setStatus("uploading");
    const prepared = await prepareUpload({
      client_id: clientId,
      matter_id: matterId || null,
      file_name: file.name,
      mime_type: file.type,
      size_bytes: file.size,
    });
    if (!prepared.ok) {
      setStatus("idle");
      return setError(prepared.error);
    }

    let uploaded = false;
    try {
      const res = await fetch(prepared.data.upload_url, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      uploaded = res.ok;
    } catch {
      uploaded = false;
    }
    if (!uploaded) {
      setStatus("idle");
      return setError("No se pudo subir el archivo. Comprueba tu conexión y vuelve a intentarlo.");
    }

    const registered = await registerDocument({
      storage_path: prepared.data.storage_path,
      client_id: clientId,
      matter_id: matterId || null,
      name: name.trim() || file.name,
    });
    if (!registered.ok) {
      setStatus("idle");
      return setError(registered.error);
    }

    setStatus("done");
    setFile(null);
    setName("");
    (event.target as HTMLFormElement).reset();
    router.refresh();
  }

  const uploading = status === "uploading";
  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Cliente *">
          <select
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setMatterId("");
            }}
            className={inputClass}
          >
            <option value="">Elige un cliente…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Expediente" hint="Opcional: déjalo vacío para guardarlo en la ficha del cliente.">
          <select
            value={matterId}
            onChange={(e) => setMatterId(e.target.value)}
            disabled={!clientId}
            className={`${inputClass} disabled:opacity-60`}
          >
            <option value="">Sin expediente</option>
            {clientMatters.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="Archivo *" hint="PDF, Word, ODT, TXT o imagen. Máximo 20 MB.">
        <input
          type="file"
          accept={accept}
          onChange={(e) => chooseFile(e.target)}
          className={`${inputClass} file:mr-4 file:rounded-lg file:border-0 file:bg-ink-900 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-paper`}
        />
      </Field>

      {file && (
        <Field label="Nombre del documento">
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </Field>
      )}

      <FormError message={error} />
      {status === "done" && (
        <p role="status" className="rounded-xl border border-forest/30 bg-forest/5 px-4 py-3 text-sm text-forest">
          Documento guardado.
        </p>
      )}

      <button type="submit" disabled={uploading} className={primaryButtonClass}>
        {uploading ? "Subiendo…" : "Subir documento"}
      </button>
    </form>
  );
}
