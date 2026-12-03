-- ETHOS · Comprobación del SQL v41. Pégalo en Supabase > SQL Editor y pulsa Run.
-- Debe salir "true" en las 7 filas. No cambia nada: sólo consulta.
select * from (values
  ('1. El cliente no puede tocar los campos del entrenador',
     exists (select 1 from pg_trigger where tgname = 'guard_profile_columns' and tgrelid = 'public.profiles'::regclass)
     and coalesce((select not prosecdef from pg_proc where proname = 'guard_profile_columns' limit 1), false)),
  ('2. Nadie puede crearse una ficha sin invitación',
     not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'insert own profile')),
  ('3. El alta por invitación asigna el entrenador',
     coalesce((select prosrc from pg_proc where proname = 'redeem_invite' limit 1) like '%v_trainer%', false)),
  ('4. El cliente no puede marcar formularios como revisados',
     not exists (select 1 from pg_policies where tablename = 'form_submissions' and policyname = 'client writes own forms')
     and exists (select 1 from pg_policies where tablename = 'form_submissions' and policyname = 'client inserts own forms')),
  ('5. Un cliente de baja no ve sus datos',
     exists (select 1 from pg_proc where proname = 'is_active')
     and (select count(*) from pg_policies where schemaname = 'public' and policyname = 'solo activos')
       = (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity and c.relname not in ('profiles', 'invites'))),
  ('6. Un cliente de baja no ve sus archivos',
     exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'solo activos (archivos)')),
  ('7. Índices nuevos (18 de 18)',
     (select count(*) from pg_indexes where schemaname = 'public' and indexname in (
       'events_client_date_idx','events_program_idx','weight_logs_client_date_idx','perimeter_logs_client_date_idx',
       'step_logs_client_date_idx','progress_photos_client_date_idx','documents_client_created_idx','form_subs_client_created_idx',
       'messages_client_date_idx','push_subs_client_idx','profiles_trainer_idx','set_logs_client_exercise_idx','set_logs_item_idx',
       'set_logs_set_idx','workout_logs_event_idx','workout_logs_day_idx','workout_logs_routine_idx','routine_items_exercise_idx')) = 18)
) as t(comprobacion, ok);
