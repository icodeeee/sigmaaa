-- ============================================================================
-- SIGMA v2 — Optional Demo Organization Seed (A → B → C → D → E)
-- ============================================================================
-- Run after 0001_sigma_v2.sql if you want a pre-populated hierarchy in Supabase.
-- Note: Link auth_user_id when users sign up or register via /api/auth/register.

insert into public.organizations (id, name, invite_code)
values ('11111111-1111-4111-8111-111111111111', 'Apex Operations', 'SIGMA-APEX')
on conflict (invite_code) do nothing;

insert into public.teams (id, organization_id, name, department)
values
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111111', 'Executive Leadership', 'Operations'),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111111', 'Revenue & Sales', 'Sales')
on conflict do nothing;

insert into public.users (id, organization_id, team_id, name, email, role, job_title, department, manager_id, permissions)
values
  ('SG-10001', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222201', 'Arjun (A)', 'arjun@sigma.demo', 'admin', 'Senior Manager', 'Operations', null, '{"canAssignScope":"all","canDelegate":true,"canEscalate":true,"canViewTeamDashboard":true,"canManageOrg":true,"canCreateTasks":true}'::jsonb),
  ('SG-10002', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222202', 'Bhavna (B)', 'bhavna@sigma.demo', 'manager', 'Manager', 'Sales', 'SG-10001', '{"canAssignScope":"hierarchy_and_peers","canDelegate":true,"canEscalate":true,"canViewTeamDashboard":true,"canManageOrg":false,"canCreateTasks":true}'::jsonb),
  ('SG-10482', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222202', 'Piyush (C)', 'piyush@sigma.demo', 'lead', 'Team Lead', 'Sales', 'SG-10002', '{"canAssignScope":"hierarchy_and_peers","canDelegate":true,"canEscalate":true,"canViewTeamDashboard":true,"canManageOrg":false,"canCreateTasks":true}'::jsonb),
  ('SG-10921', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222202', 'Divya (D)', 'divya@sigma.demo', 'member', 'Executive', 'Sales', 'SG-10482', '{"canAssignScope":"hierarchy_and_peers","canDelegate":true,"canEscalate":true,"canViewTeamDashboard":false,"canManageOrg":false,"canCreateTasks":true}'::jsonb),
  ('SG-11004', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222202', 'Eshan (E)', 'eshan@sigma.demo', 'member', 'Junior Executive', 'Sales', 'SG-10921', '{"canAssignScope":"hierarchy_and_peers","canDelegate":true,"canEscalate":true,"canViewTeamDashboard":false,"canManageOrg":false,"canCreateTasks":true}'::jsonb),
  ('SG-10510', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222202', 'Ashu', 'ashu@sigma.demo', 'member', 'Account Executive', 'Sales', 'SG-10482', '{"canAssignScope":"hierarchy_and_peers","canDelegate":true,"canEscalate":true,"canViewTeamDashboard":false,"canManageOrg":false,"canCreateTasks":true}'::jsonb),
  ('SG-10615', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222202', 'Rahul', 'rahul@sigma.demo', 'member', 'Sales Specialist', 'Sales', 'SG-10482', '{"canAssignScope":"hierarchy_and_peers","canDelegate":true,"canEscalate":true,"canViewTeamDashboard":false,"canManageOrg":false,"canCreateTasks":true}'::jsonb),
  ('SG-10722', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222202', 'Aman', 'aman@sigma.demo', 'member', 'Operations Analyst', 'Sales', 'SG-10002', '{"canAssignScope":"hierarchy_and_peers","canDelegate":true,"canEscalate":true,"canViewTeamDashboard":false,"canManageOrg":false,"canCreateTasks":true}'::jsonb),
  ('SG-10830', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222202', 'Rohit', 'rohit@sigma.demo', 'member', 'Field Coordinator', 'Sales', 'SG-10482', '{"canAssignScope":"hierarchy_and_peers","canDelegate":true,"canEscalate":true,"canViewTeamDashboard":false,"canManageOrg":false,"canCreateTasks":true}'::jsonb)
on conflict (id) do nothing;

update public.teams set manager_id = 'SG-10001' where id = '22222222-2222-4222-8222-222222222201';
update public.teams set manager_id = 'SG-10002' where id = '22222222-2222-4222-8222-222222222202';
