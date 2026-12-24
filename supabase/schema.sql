-- ============================================================
--  ETHOS Seguimiento · Esquema de base de datos (Supabase)
--  Pega TODO esto en Supabase → SQL Editor → New query → Run.
--  Es seguro ejecutarlo más de una vez.
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- Perfiles (una fila por usuario) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('trainer','client')),
  full_name text,
  email text,
  -- datos de cliente (los rellenará el entrenador en una fase posterior)
  plan text,
  phone text,
  city text,
  age int,
  height_cm numeric,
  current_weight numeric,
  target_weight numeric,
  injuries text,
  pathologies text,
  main_goal text,
  created_at timestamptz not null default now()
);

-- ---------- Registros de peso ----------
create table if not exists public.weight_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  log_date date not null default current_date,
  weight numeric not null,
  created_at timestamptz not null default now()
);

-- ---------- Registros de perímetros ----------
create table if not exists public.perimeter_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  log_date date not null default current_date,
  cintura numeric,
  cadera numeric,
  pecho numeric,
  brazo numeric,
  pierna numeric,
  cuello numeric,
  created_at timestamptz not null default now()
);

-- ---------- Función auxiliar: rol del usuario actual ----------
-- (security definer para evitar recursión de RLS al leer profiles)
create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

-- ---------- Activar Row Level Security ----------
alter table public.profiles enable row level security;
alter table public.weight_logs enable row level security;
alter table public.perimeter_logs enable row level security;

-- ---------- Políticas: profiles ----------
drop policy if exists "own profile read" on public.profiles;
create policy "own profile read" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "trainer reads clients" on public.profiles;
create policy "trainer reads clients" on public.profiles
  for select using (public.my_role() = 'trainer' and role = 'client');

drop policy if exists "insert own profile" on public.profiles;
create policy "insert own profile" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update using (auth.uid() = id);

-- El entrenador puede editar la ficha de sus clientes (Fase 2).
drop policy if exists "trainer updates clients" on public.profiles;
create policy "trainer updates clients" on public.profiles
  for update using (public.my_role() = 'trainer' and role = 'client')
  with check (public.my_role() = 'trainer' and role = 'client');

-- ---------- Políticas: weight_logs ----------
drop policy if exists "client writes own weights" on public.weight_logs;
create policy "client writes own weights" on public.weight_logs
  for all using (client_id = auth.uid()) with check (client_id = auth.uid());

drop policy if exists "trainer reads weights" on public.weight_logs;
create policy "trainer reads weights" on public.weight_logs
  for select using (public.my_role() = 'trainer');

-- ---------- Políticas: perimeter_logs ----------
drop policy if exists "client writes own perimeters" on public.perimeter_logs;
create policy "client writes own perimeters" on public.perimeter_logs
  for all using (client_id = auth.uid()) with check (client_id = auth.uid());

drop policy if exists "trainer reads perimeters" on public.perimeter_logs;
create policy "trainer reads perimeters" on public.perimeter_logs
  for select using (public.my_role() = 'trainer');

-- ============================================================
--  Fotos de progreso (Fase: Fotos)
-- ============================================================

-- Tabla con la fecha y la ruta de cada foto en el almacenamiento.
create table if not exists public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  log_date date not null default current_date,
  storage_path text not null,
  created_at timestamptz not null default now()
);
alter table public.progress_photos enable row level security;

drop policy if exists "client writes own photos rows" on public.progress_photos;
create policy "client writes own photos rows" on public.progress_photos
  for all using (client_id = auth.uid()) with check (client_id = auth.uid());

drop policy if exists "trainer reads photos rows" on public.progress_photos;
create policy "trainer reads photos rows" on public.progress_photos
  for select using (public.my_role() = 'trainer');

-- Bucket de almacenamiento (privado; las imágenes se sirven con enlaces firmados).
insert into storage.buckets (id, name, public)
values ('progress-photos', 'progress-photos', false)
on conflict (id) do nothing;

-- Políticas del almacenamiento: cada cliente gestiona su carpeta; el entrenador lee.
drop policy if exists "client manages own photo files" on storage.objects;
create policy "client manages own photo files" on storage.objects
  for all to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "trainer reads photo files" on storage.objects;
create policy "trainer reads photo files" on storage.objects
  for select to authenticated
  using (bucket_id = 'progress-photos' and public.my_role() = 'trainer');

-- ============================================================
--  Formularios (Fase: Formularios)
-- ============================================================
create table if not exists public.form_submissions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  form_type text not null,
  form_title text not null,
  answers jsonb not null,
  reviewed boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.form_submissions enable row level security;

drop policy if exists "client writes own forms" on public.form_submissions;
create policy "client writes own forms" on public.form_submissions
  for all using (client_id = auth.uid()) with check (client_id = auth.uid());

drop policy if exists "trainer reads forms" on public.form_submissions;
create policy "trainer reads forms" on public.form_submissions
  for select using (public.my_role() = 'trainer');

