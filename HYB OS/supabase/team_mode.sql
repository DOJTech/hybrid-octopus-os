-- Run this ONCE, in addition to the earlier SQL files, in the Supabase SQL
-- editor. Adds team mode: a team owner can invite members by email, and
-- any owner or approver on a team can see and act on that team's
-- intentions and permission ledger, not just the person who started them.
--
-- HONEST FLAG: this is new, real, multi tenant authorization logic. It has
-- not been exercised against real concurrent multi account traffic. Before
-- relying on this with other people's real data, test it yourself with two
-- separate real accounts: confirm account B genuinely cannot see account
-- A's personal (non team) intentions, and genuinely can see and approve
-- team scoped ones once invited.

create table if not exists teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid references auth.users not null default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references teams(id) on delete cascade not null,
  user_id uuid references auth.users,
  email text not null,
  role text not null default 'member' check (role in ('owner', 'approver', 'member')),
  created_at timestamptz not null default now(),
  unique (team_id, email)
);

alter table intentions add column if not exists team_id uuid references teams(id);
alter table permission_ledger add column if not exists team_id uuid references teams(id);

alter table teams enable row level security;
alter table team_members enable row level security;

create policy "see own or member teams" on teams for select using (
  owner_id = auth.uid()
  or id in (select team_id from team_members where user_id = auth.uid())
);
create policy "create own team" on teams for insert with check (owner_id = auth.uid());

create policy "see own membership or team roster" on team_members for select using (
  user_id = auth.uid()
  or email = auth.email()
  or team_id in (select team_id from team_members tm2 where tm2.user_id = auth.uid())
);
create policy "owner invites members" on team_members for insert with check (
  exists (select 1 from teams where teams.id = team_members.team_id and teams.owner_id = auth.uid())
);
create policy "claim own invite or owner manages" on team_members for update using (
  (email = auth.email() and user_id is null)
  or exists (select 1 from teams where teams.id = team_members.team_id and teams.owner_id = auth.uid())
);
create policy "owner removes members" on team_members for delete using (
  exists (select 1 from teams where teams.id = team_members.team_id and teams.owner_id = auth.uid())
);

create policy "team members view team intentions" on intentions for select using (
  team_id is not null and team_id in (select team_id from team_members where user_id = auth.uid())
);
create policy "team members view team ledger" on permission_ledger for select using (
  team_id is not null and team_id in (select team_id from team_members where user_id = auth.uid())
);
