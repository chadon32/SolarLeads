-- Durable, ID-only Fourfold replay cursor for accepted Solartelligence leads.
-- Apply with the other trusted-role Supabase migrations; no customer fields are
-- copied into the Fourfold payload.
alter table public.leads add column if not exists fourfold_brand text not null default 'solarai';
alter table public.leads add column if not exists fourfold_event_id text;
alter table public.leads add column if not exists fourfold_occurred_at timestamptz;
alter table public.leads add column if not exists fourfold_eligible_at timestamptz;
alter table public.leads add column if not exists fourfold_attribution_key text;
alter table public.leads add column if not exists fourfold_forwarded_at timestamptz;
alter table public.leads add column if not exists fourfold_attempt_count integer not null default 0;
alter table public.leads add column if not exists fourfold_next_attempt_at timestamptz;
alter table public.leads add column if not exists fourfold_last_error text;
alter table public.leads add column if not exists fourfold_claimed_at timestamptz;
alter table public.leads add column if not exists fourfold_relay_queued_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'leads_fourfold_brand_check'
  ) then
    alter table public.leads
      add constraint leads_fourfold_brand_check
      check (fourfold_brand = 'solarai');
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'leads_fourfold_attribution_check'
  ) then
    alter table public.leads
      add constraint leads_fourfold_attribution_check
      check (
        fourfold_attribution_key is null or
        fourfold_attribution_key ~* '^(solarai-(threads|instagram|facebook|youtube|x|tiktok)-[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|bio-solarai-(threads|instagram|facebook|x)-[0-9a-f]{16})$'
      );
  end if;
end $$;

create unique index if not exists leads_fourfold_event_id_idx
on public.leads (fourfold_event_id)
where fourfold_event_id is not null;

create index if not exists leads_fourfold_replay_idx
on public.leads (fourfold_forwarded_at, fourfold_next_attempt_at, created_at)
where fourfold_event_id is not null and fourfold_forwarded_at is null;

create index if not exists leads_fourfold_repair_idx
on public.leads (fourfold_eligible_at, created_at)
where fourfold_eligible_at is not null and fourfold_event_id is null;
create index if not exists leads_fourfold_relay_repair_idx
on public.leads (fourfold_relay_queued_at, fourfold_eligible_at, created_at)
where fourfold_eligible_at is not null and fourfold_relay_queued_at is null;

-- Pull relay ledger. It starts empty on rollout; only rows marked by the
-- current explicit consultation handler can enter it, so historic report-only
-- rows are never backfilled.
create table if not exists public.fourfold_outcome_relay_events (
  relay_seq bigint generated always as identity primary key,
  event_id text not null unique,
  brand_key text not null default 'solarai'
    check (brand_key = 'solarai'),
  lead_id uuid not null unique references public.leads(id) on delete cascade,
  occurred_at timestamptz not null,
  kind text not null default 'accepted_lead'
    check (kind = 'accepted_lead'),
  attribution_key text,
  created_at timestamptz not null default now(),
  constraint fourfold_outcome_relay_event_id_check
    check (event_id ~ '^[A-Za-z0-9._:-]{8,200}$'),
  constraint fourfold_outcome_relay_attribution_check
    check (
      attribution_key is null or
      attribution_key ~* '^(solarai-(threads|instagram|facebook|youtube|x|tiktok)-[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|bio-solarai-(threads|instagram|facebook|x)-[0-9a-f]{16})$'
    )
);

alter table public.fourfold_outcome_relay_events enable row level security;
revoke all on table public.fourfold_outcome_relay_events from public, anon, authenticated;
grant select, insert, update on table public.fourfold_outcome_relay_events to service_role;
grant usage, select on sequence public.fourfold_outcome_relay_events_relay_seq_seq to service_role;

create or replace function public.fourfold_outcome_relay_serialize_insert()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  -- Serialize allocation and commit order so a later committed identity
  -- value can never make an earlier uncommitted event invisible to a cursor.
  perform pg_advisory_xact_lock(748293470301::bigint);
  return null;
end;
$$;

drop trigger if exists fourfold_outcome_relay_serialize_insert
  on public.fourfold_outcome_relay_events;
create trigger fourfold_outcome_relay_serialize_insert
before insert on public.fourfold_outcome_relay_events
for each statement execute function public.fourfold_outcome_relay_serialize_insert();

create or replace function public.fourfold_outcome_relay_mark_lead()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  update public.leads
     set fourfold_relay_queued_at = new.occurred_at
   where id = new.lead_id
     and fourfold_relay_queued_at is null;
  return new;
end;
$$;

drop trigger if exists fourfold_outcome_relay_mark_lead
  on public.fourfold_outcome_relay_events;
create trigger fourfold_outcome_relay_mark_lead
after insert on public.fourfold_outcome_relay_events
for each row execute function public.fourfold_outcome_relay_mark_lead();

create index if not exists fourfold_outcome_relay_seq_idx
  on public.fourfold_outcome_relay_events (relay_seq);
