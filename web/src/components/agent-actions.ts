"use server";

import { revalidatePath } from "next/cache";
import { apiFetch, describeApiError } from "@/lib/api";
import { safeRevalidatePath } from "@/lib/safe-url";
import type { AgentAction, AgentTraceStep, ChatMessage } from "@/lib/types";

export type ChatResult =
  | { ok: true; reply: string; proposals: AgentAction[]; trace: AgentTraceStep[] }
  | { ok: false; error: string };

/** Sends the conversation (kept by the browser, last 30 turns) to the agent. */
export async function sendAgentMessage(messages: ChatMessage[], matterId: string | null): Promise<ChatResult> {
  try {
    const res = await apiFetch<{ reply: string; proposals: AgentAction[]; trace: AgentTraceStep[] }>(
      "/api/agent/chat",
      {
        method: "POST",
        body: JSON.stringify({ messages: messages.slice(-30), ...(matterId ? { matter_id: matterId } : {}) }),
      },
    );
    // New proposals belong in the matter's assistant history right away.
    if (matterId && res.proposals.length > 0) refreshMatter(matterId);
    return { ok: true, ...res };
  } catch (error) {
    return { ok: false, error: describeApiError(error) };
  }
}

export type DecisionResult = { ok: true; action: AgentAction } | { ok: false; error: string };

/** The agent only proposes writes; the lawyer confirms or discards each one here. */
export async function decideAgentAction(id: string, decision: "confirm" | "reject"): Promise<DecisionResult> {
  try {
    const action = await apiFetch<AgentAction>(`/api/agent/actions/${encodeURIComponent(id)}/${decision}`, {
      method: "POST",
    });
    // The decision (and anything it created, like a deadline) must show on the matter page now.
    if (action.matter_id) refreshMatter(action.matter_id);
    return { ok: true, action };
  } catch (error) {
    return { ok: false, error: describeApiError(error) };
  }
}

function refreshMatter(matterId: string) {
  const path = safeRevalidatePath(`/expedientes/${matterId}`);
  if (path !== "/") revalidatePath(path);
}
