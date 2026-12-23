-- Legal CRM schema. Every business row belongs to a firm; Row Level Security
-- restricts access to members of that firm. Composite foreign keys keep a
-- matter, its client and its documents inside the same firm and client.

create extension if not exists pg_trgm;

-- Firms and membership -------------------------------------------------------

create table public.firms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now()
);

create table public.firm_members (
  firm_id uuid not null references public.firms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  full_name text not null default '',
  role text not null default 'lawyer' check (role in ('owner', 'lawyer', 'assistant')),
  created_at timestamptz not null default now(),
  primary key (firm_id, user_id)
);

create index firm_members_user_idx on public.firm_members (user_id);

-- security definer avoids recursive RLS evaluation on firm_members.
create or replace function public.is_firm_member(target_firm uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.firm_members m
    where m.firm_id = target_firm and m.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_firm_member(uuid) from public;
grant execute on function public.is_firm_member(uuid) to authenticated;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Clients --------------------------------------------------------------------

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms (id) on delete cascade,
  kind text not null default 'person' check (kind in ('person', 'company')),
  full_name text not null check (length(trim(full_name)) > 0),
  tax_id text,              -- NIF / NIE / CIF
  email text,
  phone text,
  address text,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, firm_id)
);

create index clients_firm_idx on public.clients (firm_id);
create index clients_name_trgm_idx on public.clients using gin (full_name gin_trgm_ops);
create unique index clients_firm_tax_id_idx on public.clients (firm_id, upper(tax_id)) where tax_id is not null;

create trigger clients_touch before update on public.clients
  for each row execute function public.touch_updated_at();

-- Matters (expedientes) ------------------------------------------------------

create table public.matters (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null,
  client_id uuid not null,
  reference text not null,  -- firm numbering, e.g. 2027/0001
  title text not null check (length(trim(title)) > 0),
  area text not null default 'civil'
    check (area in ('civil', 'laboral', 'penal', 'familia', 'mercantil', 'administrativo', 'extranjeria', 'otro')),
  status text not null default 'open' check (status in ('open', 'on_hold', 'closed')),
  court text,
  case_number text,         -- número de autos / procedimiento
  opposing_party text,
  description text not null default '',
  opened_on date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (firm_id, reference),
  unique (id, client_id),
  foreign key (client_id, firm_id) references public.clients (id, firm_id) on delete cascade
);

create index matters_client_idx on public.matters (client_id);
create index matters_title_trgm_idx on public.matters using gin (title gin_trgm_ops);

create trigger matters_touch before update on public.matters
  for each row execute function public.touch_updated_at();

-- Documents ------------------------------------------------------------------

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null,
  client_id uuid not null,
  matter_id uuid,            -- null: filed on the client, not on a matter
  name text not null check (length(trim(name)) > 0),
  storage_path text not null unique,  -- <firm_id>/<document_id>/<file name>
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  uploaded_by uuid references auth.users (id) on delete set null,
  ai_reading jsonb,          -- structured AI extraction (summary, dates, parties)
  created_at timestamptz not null default now(),
  foreign key (client_id, firm_id) references public.clients (id, firm_id) on delete cascade,
  foreign key (matter_id, client_id) references public.matters (id, client_id) on delete cascade
);

create index documents_client_idx on public.documents (client_id);
create index documents_matter_idx on public.documents (matter_id);
create index documents_name_trgm_idx on public.documents using gin (name gin_trgm_ops);

-- Deadlines and tasks --------------------------------------------------------

create table public.deadlines (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null,
  client_id uuid not null,
  matter_id uuid not null,
  kind text not null default 'procedural' check (kind in ('procedural', 'task', 'hearing')),
  title text not null check (length(trim(title)) > 0),
  due_on date not null,
  notified_on date,          -- procedural: day of notification the count starts from
  business_days integer check (business_days > 0),
  source_document_id uuid references public.documents (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'done')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (matter_id, client_id) references public.matters (id, client_id) on delete cascade,
  foreign key (client_id, firm_id) references public.clients (id, firm_id) on delete cascade
);

create index deadlines_firm_due_idx on public.deadlines (firm_id, due_on) where status = 'pending';

-- Agent audit log ------------------------------------------------------------

create table public.agent_actions (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  matter_id uuid references public.matters (id) on delete set null,
  tool text not null,
  arguments jsonb not null default '{}',
  status text not null check (status in ('proposed', 'confirmed', 'rejected', 'executed', 'failed')),
  result jsonb,
  created_at timestamptz not null default now()
);

create index agent_actions_firm_idx on public.agent_actions (firm_id, created_at desc);

-- Row Level Security ---------------------------------------------------------

alter table public.firms enable row level security;
alter table public.firm_members enable row level security;
alter table public.clients enable row level security;
alter table public.matters enable row level security;
alter table public.documents enable row level security;
alter table public.deadlines enable row level security;
alter table public.agent_actions enable row level security;

create policy "members read their firm" on public.firms
  for select to authenticated using (public.is_firm_member(id));

create policy "members read firm membership" on public.firm_members
  for select to authenticated using (public.is_firm_member(firm_id));

create policy "members manage clients" on public.clients
  for all to authenticated
  using (public.is_firm_member(firm_id)) with check (public.is_firm_member(firm_id));

create policy "members manage matters" on public.matters
  for all to authenticated
  using (public.is_firm_member(firm_id)) with check (public.is_firm_member(firm_id));

create policy "members manage documents" on public.documents
  for all to authenticated
  using (public.is_firm_member(firm_id)) with check (public.is_firm_member(firm_id));

create policy "members manage deadlines" on public.deadlines
  for all to authenticated
  using (public.is_firm_member(firm_id)) with check (public.is_firm_member(firm_id));

-- The audit log is append-only for users: no update or delete policies.
create policy "members read agent log" on public.agent_actions
  for select to authenticated using (public.is_firm_member(firm_id));

create policy "members append agent log" on public.agent_actions
  for insert to authenticated
  with check (public.is_firm_member(firm_id) and user_id = (select auth.uid()));

-- Storage: private bucket, objects stored under <firm_id>/... ----------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 20971520)  -- 20 MB
on conflict (id) do nothing;

create policy "members read firm files" on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and public.is_firm_member(((storage.foldername(name))[1])::uuid));

create policy "members upload firm files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and public.is_firm_member(((storage.foldername(name))[1])::uuid));

create policy "members delete firm files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents' and public.is_firm_member(((storage.foldername(name))[1])::uuid));
