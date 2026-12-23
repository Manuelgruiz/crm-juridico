-- Agent audit log as an append-only event stream: a decision (executed, rejected or
-- failed) is a new row pointing at its proposal. The unique index makes a proposal
-- decidable exactly once, even with concurrent confirmations.
alter table public.agent_actions
  add column proposal_id uuid references public.agent_actions (id) on delete cascade,
  add column summary text not null default '';

create unique index agent_actions_one_decision_idx
  on public.agent_actions (proposal_id) where proposal_id is not null;
