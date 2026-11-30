-- Hybrid Octopus OS: production hardening migration.
-- Founder - Anurag Yadav. Partner and Builder - Dolapo Oyatomi.
--
-- Run ONCE in the Supabase SQL editor, AFTER schema.sql, rate_limit.sql,
-- ledger_hash.sql and team_mode.sql. It is safe to run again: every
-- statement drops or checks before it creates.
--
-- What it fixes:
--  1. Rate limit could be reset from the browser (api_usage had client write
--     policies) and was not atomic. Now service role only, one atomic function.
--  2. Real email sends had no server side proof of human approval. Adds the
--     single use email_dispatches table that send-email.js enforces.
--  3. team_members policies referenced themselves (recursion error) and any
--     invitee could rewrite their own role. Rebuilt with helper functions and
--     a safe claim function.
--  4. A user could tag their intention with someone else's team_id and show
--     it to that team. Writes now require real membership.
--  5. The ledger chain could fork under concurrent writes. A unique index
--     now makes the loser retry instead.
--  6. Unbounded text columns. Adds length limits.

-- ---------------------------------------------------------------- 1. rate limit
drop policy if exists "own rows only - usage insert" on api_usage;
drop policy if exists "own rows only - usage update" on api_usage;

create or replace function public.hos_bump_usage(p_user uuid, p_day date, p_limit int)
returns table(allowed boolean, used int)
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into public.api_usage (user_id, day, count) values (p_user, p_day, 1)
  on conflict (user_id, day) do update set count = public.api_usage.count + 1
    where public.api_usage.count < p_limit
  returning public.api_usage.count into v;
  if v is null then
    select a.count into v from public.api_usage a where a.user_id = p_user and a.day = p_day;
    return query select false, coalesce(v, 0);
  else
    return query select true, v;
  end if;
end $$;

revoke all on function public.hos_bump_usage(uuid, date, int) from public, anon, authenticated;
grant execute on function public.hos_bump_usage(uuid, date, int) to service_role;

-- ---------------------------------------------------------------- 2. email gate
create table if not exists public.email_dispatches (
  id uuid primary key default gen_random_uuid(),
  approval_id uuid not null unique,                 -- one approval, one send
  user_id uuid not null references auth.users on delete cascade,
  intention_id uuid references public.intentions(id) on delete set null,
  recipient text not null,
  subject text not null,
  status text not null default 'pending' check (status in ('pending', 'sent')),
  provider_id text,
  created_at timestamptz not null default now()
);
create index if not exists email_dispatches_user_day on public.email_dispatches (user_id, created_at);
alter table public.email_dispatches enable row level security;
drop policy if exists "own dispatches select" on public.email_dispatches;
create policy "own dispatches select" on public.email_dispatches for select using (auth.uid() = user_id);
-- no insert/update/delete policy: only the server (service role) writes here.

-- ---------------------------------------------------------------- 5. ledger chain
revoke insert, update on public.permission_ledger from anon, authenticated;
-- Defense in depth: browsers never need these three privileges on any table, and TRUNCATE is not covered by row level security.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;
drop policy if exists "own rows only - ledger insert" on public.permission_ledger;
do $$
begin
  create unique index if not exists permission_ledger_chain_uq on public.permission_ledger (user_id, prev_hash);
exception when others then
  raise notice 'Could not add unique chain index (existing forked rows?): %. The app still works; fix duplicates then re-run.', sqlerrm;
end $$;

-- ---------------------------------------------------------------- 3. teams
create or replace function public.hos_is_team_member(t uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.team_members where team_id = t and user_id = auth.uid())
$$;
create or replace function public.hos_is_team_owner(t uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.teams where id = t and owner_id = auth.uid())
$$;
revoke all on function public.hos_is_team_member(uuid) from public, anon;
revoke all on function public.hos_is_team_owner(uuid) from public, anon;
grant execute on function public.hos_is_team_member(uuid) to authenticated, service_role;
grant execute on function public.hos_is_team_owner(uuid) to authenticated, service_role;

-- emails are compared case insensitively everywhere
create or replace function public.hos_lower_email() returns trigger language plpgsql as $$
begin new.email := lower(new.email); return new; end $$;
drop trigger if exists hos_team_members_lower_email on public.team_members;
create trigger hos_team_members_lower_email before insert or update of email on public.team_members
  for each row execute function public.hos_lower_email();
update public.team_members set email = lower(email) where email <> lower(email);

