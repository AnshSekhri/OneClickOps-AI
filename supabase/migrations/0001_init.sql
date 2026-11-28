-- OneClickOps AI - initial schema (Supabase / PostgreSQL)
-- Users are managed by Supabase Auth (auth.users); `profiles` mirrors them for app data.
-- Row Level Security guarantees users only ever access their own rows.

create extension if not exists "pgcrypto";

create type workflow_status as enum (
  'DRAFT','PLANNING','PLAN_READY','WAITING_FOR_APPROVAL','EXECUTING',
  'COMPLETED','FAILED','CANCELLED','PARTIALLY_COMPLETED'
);
create type step_status as enum ('pending','running','awaiting_approval','completed','failed','skipped','rejected');
create type approval_status as enum ('pending','approved','rejected');

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

create table public.datasets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  name text not null check (char_length(name) <= 200),
  file_type text not null check (file_type in ('csv','tsv','json','xlsx','xls','ods','paste')),
  row_count integer not null check (row_count >= 0),
  columns jsonb not null default '[]',
  storage_path text,                       -- file kept in a private Storage bucket
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index datasets_user_idx on public.datasets (user_id, created_at desc);

create table public.workflows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  dataset_id uuid references public.datasets (id) on delete set null,
  title text not null,
  objective text not null,
  plan_json jsonb,
  status workflow_status not null default 'DRAFT',
  result_summary text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index workflows_user_idx on public.workflows (user_id, created_at desc);
create index workflows_status_idx on public.workflows (user_id, status);

create table public.workflow_steps (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.workflows (id) on delete cascade,
  position integer not null,
  tool_name text not null,
  description text not null,
  status step_status not null default 'pending',
  input_json jsonb not null default '{}',
  output_json jsonb,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  unique (workflow_id, position)
);
create index workflow_steps_wf_idx on public.workflow_steps (workflow_id, position);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.workflows (id) on delete cascade,
  step_id uuid not null references public.workflow_steps (id) on delete cascade,
  approval_status approval_status not null default 'pending',
  preview_json jsonb,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
create index approvals_wf_idx on public.approvals (workflow_id);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  workflow_id uuid references public.workflows (id) on delete cascade,
  event_type text not null,
  event_details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activity_user_idx on public.activity_logs (user_id, created_at desc);

-- ---------- Row Level Security ----------
alter table public.users enable row level security;
alter table public.datasets enable row level security;
alter table public.workflows enable row level security;
alter table public.workflow_steps enable row level security;
alter table public.approvals enable row level security;
alter table public.activity_logs enable row level security;

create policy users_self on public.users for all using (id = auth.uid()) with check (id = auth.uid());
create policy datasets_owner on public.datasets for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy workflows_owner on public.workflows for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy activity_owner on public.activity_logs for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy steps_owner on public.workflow_steps for all
  using (exists (select 1 from public.workflows w where w.id = workflow_id and w.user_id = auth.uid()))
  with check (exists (select 1 from public.workflows w where w.id = workflow_id and w.user_id = auth.uid()));

create policy approvals_owner on public.approvals for all
  using (exists (select 1 from public.workflows w where w.id = workflow_id and w.user_id = auth.uid()))
  with check (exists (select 1 from public.workflows w where w.id = workflow_id and w.user_id = auth.uid()));

-- Create the app user row automatically on sign-up.
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