drop policy if exists "trainer updates forms" on public.form_submissions;
create policy "trainer updates forms" on public.form_submissions
  for update using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

-- ============================================================
--  Calendario / eventos y programas (Fase: Calendario)
-- ============================================================
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  event_date date not null,
  type text not null,
  time text,
  detail text,
  created_at timestamptz not null default now()
);
-- Columnas de programa (para agrupar eventos y darles nombre).
alter table public.events add column if not exists program_id uuid;
alter table public.events add column if not exists program_name text;
alter table public.events add column if not exists title text;
alter table public.events enable row level security;

drop policy if exists "client reads own events" on public.events;
create policy "client reads own events" on public.events
  for select using (client_id = auth.uid());
drop policy if exists "trainer manages events" on public.events;
create policy "trainer manages events" on public.events
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

create table if not exists public.program_templates (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  pattern jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.program_templates enable row level security;

drop policy if exists "trainer manages own templates" on public.program_templates;
create policy "trainer manages own templates" on public.program_templates
  for all using (trainer_id = auth.uid()) with check (trainer_id = auth.uid());

-- ============================================================
--  Documentos (Fase: Documentos)
-- ============================================================
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  category text not null,
  storage_path text not null,
  size_bytes bigint,
  created_at timestamptz not null default now()
);
alter table public.documents enable row level security;

drop policy if exists "client reads own documents" on public.documents;
create policy "client reads own documents" on public.documents
  for select using (client_id = auth.uid());
drop policy if exists "trainer manages documents" on public.documents;
create policy "trainer manages documents" on public.documents
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

drop policy if exists "trainer manages doc files" on storage.objects;
create policy "trainer manages doc files" on storage.objects
  for all to authenticated
  using (bucket_id = 'documents' and public.my_role() = 'trainer')
  with check (bucket_id = 'documents' and public.my_role() = 'trainer');

drop policy if exists "client reads own doc files" on storage.objects;
create policy "client reads own doc files" on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);

-- ============================================================
--  Adherencia, composición y mensajes (Fase: Seguimiento)
-- ============================================================
alter table public.profiles add column if not exists sex text;
alter table public.profiles add column if not exists adherence int not null default 0;

alter table public.events add column if not exists completed boolean not null default false;
alter table public.events add column if not exists note text;

-- El cliente puede marcar sus eventos como hechos y añadir notas.
drop policy if exists "client updates own events" on public.events;
create policy "client updates own events" on public.events
  for update using (client_id = auth.uid()) with check (client_id = auth.uid());

-- Mensajes de motivación / notificaciones.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  trainer_id uuid references public.profiles(id) on delete set null,
  body text not null,
  send_date date not null default current_date,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.messages enable row level security;

drop policy if exists "trainer manages messages" on public.messages;
create policy "trainer manages messages" on public.messages
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

drop policy if exists "client reads own messages" on public.messages;
create policy "client reads own messages" on public.messages
  for select using (client_id = auth.uid() and send_date <= current_date);

drop policy if exists "client updates own messages" on public.messages;
create policy "client updates own messages" on public.messages
  for update using (client_id = auth.uid()) with check (client_id = auth.uid());

-- ============================================================
--  Mensajes recurrentes y lectura de notificaciones
-- ============================================================
alter table public.profiles add column if not exists messages_read_until date;

create table if not exists public.message_schedules (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  weekday int not null default 0,
  interval_weeks int not null default 1,
  start_date date not null default current_date,
  end_date date,
  created_at timestamptz not null default now()
);
-- Hora de envío (para respetar el horario de cada cliente).
alter table public.messages add column if not exists send_time text;
alter table public.message_schedules add column if not exists send_time text;
alter table public.message_schedules enable row level security;

drop policy if exists "trainer manages schedules" on public.message_schedules;
create policy "trainer manages schedules" on public.message_schedules
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

drop policy if exists "client reads own schedules" on public.message_schedules;
create policy "client reads own schedules" on public.message_schedules
  for select using (client_id = auth.uid());

-- ============================================================
--  Equipo (asignación de clientes) y regalos de fidelidad
-- ============================================================
alter table public.profiles add column if not exists trainer_id uuid references public.profiles(id);

-- Al canjear la invitación, el cliente queda asignado a SU entrenador.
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

-- Resumen de equipo (agregados por entrenador; no expone datos de clientes).
create or replace function public.get_team_summary()
returns table(trainer_id uuid, trainer_name text, clients int, avg_adherence numeric, avg_months numeric)
language sql stable security definer set search_path = public as $$
  select t.id, t.full_name,
    count(c.id)::int,
    coalesce(round(avg(c.adherence)), 0)::numeric,
    coalesce(round(avg(extract(epoch from (now() - c.created_at)) / 2629800.0)::numeric, 1), 0)::numeric
  from public.profiles t
  left join public.profiles c on c.trainer_id = t.id and c.role = 'client'
  where t.role = 'trainer'
  group by t.id, t.full_name
$$;

