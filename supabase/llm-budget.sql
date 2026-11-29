-- BolKhata private pilot: durable transactional budget for the optional LLM assist.
-- DRAFT. NOT EXECUTED anywhere. Additive only: it creates three new tables and two functions and does not touch, alter or grant on any existing
-- table, view, policy or RLS setting (shop_snapshots, push tables and all record tables stay exactly as they are).
-- Run it only after the owner approves a scoped migration. Every cap starts at 0, which refuses every reservation, so applying it spends nothing.

create table if not exists public.llm_budget_global(
  id int primary key check (id = 1),
  calls bigint not null default 0 check (calls >= 0),
  micro_usd bigint not null default 0 check (micro_usd >= 0),
  halted boolean not null default false,
  call_cap bigint not null default 0 check (call_cap >= 0),
  usd_cap_micro bigint not null default 0 check (usd_cap_micro >= 0),
  owner_call_cap bigint not null default 0 check (owner_call_cap >= 0),
  owner_usd_cap_micro bigint not null default 0 check (owner_usd_cap_micro >= 0)
);
insert into public.llm_budget_global(id) values (1) on conflict do nothing;

create table if not exists public.llm_budget_owner(
  owner_id uuid primary key references auth.users(id) on delete cascade,
  calls bigint not null default 0 check (calls >= 0),
  micro_usd bigint not null default 0 check (micro_usd >= 0),
  halted boolean not null default false
);

create table if not exists public.llm_reservation(
  request_id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  reserved_micro bigint not null check (reserved_micro > 0),
  actual_micro bigint check (actual_micro is null or actual_micro >= 0),
  status text not null default 'reserved' check (status in ('reserved', 'settled')),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

alter table public.llm_budget_global enable row level security;
alter table public.llm_budget_owner enable row level security;
alter table public.llm_reservation enable row level security;
-- no policies on purpose: only the service role (which bypasses RLS) can touch these tables
revoke all on public.llm_budget_global, public.llm_budget_owner, public.llm_reservation from public, anon, authenticated;
grant select, insert, update on public.llm_budget_global, public.llm_budget_owner, public.llm_reservation to service_role;

-- Reserve the worst case BEFORE the provider is called. Locks are always taken in the same order (global row, then owner row), so concurrent
-- reservations serialise instead of deadlocking. A repeated request id is refused: no second charge and no second provider call.
create or replace function public.llm_reserve(p_request_id uuid, p_owner uuid, p_worst bigint)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.llm_budget_global; o public.llm_budget_owner;
begin
  if p_request_id is null or p_owner is null or p_worst is null or p_worst <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'bad_request');
  end if;
  select * into g from public.llm_budget_global where id = 1 for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'budget_total'); end if;
  insert into public.llm_budget_owner(owner_id) values (p_owner) on conflict do nothing;
  select * into o from public.llm_budget_owner where owner_id = p_owner for update;
  if exists (select 1 from public.llm_reservation where request_id = p_request_id) then
    return jsonb_build_object('ok', false, 'reason', 'duplicate_request');
  end if;
  if g.halted or o.halted
     or g.calls + 1 > g.call_cap or g.micro_usd + p_worst > g.usd_cap_micro
     or o.calls + 1 > g.owner_call_cap or o.micro_usd + p_worst > g.owner_usd_cap_micro then
    return jsonb_build_object('ok', false, 'reason', 'budget_total');
  end if;
  insert into public.llm_reservation(request_id, owner_id, reserved_micro) values (p_request_id, p_owner, p_worst);
  update public.llm_budget_global set calls = calls + 1, micro_usd = micro_usd + p_worst where id = 1;
  update public.llm_budget_owner set calls = calls + 1, micro_usd = micro_usd + p_worst where owner_id = p_owner;
  return jsonb_build_object('ok', true);
end $$;

-- Replace the reservation with the provider's real usage. Idempotent (a settled request is a no-op). Usage ABOVE the reservation is recorded in
-- full and halts the global and owner budgets until an operator clears the flag. A request that is never settled (timeout, crash, unknown
-- failure) simply stays charged at its reservation: nothing is refunded on uncertainty.
create or replace function public.llm_settle(p_request_id uuid, p_owner uuid, p_actual bigint, p_overage boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.llm_budget_global; o public.llm_budget_owner; r public.llm_reservation; delta bigint; over boolean;
begin
  if p_request_id is null or p_owner is null or p_actual is null or p_actual < 0 then
    return jsonb_build_object('ok', false, 'reason', 'bad_request');
  end if;
  select * into g from public.llm_budget_global where id = 1 for update;
  select * into o from public.llm_budget_owner where owner_id = p_owner for update;
  select * into r from public.llm_reservation where request_id = p_request_id and owner_id = p_owner for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_request'); end if;
  if r.status = 'settled' then return jsonb_build_object('ok', true, 'replay', true); end if;
  delta := p_actual - r.reserved_micro;
  over := p_actual > r.reserved_micro or coalesce(p_overage, false);
  update public.llm_budget_global set micro_usd = greatest(0, micro_usd + delta), halted = halted or over or (micro_usd + delta) > usd_cap_micro where id = 1;
  update public.llm_budget_owner set micro_usd = greatest(0, micro_usd + delta), halted = halted or over or (micro_usd + delta) > g.owner_usd_cap_micro where owner_id = p_owner;
  update public.llm_reservation set status = 'settled', actual_micro = p_actual, settled_at = now() where request_id = p_request_id;
  return jsonb_build_object('ok', true, 'halted', over);
end $$;

revoke all on function public.llm_reserve(uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.llm_settle(uuid, uuid, bigint, boolean) from public, anon, authenticated;
grant execute on function public.llm_reserve(uuid, uuid, bigint) to service_role;
grant execute on function public.llm_settle(uuid, uuid, bigint, boolean) to service_role;
