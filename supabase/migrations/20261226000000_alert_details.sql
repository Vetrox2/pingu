-- Szczegóły Alertu obecności (miejsce na Planie, Nagranie) i rozkład ruchu po godzinach dla mapy cieplnej.

alter table public.alerts
  add column plan_id uuid references public.plans(id) on delete set null,
  add column plan_x_cm real,
  add column plan_y_cm real,
  add column recording_id bigint references public.recordings(id) on delete set null;

create index alerts_created on public.alerts (created_at desc);

-- Liczba próbek z ruchem w każdej godzinie doby (czas polski), do podpisu „głównie 12–18”.
create or replace function public.heatmap_hours(p_plan uuid, p_from timestamptz, p_to timestamptz)
returns table (h int, n int)
language sql stable
as $$
  select extract(hour from ((b.started_at + ((s->>0)::int * interval '1 millisecond')) at time zone 'Europe/Warsaw'))::int as h,
         count(*)::int as n
  from public.motion_batches b,
       jsonb_array_elements(b.samples) s
  where b.plan_id = p_plan
    and b.started_at >= p_from and b.started_at < p_to
    and jsonb_array_length(s->1) > 0
  group by 1
$$;

revoke execute on function public.heatmap_hours(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.heatmap_hours(uuid, timestamptz, timestamptz) to service_role;