-- Regalos de fidelidad reclamados por el cliente.
create table if not exists public.gift_claims (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  milestone text not null,
  claimed_at timestamptz not null default now(),
  delivered boolean not null default false,
  delivered_at timestamptz,
  unique (client_id, milestone)
);
alter table public.gift_claims enable row level security;

drop policy if exists "client manages own claims" on public.gift_claims;
create policy "client manages own claims" on public.gift_claims
  for all using (client_id = auth.uid()) with check (client_id = auth.uid());

drop policy if exists "trainer reads claims" on public.gift_claims;
create policy "trainer reads claims" on public.gift_claims
  for select using (public.my_role() = 'trainer');

drop policy if exists "trainer updates claims" on public.gift_claims;
create policy "trainer updates claims" on public.gift_claims
  for update using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

-- ============================================================
--  Invitaciones y cierre del registro (Fase: Altas)
-- ============================================================
create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  used_by uuid
);
alter table public.invites enable row level security;

drop policy if exists "trainer manages invites" on public.invites;
create policy "trainer manages invites" on public.invites
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

-- Lectura pública de UNA invitación por su token (sin listar la tabla).
create or replace function public.get_invite(p_token uuid)
returns table(full_name text, email text, used boolean)
language sql stable security definer set search_path = public as $$
  select full_name, email, (used_at is not null) as used
  from public.invites where id = p_token
$$;

-- Canjear invitación: crea el perfil de CLIENTE con la ficha completa.
create or replace function public.redeem_invite(
  p_token uuid, p_full_name text, p_email text, p_phone text, p_city text,
  p_age int, p_sex text, p_height numeric, p_injuries text, p_pathologies text, p_main_goal text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  update public.invites set used_at = now(), used_by = auth.uid()
    where id = p_token and used_at is null;
  if not found then
    raise exception 'Invitación no válida o ya usada';
  end if;
  insert into public.profiles (id, role, full_name, email, phone, city, age, sex, height_cm, injuries, pathologies, main_goal)
  values (auth.uid(), 'client', p_full_name, p_email, p_phone, p_city, p_age, p_sex, p_height, p_injuries, p_pathologies, p_main_goal)
  on conflict (id) do update set
    full_name = excluded.full_name, email = excluded.email, phone = excluded.phone,
    city = excluded.city, age = excluded.age, sex = excluded.sex, height_cm = excluded.height_cm,
    injuries = excluded.injuries, pathologies = excluded.pathologies, main_goal = excluded.main_goal;
end $$;

-- Cierre del rol: nadie puede autocrearse como entrenador ni cambiarse el rol.
drop policy if exists "insert own profile" on public.profiles;
create policy "insert own profile" on public.profiles
  for insert with check (auth.uid() = id and role = 'client');

drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id and role = public.my_role());

-- ============================================================
--  Envío automático de notificaciones (emails / push)
-- ============================================================
-- Marca de cuándo se notificó un mensaje puntual (para no repetir).
alter table public.messages add column if not exists notified_at timestamptz;

-- Registro de envíos de mensajes recurrentes (evita duplicados por día).
create table if not exists public.schedule_sends (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.message_schedules(id) on delete cascade,
  send_date date not null,
  created_at timestamptz not null default now(),
  unique (schedule_id, send_date)
);
alter table public.schedule_sends enable row level security;
-- Sin políticas: solo el servicio (service_role) accede desde el servidor.

-- Suscripciones push del navegador de cada cliente.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;

drop policy if exists "client manages own push subs" on public.push_subscriptions;
create policy "client manages own push subs" on public.push_subscriptions
  for all using (client_id = auth.uid()) with check (client_id = auth.uid());

-- ============================================================
--  v16 · Firma de contrato, notas privadas y recordatorios
-- ============================================================

-- 1) Firma del contrato inicial (el cliente no entra hasta firmarlo).
alter table public.profiles add column if not exists contract_signed_at timestamptz;
alter table public.profiles add column if not exists contract_signature_name text;
alter table public.profiles add column if not exists contract_dni text;
alter table public.profiles add column if not exists contract_version text;

-- 2) Notas privadas del entrenador por cliente (el cliente NO las ve).
create table if not exists public.client_notes (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  body text,
  updated_at timestamptz not null default now()
);
alter table public.client_notes enable row level security;
-- Solo entrenadores (sin política para clientes → invisibles para ellos).
drop policy if exists "trainer manages client notes" on public.client_notes;
create policy "trainer manages client notes" on public.client_notes
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

-- 3) Recordatorios automáticos de eventos (marca de envío para no repetir).
alter table public.events add column if not exists reminded_at timestamptz;

-- ============================================================
--  v17 · Carpetas de documentos, hábitos y copia del contrato
-- ============================================================

-- 1) Carpetas para organizar los documentos de cada cliente.
create table if not exists public.document_folders (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);
alter table public.document_folders enable row level security;
drop policy if exists "trainer manages doc folders" on public.document_folders;
create policy "trainer manages doc folders" on public.document_folders
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');
drop policy if exists "client reads own doc folders" on public.document_folders;
create policy "client reads own doc folders" on public.document_folders
  for select using (client_id = auth.uid());

