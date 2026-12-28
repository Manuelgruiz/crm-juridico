import { describe, expect, it } from "vitest";
import { buildAgentHistory } from "./agent-history";
import type { AgentAction } from "./types";

const action = (over: Partial<AgentAction>): AgentAction => ({
  id: "x",
  tool: "create_deadline",
  arguments: {},
  status: "proposed",
  summary: "Crear «Aportar facturas» con vencimiento 05/01/2027 en 2026/0003",
  matter_id: "m1",
  proposal_id: null,
  result: null,
  created_at: "2027-01-01T10:00:00Z",
  ...over,
});

describe("buildAgentHistory", () => {
  it("pairs each proposal with its decision and reports the outcome", () => {
    const history = buildAgentHistory([
      action({ id: "p1", created_at: "2027-01-01T10:00:00Z" }),
      action({ id: "d1", proposal_id: "p1", status: "executed", created_at: "2027-01-01T10:05:00Z", user_name: "Lucía Martín" }),
      action({ id: "p2", summary: "Marcar hecho", created_at: "2027-01-02T09:00:00Z" }),
      action({ id: "d2", proposal_id: "p2", status: "rejected", created_at: "2027-01-02T09:01:00Z" }),
      action({ id: "p3", summary: "Cerrar expediente", created_at: "2027-01-03T08:00:00Z" }),
    ]);

    expect(history.map((h) => [h.id, h.outcome])).toEqual([
      ["p3", "pending"],
      ["p2", "rejected"],
      ["p1", "confirmed"],
    ]);
    expect(history[2]).toMatchObject({
      summary: "Crear «Aportar facturas» con vencimiento 05/01/2027 en 2026/0003",
      proposedAt: "2027-01-01T10:00:00Z",
      decidedAt: "2027-01-01T10:05:00Z",
      decidedBy: "Lucía Martín",
    });
    expect(history[0]).toMatchObject({ decidedAt: null, decidedBy: null });
  });

  it("treats confirmed like executed and failed as its own outcome", () => {
    const history = buildAgentHistory([
      action({ id: "p1" }),
      action({ id: "d1", proposal_id: "p1", status: "confirmed" }),
      action({ id: "p2", created_at: "2027-01-02T00:00:00Z" }),
      action({ id: "d2", proposal_id: "p2", status: "failed", result: { error: "Matter not found" } }),
    ]);
    expect(history.map((h) => h.outcome)).toEqual(["failed", "confirmed"]);
  });

  it("keeps a decision whose proposal fell outside the page, using the decision's summary", () => {
    const history = buildAgentHistory([
      action({ id: "d9", proposal_id: "missing", status: "executed", summary: "Crear «X»", created_at: "2027-01-05T00:00:00Z" }),
    ]);
    expect(history).toEqual([
      expect.objectContaining({ id: "missing", summary: "Crear «X»", outcome: "confirmed", proposedAt: null }),
    ]);
  });

  it("shows a row the assistant executed directly with its own outcome and a readable summary", () => {
    const history = buildAgentHistory([
      action({ id: "old", status: "executed", summary: "", tool: "create_deadline", user_name: "Lucía Martín Ortega" }),
    ]);
    expect(history).toEqual([
      expect.objectContaining({
        id: "old",
        outcome: "confirmed",
        summary: "Crear un plazo",
        decidedBy: "Lucía Martín Ortega",
        decidedAt: "2027-01-01T10:00:00Z",
      }),
    ]);
  });

  it("returns an empty list when the assistant never proposed anything", () => {
    expect(buildAgentHistory([])).toEqual([]);
  });
});
