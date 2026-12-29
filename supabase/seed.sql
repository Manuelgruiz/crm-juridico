-- Demo data. Every person, company and case here is fictitious.
-- The demo user is created with a placeholder email and an unusable random password; real demo
-- credentials are never stored in the repository: api/scripts/seed_documents.py sets them from
-- DEMO_EMAIL / DEMO_PASSWORD.
-- Dates are relative to the day the seed runs (pending deadlines 11-29 days ahead, so a demo loaded
-- today still shows upcoming deadlines about three weeks later),
-- and are moved to business days (no weekends, fixed national holidays, 24/31 Dec or August).
-- Movable feasts (Easter) are not handled here: avoid seeding during Holy Week.

create function pg_temp.business_day(d date) returns date language plpgsql as $$
begin
  while extract(isodow from d) >= 6
     or to_char(d, 'MM-DD') in ('01-01','01-06','05-01','08-15','10-12','11-01','12-06','12-08','12-25',
                                '12-24','12-31')
     or extract(month from d) = 8 loop
    d := d + 1;
  end loop;
  return d;
end $$;

do $$
declare
  demo_user uuid := 'd0d0d0d0-0000-4000-8000-000000000001';
  firm uuid := 'f1f1f1f1-0000-4000-8000-000000000001';
  yr text := extract(year from current_date)::int::text;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000', demo_user, 'authenticated', 'authenticated',
    'demo@example.invalid', extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{"full_name":"Lucía Martín Ortega"}', now(), now(),
    '', '', '', ''
  )
  on conflict (id) do nothing;  -- a remote reset may keep auth users: re-seeding must still work
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), demo_user, demo_user::text,
          jsonb_build_object('sub', demo_user::text, 'email', 'demo@example.invalid', 'email_verified', true),
          'email', now(), now(), now())
  on conflict do nothing;

  insert into public.firms (id, name) values (firm, 'Martín & Vega Abogados (demo)');
  insert into public.firm_members (firm_id, user_id, full_name, role)
  values (firm, demo_user, 'Lucía Martín Ortega', 'owner');

  insert into public.clients (id, firm_id, kind, full_name, tax_id, email, phone, address, notes) values
    ('c0000000-0000-4000-8000-000000000001', firm, 'person', 'Carmen Navarro Ruiz', '00000001R', 'carmen.navarro@example.com', '600 100 201', 'C/ Feria 12, 41003 Sevilla', 'Prefiere que la llamen por la tarde.'),
    ('c0000000-0000-4000-8000-000000000002', firm, 'person', 'Javier Morales Díaz', '00000002W', 'javier.morales@example.com', '600 100 202', 'Av. de la Constitución 5, 41001 Sevilla', ''),
    ('c0000000-0000-4000-8000-000000000003', firm, 'company', 'Construcciones Guadalquivir SL', 'B00000003', 'administracion@guadalquivir.example.com', '954 000 303', 'Polígono Store, nave 7, 41008 Sevilla', 'Cliente de igualas mensual.'),
    ('c0000000-0000-4000-8000-000000000004', firm, 'person', 'Lucía Fernández Gil', '00000004G', 'lucia.fernandez@example.com', '600 100 204', 'C/ Betis 40, 41010 Sevilla', ''),
    ('c0000000-0000-4000-8000-000000000005', firm, 'person', 'Ahmed El Amrani', 'X0000005H', 'ahmed.elamrani@example.com', '600 100 205', 'C/ Castilla 88, 41010 Sevilla', 'Necesita intérprete de árabe en las vistas.'),
    ('c0000000-0000-4000-8000-000000000006', firm, 'company', 'Panadería La Espiga CB', 'E00000006', 'laespiga@example.com', '954 000 606', 'C/ San Jacinto 3, 41010 Sevilla', ''),
    ('c0000000-0000-4000-8000-000000000007', firm, 'person', 'Rosa Jiménez Castro', '00000007K', 'rosa.jimenez@example.com', '600 100 207', 'C/ Sierpes 21, 41004 Sevilla', '');

  insert into public.matters (id, firm_id, client_id, reference, title, area, status, court, case_number, opposing_party, description, opened_on) values
    ('a0000000-0000-4000-8000-000000000001', firm, 'c0000000-0000-4000-8000-000000000001', yr || '/0001', 'Despido disciplinario improcedente', 'laboral', 'open', 'Juzgado de lo Social nº 3 de Sevilla', '412/' || yr, 'Distribuciones Sur SA', 'Despido por supuesta disminución del rendimiento. Antigüedad de 9 años. Se reclama improcedencia e indemnización.', current_date - 40),
    ('a0000000-0000-4000-8000-000000000002', firm, 'c0000000-0000-4000-8000-000000000002', yr || '/0002', 'Divorcio de mutuo acuerdo', 'familia', 'open', 'Juzgado de Primera Instancia nº 7 de Sevilla', null, null, 'Convenio regulador con custodia compartida de dos hijos menores.', current_date - 25),
    ('a0000000-0000-4000-8000-000000000003', firm, 'c0000000-0000-4000-8000-000000000003', yr || '/0003', 'Reclamación de cantidad por obra impagada', 'civil', 'open', 'Juzgado de Primera Instancia nº 12 de Sevilla', '1033/' || yr, 'Promociones Aljarafe SL', 'Facturas pendientes por 48.300 € de la obra en Tomares. Presentado procedimiento monitorio; la deudora se ha opuesto y hay que impugnar la oposición.', current_date - 60),
    ('a0000000-0000-4000-8000-000000000004', firm, 'c0000000-0000-4000-8000-000000000003', yr || '/0004', 'Recurso contra sanción de tráfico de flota', 'administrativo', 'on_hold', null, null, 'Ayuntamiento de Sevilla', 'Pendiente de que el cliente aporte el contrato de renting.', current_date - 15),
    ('a0000000-0000-4000-8000-000000000005', firm, 'c0000000-0000-4000-8000-000000000004', yr || '/0005', 'Herencia: aceptación y partición', 'civil', 'open', null, null, null, 'Tres herederos; un inmueble en Triana y saldos bancarios.', current_date - 10),
    ('a0000000-0000-4000-8000-000000000006', firm, 'c0000000-0000-4000-8000-000000000005', yr || '/0006', 'Renovación de autorización de residencia y trabajo', 'extranjeria', 'open', null, null, null, 'Renovación ordinaria. Caduca la tarjeta actual en dos meses.', current_date - 5),
    ('a0000000-0000-4000-8000-000000000007', firm, 'c0000000-0000-4000-8000-000000000006', yr || '/0007', 'Desahucio por falta de pago del local', 'civil', 'closed', 'Juzgado de Primera Instancia nº 2 de Sevilla', '88/' || yr, 'Inversiones Macarena SL', 'Archivado tras acuerdo de pago aplazado.', current_date - 120),
    ('a0000000-0000-4000-8000-000000000008', firm, 'c0000000-0000-4000-8000-000000000007', yr || '/0008', 'Defensa por delito leve de hurto', 'penal', 'open', 'Juzgado de Instrucción nº 5 de Sevilla', 'DL 77/' || yr, null, 'Juicio por delito leve. La clienta niega los hechos; hay grabación de cámaras.', current_date - 8);

  insert into public.deadlines (firm_id, client_id, matter_id, kind, title, due_on, notified_on, business_days, status, created_by) values
    (firm, 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'hearing', 'Acto de conciliación y juicio', pg_temp.business_day(current_date + 22), null, null, 'pending', demo_user),
    (firm, 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'task', 'Preparar prueba documental (nóminas y evaluaciones)', pg_temp.business_day(current_date + 14), null, null, 'pending', demo_user),
    (firm, 'c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000003', 'procedural', 'Contestar a la oposición al monitorio', pg_temp.business_day(current_date + 18), current_date - 8, 10, 'pending', demo_user),
    (firm, 'c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'task', 'Firmar convenio regulador con ambos cónyuges', pg_temp.business_day(current_date + 11), null, null, 'pending', demo_user),
    (firm, 'c0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000006', 'task', 'Pedir certificado de antecedentes penales', pg_temp.business_day(current_date + 25), null, null, 'pending', demo_user),
    (firm, 'c0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000008', 'hearing', 'Juicio por delito leve', pg_temp.business_day(current_date + 29), null, null, 'pending', demo_user),
    (firm, 'c0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000005', 'task', 'Solicitar certificado de últimas voluntades', pg_temp.business_day(current_date - 3), null, null, 'done', demo_user);
end $$;
