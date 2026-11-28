-- OneClickOps AI - cloud sync (run AFTER 0001_init.sql)
-- The app stores each dataset / workflow as one JSON document per user, keyed by a client-generated id.
-- Row Level Security still guarantees users can only read and write their own rows.

alter table public.datasets
  add column if not exists client_id text,
  add column if not exists rows jsonb,
  add column if not exists column_map jsonb not null default '{}';

alter table public.workflows
  add column if not exists client_id text,
  add column if not exists doc jsonb;

create unique index if not exists datasets_user_client_idx on public.datasets (user_id, client_id);
create unique index if not exists workflows_user_client_idx on public.workflows (user_id, client_id);

create table if not exists public.user_settings (
  user_id uuid primary key references public.users (id) on delete cascade,
  settings jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
drop policy if exists user_settings_owner on public.user_settings;
create policy user_settings_owner on public.user_settings for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Make sure the signed-in role can reach the tables (RLS above restricts rows).
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.users, public.datasets, public.workflows,
  public.workflow_steps, public.approvals, public.activity_logs, public.user_settings to authenticated;

-- Back-fill an app user row for accounts that signed up before the trigger existed.
insert into public.users (id, email)
select id, email from auth.users
on conflict do nothing;
