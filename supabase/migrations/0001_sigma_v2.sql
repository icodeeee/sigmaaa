-- ============================================================================
-- SIGMA v2 — Team Task Delegation & Accountability Schema (PostgreSQL/Supabase)
-- ============================================================================
-- Key invariants:
--   1. Every user has a permanent ID: SG-10001, SG-10482, ...
--   2. Every task has a permanent ID: SG-T-000001, SG-T-000124, ...
--   3. Every action appends an immutable event: SG-E-000001, ...
--   4. Delegation NEVER duplicates tasks; it updates current_owner and appends
--      a DELEGATED event to task_events.
--   5. task_events cannot be updated or deleted (enforced via DB trigger + RLS).
-- ============================================================================

create extension if not exists "pgcrypto";

-- Sequences for human-readable permanent IDs
create sequence if not exists sigma_user_seq start 11010;
create sequence if not exists sigma_task_seq start 130;
create sequence if not exists sigma_event_seq start 1;

create or replace function next_sigma_user_id() returns text language sql as $$
  select 'SG-' || lpad(nextval('sigma_user_seq')::text, 5, '0');
$$;

create or replace function next_sigma_task_id() returns text language sql as $$
  select 'SG-T-' || lpad(nextval('sigma_task_seq')::text, 6, '0');
$$;

create or replace function next_sigma_event_id() returns text language sql as $$
  select 'SG-E-' || lpad(nextval('sigma_event_seq')::text, 6, '0');
$$;

-- 1. Organizations
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

-- 2. Teams
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  department text not null default 'General',
  manager_id text null,
  created_at timestamptz not null default now()
);

-- 3. Users (permanent SG-xxxxx IDs)
create table if not exists public.users (
  id text primary key default next_sigma_user_id(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  team_id uuid null references public.teams(id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 120),
  email text not null unique,
  phone text null,
  profile_image text null,
  role text not null default 'member' check (role in ('admin', 'manager', 'lead', 'member')),
  job_title text not null default 'Team Member',
  department text not null default 'General',
  manager_id text null references public.users(id) on delete set null,
  permissions jsonb not null default '{
    "canAssignScope": "hierarchy_and_peers",
    "canDelegate": true,
    "canEscalate": true,
    "canViewTeamDashboard": false,
    "canManageOrg": false,
    "canCreateTasks": true
  }'::jsonb,
  created_at timestamptz not null default now()
);

do $$ begin
  if not exists (
    select 1 from pg_constraint where conname = 'teams_manager_fk'
  ) then
    alter table public.teams
      add constraint teams_manager_fk foreign key (manager_id) references public.users(id) on delete set null;
  end if;
end $$;

create index if not exists idx_users_org on public.users(organization_id);
create index if not exists idx_users_manager on public.users(manager_id);
create index if not exists idx_users_team on public.users(team_id);

-- Prevent changing permanent user IDs
create or replace function prevent_pk_change() returns trigger language plpgsql as $$
begin
  if new.id <> old.id then
    raise exception 'Permanent SIGMA ID (%) cannot be modified', old.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_users_immutable_id on public.users;
create trigger trg_users_immutable_id
  before update on public.users
  for each row execute function prevent_pk_change();

