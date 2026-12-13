-- ============================================================
--  ETHOS · v42 · Solidez y seguridad
--  Se puede ejecutar varias veces sin problema.
-- ============================================================

-- 1) REGALOS: el cliente solo puede SOLICITAR un regalo que ya le toca.
--    Antes podía pedirlo antes de tiempo, marcarlo como entregado o borrarlo
--    y volver a pedirlo.
drop policy if exists "client manages own claims" on public.gift_claims;
drop policy if exists "client reads own claims" on public.gift_claims;
create policy "client reads own claims" on public.gift_claims
  for select using (client_id = auth.uid());
drop policy if exists "client requests own claims" on public.gift_claims;
create policy "client requests own claims" on public.gift_claims
  for insert with check (client_id = auth.uid());

create or replace function public.guard_gift_claims() returns trigger
language plpgsql set search_path = public as $$
declare v_start date; v_months int;
begin
  if current_user not in ('authenticated', 'anon') then return new; end if; -- servidor
  if public.my_role() = 'trainer' then return new; end if;
  if tg_op = 'UPDATE' then raise exception 'Solo tu entrenador puede modificar un regalo.'; end if;
  v_months := case new.milestone
    when 'welcome' then 0 when '6m' then 6 when '12m' then 12 when '18m' then 18
    when '24m' then 24 when '30m' then 30 when '36m' then 36 else null end;
  if v_months is null then raise exception 'Regalo desconocido.'; end if;
  select coalesce(start_date, created_at::date) into v_start from public.profiles where id = new.client_id;
  -- Un día de margen por la diferencia horaria entre el móvil y el servidor.
  if v_start is null or (v_start + make_interval(months => v_months))::date > current_date + 1 then
    raise exception 'Este regalo todavía no está disponible.';
  end if;
  new.delivered := false;
  new.delivered_at := null;
  new.gift_note := null;
  new.claimed_at := now();
  return new;
end $$;
drop trigger if exists guard_gift_claims on public.gift_claims;
create trigger guard_gift_claims before insert or update on public.gift_claims
  for each row execute function public.guard_gift_claims();

-- 2) ESTADO DEL CLIENTE (logros vistos, Zeus elegido, tutorial…).
--    Antes iba dentro de la sesión del usuario, que crecía con cada logro.
--    · prefs  → lo escribe el cliente (preferencias, nada sensible).
--    · server → solo lo escribe el servidor (avisos enviados, rayos del mes).
create table if not exists public.client_state (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb,
  server jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.client_state enable row level security;

drop policy if exists "client reads own state" on public.client_state;
create policy "client reads own state" on public.client_state
  for select using (client_id = auth.uid());
drop policy if exists "client creates own state" on public.client_state;
create policy "client creates own state" on public.client_state
  for insert with check (client_id = auth.uid());
drop policy if exists "client updates own state" on public.client_state;
create policy "client updates own state" on public.client_state
  for update using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "trainer reads state" on public.client_state;
create policy "trainer reads state" on public.client_state
  for select using (public.my_role() = 'trainer');
drop policy if exists "solo activos" on public.client_state;
create policy "solo activos" on public.client_state as restrictive for all to authenticated
  using ((select public.is_active())) with check ((select public.is_active()));

create or replace function public.guard_client_state() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if current_user not in ('authenticated', 'anon') then return new; end if; -- servidor
  -- La parte del servidor no la toca nadie desde la app.
  if tg_op = 'UPDATE' then
    new.server := old.server;
    new.client_id := old.client_id;
  else
    new.server := '{}'::jsonb;
  end if;
  if pg_column_size(new.prefs) > 16384 then raise exception 'Demasiados datos.'; end if;
  return new;
end $$;
drop trigger if exists guard_client_state on public.client_state;
create trigger guard_client_state before insert or update on public.client_state
  for each row execute function public.guard_client_state();

-- 3) Índices para la revisión horaria de actividad (avisos de logros).
create index if not exists workout_logs_finished_idx on public.workout_logs (finished_at) where finished_at is not null;
create index if not exists weight_logs_created_idx on public.weight_logs (created_at);
create index if not exists form_subs_created_idx on public.form_submissions (created_at);

-- 4) Comprobación: tienen que salir 4 filas con "true".
select 'tabla client_state' as comprobacion, exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'client_state') as ok
union all select 'client_state protegida', (select relrowsecurity from pg_class where oid = 'public.client_state'::regclass)
union all select 'regalos: guardia activa', exists (select 1 from pg_trigger where tgname = 'guard_gift_claims' and not tgisinternal)
union all select 'regalos: cliente ya no puede modificar', not exists (select 1 from pg_policies where tablename = 'gift_claims' and policyname = 'client manages own claims');
