-- Hybrid Octopus OS — real schema
-- Run this in the Supabase SQL editor for your project.
-- auth.users already exists (Supabase's built-in auth table) — every table
-- below references it, and Row Level Security means one user can never
-- see or write another user's rows, enforced by Postgres, not by app code.

create extension if not exists "pgcrypto";

create table if not exists intentions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null default auth.uid(),
  intention text not null,
  domain text,
  understanding jsonb,
  recommendation jsonb,
  consequence jsonb,
  exec_steps jsonb,
  exec_log jsonb,
  outcome jsonb,
  learning jsonb,
  status text not null default 'in_progress',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists permission_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null default auth.uid(),
  intention_id uuid references intentions(id) on delete set null,
  action text not null check (action in ('granted','denied','revoked')),
  stage text,
  permission text,
  created_at timestamptz not null default now()
);

create table if not exists memory_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null default auth.uid(),
  text text not null,
  why text,
  domain text,
  created_at timestamptz not null default now()
);

alter table intentions enable row level security;
alter table permission_ledger enable row level security;
alter table memory_items enable row level security;

create policy "own rows only - intentions select" on intentions for select using (auth.uid() = user_id);
create policy "own rows only - intentions insert" on intentions for insert with check (auth.uid() = user_id);
create policy "own rows only - intentions update" on intentions for update using (auth.uid() = user_id);
create policy "own rows only - intentions delete" on intentions for delete using (auth.uid() = user_id);

create policy "own rows only - ledger select" on permission_ledger for select using (auth.uid() = user_id);
create policy "own rows only - ledger insert" on permission_ledger for insert with check (auth.uid() = user_id);
create policy "own rows only - ledger delete" on permission_ledger for delete using (auth.uid() = user_id);

create policy "own rows only - memory select" on memory_items for select using (auth.uid() = user_id);
create policy "own rows only - memory insert" on memory_items for insert with check (auth.uid() = user_id);
create policy "own rows only - memory delete" on memory_items for delete using (auth.uid() = user_id);
