-- Pingu: schemat bazy. Opis w docs/plan.md (sekcja 2) i CONTEXT.md.
-- Jednostki: surowe pozycje radaru w mm, pozycje na Planie w cm, czas w UTC.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table public.plans (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  -- {"outline":[{"id","x","y","w","h","rot"}], "furniture":[{"id","kind","label","x","y","w","h","rot"}]}
  layout      jsonb not null default '{"outline":[],"furniture":[]}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.calibrations (
  plan_id       uuid primary key references public.plans(id) on delete cascade,
  radar_x_cm    real not null,
  radar_y_cm    real not null,
  heading_deg   real not null,
  tx_cm         real not null,
  ty_cm         real not null,
  theta_rad     real not null,
  mirrored      boolean not null default false,
  rms_error_cm  real not null,
  points        jsonb not null,
  created_at    timestamptz not null default now()
);

create table public.settings (
  id                     int primary key default 1 check (id = 1),
  active_plan_id         uuid references public.plans(id) on delete set null,
  away_mode              boolean not null default false,
  away_since             timestamptz,
  last_presence_alert_at timestamptz,
  last_offline_alert_at  timestamptz
);
insert into public.settings default values;

create table public.radar_status (
  id            int primary key default 1 check (id = 1),
  last_seen_at  timestamptz,
  firmware      text,
  rssi_dbm      int,
  uptime_s      int
);
insert into public.radar_status default values;

create table public.live_sessions (
  topic       text primary key,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create table public.recordings (
  id          bigint generated always as identity primary key,
  plan_id     uuid references public.plans(id) on delete set null,
  started_at  timestamptz not null,
  ended_at    timestamptz not null,
  max_targets smallint not null default 1
);
create index recordings_plan_started on public.recordings (plan_id, started_at desc);
create index recordings_ended on public.recordings (ended_at desc);

create table public.motion_batches (
  id            bigint generated always as identity primary key,
  recording_id  bigint not null references public.recordings(id) on delete cascade,
  plan_id       uuid references public.plans(id) on delete set null,
  started_at    timestamptz not null,
  -- [[t_ms, [[raw_x_mm, raw_y_mm, speed_cm_s, plan_x_cm|null, plan_y_cm|null], ...]], ...]
  samples       jsonb not null,
  received_at   timestamptz not null default now()
);
create index motion_batches_recording on public.motion_batches (recording_id, started_at);
create index motion_batches_plan on public.motion_batches (plan_id, started_at);

create table public.push_tokens (
  token       text primary key,
  created_at  timestamptz not null default now()
);

create table public.alerts (
  id           bigint generated always as identity primary key,
  kind         text not null check (kind in ('presence', 'radar_offline')),
  created_at   timestamptz not null default now(),
  answered_at  timestamptz,
  answer       text check (answer in ('me', 'not_me'))
);

-- RLS bez polityk: kluczem publishable nie da się nic przeczytać ani zapisać.
-- Dostęp mają tylko Edge Functions (service role). Zob. docs/adr/0002.
alter table public.plans enable row level security;
alter table public.calibrations enable row level security;
alter table public.settings enable row level security;
alter table public.radar_status enable row level security;
alter table public.live_sessions enable row level security;
alter table public.recordings enable row level security;
alter table public.motion_batches enable row level security;
alter table public.push_tokens enable row level security;
alter table public.alerts enable row level security;

-- Mapa cieplna: zliczenia Celów w kratkach cell_cm x cell_cm.
create or replace function public.heatmap(p_plan uuid, p_from timestamptz, p_to timestamptz, p_cell int)
returns table (cx int, cy int, n int)
language sql stable
as $$
  select floor((tg->>3)::real / p_cell)::int as cx,
         floor((tg->>4)::real / p_cell)::int as cy,
         count(*)::int as n
  from public.motion_batches b,
       jsonb_array_elements(b.samples) s,
       jsonb_array_elements(s->1) tg
  where b.plan_id = p_plan
    and b.started_at >= p_from and b.started_at < p_to
    and jsonb_typeof(tg->3) = 'number'
  group by 1, 2
$$;

create or replace function public.db_stats()
returns json
language sql stable
as $$
  select json_build_object(
    'db_bytes', pg_database_size(current_database()),
    'history_bytes', pg_total_relation_size('public.motion_batches'),
    'recordings', (select count(*) from public.recordings),
    'batches', (select count(*) from public.motion_batches)
  )
$$;

-- funkcje są domyślnie wykonywalne przez wszystkich, a PostgREST wystawia je jako RPC
revoke execute on function public.heatmap(uuid, timestamptz, timestamptz, int) from public, anon, authenticated;
revoke execute on function public.db_stats() from public, anon, authenticated;

-- Jawne uprawnienia tylko dla service_role (Edge Functions). Potrzebne, gdy projekt ma wyłączone
-- „Grant API access to new tables automatically” (domyślnie od 30.05.2026); przy włączonym nic nie psują.
-- anon i authenticated celowo nie dostają nic: tabele są dla nich niewidoczne w Data API.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.heatmap(uuid, timestamptz, timestamptz, int) to service_role;
grant execute on function public.db_stats() to service_role;

-- retencja Historii ruchu: 60 dni
select cron.schedule('pingu-retention', '17 3 * * *', $$
  delete from public.recordings where ended_at < now() - interval '60 days';
  delete from public.live_sessions where expires_at < now() - interval '1 hour';
$$);
