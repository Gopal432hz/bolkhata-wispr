-- BolKhata PUBLIC JUDGE DEMO: guest sessions, rate limits and a hard durable budget for the optional Gemini assist.
-- DRAFT. NOT EXECUTED anywhere. Additive only: four NEW tables and six NEW functions. It touches no existing table, policy, grant or RLS setting
-- (owner records, shop_snapshots, llm_* budget tables and the owner route are untouched). Nothing here stores user text, ledger data, customer names or
-- raw IP addresses: only random-token HASHES, salted IP HASHES, counts, timestamps and money-in-micro-dollars.
-- The caps below are the approved bounded evaluation: 300 calls OR USD 0.30 (300000 micro-USD), whichever stops first, inclusive of ALL QA, no top-up,
-- ending 2026-12-13T18:30:00Z (2026-12-14 00:00 Asia/Kolkata). Every limit is enforced here, by the database clock, so a restarted or parallel
-- serverless instance cannot bypass it. Every function fails closed.

create table if not exists public.judge_budget_global(
  id int primary key check (id = 1),
  calls bigint not null default 0 check (calls >= 0),
  micro_usd bigint not null default 0 check (micro_usd >= 0),
  halted boolean not null default false,
  call_cap bigint not null default 300 check (call_cap >= 0),
  usd_cap_micro bigint not null default 300000 check (usd_cap_micro >= 0),
  expires_at timestamptz not null default '2026-12-13T18:30:00Z',
  session_call_cap int not null default 30 check (session_call_cap >= 0),
  session_per_minute int not null default 3 check (session_per_minute >= 0),
  global_per_minute int not null default 10 check (global_per_minute >= 0),
  ip_sessions_per_hour int not null default 6 check (ip_sessions_per_hour >= 0)
);
insert into public.judge_budget_global(id) values (1) on conflict do nothing;

create table if not exists public.judge_session(
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked boolean not null default false,
  calls int not null default 0 check (calls >= 0)
);
create index if not exists judge_session_ip_created on public.judge_session(ip_hash, created_at);

