-- Licznik wywołań Edge Functions (Supabase nie udostępnia go bez tokenu Management API).
-- Jeden wiersz na dzień i funkcję, więc tabela rośnie o kilka wierszy dziennie.
create table public.fn_calls (
  day date not null,
  fn text not null,
  n bigint not null default 0,
  primary key (day, fn)
);
alter table public.fn_calls enable row level security;

create or replace function public.count_call(p_fn text)
returns void
language sql
as $$
  insert into public.fn_calls (day, fn, n)
  values ((now() at time zone 'Europe/Warsaw')::date, p_fn, 1)
  on conflict (day, fn) do update set n = public.fn_calls.n + 1
$$;

-- db_stats + wywołania w bieżącym miesiącu kalendarzowym
create or replace function public.db_stats()
returns json
language sql stable
as $$
  select json_build_object(
    'db_bytes', pg_database_size(current_database()),
    'history_bytes', pg_total_relation_size('public.motion_batches'),
    'recordings', (select count(*) from public.recordings),
    'batches', (select count(*) from public.motion_batches),
    'calls_month', (select coalesce(sum(n), 0) from public.fn_calls
                    where day >= date_trunc('month', now() at time zone 'Europe/Warsaw')::date),
    'calls_today', (select coalesce(sum(n), 0) from public.fn_calls
                    where day = (now() at time zone 'Europe/Warsaw')::date),
    'calls_by_fn', (select coalesce(json_object_agg(fn, total), '{}'::json) from (
                      select fn, sum(n) as total from public.fn_calls
                      where day >= date_trunc('month', now() at time zone 'Europe/Warsaw')::date
                      group by fn) t)
  )
$$;

revoke execute on function public.count_call(text) from public, anon, authenticated;
revoke execute on function public.db_stats() from public, anon, authenticated;
grant select, insert, update, delete on public.fn_calls to service_role;
grant execute on function public.count_call(text) to service_role;
grant execute on function public.db_stats() to service_role;

-- liczniki starsze niż rok nie są potrzebne
select cron.schedule('pingu-fn-calls-retention', '23 3 1 * *', $$
  delete from public.fn_calls where day < now() - interval '400 days';
$$);