drop policy if exists "see own or member teams" on public.teams;
create policy "see own or member teams" on public.teams for select using (
  owner_id = auth.uid() or public.hos_is_team_member(id)
);

drop policy if exists "see own membership or team roster" on public.team_members;
drop policy if exists "owner invites members" on public.team_members;
drop policy if exists "claim own invite or owner manages" on public.team_members;
drop policy if exists "owner removes members" on public.team_members;
drop policy if exists "owner manages members" on public.team_members;
drop policy if exists "leave team or owner removes" on public.team_members;

create policy "see own membership or team roster" on public.team_members for select using (
  user_id = auth.uid()
  or email = lower(auth.email())
  or public.hos_is_team_member(team_id)
  or public.hos_is_team_owner(team_id)
);
create policy "owner invites members" on public.team_members for insert with check (public.hos_is_team_owner(team_id));
-- Only the team owner may change a membership row. Invitees can NOT edit their own row;
-- they join through claim_team_invites() below, which can only set user_id.
create policy "owner manages members" on public.team_members for update
  using (public.hos_is_team_owner(team_id)) with check (public.hos_is_team_owner(team_id));
create policy "leave team or owner removes" on public.team_members for delete using (
  user_id = auth.uid() or public.hos_is_team_owner(team_id)
);

create or replace function public.claim_team_invites() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null or auth.email() is null then return 0; end if;
  update public.team_members set user_id = auth.uid()
    where user_id is null and email = lower(auth.email());
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.claim_team_invites() from public, anon;
grant execute on function public.claim_team_invites() to authenticated;

-- ---------------------------------------------------------------- 4. team tagging
drop policy if exists "own rows only - intentions insert" on public.intentions;
drop policy if exists "own rows only - intentions update" on public.intentions;
create policy "own rows only - intentions insert" on public.intentions for insert
  with check (auth.uid() = user_id and (team_id is null or public.hos_is_team_member(team_id)));
create policy "own rows only - intentions update" on public.intentions for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and (team_id is null or public.hos_is_team_member(team_id)));

drop policy if exists "team members view team intentions" on public.intentions;
create policy "team members view team intentions" on public.intentions for select using (
  team_id is not null and public.hos_is_team_member(team_id)
);
drop policy if exists "team members view team ledger" on public.permission_ledger;
create policy "team members view team ledger" on public.permission_ledger for select using (
  team_id is not null and public.hos_is_team_member(team_id)
);

-- ---------------------------------------------------------------- 6. size limits
do $$
begin
  alter table public.intentions add constraint intentions_len check (char_length(intention) <= 1000) not valid;
exception when duplicate_object then null; end $$;
do $$
begin
  alter table public.memory_items add constraint memory_text_len check (char_length(text) <= 1000) not valid;
exception when duplicate_object then null; end $$;
do $$
begin
  alter table public.teams add constraint teams_name_len check (char_length(name) between 1 and 80) not valid;
exception when duplicate_object then null; end $$;
do $$
begin
  alter table public.permission_ledger add constraint ledger_text_len check (char_length(permission) <= 600 and char_length(stage) <= 80) not valid;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- 7. anonymous workspaces
-- The app no longer has a sign in screen: every visitor gets a private
-- anonymous Supabase session. That is still a real separate identity, so every
-- rule above keeps working. Because anyone can create one, two extra controls:
--
--  a) A per network daily cap, so clearing browser storage over and over does
--     not buy unlimited AI calls. Only a salted hash of the network address is
--     stored, never the address itself.
--  b) A purge for abandoned anonymous workspaces (no activity for N days; N is
--     never allowed below 30). It removes the workspace's rows and then its login.
create table if not exists public.ip_usage (
  ip_hash text not null,
  day date not null,
  count int not null default 0,
  primary key (ip_hash, day)
);
alter table public.ip_usage enable row level security;
-- no policies on purpose: only the server (service role) touches this table.

create or replace function public.hos_bump_ip(p_ip text, p_day date, p_limit int)
returns table(allowed boolean, used int)
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into public.ip_usage (ip_hash, day, count) values (p_ip, p_day, 1)
  on conflict (ip_hash, day) do update set count = public.ip_usage.count + 1
    where public.ip_usage.count < p_limit
  returning public.ip_usage.count into v;
  if v is null then
    select a.count into v from public.ip_usage a where a.ip_hash = p_ip and a.day = p_day;
    return query select false, coalesce(v, 0);
  else
    return query select true, v;
  end if;
