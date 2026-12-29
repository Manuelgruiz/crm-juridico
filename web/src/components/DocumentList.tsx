import Link from "next/link";
import { allowedDocumentTypes, formatBytes, formatDate, type DocumentRecord } from "@/lib/types";

/** Documents with a link that opens each one through a short-lived signed URL. */
export function DocumentList({
  documents,
  showOwner = true,
}: {
  documents: DocumentRecord[];
  showOwner?: boolean;
}) {
  return (
    <ul className="divide-y divide-ink-200">
      {documents.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0 flex-1 basis-48">
            <p className="truncate font-semibold">
              <Link href={`/documentos/${d.id}`} className="text-ink-900 hover:text-gold-link hover:underline">
                {d.name}
              </Link>
            </p>
            <p className="text-sm text-ink-600">
              <span className="font-label tracking-wider text-ink-500">
                {allowedDocumentTypes[d.mime_type] ?? "Archivo"}
              </span>
              {" · "}
              {formatBytes(d.size_bytes)} · {formatDate(d.created_at)}
              {showOwner && (
                <>
                  {" · "}
                  {d.client_name}
                  {d.matter_reference ? ` · ${d.matter_reference}` : ""}
                </>
              )}
            </p>
          </div>
          <a
            href={`/documentos/${d.id}/abrir`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-gold-muted/45 px-4 py-1.5 text-sm font-semibold text-gold-link hover:border-gold-deep hover:text-ink-900"
          >
            Abrir<span className="sr-only"> {d.name} (se abre en otra pestaña)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
