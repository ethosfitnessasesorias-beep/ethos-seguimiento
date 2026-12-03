-- ETHOS · SQL v41 · pegar entero en Supabase > SQL Editor y pulsar Run

-- ============================================================
--  v41 · Cierre de seguridad + índices
--  Se puede pegar entero y ejecutar más de una vez sin problema.
-- ============================================================

-- 1) El cliente no puede tocar los campos de su ficha que son del entrenador
--    (estado, modo pruebas, email, plan, pagos, entrenador asignado…).
--    Si lo intenta, esos campos se quedan como estaban. Sí puede seguir
--    cambiando su nombre, teléfono, ciudad, peso actual y la firma del contrato.
--    No afecta al entrenador, ni al servidor, ni al alta por invitación.
--    (La función NO es "security definer" a propósito: así ve quién hace el
--    cambio de verdad. Si lo fuera, todo le parecería hecho por el servidor.)
create or replace function public.guard_profile_columns() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if; -- servidor y funciones internas
  if public.my_role() = 'trainer' then return new; end if;
  new.role := old.role;
  new.trainer_id := old.trainer_id;
  new.status := old.status;
  new.deactivated_at := old.deactivated_at;
  new.beta := old.beta;
  new.email := old.email;
  new.plan := old.plan;
  new.start_date := old.start_date;
  new.created_at := old.created_at;
  new.pay_amount := old.pay_amount;
  new.pay_every_months := old.pay_every_months;
  new.pay_next_date := old.pay_next_date;
  new.last_birthday := old.last_birthday;
  new.last_anniversary := old.last_anniversary;
  new.last_analitica := old.last_analitica;
  new.review_asked := old.review_asked;
  new.last_physique_review := old.last_physique_review;
  new.last_workout_nudge := old.last_workout_nudge;
  return new;
end $$;
drop trigger if exists guard_profile_columns on public.profiles;
create trigger guard_profile_columns before update on public.profiles
  for each row execute function public.guard_profile_columns();

-- 2) Nadie puede crearse una ficha por su cuenta: sólo se entra con invitación
--    (la ficha la crea redeem_invite al canjearla).
drop policy if exists "insert own profile" on public.profiles;

--    La función de canje, en su versión correcta (asigna el entrenador). En
--    este archivo había una segunda definición más abajo que no lo hacía.
create or replace function public.redeem_invite(
  p_token uuid, p_full_name text, p_email text, p_phone text, p_city text,
  p_age int, p_sex text, p_height numeric, p_injuries text, p_pathologies text, p_main_goal text
) returns void
language plpgsql security definer set search_path = public as $$
declare v_trainer uuid;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  update public.invites set used_at = now(), used_by = auth.uid()
    where id = p_token and used_at is null
    returning trainer_id into v_trainer;
  if not found then raise exception 'Invitación no válida o ya usada'; end if;
  insert into public.profiles (id, role, full_name, email, phone, city, age, sex, height_cm, injuries, pathologies, main_goal, trainer_id)
  values (auth.uid(), 'client', p_full_name, p_email, p_phone, p_city, p_age, p_sex, p_height, p_injuries, p_pathologies, p_main_goal, v_trainer)
  on conflict (id) do update set
    full_name = excluded.full_name, email = excluded.email, phone = excluded.phone, city = excluded.city,
    age = excluded.age, sex = excluded.sex, height_cm = excluded.height_cm, injuries = excluded.injuries,
    pathologies = excluded.pathologies, main_goal = excluded.main_goal, trainer_id = excluded.trainer_id;
end $$;

-- 3) Formularios: el cliente los envía y los lee, pero no puede marcarlos como
--    revisados, modificarlos ni borrarlos.
drop policy if exists "client writes own forms" on public.form_submissions;
drop policy if exists "client reads own forms" on public.form_submissions;
create policy "client reads own forms" on public.form_submissions
  for select using (client_id = auth.uid());
drop policy if exists "client inserts own forms" on public.form_submissions;
create policy "client inserts own forms" on public.form_submissions
  for insert with check (client_id = auth.uid() and reviewed = false);

-- 4) Un cliente dado de baja no accede a nada (antes sólo se le ocultaba la
--    app; por dentro seguía pudiendo leer sus datos).
create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role = 'trainer' or coalesce(status, 'active') = 'active' from public.profiles where id = auth.uid()),
    false)
$$;

do $$
declare t record;
begin
  -- Todas las tablas de datos menos la ficha (la necesita para ver el aviso de
  -- baja) y las invitaciones.
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
      and c.relname not in ('profiles', 'invites')
  loop
    execute format('drop policy if exists "solo activos" on public.%I', t.relname);
    execute format('create policy "solo activos" on public.%I as restrictive for all to authenticated using ((select public.is_active())) with check ((select public.is_active()))', t.relname);
  end loop;
end $$;

drop policy if exists "solo activos (archivos)" on storage.objects;
create policy "solo activos (archivos)" on storage.objects as restrictive for all to authenticated
  using ((select public.is_active())) with check ((select public.is_active()));

-- 5) Índices: las consultas habituales dejan de recorrer la tabla entera.
create index if not exists events_client_date_idx on public.events (client_id, event_date);
create index if not exists events_program_idx on public.events (program_id) where program_id is not null;
create index if not exists weight_logs_client_date_idx on public.weight_logs (client_id, log_date desc);
create index if not exists perimeter_logs_client_date_idx on public.perimeter_logs (client_id, log_date);
create index if not exists step_logs_client_date_idx on public.step_logs (client_id, log_date);
create index if not exists progress_photos_client_date_idx on public.progress_photos (client_id, log_date);
create index if not exists documents_client_created_idx on public.documents (client_id, created_at desc);
create index if not exists form_subs_client_created_idx on public.form_submissions (client_id, created_at desc);
create index if not exists messages_client_date_idx on public.messages (client_id, send_date desc);
create index if not exists push_subs_client_idx on public.push_subscriptions (client_id);
create index if not exists profiles_trainer_idx on public.profiles (trainer_id) where role = 'client';
create index if not exists set_logs_client_exercise_idx on public.set_logs (client_id, exercise_id);
create index if not exists set_logs_item_idx on public.set_logs (item_id);
create index if not exists set_logs_set_idx on public.set_logs (set_id);
create index if not exists workout_logs_event_idx on public.workout_logs (event_id);
create index if not exists workout_logs_day_idx on public.workout_logs (day_id);
create index if not exists workout_logs_routine_idx on public.workout_logs (routine_id);
create index if not exists routine_items_exercise_idx on public.routine_items (exercise_id);