-- 4. Tasks (permanent SG-T-xxxxxx IDs)
create table if not exists public.tasks (
  id text primary key default next_sigma_task_id(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 280),
  description text null,
  created_by text not null references public.users(id),
  original_assignee text not null references public.users(id),
  assigned_by text not null references public.users(id),
  current_owner text not null references public.users(id),
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  status text not null default 'CREATED' check (status in (
    'CREATED', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'SNOOZED',
    'RESCHEDULED', 'DELEGATED', 'REJECTED', 'ESCALATED', 'OVERDUE',
    'COMPLETED', 'CANCELLED'
  )),
  due_date text not null,
  due_time text null,
  due_at timestamptz null,
  original_date text not null,
  original_time text null,
  original_due_at timestamptz null,
  rollover_count integer not null default 0,
  pending_days integer not null default 0,
  escalation_count integer not null default 0,
  rejection_count integer not null default 0,
  repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekdays', 'weekly', 'custom')),
  repeat_every integer null,
  repeat_unit text null check (repeat_unit in ('days', 'weeks')),
  reminder boolean not null default false,
  snoozed_until timestamptz null,
  parent_task_id text null references public.tasks(id) on delete set null,
  completed_by text null references public.users(id),
  completed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tasks_org_owner on public.tasks(organization_id, current_owner);
create index if not exists idx_tasks_org_creator on public.tasks(organization_id, created_by);
create index if not exists idx_tasks_org_status on public.tasks(organization_id, status);
create index if not exists idx_tasks_due_date on public.tasks(due_date);

drop trigger if exists trg_tasks_immutable_id on public.tasks;
create trigger trg_tasks_immutable_id
  before update on public.tasks
  for each row execute function prevent_pk_change();

-- 5. Task Events (IMMUTABLE AUDIT TRAIL: SG-E-xxxxxx)
create table if not exists public.task_events (
  id text primary key default next_sigma_event_id(),
  task_id text not null references public.tasks(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id text not null references public.users(id),
  event_type text not null check (event_type in (
    'CREATED', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'REJECTED',
    'DELEGATED', 'RESCHEDULED', 'SNOOZED', 'ESCALATED', 'COMPLETED',
    'MISSED', 'ROLLED_OVER', 'CANCELLED', 'COMMENTED', 'RECALLED'
  )),
  from_user_id text null references public.users(id),
  to_user_id text null references public.users(id),
  reason text null,
  comment text null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_task_events_task on public.task_events(task_id, created_at asc);
create index if not exists idx_task_events_org on public.task_events(organization_id, created_at desc);

create or replace function prevent_event_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'task_events is immutable and cannot be modified or deleted';
end;
$$;

drop trigger if exists trg_task_events_no_update on public.task_events;
create trigger trg_task_events_no_update
  before update or delete on public.task_events
  for each row execute function prevent_event_mutation();

-- 6. Task Comments
create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id text not null references public.tasks(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  author_id text not null references public.users(id),
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_task_comments_task on public.task_comments(task_id, created_at asc);

-- 7. Team Notifications Inbox
create table if not exists public.notifications_inbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  task_id text null references public.tasks(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user on public.notifications_inbox(user_id, read, created_at desc);

-- 8. Push Subscriptions (PWA Web Push + future native push tokens)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.users(id) on delete cascade,
  platform text not null default 'web' check (platform in ('web', 'ios', 'android')),
  endpoint text not null unique,
  p256dh text null,
  auth_secret text null,
  device_token text null,
  created_at timestamptz not null default now()
);

-- 9. Per-user preferences
create table if not exists public.user_preferences (
  user_id text primary key references public.users(id) on delete cascade,
  theme text not null default 'system',
  task_reminders boolean not null default true,
  smart_reminders boolean not null default true,
  reminder_interval_min integer not null default 30,
  motivation_enabled boolean not null default false,
  motivation_style text not null default 'calm',
  motivation_frequency text not null default 'low',
  quiet_start text not null default '22:00',
  quiet_end text not null default '07:00',
  evening_review_hour integer not null default 20,
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================
alter table public.organizations enable row level security;
alter table public.teams enable row level security;
alter table public.users enable row level security;
alter table public.tasks enable row level security;
alter table public.task_events enable row level security;
alter table public.task_comments enable row level security;
alter table public.notifications_inbox enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.user_preferences enable row level security;

create or replace function current_sigma_user() returns public.users language sql stable security definer as $$
  select * from public.users where auth_user_id = auth.uid() limit 1;
$$;

create or replace function current_sigma_org_id() returns uuid language sql stable security definer as $$
  select organization_id from public.users where auth_user_id = auth.uid() limit 1;
$$;

create or replace function current_sigma_user_id() returns text language sql stable security definer as $$
  select id from public.users where auth_user_id = auth.uid() limit 1;
$$;

-- Organizations: members see their own org
drop policy if exists "org_select_own" on public.organizations;
create policy "org_select_own" on public.organizations
  for select using (id = current_sigma_org_id());

-- Teams: members see teams in their org; admins manage
drop policy if exists "teams_select_org" on public.teams;
create policy "teams_select_org" on public.teams
  for select using (organization_id = current_sigma_org_id());

drop policy if exists "teams_admin_write" on public.teams;
create policy "teams_admin_write" on public.teams
  for all using (
    organization_id = current_sigma_org_id()
    and (current_sigma_user()).role = 'admin'
  );

-- Users: org members see colleagues in their org; self can update name/phone/image; admins manage all in org
drop policy if exists "users_select_org" on public.users;
create policy "users_select_org" on public.users
  for select using (organization_id = current_sigma_org_id());

drop policy if exists "users_update_self_or_admin" on public.users;
create policy "users_update_self_or_admin" on public.users
  for update using (
    organization_id = current_sigma_org_id()
    and (id = current_sigma_user_id() or (current_sigma_user()).role = 'admin')
  );

-- Tasks: visible to creator, current owner, original assignee, assigner, chain participants, managers/admins in org
drop policy if exists "tasks_select_authorized" on public.tasks;
create policy "tasks_select_authorized" on public.tasks
  for select using (
    organization_id = current_sigma_org_id()
    and (
      created_by = current_sigma_user_id()
      or original_assignee = current_sigma_user_id()
      or assigned_by = current_sigma_user_id()
      or current_owner = current_sigma_user_id()
      or (current_sigma_user()).role in ('admin', 'manager')
      or exists (
        select 1 from public.task_events e
        where e.task_id = tasks.id
          and (e.actor_id = current_sigma_user_id()
            or e.from_user_id = current_sigma_user_id()
            or e.to_user_id = current_sigma_user_id())
      )
    )
  );

drop policy if exists "tasks_insert_org" on public.tasks;
create policy "tasks_insert_org" on public.tasks
  for insert with check (
    organization_id = current_sigma_org_id()
    and created_by = current_sigma_user_id()
  );

drop policy if exists "tasks_update_authorized" on public.tasks;
create policy "tasks_update_authorized" on public.tasks
  for update using (
    organization_id = current_sigma_org_id()
    and (
      current_owner = current_sigma_user_id()
      or created_by = current_sigma_user_id()
      or assigned_by = current_sigma_user_id()
      or (current_sigma_user()).role in ('admin', 'manager')
    )
  );

-- Task events: append-only inside org
drop policy if exists "task_events_select_org" on public.task_events;
create policy "task_events_select_org" on public.task_events
  for select using (
    organization_id = current_sigma_org_id()
    and exists (select 1 from public.tasks t where t.id = task_events.task_id)
  );

drop policy if exists "task_events_insert_org" on public.task_events;
create policy "task_events_insert_org" on public.task_events
  for insert with check (
    organization_id = current_sigma_org_id()
    and actor_id = current_sigma_user_id()
  );

-- Comments
drop policy if exists "task_comments_select_org" on public.task_comments;
create policy "task_comments_select_org" on public.task_comments
  for select using (
    organization_id = current_sigma_org_id()
    and exists (select 1 from public.tasks t where t.id = task_comments.task_id)
  );

drop policy if exists "task_comments_insert_org" on public.task_comments;
create policy "task_comments_insert_org" on public.task_comments
  for insert with check (
    organization_id = current_sigma_org_id()
    and author_id = current_sigma_user_id()
  );

-- Notifications inbox
drop policy if exists "notifications_own" on public.notifications_inbox;
create policy "notifications_own" on public.notifications_inbox
  for all using (user_id = current_sigma_user_id());

-- Push subscriptions
drop policy if exists "push_own" on public.push_subscriptions;
create policy "push_own" on public.push_subscriptions
  for all using (user_id = current_sigma_user_id());

-- Preferences
drop policy if exists "prefs_own" on public.user_preferences;
create policy "prefs_own" on public.user_preferences
  for all using (user_id = current_sigma_user_id());