alter table public.documents add column if not exists folder_id uuid references public.document_folders(id) on delete set null;

-- 2) Hábitos: el cliente puede crear/borrar SUS eventos de tipo 'habito'
--    (los demás tipos solo los gestiona el entrenador).
drop policy if exists "client inserts own habits" on public.events;
create policy "client inserts own habits" on public.events
  for insert with check (client_id = auth.uid() and type = 'habito');
drop policy if exists "client deletes own habits" on public.events;
create policy "client deletes own habits" on public.events
  for delete using (client_id = auth.uid() and type = 'habito');

-- 3) Copia del contrato firmado guardada en Documentos.
--    El cliente puede crear su propio documento de categoría 'Contrato'.
drop policy if exists "client inserts own contract doc" on public.documents;
create policy "client inserts own contract doc" on public.documents
  for insert with check (client_id = auth.uid() and category = 'Contrato');

drop policy if exists "client writes own doc files" on storage.objects;
create policy "client writes own doc files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);

-- ============================================================
--  v18 · Alta/baja de clientes (sin perder datos)
-- ============================================================
-- Estado del cliente: 'active' o 'inactive'. Al dar de baja NO se borra nada;
-- se conserva todo el historial para cuando vuelva.
alter table public.profiles add column if not exists status text not null default 'active';
alter table public.profiles add column if not exists deactivated_at timestamptz;

-- ============================================================
--  v19 · Fecha de inicio del cliente + subida/gestión por el entrenador
-- ============================================================
-- Fecha real en la que el cliente empezó (para recalcular los regalos).
alter table public.profiles add column if not exists start_date date;

-- El entrenador puede subir fotos de progreso del cliente.
drop policy if exists "trainer manages photos rows" on public.progress_photos;
create policy "trainer manages photos rows" on public.progress_photos
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

drop policy if exists "trainer writes photo files" on storage.objects;
create policy "trainer writes photo files" on storage.objects
  for all to authenticated
  using (bucket_id = 'progress-photos' and public.my_role() = 'trainer')
  with check (bucket_id = 'progress-photos' and public.my_role() = 'trainer');

-- El entrenador puede gestionar los regalos (marcar entregados a clientes antiguos).
drop policy if exists "trainer manages claims" on public.gift_claims;
create policy "trainer manages claims" on public.gift_claims
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

-- Perímetros bilaterales (brazo y pierna izquierda; los existentes pasan a "derecha").
alter table public.perimeter_logs add column if not exists brazo_izq numeric;
alter table public.perimeter_logs add column if not exists pierna_izq numeric;

-- ============================================================
--  v23 · Cumpleaños/aniversario automáticos + checklists
-- ============================================================
alter table public.profiles add column if not exists birth_date date;
alter table public.profiles add column if not exists last_birthday int;      -- año del último feliz cumpleaños enviado
alter table public.profiles add column if not exists last_anniversary text;   -- último hito de aniversario enviado (ISO)

create table if not exists public.client_checklists (
  client_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,                         -- 'nuevo' | 'plani'
  done jsonb not null default '[]'::jsonb,     -- claves de los pasos marcados
  updated_at timestamptz not null default now(),
  primary key (client_id, kind)
);
alter table public.client_checklists enable row level security;
drop policy if exists "trainer manages checklists" on public.client_checklists;
create policy "trainer manages checklists" on public.client_checklists
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

-- ID del entrenador del usuario actual (para que el cliente lea sus formularios).
create or replace function public.my_trainer_id() returns uuid
language sql stable security definer set search_path = public as $$
  select trainer_id from public.profiles where id = auth.uid()
$$;