end $$;
revoke all on function public.hos_bump_ip(text, date, int) from public, anon, authenticated;
grant execute on function public.hos_bump_ip(text, date, int) to service_role;

create or replace function public.hos_purge_stale_anonymous(p_days int default 90)
returns int
language plpgsql security definer set search_path = public, auth as $$
declare n int; d int := greatest(coalesce(p_days, 90), 30); ids uuid[];
begin
  select coalesce(array_agg(u.id), '{}') into ids from auth.users u
  where u.is_anonymous is true
    and u.created_at < now() - make_interval(days => d)
    and not exists (select 1 from public.api_usage a where a.user_id = u.id and a.day > current_date - d)
    and not exists (select 1 from public.intentions i where i.user_id = u.id and i.created_at > now() - make_interval(days => d));
  if coalesce(array_length(ids, 1), 0) = 0 then
    delete from public.ip_usage where day < current_date - 7;
    return 0;
  end if;
  delete from public.email_dispatches where user_id = any(ids);
  delete from public.permission_ledger where user_id = any(ids);
  delete from public.memory_items where user_id = any(ids);
  delete from public.goals where user_id = any(ids);
  delete from public.case_shares where user_id = any(ids);
  delete from public.sandbox_controls where user_id = any(ids);
  delete from public.security_events where user_id = any(ids);
  delete from public.tool_runs where user_id = any(ids);
  delete from public.intention_events where user_id = any(ids);
  delete from public.intentions where user_id = any(ids);
  delete from public.api_usage where user_id = any(ids);
  delete from public.team_members where user_id = any(ids);
  delete from public.teams where owner_id = any(ids);
  delete from auth.users where id = any(ids);
  get diagnostics n = row_count;
  delete from public.ip_usage where day < current_date - 7;
  return n;
end $$;
revoke all on function public.hos_purge_stale_anonymous(int) from public, anon, authenticated;
grant execute on function public.hos_purge_stale_anonymous(int) to service_role;
-- Optional, in Supabase: Database > Extensions > enable pg_cron, then run once:
--   select cron.schedule('hos-purge-anon', '0 3 * * *', $$select public.hos_purge_stale_anonymous(90)$$);

-- ---------------------------------------------------------------- 8. goals, projects, comparisons
-- Persistent context: what a person chose to keep, beyond approved lessons.
-- Each person can only ever see and change their own rows.
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  kind text not null default 'goal' check (kind in ('goal', 'project', 'note')),
  title text not null check (char_length(title) between 1 and 160),
  details text check (details is null or char_length(details) <= 1000),
  status text not null default 'active' check (status in ('active', 'done', 'archived')),
  uses int not null default 0,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists goals_user_updated on public.goals (user_id, updated_at desc);
alter table public.goals enable row level security;
drop policy if exists "own goals select" on public.goals;
drop policy if exists "own goals insert" on public.goals;
drop policy if exists "own goals update" on public.goals;
drop policy if exists "own goals delete" on public.goals;
create policy "own goals select" on public.goals for select using (auth.uid() = user_id);
create policy "own goals insert" on public.goals for insert with check (auth.uid() = user_id);
create policy "own goals update" on public.goals for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own goals delete" on public.goals for delete using (auth.uid() = user_id);

create or replace function public.hos_goals_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.goals g where g.user_id = new.user_id) >= 100 then
      raise exception 'goal limit reached (100)';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists hos_goals_guard_trg on public.goals;
create trigger hos_goals_guard_trg before insert or update on public.goals for each row execute function public.hos_goals_guard();

-- Show people what is actually used, and keep each comparison with its case.
alter table public.memory_items add column if not exists uses int not null default 0;
alter table public.memory_items add column if not exists last_used_at timestamptz;
alter table public.intentions add column if not exists comparison jsonb;

