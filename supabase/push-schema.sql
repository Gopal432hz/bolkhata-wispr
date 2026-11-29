-- Additive only. Never rewrite shop_snapshots or existing project data.
create table if not exists public.push_runtime(id int primary key check(id=1), cron_token text not null default encode(gen_random_bytes(32),'hex'), vapid jsonb);
revoke all on public.push_runtime from anon,authenticated;
alter table public.push_runtime enable row level security;
insert into public.push_runtime(id) values(1) on conflict do nothing;
create table if not exists public.owner_push(owner_id uuid primary key references auth.users(id) on delete cascade, subscription jsonb not null, due_at timestamptz not null, delivered_for timestamptz, lease_until timestamptz, failures int not null default 0);
revoke all on public.owner_push from anon,authenticated;
alter table public.owner_push enable row level security;
-- Client access through authenticated Edge Function only; service_role bypasses RLS.
-- Verify pg_cron and pg_net availability before scheduling. Schedule is added only after endpoint tests.

grant all on public.push_runtime,public.owner_push to service_role;