-- Formularios personalizados creados por el entrenador.
create table if not exists public.custom_forms (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  intro text,
  color text,
  questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.custom_forms enable row level security;
drop policy if exists "trainer manages own forms" on public.custom_forms;
create policy "trainer manages own forms" on public.custom_forms
  for all using (trainer_id = auth.uid()) with check (trainer_id = auth.uid());
drop policy if exists "client reads trainer forms" on public.custom_forms;
create policy "client reads trainer forms" on public.custom_forms
  for select using (trainer_id = public.my_trainer_id());

-- Carpetas para organizar las fotos de progreso (cliente y entrenador).
create table if not exists public.photo_folders (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);
alter table public.photo_folders enable row level security;
drop policy if exists "client manages own photo folders" on public.photo_folders;
create policy "client manages own photo folders" on public.photo_folders
  for all using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "trainer manages photo folders" on public.photo_folders;
create policy "trainer manages photo folders" on public.photo_folders
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

alter table public.progress_photos add column if not exists folder_id uuid references public.photo_folders(id) on delete set null;

-- Notas privadas de agenda del entrenador (el cliente NO las ve). El servidor
-- avisa por email al entrenador el día señalado.
create table if not exists public.agenda_reminders (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid references public.profiles(id) on delete cascade,
  remind_date date not null,
  body text not null,
  notified_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.agenda_reminders enable row level security;
drop policy if exists "trainer manages own reminders" on public.agenda_reminders;
create policy "trainer manages own reminders" on public.agenda_reminders
  for all using (trainer_id = auth.uid()) with check (trainer_id = auth.uid());

-- El entrenador también puede corregir (borrar) métricas mal anotadas.
drop policy if exists "trainer manages weights" on public.weight_logs;
create policy "trainer manages weights" on public.weight_logs
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

drop policy if exists "trainer manages perimeters" on public.perimeter_logs;
create policy "trainer manages perimeters" on public.perimeter_logs
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

-- El cliente puede obtener el nombre y el WhatsApp de SU entrenador
-- (sin exponer el resto de datos del entrenador).
create or replace function public.get_my_trainer()
returns table(full_name text, phone text)
language sql stable security definer set search_path = public as $$
  select t.full_name, t.phone
  from public.profiles me
  join public.profiles t on t.id = me.trainer_id
  where me.id = auth.uid()
$$;

-- El resumen de equipo cuenta solo clientes ACTIVOS.
create or replace function public.get_team_summary()
returns table(trainer_id uuid, trainer_name text, clients int, avg_adherence numeric, avg_months numeric)
language sql stable security definer set search_path = public as $$
  select t.id, t.full_name,
    count(c.id)::int,
    coalesce(round(avg(c.adherence)), 0)::numeric,
    coalesce(round(avg(extract(epoch from (now() - c.created_at)) / 2629800.0)::numeric, 1), 0)::numeric
  from public.profiles t
  left join public.profiles c
    on c.trainer_id = t.id and c.role = 'client' and coalesce(c.status,'active') = 'active'
  where t.role = 'trainer'
  group by t.id, t.full_name
$$;

-- ============================================================
--  v24 · El entrenador puede eliminar envíos de formularios
-- ============================================================
drop policy if exists "trainer deletes forms" on public.form_submissions;
create policy "trainer deletes forms" on public.form_submissions
  for delete using (public.my_role() = 'trainer');

-- ============================================================
--  v25 · Poder editar también los formularios "base" (los de ETHOS)
--  Una fila de custom_forms con base_type = 'reporte'|'cambio'|...
--  es una versión personalizada de ese formulario base.
-- ============================================================
alter table public.custom_forms add column if not exists base_type text;
create unique index if not exists custom_forms_base_type_uq
  on public.custom_forms (trainer_id, base_type) where base_type is not null;

-- ============================================================
--  v26 · Promedio de pasos diario (una media por fecha)
-- ============================================================
create table if not exists public.step_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  log_date date not null default current_date,
  steps int not null,
  created_at timestamptz not null default now()
);
alter table public.step_logs enable row level security;
drop policy if exists "client manages own steps" on public.step_logs;
create policy "client manages own steps" on public.step_logs
  for all using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "trainer manages steps" on public.step_logs;
create policy "trainer manages steps" on public.step_logs
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

-- ============================================================
--  v27 · Ofertas (Grand Slam) por cliente — SOLO el entrenador
--  las ve y gestiona; el cliente no tiene acceso.
-- ============================================================
create table if not exists public.client_offers (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  notes text,
  launched boolean not null default false,
  launched_at date,
  created_at timestamptz not null default now()
);
alter table public.client_offers enable row level security;
drop policy if exists "trainer manages offers" on public.client_offers;
create policy "trainer manages offers" on public.client_offers
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

-- ============================================================
--  v28 · Cobros por cliente, valoración física mensual y
--  automatizaciones (analítica 6 meses, reseñas a los 2 meses)
-- ============================================================
alter table public.profiles add column if not exists pay_amount numeric;          -- importe del cobro (€)
alter table public.profiles add column if not exists pay_every_months int;        -- cada cuántos meses
alter table public.profiles add column if not exists pay_next_date date;          -- próximo cobro
alter table public.profiles add column if not exists last_physique_review date;   -- última valoración de cambio físico
alter table public.profiles add column if not exists last_analitica text;         -- último aviso de analítica enviado (ISO)
alter table public.profiles add column if not exists review_asked text;           -- fecha en que se pidió reseña (ISO)

-- ============================================================
--  v29 · Nota de qué regalo se compró/envió en cada hito
-- ============================================================
alter table public.gift_claims add column if not exists gift_note text;

-- ============================================================
--  v30 · Miniaturas de fotos de progreso (carga rápida)
-- ============================================================
alter table public.progress_photos add column if not exists thumb_path text;

-- ============================================================
--  v31 · Subcarpetas de documentos (árbol tipo Drive)
-- ============================================================
alter table public.document_folders add column if not exists parent_id uuid references public.document_folders(id) on delete cascade;

-- ============================================================
--  v32 · El resumen de equipo incluye el email del entrenador
-- ============================================================
drop function if exists public.get_team_summary();
create or replace function public.get_team_summary()
returns table(trainer_id uuid, trainer_name text, trainer_email text, clients int, avg_adherence numeric, avg_months numeric)
language sql stable security definer set search_path = public as $$
  select t.id, t.full_name, t.email,
    count(c.id)::int,
    coalesce(round(avg(c.adherence)), 0)::numeric,
    coalesce(round(avg(extract(epoch from (now() - c.created_at)) / 2629800.0)::numeric, 1), 0)::numeric
  from public.profiles t
  left join public.profiles c
    on c.trainer_id = t.id and c.role = 'client' and coalesce(c.status,'active') = 'active'
  where t.role = 'trainer'
  group by t.id, t.full_name, t.email
$$;

-- ============================================================
--  v33 · Historial de contacto por cliente (notas con fecha)
-- ============================================================
create table if not exists public.client_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  trainer_id uuid references public.profiles(id) on delete set null,
  log_date date not null default current_date,
  kind text not null default 'nota',   -- nota | llamada | whatsapp | revision | incidencia
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists client_logs_client_idx on public.client_logs (client_id, log_date desc);
alter table public.client_logs enable row level security;
drop policy if exists "trainer manages client logs" on public.client_logs;
create policy "trainer manages client logs" on public.client_logs
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');

-- ============================================================
--  v34 · Archivar anotaciones del historial de contacto
--  Las notas archivadas no se borran: salen de la vista normal
--  y quedan guardadas en "Archivadas" para consultarlas cuando
--  haga falta. Así el historial no crece sin control.
-- ============================================================
alter table public.client_logs add column if not exists archived boolean not null default false;
alter table public.client_logs add column if not exists archived_at timestamptz;
create index if not exists client_logs_active_idx
  on public.client_logs (client_id, archived, log_date desc);

-- ============================================================
--  v35 · Modo pruebas (desarrollo oculto)
--  Las cuentas con beta = true ven las funciones que todavía se
--  están construyendo. Para el resto de clientes la app no cambia
--  en absoluto. El entrenador siempre las ve.
-- ============================================================
alter table public.profiles add column if not exists beta boolean not null default false;

-- ============================================================
--  v36 · Rutinas de entrenamiento (EN DESARROLLO · modo pruebas)
--  Todo es nuevo y aditivo: no toca ninguna tabla existente.
--  Documentación completa en docs/RUTINAS.md
--
--  exercises ─ catálogo (nombre canónico ES + alias + GIF)
--  routines → routine_days → routine_items → routine_sets   (lo pautado)
--  workout_logs → set_logs                                   (lo registrado)
-- ============================================================

-- Catálogo de ejercicios. `aliases` guarda cada forma en la que el
-- entrenador ha escrito el ejercicio: el catálogo aprende su vocabulario.
create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  name text not null,                    -- nombre canónico en español
  aliases text[] not null default '{}',  -- otras formas de escribirlo
  muscle_group text,                     -- grupo del catálogo (pectorals, biceps…)
  equipment text,
  slug text,                             -- id estable, p. ej. "biceps/barbell-curl"
  media_source text not null default 'repo', -- repo | youtube | own | none
  media_path text,                       -- ruta del GIF o id del vídeo
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists exercises_slug_idx on public.exercises (slug) where slug is not null;
create index if not exists exercises_name_idx on public.exercises (lower(name));

-- Rutina pautada. client_id nulo = plantilla reutilizable.
create table if not exists public.routines (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.profiles(id) on delete cascade,
  trainer_id uuid references public.profiles(id) on delete set null,
  name text not null,
  status text not null default 'draft',  -- draft | active | archived
  weeks int,
  starts_on date,
  notes text,
  contract_version text,                 -- p. ej. "ethos-rutina/v1"
  source_json jsonb,                     -- el JSON importado, tal cual (trazabilidad)
  created_at timestamptz not null default now()
);
create index if not exists routines_client_idx on public.routines (client_id, status);

create table if not exists public.routine_days (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.routines(id) on delete cascade,
  position int not null default 0,
  name text not null,                    -- "Día A · Empuje"
  weekday int,                           -- 0 = lunes … 6 = domingo (opcional)
  notes text
);
create index if not exists routine_days_routine_idx on public.routine_days (routine_id, position);

-- Un ejercicio dentro de un día. Las superseries/biseries/triseries
-- comparten group_id y se ordenan con group_position.
create table if not exists public.routine_items (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.routine_days(id) on delete cascade,
  exercise_id uuid references public.exercises(id) on delete set null,
  raw_name text not null,                -- el nombre tal como se pautó
  position int not null default 0,
  technique text not null default 'normal',
    -- normal | superserie | biserie | triserie | circuito
    -- | dropset | rest_pause | myoreps | amrap | tiempo | isometrico
  group_id uuid,
  group_position int,
  notes text
);
create index if not exists routine_items_day_idx on public.routine_items (day_id, position);

-- La serie es una entidad rica. Lo común va en columnas; lo propio de cada
-- técnica va en `detail` (jsonb):
--   dropset     { "drops": [ { "reps": 8, "target_weight": 22 }, … ] }
--   myoreps     { "myoreps": { "mini_sets": 4, "reps_per_mini": 4, "pause_s": 15 } }
--   rest_pause  { "rest_pause": { "pauses": 3, "pause_s": 15 } }
create table if not exists public.routine_sets (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.routine_items(id) on delete cascade,
  position int not null default 0,
  kind text not null default 'normal',   -- normal | approach | amrap | time | iso
  counts_for_progress boolean not null default true, -- false en aproximación
  reps int,
  reps_min int,
  reps_max int,
  target_weight numeric,
  rir numeric,
  rpe numeric,
  tempo text,                            -- "3-1-1-0"
  rest_s int,
  duration_s int,                        -- trabajo por tiempo / isométrico
  detail jsonb not null default '{}'::jsonb,
  notes text
);
create index if not exists routine_sets_item_idx on public.routine_sets (item_id, position);

-- Sesión real del cliente. event_id la cuelga de la agenda para que cuente
-- en la adherencia y aparezca en "Hoy".
create table if not exists public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  routine_id uuid references public.routines(id) on delete set null,
  day_id uuid references public.routine_days(id) on delete set null,
  event_id uuid references public.events(id) on delete set null,
  log_date date not null default current_date,
  started_at timestamptz,
  finished_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists workout_logs_client_idx on public.workout_logs (client_id, log_date desc);

-- Serie registrada. exercise_id se guarda también aquí para que el
-- historial ("última vez", PR, gráficas) sobreviva aunque cambie la rutina.
create table if not exists public.set_logs (
  id uuid primary key default gen_random_uuid(),
  workout_log_id uuid not null references public.workout_logs(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  exercise_id uuid references public.exercises(id) on delete set null,
  item_id uuid references public.routine_items(id) on delete set null,
  set_id uuid references public.routine_sets(id) on delete set null,
  position int not null default 0,
  kind text not null default 'normal',
  counts_for_progress boolean not null default true,
  weight numeric,
  reps int,
  rir numeric,
  rpe numeric,
  duration_s int,
  detail jsonb not null default '{}'::jsonb, -- drops / mini-series reales
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists set_logs_exercise_idx on public.set_logs (client_id, exercise_id, created_at desc);
create index if not exists set_logs_workout_idx on public.set_logs (workout_log_id, position);

-- ---- Seguridad ----
alter table public.exercises enable row level security;
alter table public.routines enable row level security;
alter table public.routine_days enable row level security;
alter table public.routine_items enable row level security;
alter table public.routine_sets enable row level security;
alter table public.workout_logs enable row level security;
alter table public.set_logs enable row level security;

-- Catálogo: lo gestiona el entrenador, lo lee cualquier usuario con sesión.
drop policy if exists "trainer manages exercises" on public.exercises;
create policy "trainer manages exercises" on public.exercises
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');
drop policy if exists "anyone reads exercises" on public.exercises;
create policy "anyone reads exercises" on public.exercises
  for select using (auth.uid() is not null);

-- Rutinas: el entrenador gestiona todo; el cliente solo LEE las suyas activas.
drop policy if exists "trainer manages routines" on public.routines;
create policy "trainer manages routines" on public.routines
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');
drop policy if exists "client reads own routines" on public.routines;
create policy "client reads own routines" on public.routines
  for select using (client_id = auth.uid() and status = 'active');

drop policy if exists "trainer manages routine days" on public.routine_days;
create policy "trainer manages routine days" on public.routine_days
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');
drop policy if exists "client reads own routine days" on public.routine_days;
create policy "client reads own routine days" on public.routine_days
  for select using (exists (
    select 1 from public.routines r
    where r.id = routine_days.routine_id and r.client_id = auth.uid() and r.status = 'active'));

drop policy if exists "trainer manages routine items" on public.routine_items;
create policy "trainer manages routine items" on public.routine_items
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');
drop policy if exists "client reads own routine items" on public.routine_items;
create policy "client reads own routine items" on public.routine_items
  for select using (exists (
    select 1 from public.routine_days d join public.routines r on r.id = d.routine_id
    where d.id = routine_items.day_id and r.client_id = auth.uid() and r.status = 'active'));

drop policy if exists "trainer manages routine sets" on public.routine_sets;
create policy "trainer manages routine sets" on public.routine_sets
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');
drop policy if exists "client reads own routine sets" on public.routine_sets;
create policy "client reads own routine sets" on public.routine_sets
  for select using (exists (
    select 1 from public.routine_items i
      join public.routine_days d on d.id = i.day_id
      join public.routines r on r.id = d.routine_id
    where i.id = routine_sets.item_id and r.client_id = auth.uid() and r.status = 'active'));

-- Registros: el cliente gestiona los suyos; el entrenador los lee.
drop policy if exists "client manages own workouts" on public.workout_logs;
create policy "client manages own workouts" on public.workout_logs
  for all using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "trainer reads workouts" on public.workout_logs;
create policy "trainer reads workouts" on public.workout_logs
  for select using (public.my_role() = 'trainer');

drop policy if exists "client manages own set logs" on public.set_logs;
create policy "client manages own set logs" on public.set_logs
  for all using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "trainer reads set logs" on public.set_logs;
create policy "trainer reads set logs" on public.set_logs
  for select using (public.my_role() = 'trainer');

-- ============================================================
--  v37 · Academia (EN DESARROLLO · modo pruebas)
--  Módulos → lecciones (vídeos de YouTube) con progreso por cliente.
--  Visibilidad: un módulo es para todos (visible_to_all) o solo para los
--  clientes listados en academy_module_clients. `sequential` deja preparado
--  el desbloqueo en orden (de inicio, desactivado).
-- ============================================================
create table if not exists public.academy_modules (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  position int not null default 0,
  published boolean not null default false,
  visible_to_all boolean not null default true,
  sequential boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.academy_lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.academy_modules(id) on delete cascade,
  title text not null,
  description text,
  video_source text not null default 'youtube',  -- youtube | own
  video_id text not null,                        -- id de YouTube o URL propia
  duration_s int,
  position int not null default 0,
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists academy_lessons_module_idx on public.academy_lessons (module_id, position);

create table if not exists public.academy_module_clients (
  module_id uuid not null references public.academy_modules(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  primary key (module_id, client_id)
);

create table if not exists public.academy_progress (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.academy_lessons(id) on delete cascade,
  seconds_watched int not null default 0,
  last_position_s int not null default 0,
  pct int not null default 0,
  completed boolean not null default false,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (client_id, lesson_id)
);
create index if not exists academy_progress_client_idx on public.academy_progress (client_id);

alter table public.academy_modules enable row level security;
alter table public.academy_lessons enable row level security;
alter table public.academy_module_clients enable row level security;
alter table public.academy_progress enable row level security;

drop policy if exists "trainer manages academy modules" on public.academy_modules;
create policy "trainer manages academy modules" on public.academy_modules
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');
drop policy if exists "client reads academy modules" on public.academy_modules;
create policy "client reads academy modules" on public.academy_modules
  for select using (published and (visible_to_all or exists (
    select 1 from public.academy_module_clients c where c.module_id = academy_modules.id and c.client_id = auth.uid())));

drop policy if exists "trainer manages academy lessons" on public.academy_lessons;
create policy "trainer manages academy lessons" on public.academy_lessons
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');
drop policy if exists "client reads academy lessons" on public.academy_lessons;
create policy "client reads academy lessons" on public.academy_lessons
  for select using (published and exists (
    select 1 from public.academy_modules m where m.id = academy_lessons.module_id and m.published
      and (m.visible_to_all or exists (select 1 from public.academy_module_clients c where c.module_id = m.id and c.client_id = auth.uid()))));

drop policy if exists "trainer manages academy module clients" on public.academy_module_clients;
create policy "trainer manages academy module clients" on public.academy_module_clients
  for all using (public.my_role() = 'trainer') with check (public.my_role() = 'trainer');
drop policy if exists "client reads own module access" on public.academy_module_clients;
create policy "client reads own module access" on public.academy_module_clients
  for select using (client_id = auth.uid());

drop policy if exists "client manages own academy progress" on public.academy_progress;
create policy "client manages own academy progress" on public.academy_progress
  for all using (client_id = auth.uid()) with check (client_id = auth.uid());
drop policy if exists "trainer reads academy progress" on public.academy_progress;
create policy "trainer reads academy progress" on public.academy_progress
  for select using (public.my_role() = 'trainer');

-- ============================================================
--  v38 · Arreglo: set_logs necesita la columna `done`
--  El registro de cada serie guarda si está marcada como hecha. Sin esta
--  columna el guardado fallaba y el tick no se quedaba fijo.
-- ============================================================
alter table public.set_logs add column if not exists done boolean not null default false;

-- ============================================================
--  v39 · Lecciones de academia: tipo (vídeo / enlace / tarea)
--  kind = 'video' (YouTube) · 'link' (documento, Drive…) · 'task' (tarea
--  con descripción). En 'link' video_id guarda la URL; en 'task' puede ir
--  vacío y la consigna va en description.
-- ============================================================
alter table public.academy_lessons add column if not exists kind text not null default 'video';
alter table public.academy_lessons alter column video_id drop not null;

-- ============================================================
--  v40 · Aviso automático de inactividad (sin entrenar)
--  Guarda la última vez que se avisó al cliente por no entrenar,
--  para no repetir el aviso más de una vez por semana.
-- ============================================================
alter table public.profiles add column if not exists last_workout_nudge date;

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


-- 2026-12-21 · Tiempo ACTIVO de cada entreno (segundos con la sesión abierta).
-- Si sales y vuelves otro día, la duración no suma esas horas.
alter table public.workout_logs add column if not exists active_s int;

-- 2026-12-24 · Peso corporal y unilaterales (opcional: si no, se deduce del nombre).
alter table public.exercises add column if not exists load_type text check (load_type in ('externa','corporal','asistida'));
alter table public.exercises add column if not exists bw_pct numeric;
alter table public.exercises add column if not exists unilateral boolean;
