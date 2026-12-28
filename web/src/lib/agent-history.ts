import type { AgentAction } from "./types";

export type AgentOutcome = "pending" | "confirmed" | "rejected" | "failed";

export type AgentHistoryEntry = {
  /** The proposal's id (or the id it pointed to, when only the decision was loaded). */
  id: string;
  tool: string;
  summary: string;
  outcome: AgentOutcome;
  proposedAt: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  result: unknown;
};

const outcomeOf: Record<string, AgentOutcome> = {
  executed: "confirmed",
  confirmed: "confirmed",
  rejected: "rejected",
  failed: "failed",
};

/**
 * Turns the API's audit rows into one entry per proposal: the API stores each proposal and each
 * decision as separate rows, a decision pointing at its proposal through `proposal_id`.
 * Newest first.
 */
export function buildAgentHistory(actions: AgentAction[]): AgentHistoryEntry[] {
  const decisions = new Map<string, AgentAction>();
  for (const a of actions) if (a.proposal_id) decisions.set(a.proposal_id, a);

  const entries: AgentHistoryEntry[] = [];
  const seen = new Set<string>();

  for (const p of actions) {
    if (p.proposal_id) continue;
    const d = decisions.get(p.id) ?? null;
    seen.add(p.id);
    entries.push({
      id: p.id,
      tool: p.tool,
      summary: p.summary,
      outcome: d ? (outcomeOf[d.status] ?? "pending") : "pending",
      proposedAt: p.created_at,
      decidedAt: d?.created_at ?? null,
      decidedBy: d?.user_name ?? null,
      result: d?.result ?? null,
    });
  }

  // Decisions whose proposal is not in this page still belong in the record.
  for (const [proposalId, d] of decisions) {
    if (seen.has(proposalId)) continue;
    entries.push({
      id: proposalId,
      tool: d.tool,
      summary: d.summary,
      outcome: outcomeOf[d.status] ?? "pending",
      proposedAt: null,
      decidedAt: d.created_at,
      decidedBy: d.user_name ?? null,
      result: d.result ?? null,
    });
  }

  const when = (e: AgentHistoryEntry) => e.proposedAt ?? e.decidedAt ?? "";
  return entries.sort((a, b) => when(b).localeCompare(when(a)));
}