-- (case_shares is created below; the purge function above references it only at run time)
-- 9. Model health (no personal data) and shareable case links.
create table if not exists public.model_stats (
  id bigserial primary key,
  model_id text not null,
  task text not null,
  ok boolean not null,
  failure text,
  ms int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists model_stats_recent on public.model_stats (created_at desc, model_id);
alter table public.model_stats enable row level security;
-- no policies on purpose: only the server (service role) touches this table.

create or replace function public.hos_model_health(p_minutes int default 30)
returns table(model_id text, attempts int, failures int, avg_ms int)
language plpgsql security definer set search_path = public as $$
begin
  if random() < 0.05 then
    delete from public.model_stats where created_at < now() - interval '14 days';
  end if;
  return query
    select s.model_id, count(*)::int, count(*) filter (where not s.ok)::int, coalesce(avg(s.ms) filter (where s.ok), 0)::int
    from public.model_stats s
    where s.created_at > now() - make_interval(mins => greatest(1, least(coalesce(p_minutes, 30), 10080)))
    group by s.model_id;
end $$;
revoke all on function public.hos_model_health(int) from public, anon, authenticated;
grant execute on function public.hos_model_health(int) to service_role;

create table if not exists public.case_shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  intention_id uuid not null,
  approval_id uuid not null unique,
  token_hash text not null unique,
  title text not null,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  views int not null default 0
);
create index if not exists case_shares_user on public.case_shares (user_id, created_at desc);
alter table public.case_shares enable row level security;
drop policy if exists "own shares select" on public.case_shares;
create policy "own shares select" on public.case_shares for select using (auth.uid() = user_id);
-- inserts, revocation and public reads happen only on the server (service role).

create or replace function public.hos_share_view(p_hash text)
returns table(title text, snapshot jsonb, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  return query
    update public.case_shares c set views = c.views + 1
    where c.token_hash = p_hash and c.revoked_at is null and c.expires_at > now()
    returning c.title, c.snapshot, c.expires_at;
end $$;
revoke all on function public.hos_share_view(text) from public, anon, authenticated;
grant execute on function public.hos_share_view(text) to service_role;

-- 10. Public proof metrics: aggregate counts only, no personal data.
create or replace function public.hos_public_metrics()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  select jsonb_build_object(
    'workspaces',            (select count(*) from auth.users),
    'workspaces_anonymous',  (select count(*) from auth.users where coalesce(is_anonymous,false)),
    'workspaces_verified',   (select count(*) from auth.users where email is not null),
    'active_7d',             (select count(distinct user_id) from public.api_usage where day >= current_date - 6),
    'active_today',          (select count(distinct user_id) from public.api_usage where day = current_date),
    'reasoning_calls_total', (select coalesce(sum(count),0) from public.api_usage),
    'reasoning_calls_7d',    (select coalesce(sum(count),0) from public.api_usage where day >= current_date - 6),
    'intentions',            (select count(*) from public.intentions),
    'intentions_completed',  (select count(*) from public.intentions where status = 'completed'),
    'ledger_entries',        (select count(*) from public.permission_ledger),
    'approvals_granted',     (select count(*) from public.permission_ledger where action = 'granted' and stage = 'Approval'),
    'denials',               (select count(*) from public.permission_ledger where action = 'denied'),
    'goals_saved',           (select count(*) from public.goals),
    'lessons_saved',         (select count(*) from public.memory_items),
    'emails_sent',           (select count(*) from public.email_dispatches),
    'links_shared',          (select count(*) from public.case_shares),
    'first_activity',        (select min(created_at) from public.intentions)
  ) into r;
  return r;
end $$;
revoke all on function public.hos_public_metrics() from public, anon, authenticated;
grant execute on function public.hos_public_metrics() to service_role;


-- 11. v7: broader memory kinds, server-recorded events, single-use tool runs.
alter table public.goals drop constraint if exists goals_kind_check;
alter table public.goals add constraint goals_kind_check
  check (kind in ('goal','project','note','preference','decision','reference'));
alter table public.goals add column if not exists source text check (source is null or char_length(source) <= 200);
alter table public.goals add column if not exists edited_at timestamptz;
alter table public.intentions add column if not exists research jsonb;

-- Events the SERVER observed (model calls, tool runs, permission checks). Users can read, never write.
create table if not exists public.intention_events (
  id bigserial primary key,
  user_id uuid not null references auth.users on delete cascade,
  intention_id uuid references public.intentions on delete cascade,
  kind text not null check (char_length(kind) between 1 and 40),
  ok boolean not null default true,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists intention_events_by_case on public.intention_events (intention_id, id);
alter table public.intention_events enable row level security;
drop policy if exists "own events select" on public.intention_events;
create policy "own events select" on public.intention_events for select using (auth.uid() = user_id);
revoke insert, update, delete on public.intention_events from anon, authenticated;

-- FIX (v9.3): approval ids are uuids. An earlier version of this file created approval_id as bigint,
-- which made every research run and every security-demo execution fail. No valid row can exist in
-- that older table (every insert was refused), so it is safe to replace it.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'tool_runs'
               and column_name = 'approval_id' and data_type <> 'uuid') then
    drop table public.tool_runs;
  end if;
end $$;

-- One approval = one tool run. The unique approval_id makes replay impossible.
create table if not exists public.tool_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  intention_id uuid references public.intentions on delete cascade,
  approval_id uuid not null,
  tool text not null,
  target text,
  status text not null default 'started' check (status in ('started','succeeded','failed')),
  content_hash text,
  created_at timestamptz not null default now(),
  unique (approval_id, tool)
);
alter table public.tool_runs enable row level security;
drop policy if exists "own tool_runs select" on public.tool_runs;
create policy "own tool_runs select" on public.tool_runs for select using (auth.uid() = user_id);
revoke insert, update, delete on public.tool_runs from anon, authenticated;


