"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { agentToolLabels, type AgentAction, type AgentTraceStep, type ChatMessage } from "@/lib/types";
import { decideAgentAction, sendAgentMessage } from "./agent-actions";
import { Markdown } from "./Markdown";
import { inputClass, primaryButtonClass } from "./ui";

type Turn = ChatMessage & { proposals?: AgentAction[]; trace?: AgentTraceStep[] };

/**
 * Chat with the legal assistant. The conversation lives in the browser; the agent reads the
 * firm's data with the user's own permissions and only proposes writes, which the lawyer
 * confirms or discards one by one.
 */
export function AgentChat({ matterId = null, suggestions }: { matterId?: string | null; suggestions: string[] }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [turns, thinking]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || thinking) return;
    const history: Turn[] = [...turns, { role: "user", content }];
    setTurns(history);
    setDraft("");
    setError(null);
    setThinking(true);
    const result = await sendAgentMessage(
      history.map(({ role, content }) => ({ role, content })),
      matterId,
    );
    setThinking(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setTurns([...history, { role: "assistant", content: result.reply, proposals: result.proposals, trace: result.trace }]);
  }

  function replaceAction(updated: AgentAction) {
    setTurns((all) =>
      all.map((t) =>
        // A decision is stored as its own row pointing at the proposal through proposal_id.
        t.proposals
          ? {
              ...t,
              proposals: t.proposals.map((p) =>
                p.id === updated.id || p.id === updated.proposal_id ? { ...p, status: updated.status } : p,
              ),
            }
          : t,
      ),
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div aria-live="polite" className="space-y-4">
        {turns.length === 0 && (
          <div className="space-y-3">
            <p className="text-sm text-ink-600">
              Pregúntale por tus plazos, expedientes o una norma. Si propone crear o cambiar algo, nada se guarda
              hasta que lo confirmes.
            </p>
            <ul className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => send(s)}
                    className="rounded-2xl border border-gold-muted/40 bg-paper px-3 py-2 text-left text-sm text-ink-800 hover:border-gold-deep"
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {turns.map((t, k) =>
          t.role === "user" ? (
            <div key={k} className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-ink-900 px-4 py-3 text-sm text-paper">
              <p className="whitespace-pre-line">{t.content}</p>
            </div>
          ) : (
            <div key={k} className="max-w-[95%] space-y-3">
              <div className="rounded-2xl rounded-bl-sm border border-ink-200 bg-white px-4 py-3 text-sm text-ink-800">
                <Markdown text={t.content} />
              </div>
              {t.trace && t.trace.length > 0 && <Trace steps={t.trace} />}
              {t.proposals?.map((p) => (
                <ProposalCard key={p.id} action={p} onDecided={replaceAction} />
              ))}
            </div>
          ),
        )}

        {thinking && (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-600">
            <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-forest" />
            Pensando… (puede tardar unos segundos)
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
        className="flex items-end gap-3"
      >
        <label className="flex-1">
          <span className="sr-only">Mensaje para el asistente</span>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(draft);
              }
            }}
            rows={2}
            placeholder="Escribe tu pregunta…"
            aria-describedby="agent-chat-hint"
            className={`${inputClass} mt-0 resize-y`}
          />
        </label>
        <button type="submit" disabled={thinking || !draft.trim()} className={primaryButtonClass}>
          Enviar
        </button>
      </form>
      <p id="agent-chat-hint" className="-mt-2 hidden text-xs text-ink-500 md:block">
        Intro para enviar · Mayús + Intro para una nueva línea
      </p>
    </div>
  );
}

function Trace({ steps }: { steps: AgentTraceStep[] }) {
  const labels = steps.map((s) => {
    const base = agentToolLabels[s.tool] ?? s.tool;
    const a = s.arguments ?? {};
    const detail =
      s.tool === "get_legal_article" && a.law && a.article ? ` (art. ${String(a.article)} ${String(a.law)})` : "";
    return `${base}${detail}${s.ok ? "" : " (sin éxito)"}`;
  });
  // The same source consulted twice reads as noise: show each label once.
  const unique = [...new Set(labels)];
  return (
    <p className="text-xs text-ink-500">
      <span className="font-semibold">Consultó:</span> {unique.join(" · ")}
    </p>
  );
}

function ProposalCard({ action, onDecided }: { action: AgentAction; onDecided: (a: AgentAction) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"confirm" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "confirm" | "reject") {
    setBusy(decision);
    setError(null);
    const result = await decideAgentAction(action.id, decision);
    setBusy(null);
    if (!result.ok) return setError(result.error);
    onDecided(result.action);
    if (decision === "confirm") router.refresh();
  }

  const decided = action.status !== "proposed";
  return (
    <div className="rounded-2xl border border-gold-muted/40 bg-paper p-4">
      <p className="font-label text-xs tracking-[0.24em] text-gold-deep uppercase">Propuesta del asistente</p>
      <p className="mt-1 text-sm font-semibold text-ink-900">{action.summary}</p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      {decided ? (
        <p
          role="status"
          className={`mt-3 text-sm font-semibold ${
            action.status === "failed" ? "text-danger" : action.status === "rejected" ? "text-ink-500" : "text-forest"
          }`}
        >
          {action.status === "failed"
            ? "No se pudo aplicar."
            : action.status === "rejected"
              ? "Descartado."
              : "Confirmado y guardado."}
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" disabled={busy !== null} onClick={() => decide("confirm")} className={primaryButtonClass}>
            {busy === "confirm" ? "Guardando…" : "Confirmar"}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => decide("reject")}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-ink-600 hover:bg-white hover:text-ink-900"
          >
            {busy === "reject" ? "Descartando…" : "Descartar"}
          </button>
        </div>
      )}
    </div>
  );
}
