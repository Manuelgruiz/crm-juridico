-- RLS isolation check: a member of firm A must never see or write firm B data.
\set ON_ERROR_STOP on
insert into auth.users values ('aaaaaaaa-0000-0000-0000-000000000001','a@demo.es'),('bbbbbbbb-0000-0000-0000-000000000002','b@demo.es');
insert into firms (id,name) values ('aaaaaaaa-1111-0000-0000-000000000000','Despacho A'),('bbbbbbbb-1111-0000-0000-000000000000','Despacho B');
insert into firm_members (firm_id,user_id) values ('aaaaaaaa-1111-0000-0000-000000000000','aaaaaaaa-0000-0000-0000-000000000001'),('bbbbbbbb-1111-0000-0000-000000000000','bbbbbbbb-0000-0000-0000-000000000002');
insert into clients (id,firm_id,full_name) values ('aaaaaaaa-2222-0000-0000-000000000000','aaaaaaaa-1111-0000-0000-000000000000','Cliente A'),('bbbbbbbb-2222-0000-0000-000000000000','bbbbbbbb-1111-0000-0000-000000000000','Cliente B');

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';

do $$
declare n int;
begin
  select count(*) into n from clients;
  if n <> 1 then raise exception 'FAIL: user A sees % clients', n; end if;
  if exists (select 1 from clients where full_name = 'Cliente B') then raise exception 'FAIL: user A sees firm B'; end if;

  begin
    insert into clients (firm_id, full_name) values ('bbbbbbbb-1111-0000-0000-000000000000', 'Intruso');
    raise exception 'FAIL: user A inserted into firm B';
  exception when insufficient_privilege then null;
  end;

  update clients set notes = 'x' where full_name = 'Cliente B';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: user A updated firm B'; end if;

  -- matter for own firm works; cross-firm client reference is rejected by FK
  insert into matters (firm_id, client_id, reference, title)
    values ('aaaaaaaa-1111-0000-0000-000000000000','aaaaaaaa-2222-0000-0000-000000000000','2027/0001','Despido');
  begin
    insert into matters (firm_id, client_id, reference, title)
      values ('aaaaaaaa-1111-0000-0000-000000000000','bbbbbbbb-2222-0000-0000-000000000000','2027/0002','Cruce');
    raise exception 'FAIL: matter linked to another firm''s client';
  exception when foreign_key_violation then null;
  end;

  -- storage: own folder ok, foreign folder rejected
  insert into storage.objects (bucket_id, name) values ('documents','aaaaaaaa-1111-0000-0000-000000000000/doc1/demanda.pdf');
  begin
    insert into storage.objects (bucket_id, name) values ('documents','bbbbbbbb-1111-0000-0000-000000000000/doc1/x.pdf');
    raise exception 'FAIL: upload into firm B folder';
  exception when insufficient_privilege then null;
  end;

  -- audit log is append-only
  insert into agent_actions (firm_id, user_id, tool, status)
    values ('aaaaaaaa-1111-0000-0000-000000000000','aaaaaaaa-0000-0000-0000-000000000001','search_clients','executed');
  delete from agent_actions;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: agent log deletable'; end if;

  raise notice 'RLS OK';
end $$;
