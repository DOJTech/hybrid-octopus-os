-- Run this ONCE, in addition to schema.sql, in the Supabase SQL editor.
-- Adds the table the new per-user daily rate limit uses.

create table if not exists api_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null default auth.uid(),
  day date not null default current_date,
  count integer not null default 0,
  unique (user_id, day)
);

alter table api_usage enable row level security;

create policy "own rows only - usage select" on api_usage for select using (auth.uid() = user_id);
create policy "own rows only - usage insert" on api_usage for insert with check (auth.uid() = user_id);
create policy "own rows only - usage update" on api_usage for update using (auth.uid() = user_id);
