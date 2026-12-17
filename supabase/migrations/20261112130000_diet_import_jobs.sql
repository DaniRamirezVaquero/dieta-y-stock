-- Fase 14: importación directa con Gemini. Un trabajo por importación; cada trozo es una llamada a la
-- Edge Function diet-import-chunk, que guarda aquí la respuesta. El cliente borra el trabajo al terminar:
-- no se guarda el documento. Regla de permisos: dato compartido de la casa → cualquier miembro.

create table public.diet_import_jobs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint diet_import_jobs_household_id_key unique (household_id, id)
);
create index diet_import_jobs_household_idx on public.diet_import_jobs (household_id, created_at);

-- kind: outline (índice), fixed (comidas fijas), week (una semana de rotación), dishes (un lote de recetas).
create table public.diet_import_chunks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  job_id uuid not null,
  kind text not null check (kind in ('outline', 'fixed', 'week', 'dishes')),
  week smallint check (week between 1 and 4),
  position smallint not null default 0,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempts smallint not null default 0 check (attempts between 0 and 10),
  model text,
  answer text check (char_length(answer) <= 200000),
  error text check (char_length(error) <= 200),
  retry_after timestamptz,
  updated_at timestamptz not null default now(),
  constraint diet_import_chunks_week_kind check ((kind = 'week') = (week is not null)),
  constraint diet_import_chunks_job_fkey foreign key (household_id, job_id)
    references public.diet_import_jobs (household_id, id) on delete cascade
);
create index diet_import_chunks_job_idx on public.diet_import_chunks (household_id, job_id);

-- Registro de llamadas a Gemini para el ritmo y las cuotas (sin contenido). Solo service_role.
create table public.gemini_calls (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  job_id uuid not null,   -- sin FK: el trabajo se borra al terminar y la llamada sigue contando
  chunk_id uuid not null,
  model text not null check (char_length(model) between 1 and 60),
  called_at timestamptz not null default now(),
  -- Resultado del intento, que rellena la función al terminar la llamada.
  outcome text check (outcome in ('ok', 'busy', 'rate', 'daily', 'timeout', 'bad_request', 'empty', 'blocked', 'internal', 'not_found', 'not_configured', 'too_long')),
  duration_ms integer check (duration_ms >= 0),
  http_status smallint
);
create index gemini_calls_model_idx on public.gemini_calls (model, called_at);
create index gemini_calls_household_idx on public.gemini_calls (household_id, called_at);
create index gemini_calls_job_idx on public.gemini_calls (job_id);
create index gemini_calls_called_idx on public.gemini_calls (called_at);

alter table public.diet_import_jobs enable row level security;
alter table public.diet_import_chunks enable row level security;
alter table public.gemini_calls enable row level security;

create policy "Miembros ven sus importaciones" on public.diet_import_jobs
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean importaciones" on public.diet_import_jobs
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros borran importaciones" on public.diet_import_jobs
  for delete to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros ven los trozos" on public.diet_import_chunks
  for select to authenticated using ((select private.is_household_member(household_id)));
-- Al insertar, el cliente solo fija el trozo; estado, intentos y respuesta son de la función.
create policy "Miembros crean trozos" on public.diet_import_chunks
  for insert to authenticated with check (
    (select private.is_household_member(household_id))
    and status = 'queued' and attempts = 0
    and answer is null and model is null and error is null and retry_after is null
  );

revoke all on public.diet_import_jobs from anon, authenticated;
revoke all on public.diet_import_chunks from anon, authenticated;
revoke all on public.gemini_calls from anon, authenticated;
grant select, insert, delete on public.diet_import_jobs to authenticated;
-- Los trozos los actualiza solo la Edge Function (service_role) con la respuesta de Gemini.
grant select, insert on public.diet_import_chunks to authenticated;
grant all on public.diet_import_jobs, public.diet_import_chunks, public.gemini_calls to service_role;
grant usage, select on sequence public.gemini_calls_id_seq to service_role;

