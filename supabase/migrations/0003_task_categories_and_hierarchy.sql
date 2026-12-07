-- Optional override; NULL means infer from the task title.
alter table public.tasks add column if not exists category text
  check (category in ('call', 'meeting', 'general'));

-- This definer function avoids recursive tasks <-> events RLS lookups.
-- All reads are explicitly scoped to the authenticated company.
create or replace function public.sigma_can_view_task(p_task_id text)
returns boolean language plpgsql stable security definer
set search_path = public, pg_temp as $$
declare
  actor public.users%rowtype;
  work public.tasks%rowtype;
begin
  select * into actor from public.users where auth_user_id = auth.uid() limit 1;
  if actor.id is null then return false; end if;
  select * into work from public.tasks where id = p_task_id and organization_id = actor.organization_id;
  if work.id is null then return false; end if;
  if actor.role = 'admin' or coalesce((actor.permissions->>'canManageOrg')::boolean, false) then return true; end if;
  if work.current_owner = actor.id then return true; end if;

  -- No historical handoff or comment may expose a superior's current tasks.
  if exists (
    with recursive ancestors(id) as (
      select manager_id from public.users where id = actor.id and manager_id is not null
      union
      select u.manager_id from public.users u join ancestors a on u.id = a.id
        where u.organization_id = actor.organization_id and u.manager_id is not null
    ) select 1 from ancestors where id = work.current_owner
  ) then return false; end if;

  if exists (
    with recursive reports(id) as (
      select id from public.users where manager_id = actor.id and organization_id = actor.organization_id
      union
      select u.id from public.users u join reports r on u.manager_id = r.id
        where u.organization_id = actor.organization_id
    ) select 1 from reports where id = work.current_owner
  ) then return true; end if;

  return work.created_by = actor.id or work.original_assignee = actor.id or work.assigned_by = actor.id
    or exists (select 1 from public.task_events e where e.task_id = work.id
      and e.organization_id = actor.organization_id
      and (e.actor_id = actor.id or e.from_user_id = actor.id or e.to_user_id = actor.id));
end;
$$;

revoke all on function public.sigma_can_view_task(text) from public;
grant execute on function public.sigma_can_view_task(text) to authenticated, service_role;

drop policy if exists "tasks_select_authorized" on public.tasks;
create policy "tasks_select_authorized" on public.tasks
  for select to authenticated using (public.sigma_can_view_task(id));

-- A notification must not disclose a superior's task after an upward handoff.
drop policy if exists "notifications_own" on public.notifications_inbox;
create policy "notifications_own" on public.notifications_inbox
  for select to authenticated using (
    user_id = current_sigma_user_id()
    and (task_id is null or public.sigma_can_view_task(task_id))
  );