create table if not exists public.judge_reservation(
  request_id uuid primary key,
  token_hash text not null references public.judge_session(token_hash) on delete cascade,
  reserved_micro bigint not null check (reserved_micro > 0),
  actual_micro bigint check (actual_micro is null or actual_micro >= 0),
  status text not null default 'reserved' check (status in ('reserved', 'settled')),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index if not exists judge_reservation_created on public.judge_reservation(created_at);
create index if not exists judge_reservation_session_created on public.judge_reservation(token_hash, created_at);

alter table public.judge_budget_global enable row level security;
alter table public.judge_session enable row level security;
alter table public.judge_reservation enable row level security;
-- no policies on purpose: only the service role (which bypasses RLS) can touch these tables
revoke all on public.judge_budget_global, public.judge_session, public.judge_reservation from public, anon, authenticated;
grant select, insert, update, delete on public.judge_budget_global, public.judge_session, public.judge_reservation to service_role;

-- Create a guest session. Refuses after the evaluation end, when halted, or when this salted IP hash already made too many sessions this hour.
create or replace function public.judge_create_session(p_token_hash text, p_ip_hash text, p_ttl_seconds int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.judge_budget_global; n int; exp timestamptz;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' or p_ttl_seconds is null or p_ttl_seconds < 60 or p_ttl_seconds > 86400 then
    return jsonb_build_object('ok', false, 'reason', 'bad_request');
  end if;
  select * into g from public.judge_budget_global where id = 1 for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unavailable'); end if;
  if now() >= g.expires_at then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  if g.halted or g.calls >= g.call_cap or g.micro_usd >= g.usd_cap_micro then return jsonb_build_object('ok', false, 'reason', 'budget_total'); end if;
  select count(*) into n from public.judge_session where ip_hash = p_ip_hash and created_at > now() - interval '1 hour';
  if n >= g.ip_sessions_per_hour then return jsonb_build_object('ok', false, 'reason', 'rate_limited'); end if;
  exp := least(now() + make_interval(secs => p_ttl_seconds), g.expires_at);
  insert into public.judge_session(token_hash, ip_hash, expires_at) values (p_token_hash, p_ip_hash, exp);
  return jsonb_build_object('ok', true, 'expires_at', exp, 'evaluation_ends_at', g.expires_at);
end $$;

-- Is this token a live session right now?
create or replace function public.judge_session_check(p_token_hash text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.judge_budget_global; s public.judge_session;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok', false, 'reason', 'no_session'); end if;
  select * into g from public.judge_budget_global where id = 1;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unavailable'); end if;
  if now() >= g.expires_at then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  select * into s from public.judge_session where token_hash = p_token_hash;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_session'); end if;
  if s.revoked then return jsonb_build_object('ok', false, 'reason', 'revoked'); end if;
  if now() >= s.expires_at then return jsonb_build_object('ok', false, 'reason', 'session_expired'); end if;
  return jsonb_build_object('ok', true, 'expires_at', s.expires_at, 'evaluation_ends_at', g.expires_at, 'calls', s.calls, 'call_cap', g.session_call_cap);
end $$;

create or replace function public.judge_revoke_session(p_token_hash text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok', false, 'reason', 'bad_request'); end if;
  update public.judge_session set revoked = true where token_hash = p_token_hash;
  return jsonb_build_object('ok', true);
end $$;

-- Reserve the worst case BEFORE the provider is called. Locks: global row first, then the session row (always this order). Verifies the evaluation window,
-- the global call and dollar caps, the halted flag, the session (exists, not revoked, not expired), the per-session call cap, the per-session and global
-- per-minute rates (counted from reservations by the database clock) and request-id duplicates. Nothing that is refused is charged.
create or replace function public.judge_reserve(p_token_hash text, p_request_id uuid, p_worst bigint)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.judge_budget_global; s public.judge_session; n int;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' or p_request_id is null or p_worst is null or p_worst <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'bad_request');
  end if;
  select * into g from public.judge_budget_global where id = 1 for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unavailable'); end if;
  if now() >= g.expires_at then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  select * into s from public.judge_session where token_hash = p_token_hash for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_session'); end if;
  if s.revoked then return jsonb_build_object('ok', false, 'reason', 'revoked'); end if;
  if now() >= s.expires_at then return jsonb_build_object('ok', false, 'reason', 'session_expired'); end if;
  if exists (select 1 from public.judge_reservation where request_id = p_request_id) then return jsonb_build_object('ok', false, 'reason', 'duplicate_request'); end if;
  if g.halted or g.calls + 1 > g.call_cap or g.micro_usd + p_worst > g.usd_cap_micro then return jsonb_build_object('ok', false, 'reason', 'budget_total'); end if;
  if s.calls + 1 > g.session_call_cap then return jsonb_build_object('ok', false, 'reason', 'session_cap'); end if;
  select count(*) into n from public.judge_reservation where token_hash = p_token_hash and created_at > now() - interval '1 minute';
  if n >= g.session_per_minute then return jsonb_build_object('ok', false, 'reason', 'rate_limited'); end if;
  select count(*) into n from public.judge_reservation where created_at > now() - interval '1 minute';
  if n >= g.global_per_minute then return jsonb_build_object('ok', false, 'reason', 'rate_limited'); end if;
  insert into public.judge_reservation(request_id, token_hash, reserved_micro) values (p_request_id, p_token_hash, p_worst);
  update public.judge_budget_global set calls = calls + 1, micro_usd = micro_usd + p_worst where id = 1;
  update public.judge_session set calls = calls + 1 where token_hash = p_token_hash;
  return jsonb_build_object('ok', true);
end $$;

-- Replace the reservation with the provider's real usage. Idempotent. Usage ABOVE the reservation is recorded in full and halts the budget.
-- A request that is never settled (timeout, crash, unknown failure) stays charged at its reservation. No refund on uncertainty.
create or replace function public.judge_settle(p_token_hash text, p_request_id uuid, p_actual bigint, p_overage boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.judge_budget_global; r public.judge_reservation; delta bigint; over boolean;
begin
  if p_token_hash is null or p_request_id is null or p_actual is null or p_actual < 0 then return jsonb_build_object('ok', false, 'reason', 'bad_request'); end if;
  select * into g from public.judge_budget_global where id = 1 for update;
  select * into r from public.judge_reservation where request_id = p_request_id and token_hash = p_token_hash for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_request'); end if;
  if r.status = 'settled' then return jsonb_build_object('ok', true, 'replay', true); end if;
  delta := p_actual - r.reserved_micro;
  over := p_actual > r.reserved_micro or coalesce(p_overage, false);
  update public.judge_budget_global set micro_usd = greatest(0, micro_usd + delta), halted = halted or over or (micro_usd + delta) > usd_cap_micro where id = 1;
  update public.judge_reservation set status = 'settled', actual_micro = p_actual, settled_at = now() where request_id = p_request_id;
  return jsonb_build_object('ok', true, 'halted', over);
end $$;

revoke all on function public.judge_create_session(text, text, int) from public, anon, authenticated;
revoke all on function public.judge_session_check(text) from public, anon, authenticated;
revoke all on function public.judge_revoke_session(text) from public, anon, authenticated;
revoke all on function public.judge_reserve(text, uuid, bigint) from public, anon, authenticated;
revoke all on function public.judge_settle(text, uuid, bigint, boolean) from public, anon, authenticated;
grant execute on function public.judge_create_session(text, text, int) to service_role;
grant execute on function public.judge_session_check(text) to service_role;
grant execute on function public.judge_revoke_session(text) to service_role;
grant execute on function public.judge_reserve(text, uuid, bigint) to service_role;
grant execute on function public.judge_settle(text, uuid, bigint, boolean) to service_role;
