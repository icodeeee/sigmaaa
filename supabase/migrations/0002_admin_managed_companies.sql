-- All company/task mutations use SIGMA's authenticated server API, which checks
-- organization, role, hierarchy and assignment scope before using the service role.
-- Prevent authenticated clients from bypassing those checks through PostgREST
-- (the old users_update_self_or_admin policy allowed self-editing role/permissions).
revoke insert, update, delete on public.organizations, public.users, public.teams,
  public.tasks, public.task_events, public.task_comments, public.notifications_inbox
  from anon, authenticated;

-- Read access remains governed by the existing organization/task RLS policies.
-- Personal preferences and push subscriptions retain their existing self-only policies.
