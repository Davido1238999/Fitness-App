-- Daily AI call counter per FITFLOW Pro subscriber (App Store original transaction ID).
-- Written only by the server with the service role key; clients have no access.
create table if not exists public.ai_usage (
  subject text not null,
  day date not null,
  count integer not null default 0,
  primary key (subject, day)
);

alter table public.ai_usage enable row level security;
-- No policies: anon and authenticated roles cannot read or write.

create or replace function public.bump_ai_usage(p_subject text, p_day date)
returns integer
language sql
security definer
set search_path = public
as $$
  insert into public.ai_usage as u (subject, day, count)
  values (p_subject, p_day, 1)
  on conflict (subject, day) do update set count = u.count + 1
  returning u.count;
$$;

revoke all on function public.bump_ai_usage(text, date) from public, anon, authenticated;
grant execute on function public.bump_ai_usage(text, date) to service_role;
