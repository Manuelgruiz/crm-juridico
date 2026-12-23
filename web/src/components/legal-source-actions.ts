"use server";

import { apiFetch, describeApiError } from "@/lib/api";
import type { LegalArticle } from "@/lib/types";

export type ArticleResult = { ok: true; article: LegalArticle } | { ok: false; error: string };

/** Official text of one article, fetched by the API from BOE open data. */
export async function fetchLegalArticle(law: string, article: string): Promise<ArticleResult> {
  try {
    const data = await apiFetch<LegalArticle>(
      `/api/legal-sources/${encodeURIComponent(law)}/${encodeURIComponent(article)}`,
    );
    return { ok: true, article: data };
  } catch (error) {
    return { ok: false, error: describeApiError(error) };
  }
}