-- Limpieza en el servidor: al crear un trabajo se borran los de la casa que llevan más de 1 h (importaciones
-- abandonadas con la app cerrada). Sus trozos se van en cascada.
create function private.purge_stale_import_jobs() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.diet_import_jobs where household_id = new.household_id and created_at < clock_timestamp() - interval '1 hour';
  return new;
end;
$$;
revoke execute on function private.purge_stale_import_jobs() from public, anon, authenticated;
create trigger diet_import_jobs_purge_stale before insert on public.diet_import_jobs
  for each row execute function private.purge_stale_import_jobs();

-- Reserva una llamada a Gemini si caben: casa (por día), trabajo (total), casa y modelo (por día), modelo (por día
-- y por minuto). El día es el del Pacífico, que es cuando Google reinicia el cupo diario. Atómica por casa y por modelo
-- (siempre en ese orden, para no cruzar bloqueos). De paso limpia: trabajos de la casa de más de 1 h y llamadas de más
-- de 30 días. Devuelve {ok:true, call_id} o
-- {ok:false, reason: household_daily|job_budget|household_model_daily|daily|rate, wait_s?}.
create function public.claim_gemini_call(
  p_chunk uuid, p_model text, p_rpm int, p_rpd int, p_job_max int, p_household_daily int, p_household_model_daily int
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid;
  v_job uuid;
  v_now timestamptz := clock_timestamp();
  v_day_start timestamptz := (date_trunc('day', clock_timestamp() at time zone 'America/Los_Angeles')) at time zone 'America/Los_Angeles';
  v_oldest timestamptz;
  v_call bigint;
begin
  select household_id, job_id into v_household, v_job from public.diet_import_chunks where id = p_chunk;
  if not found then raise exception 'not_found'; end if;
  perform pg_advisory_xact_lock(hashtext('gemini_household:' || v_household::text));
  perform pg_advisory_xact_lock(hashtext('gemini_calls:' || p_model));

  delete from public.diet_import_jobs where household_id = v_household and id <> v_job and created_at < v_now - interval '1 hour';
  delete from public.gemini_calls where called_at < v_now - interval '30 days';

  if (select count(*) from public.gemini_calls where household_id = v_household and called_at >= v_day_start) >= p_household_daily then
    return jsonb_build_object('ok', false, 'reason', 'household_daily');
  end if;
  if (select count(*) from public.gemini_calls where job_id = v_job) >= p_job_max then
    return jsonb_build_object('ok', false, 'reason', 'job_budget');
  end if;
  if (select count(*) from public.gemini_calls where household_id = v_household and model = p_model and called_at >= v_day_start) >= p_household_model_daily then
    return jsonb_build_object('ok', false, 'reason', 'household_model_daily');
  end if;
  if (select count(*) from public.gemini_calls where model = p_model and called_at >= v_day_start) >= p_rpd then
    return jsonb_build_object('ok', false, 'reason', 'daily');
  end if;
  select min(called_at) into v_oldest from (
    select called_at from public.gemini_calls
    where model = p_model and called_at > v_now - interval '60 seconds'
    order by called_at desc limit p_rpm
  ) recent having count(*) >= p_rpm;
  if v_oldest is not null then
    return jsonb_build_object('ok', false, 'reason', 'rate',
      'wait_s', greatest(1, ceil(extract(epoch from (v_oldest + interval '60 seconds' - v_now)))::int));
  end if;

  insert into public.gemini_calls (household_id, job_id, chunk_id, model, called_at)
    values (v_household, v_job, p_chunk, p_model, v_now)
    returning id into v_call;
  return jsonb_build_object('ok', true, 'call_id', v_call);
end;
$$;
revoke execute on function public.claim_gemini_call(uuid, text, int, int, int, int, int) from public, anon, authenticated;
grant execute on function public.claim_gemini_call(uuid, text, int, int, int, int, int) to service_role;
