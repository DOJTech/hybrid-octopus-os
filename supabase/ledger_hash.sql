-- Run this ONCE, in addition to schema.sql and rate_limit.sql, in the
-- Supabase SQL editor. Adds the two columns the hash-chained ledger needs,
-- and removes the policy that let the browser insert ledger rows directly.
--
-- Why remove it: tamper evidence only means something if a user's own
-- browser cannot write a row without going through netlify/functions/ledger.js,
-- which is the only thing that knows how to compute the correct chain. Select
-- and delete stay allowed, so "Erase ledger" (a full wipe) still works; what
-- is now blocked is quietly editing or inserting a single row to hide one
-- entry while leaving the rest looking normal.

alter table permission_ledger add column if not exists hash text;
alter table permission_ledger add column if not exists prev_hash text;

drop policy if exists "own rows only - ledger insert" on permission_ledger;