-- 12. v8: security-response journey (simulated events, sandbox control plane).
create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  intention_id uuid references public.intentions on delete cascade,
  scenario text not null check (char_length(scenario) between 1 and 40),
  title text not null check (char_length(title) <= 200),
  severity_hint text not null default 'medium' check (severity_hint in ('low','medium','high','critical')),
  simulated boolean not null default true,
  details jsonb not null default '{}'::jsonb,
  analysis jsonb,
  status text not null default 'open' check (status in ('open','contained','monitoring')),
  created_at timestamptz not null default now()
);
create index if not exists security_events_by_user on public.security_events (user_id, created_at desc);
alter table public.security_events enable row level security;
drop policy if exists "own security_events select" on public.security_events;
create policy "own security_events select" on public.security_events for select using (auth.uid() = user_id);
revoke insert, update, delete on public.security_events from anon, authenticated;

-- The sandbox control plane: the "systems" the demo acts on. Written only by the server.
create table if not exists public.sandbox_controls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  event_id uuid not null references public.security_events on delete cascade,
  approval_id uuid not null,
  action text not null check (char_length(action) <= 60),
  target text not null check (char_length(target) <= 200),
  state text not null default 'applied' check (state in ('applied','reverted')),
  applied_at timestamptz not null default now(),
  verified_at timestamptz,
  evidence_hash text,
  unique (approval_id)
);
alter table public.sandbox_controls enable row level security;
drop policy if exists "own sandbox_controls select" on public.sandbox_controls;
create policy "own sandbox_controls select" on public.sandbox_controls for select using (auth.uid() = user_id);
revoke insert, update, delete on public.sandbox_controls from anon, authenticated;

-- ---------------------------------------------------------------- memory engine (v9.6)
-- Every memory says where it came from, when it changed, where it applies and where it must not be used.
alter table public.memory_items add column if not exists source text not null default 'approved learning';
alter table public.memory_items add column if not exists updated_at timestamptz not null default now();
alter table public.intentions add column if not exists title text;                 -- optional case name chosen by the person
do $$ begin
  alter table public.intentions add constraint intentions_title_len check (title is null or char_length(title) <= 120);
