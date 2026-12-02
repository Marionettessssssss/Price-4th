-- Run this once in the SQL Editor of the dedicated study-guide Supabase project.
-- This creates a separate table and does not alter existing application tables.
create table if not exists public.pricing_study_sync (
  user_id uuid not null references auth.users(id) on delete cascade,
  state_key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, state_key),
  constraint pricing_study_sync_key_format check (
    state_key ~ '^(answers:pricing_guide_answers_[A-Za-z0-9_-]{1,80}|annotations:pricing_v4_[A-Za-z0-9_-]{1,80}|live:pricing_v4_[A-Za-z0-9_-]{1,80})$'
  ),
  constraint pricing_study_sync_value_object check (jsonb_typeof(value) = 'object')
);

alter table public.pricing_study_sync enable row level security;
revoke all on table public.pricing_study_sync from anon, authenticated;
grant select, insert, update on table public.pricing_study_sync to authenticated;

drop policy if exists pricing_study_sync_select_own on public.pricing_study_sync;
create policy pricing_study_sync_select_own
  on public.pricing_study_sync for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists pricing_study_sync_insert_own on public.pricing_study_sync;
create policy pricing_study_sync_insert_own
  on public.pricing_study_sync for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists pricing_study_sync_update_own on public.pricing_study_sync;
create policy pricing_study_sync_update_own
  on public.pricing_study_sync for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Postgres Changes delivers only rows visible through the RLS SELECT policy above.
do $$
begin
  if not exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    create publication supabase_realtime;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'pricing_study_sync'
  ) then
    alter publication supabase_realtime add table public.pricing_study_sync;
  end if;
end $$;
