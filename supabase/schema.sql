-- Run once in your Supabase project: SQL Editor -> New query -> paste -> Run.
-- One row per signed-in learner: their whole progress database, base64-encoded.
create table if not exists public.snapshots (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data text not null,
  version bigint not null,
  updated_at timestamptz not null default now()
);

alter table public.snapshots enable row level security;

-- Each learner can only see and change their own row.
drop policy if exists "own snapshot: read" on public.snapshots;
drop policy if exists "own snapshot: insert" on public.snapshots;
drop policy if exists "own snapshot: update" on public.snapshots;
create policy "own snapshot: read" on public.snapshots for select using (auth.uid() = user_id);
create policy "own snapshot: insert" on public.snapshots for insert with check (auth.uid() = user_id);
create policy "own snapshot: update" on public.snapshots for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