exception when duplicate_object then null; end $$;
alter table public.memory_items add column if not exists scope text;                 -- null means "everywhere"
alter table public.memory_items add column if not exists not_for text[] not null default '{}';
alter table public.memory_items add column if not exists status text not null default 'approved';
alter table public.memory_items add column if not exists history jsonb not null default '[]'::jsonb;
do $$ begin
  alter table public.memory_items add constraint memory_status_ok check (status in ('approved','superseded'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.memory_items add constraint memory_scope_len check (scope is null or char_length(scope) <= 120);
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- v9.8: signed checkpoints and company-system connector
-- A checkpoint is the ledger head (and entry count) signed by the server's own key. It lets anyone holding the public key
-- prove the ledger had this exact history at that time. It is signed by the operator, not witnessed by an outside party.
create table if not exists public.ledger_checkpoints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  entry_count integer not null check (entry_count >= 0),
  head_hash text not null,
  payload text not null,
  signature text not null,
  key_id text not null,
  created_at timestamptz not null default now()
);
create index if not exists ledger_checkpoints_user_idx on public.ledger_checkpoints (user_id, created_at desc);
alter table public.ledger_checkpoints enable row level security;
drop policy if exists "own ledger_checkpoints select" on public.ledger_checkpoints;
create policy "own ledger_checkpoints select" on public.ledger_checkpoints for select using (auth.uid() = user_id);
revoke insert, update, delete on public.ledger_checkpoints from anon, authenticated;

-- One approved message sent to a company system the operator has allow-listed. One approval, one send.
create table if not exists public.connector_dispatches (
  id uuid primary key default gen_random_uuid(),
  approval_id uuid not null,
  user_id uuid not null references auth.users on delete cascade,
  intention_id uuid references public.intentions(id) on delete set null,
  destination_host text not null,
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  http_status integer,
  response_hash text,
  created_at timestamptz not null default now(),
  unique (approval_id)
);
alter table public.connector_dispatches enable row level security;
drop policy if exists "own connector_dispatches select" on public.connector_dispatches;
create policy "own connector_dispatches select" on public.connector_dispatches for select using (auth.uid() = user_id);
revoke insert, update, delete on public.connector_dispatches from anon, authenticated;

-- ---------------------------------------------------------------- private vault (end-to-end encrypted notes)
-- The browser encrypts and decrypts with a key made from the person's passphrase (PBKDF2 -> AES-GCM).
-- These tables only ever hold ciphertext, a random salt and random IVs. The server and the database
-- never see the passphrase, the key or any plain text. A lost passphrase cannot be recovered.
create table if not exists public.vault_meta (
  user_id uuid primary key references auth.users on delete cascade,
  salt text not null check (length(salt) between 16 and 64),
  iterations integer not null check (iterations between 100000 and 2000000),
  check_iv text not null check (length(check_iv) between 8 and 64),
  check_ct text not null check (length(check_ct) between 16 and 400),
  created_at timestamptz not null default now()
);
create table if not exists public.vault_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  iv text not null check (length(iv) between 8 and 64),
  ct text not null check (length(ct) between 16 and 24000),
  created_at timestamptz not null default now()
);
create index if not exists vault_items_user on public.vault_items(user_id, created_at desc);
alter table public.vault_meta enable row level security;
alter table public.vault_items enable row level security;
drop policy if exists "own vault_meta select" on public.vault_meta;
drop policy if exists "own vault_meta insert" on public.vault_meta;
drop policy if exists "own vault_items select" on public.vault_items;
drop policy if exists "own vault_items insert" on public.vault_items;
drop policy if exists "own vault_items delete" on public.vault_items;
create policy "own vault_meta select" on public.vault_meta for select using (auth.uid() = user_id);
create policy "own vault_meta insert" on public.vault_meta for insert with check (auth.uid() = user_id);
create policy "own vault_items select" on public.vault_items for select using (auth.uid() = user_id);
create policy "own vault_items insert" on public.vault_items for insert with check (auth.uid() = user_id);
create policy "own vault_items delete" on public.vault_items for delete using (auth.uid() = user_id);
revoke update on public.vault_meta from anon, authenticated;   -- the salt and check value never change, so a vault cannot be silently re-keyed
revoke update on public.vault_items from anon, authenticated;
revoke delete on public.vault_meta from anon, authenticated;
create or replace function public.hos_vault_cap() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.vault_items where user_id = new.user_id) >= 200 then
    raise exception 'vault is full (200 notes)';
  end if;
  return new;
end $$;
drop trigger if exists hos_vault_cap_t on public.vault_items;
create trigger hos_vault_cap_t before insert on public.vault_items for each row execute function public.hos_vault_cap();

-- ---------------------------------------------------------------- install check
-- The last result shows one row per required table. Every row must say ok = true.
select t.name as required_table, (to_regclass('public.' || t.name) is not null) as ok
from (values ('intentions'),('permission_ledger'),('memory_items'),('api_usage'),('ip_usage'),('model_stats'),('email_dispatches'),
             ('teams'),('team_members'),('goals'),('case_shares'),('intention_events'),('tool_runs'),('security_events'),
             ('sandbox_controls'),('ledger_checkpoints'),('connector_dispatches'),('vault_meta'),('vault_items')) as t(name)
union all
select 'memory_items has scope and history columns', (select count(*) = 4 from information_schema.columns where table_schema='public' and table_name='memory_items' and column_name in ('scope','not_for','status','history'))
union all
select 'intentions.title exists (case rename)', exists (select 1 from information_schema.columns where table_schema='public' and table_name='intentions' and column_name='title')
union all
select 'tool_runs.approval_id is uuid', exists (select 1 from information_schema.columns where table_schema='public' and table_name='tool_runs' and column_name='approval_id' and data_type='uuid')
order by 1;
