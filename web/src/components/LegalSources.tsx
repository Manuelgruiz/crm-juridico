"use client";

import { useRef, useState } from "react";
import { formatLongDate, type Citation, type LegalArticle } from "@/lib/types";
import { fetchLegalArticle } from "./legal-source-actions";

/** Citations as chips; each opens the official article text in a side panel next to the page. */
export function LegalSources({ citations, title = "Fuentes oficiales" }: { citations: Citation[]; title?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState<Citation | null>(null);
  const [article, setArticle] = useState<LegalArticle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (citations.length === 0) return null;

  // The BOE text starts with the article heading ("Artículo 818. Oposición del deudor."): use it as the title.
  const paragraphs = article ? article.text.split("\n").map((p) => p.trim()).filter(Boolean) : [];
  const headingFromText = paragraphs[0]?.startsWith("Artículo") ? paragraphs[0] : null;
  const body = headingFromText ? paragraphs.slice(1) : paragraphs;
  const heading = article
    ? (headingFromText ?? (article.title.startsWith("Artículo") ? article.title : `Artículo ${article.article}. ${article.title}`))
    : active?.label;

  async function open(citation: Citation) {
    setActive(citation);
    setArticle(null);
    setError(null);
    setLoading(true);
    dialog.current?.showModal();
    const result = await fetchLegalArticle(citation.law, citation.article);
    setLoading(false);
    if (result.ok) setArticle(result.article);
    else setError(result.error);
  }

  return (
    <div>
      <h3 className="text-sm font-semibold text-ink-900">{title}</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {citations.map((c) => (
          <li key={`${c.law}-${c.article}`}>
            <button
              type="button"
              onClick={() => open(c)}
              className="inline-flex items-center gap-1.5 rounded-full border border-gold-muted/45 bg-white px-3 py-1 text-xs font-semibold text-gold-link hover:border-gold-deep hover:text-ink-900"
            >
              <span aria-hidden="true">§</span>
              {c.label}
            </button>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialog}
        aria-labelledby="legal-source-title"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current?.close();
        }}
        className="fixed inset-y-0 right-0 left-auto m-0 h-full max-h-none w-full max-w-xl overflow-y-auto bg-white p-0 text-ink-900 shadow-2xl backdrop:bg-ink-950/40"
      >
        <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-ink-200 bg-white px-6 py-4">
          <div>
            <p className="font-label text-xs tracking-[0.24em] text-gold-deep uppercase">Fuente oficial · BOE</p>
            <h2 id="legal-source-title" className="mt-1 font-display text-xl font-semibold">
              {heading}
            </h2>
            {article && <p className="text-sm text-ink-600">{article.law_title}</p>}
          </div>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="rounded-full px-3 py-1 text-2xl leading-none text-ink-500 hover:bg-paper hover:text-ink-900"
            aria-label="Cerrar"
          >
            ×
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          {loading && (
            <p role="status" className="text-sm text-ink-600">
              Consultando el BOE…
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
              {error}
            </p>
          )}
          {article && (
            <>
              {article.in_force_since && (
                <p className="inline-flex rounded-full bg-forest/10 px-3 py-1 text-xs font-semibold text-forest">
                  Vigente desde el {formatLongDate(article.in_force_since)}
                </p>
              )}
              <div className="space-y-3 leading-relaxed text-ink-800">
                {body.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </>
          )}
          {(article?.url ?? active?.url) && (
            <a
              href={article?.url ?? active?.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex font-semibold text-gold-link hover:underline"
            >
              Ver en el BOE<span className="sr-only"> (se abre en otra pestaña)</span> ↗
            </a>
          )}
        </div>
      </dialog>
    </div>
  );
}
