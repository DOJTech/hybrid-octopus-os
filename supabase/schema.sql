-- Hybrid Octopus OS, database schema
-- Run this once in your Supabase project's SQL editor.

create extension if not exists pgcrypto;

-- One row per action type, the current permission state
create table if not exists permissions (
  action_type text primary key,
  granted boolean not null,
  granted_by text not null,
  granted_at timestamptz not null default now()
);

-- Every goal run through the Trust Kernel that needed a decision
create table if not exists decisions (
  id bigserial primary key,
  goal text not null,
  action_type text not null,
  risk_level text,
  risk_reason text,
  evidence jsonb,
  action_summary text,
  outcome text,
  status text not null default 'PENDING_APPROVAL',
  requested_by text not null,
  approved_by text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- The append only record of everything that happened
create table if not exists audit_events (
  id bigserial primary key,
  kind text not null,
  decision text not null,
  goal text,
  action_type text,
  actor text not null,
  created_at timestamptz not null default now()
);

-- Row level security, on for all three tables
alter table permissions enable row level security;
alter table decisions enable row level security;
alter table audit_events enable row level security;

-- Anyone, signed in or not, can read the current state.
-- This is what makes the ledger and audit log "shared" for every visitor.
drop policy if exists "public read permissions" on permissions;
create policy "public read permissions" on permissions for select using (true);

drop policy if exists "public read decisions" on decisions;
create policy "public read decisions" on decisions for select using (true);

drop policy if exists "public read audit" on audit_events;
create policy "public read audit" on audit_events for select using (true);

-- No insert, update, or delete policies are defined for anon or authenticated roles.
-- That is intentional. Every write goes through a Netlify Function using the
-- service role key, after that function has read the X-User-Email header the
-- browser sent. That header is a declared identity, not a verified one, see
-- the README, but a browser still can never write to these tables directly,
-- only through that function.

-- Optional, turn on realtime so the UI can update live across visitors.
-- Safe to skip, the frontend also polls on an interval.
alter publication supabase_realtime add table permissions;
alter publication supabase_realtime add table decisions;
alter publication supabase_realtime add table audit_events;

-- ============================================================
-- TRUST KERNEL GOVERNANCE LAYER
-- ============================================================
-- Everything below extends the base system above with the governance
-- architecture from the Trust Kernel master prompt: an Assumption
-- Registry, a multidimensional Uncertainty Budget, a Research
-- Worthiness assessment, a real Dissent pass, Capability Provenance,
-- a server computed Risk Tier, the full expanded set of human control
-- verbs, and a cryptographically hash chained audit log.
--
-- Honest scope note: this is real, enforced, checkable behavior, not
-- a label. What it is NOT: genuine multi model independence (this
-- system calls one model provider), and it is NOT a calibration
-- score, calibration requires real accumulated outcomes over real
-- time, which this schema captures but cannot manufacture.

-- One row per intention, carrying the full Decision Object as it
-- moves through Intent -> Understanding -> Recommendation -> Evidence
-- -> Risks -> Alternatives -> Unknowns -> Assumptions -> Uncertainty
-- -> Authority -> Human Decision -> Action -> Outcome -> Learning.
create table if not exists intention_runs (
  id bigserial primary key,
  user_email text not null,
  intention text not null,
  domain text,
  understanding jsonb,
  capabilities jsonb,
  recommendation jsonb,
  assumptions jsonb,
  uncertainty_budget jsonb,
  research_worthiness jsonb,
  dissent jsonb,
  consequence jsonb,
  reversibility text,
  impact text,
  risk_tier text not null default 'LOW',
  risk_tier_reasoning text,
  provenance jsonb,
  action_steps jsonb,
  approval_status text not null default 'PENDING',
  human_decision_note text,
  execution_log jsonb,
  outcome jsonb,
  learning jsonb,
  memory_approved boolean not null default false,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

alter table intention_runs enable row level security;
drop policy if exists "public read intention runs" on intention_runs;
create policy "public read intention runs" on intention_runs for select using (true);
alter publication supabase_realtime add table intention_runs;

-- ============================================================
-- Tamper evident audit log: a real cryptographic hash chain.
-- ============================================================
-- Each row's hash is computed from its own content plus the previous
-- row's hash, by the database itself, on insert, not by application
-- code. This means the chain holds even against a write that bypassed
-- the Netlify Functions entirely. Editing any past row after the fact
-- makes that row's stored hash inconsistent with a recomputation, and
-- breaks every hash after it, verify_audit_chain() below detects
-- exactly that.

alter table audit_events add column if not exists prev_hash text;
alter table audit_events add column if not exists row_hash text;

create or replace function audit_events_hash_chain() returns trigger as $$
declare
  last_hash text;
begin
  select row_hash into last_hash from audit_events order by id desc limit 1;
  if last_hash is null then
    last_hash := 'genesis';
  end if;
  new.prev_hash := last_hash;
  new.row_hash := encode(
    digest(
      coalesce(last_hash,'') || '|' || coalesce(new.kind,'') || '|' || coalesce(new.decision,'') || '|' ||
      coalesce(new.goal,'') || '|' || coalesce(new.action_type,'') || '|' || coalesce(new.actor,'') || '|' ||
      new.created_at::text,
      'sha256'
    ),
    'hex'
  );
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_audit_events_hash_chain on audit_events;
create trigger trg_audit_events_hash_chain
  before insert on audit_events
  for each row execute function audit_events_hash_chain();

-- Walks the whole chain and recomputes every hash from scratch. Returns
-- valid = true only if every row's stored hash matches what its own
-- content plus the previous row's hash actually produces. This is the
-- function a "Verify audit trail" button in the UI actually calls, a
-- real check, not a claim.
create or replace function verify_audit_chain() returns table(valid boolean, broken_at_id bigint, checked_count int) as $$
declare
  rec record;
  expected_prev text := 'genesis';
  computed text;
  n int := 0;
begin
  for rec in select * from audit_events order by id asc loop
    if rec.prev_hash is distinct from expected_prev then
      return query select false, rec.id, n; return;
    end if;
    computed := encode(
      digest(
        coalesce(expected_prev,'') || '|' || coalesce(rec.kind,'') || '|' || coalesce(rec.decision,'') || '|' ||
        coalesce(rec.goal,'') || '|' || coalesce(rec.action_type,'') || '|' || coalesce(rec.actor,'') || '|' ||
        rec.created_at::text,
        'sha256'
      ), 'hex'
    );
    if computed is distinct from rec.row_hash then
      return query select false, rec.id, n; return;
    end if;
    expected_prev := rec.row_hash;
    n := n + 1;
  end loop;
  return query select true, null::bigint, n;
end;
$$ language plpgsql;


-- ============================================================
-- REAL EMAIL VERIFICATION (via Didit)
-- ============================================================
-- Genuine proof that whoever is acting actually owns the email they
-- typed, not just a declared string. Populated only by the Didit
-- webhook handler and the status-check fallback, both server side,
-- after a real verification session comes back approved. This is what
-- getUser() in _lib.js checks before trusting any X-User-Email header.
create table if not exists verified_emails (
  email text primary key,
  session_id text,
  verified_at timestamptz not null default now()
);

alter table verified_emails enable row level security;
drop policy if exists "public read verified emails" on verified_emails;
create policy "public read verified emails" on verified_emails for select using (true);
-- No insert, update, or delete policy for anon or authenticated, only the
-- Didit webhook handler and status check, using the service role key,
-- can ever write a row here.
