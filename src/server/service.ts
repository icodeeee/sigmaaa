import { validateFcmDevice, validatePushDevice, zonedParts } from './pushPolicy';
import { requireCompanyAdmin, validateCompanyLinks, validateMemberInput, type MemberInput } from './organization';
import crypto from 'node:crypto';
import { addDays, todayKey } from '@/lib/date';
import {
  buildDelegationChain,
  canViewTask,
} from '@/lib/hierarchy';
import {
  DEFAULT_PERMISSIONS_BY_ROLE,
  DEFAULT_SETTINGS,
  type Organization,
  type Settings,
  type Task,
  type TaskComment,
  type TaskEvent,
  type Team,
  type TeamNotification,
  type User,
  type UserPermissions,
  type UserRole,
  type WorkspaceSnapshot,
} from '@/lib/types';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  type SessionPayload,
} from './auth';
import {
  applyTaskAction,
  buildCreateTaskState,
  computeOrgRollover,
  DomainError,
  makeNotification,
  type CreateTaskInput,
  type TaskActionInput,
} from './domain';
import {
  mutateLocalDb,
  nextEventId,
  nextTaskId,
  nextUserId,
  readLocalDb,
  stripPassword,
} from './localStore';
import {
  isSupabaseConfigured,
  mapSqlComment,
  mapSqlEvent,
  mapSqlNotification,
  mapSqlOrg,
  mapSqlPreferences,
  mapSqlTask,
  mapSqlTeam,
  mapSqlUser,
  supabaseAuthSignIn,
  supabaseAuthSignUp,
  supabaseRest,
} from './supabaseStore';

export interface AuthResult {
  token: string;
  user: User;
  organization: Organization;
}

export async function loginWithEmail(
  email: string,
  password: string,
): Promise<AuthResult> {
  const identifier = email.trim();
  let cleanEmail = identifier.toLowerCase();
  if (!cleanEmail || !password) {
    throw new DomainError('SIGMA ID or email and password are required.');
  }

  if (isSupabaseConfigured()) {
    if (!cleanEmail.includes('@')) {
      if (!/^SG-\d+$/i.test(identifier)) throw new DomainError('Invalid ID or password.', 401, 'INVALID_CREDENTIALS');
      const matches = await supabaseRest<Record<string, unknown>[]>(
        `users?id=eq.${encodeURIComponent(identifier.toUpperCase())}&select=email`,
      );
      if (!matches[0]) throw new DomainError('Invalid ID or password.', 401, 'INVALID_CREDENTIALS');
      cleanEmail = String(matches[0].email);
    }
    const auth = await supabaseAuthSignIn(cleanEmail, password);
    const rows = await supabaseRest<Record<string, unknown>[]>(
      `users?auth_user_id=eq.${encodeURIComponent(auth.user.id)}&select=*`,
    );
    const row = rows[0];
    if (!row) {
      throw new DomainError('No SIGMA profile found for this account.', 404);
    }
    const user = mapSqlUser(row);
    const orgRows = await supabaseRest<Record<string, unknown>[]>(
      `organizations?id=eq.${encodeURIComponent(user.organizationId)}&select=*`,
    );
    const organization = mapSqlOrg(orgRows[0]);
    const token = signSessionToken({
      userId: user.id,
      organizationId: organization.id,
      email: user.email,
      supabaseAccessToken: auth.access_token,
    });
    return { token, user, organization };
  }

  const db = await readLocalDb();
  const stored = db.users.find((u) => u.email.toLowerCase() === cleanEmail || u.id.toUpperCase() === identifier.toUpperCase());
  if (!stored || !verifyPassword(password, stored.passwordHash)) {
    throw new DomainError('Invalid ID or password.', 401, 'INVALID_CREDENTIALS');
  }
  const org = db.organizations.find((o) => o.id === stored.organizationId);
  if (!org) throw new DomainError('Organization not found.', 404);

  const user = stripPassword(stored);
  const token = signSessionToken({
    userId: user.id,
    organizationId: org.id,
    email: user.email,
  });
  return { token, user, organization: org };
}

export async function registerAccount(params: {
  name: string;
  email: string;
  password: string;
  organizationName?: string;
  inviteCode?: string;
  jobTitle?: string;
  department?: string;
}): Promise<AuthResult> {
  if (params.inviteCode?.trim()) throw new DomainError('Employee accounts are created by your company admin. Sign in with your issued SIGMA ID.', 403, 'ADMIN_PROVISIONING_REQUIRED');
  if (!params.organizationName?.trim() || params.organizationName.trim().length < 2) throw new DomainError('Company name must contain at least 2 characters.');
  const name = params.name.trim().slice(0, 80);
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (!name) throw new DomainError('Your name is required.');
  if (!email || !email.includes('@')) throw new DomainError('Valid email is required.');
  if (!password || password.length < 8) {
    throw new DomainError('Password must be at least 8 characters.');
  }

  if (isSupabaseConfigured()) {
    const existing = await supabaseRest<Record<string, unknown>[]>(
      `users?email=eq.${encodeURIComponent(email)}&select=id`,
    );
    if (existing.length > 0) {
      throw new DomainError('An account with this email already exists.', 409);
    }

    const orgName = params.organizationName!.trim().slice(0, 80);
    const inviteCode = `SIGMA-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const orgRows = await supabaseRest<Record<string, unknown>[]>('organizations', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ name: orgName, invite_code: inviteCode }),
    });
    const org = mapSqlOrg(orgRows[0]);
    const role: UserRole = 'admin';
    const teamRows = await supabaseRest<Record<string, unknown>[]>('teams', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        organization_id: org.id,
        name: 'Core Team',
        department: params.department?.trim() || 'Operations',
      }),
    });
    const teamId = teamRows[0] ? String(teamRows[0].id) : null;
    const managerId = null;

    const authUser = await supabaseAuthSignUp(email, password);
    const permissions = { ...DEFAULT_PERMISSIONS_BY_ROLE[role] };
    const userRows = await supabaseRest<Record<string, unknown>[]>('users', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        auth_user_id: authUser.id,
        organization_id: org.id,
        team_id: teamId,
        name,
        email,
        role,
        job_title: params.jobTitle?.trim() || 'Company Admin',
        department: params.department?.trim() || 'Operations',
        manager_id: managerId,
        permissions,
      }),
    });
    const user = mapSqlUser(userRows[0]);
    if (role === 'admin' && teamId) {
      await supabaseRest(`teams?id=eq.${encodeURIComponent(teamId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ manager_id: user.id }),
      });
    }
    const signIn = await supabaseAuthSignIn(email, password);
    const token = signSessionToken({
      userId: user.id,
      organizationId: org.id,
      email: user.email,
      supabaseAccessToken: signIn.access_token,
    });
    return { token, user, organization: org };
  }

  return mutateLocalDb((db) => {
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new DomainError('An account with this email already exists.', 409);
    }

    const nowIso = new Date().toISOString();
    const org: Organization = {
      id: `org_${crypto.randomUUID()}`,
      name: params.organizationName!.trim().slice(0, 80),
      inviteCode: `SIGMA-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      createdAt: nowIso,
    };
    db.organizations.push(org);
    const role: UserRole = 'admin';
    const coreTeam: Team = {
      id: `team_${crypto.randomUUID()}`,
      organizationId: org.id,
      name: 'Core Team',
      department: params.department?.trim() || 'Operations',
      managerId: null,
      createdAt: nowIso,
    };
    db.teams.push(coreTeam);
    const teamId = coreTeam.id;
    const managerId = null;

    const userId = nextUserId(db);
    const storedUser = {
      id: userId,
      organizationId: org.id,
      teamId,
      name,
      email,
      role,
      jobTitle:
        params.jobTitle?.trim() ||
        'Company Admin',
      department: params.department?.trim() || 'Operations',
      managerId,
      permissions: { ...DEFAULT_PERMISSIONS_BY_ROLE[role] },
      passwordHash: hashPassword(password),
      createdAt: nowIso,
    };
    db.users.push(storedUser);
    db.preferences[userId] = { ...DEFAULT_SETTINGS, name };

    if (role === 'admin' && teamId) {
      const team = db.teams.find((t) => t.id === teamId);
      if (team) team.managerId = userId;
    }

    const user = stripPassword(storedUser);
    const token = signSessionToken({
      userId: user.id,
      organizationId: org.id,
      email: user.email,
    });
    return { token, user, organization: org };
  });
}

export async function switchDemoPersona(userId: string): Promise<AuthResult> {
  if (isSupabaseConfigured() || process.env.NODE_ENV === 'production' || process.env.SIGMA_DISABLE_DEMO_SWITCH === 'true') {
    throw new DomainError('Demo switching is disabled in this environment.', 403);
  }
  const db = await readLocalDb();
  const stored = db.users.find(
    (u) => u.id === userId && u.email.endsWith('@sigma.demo'),
  );
  if (!stored) {
    throw new DomainError('Demo user not found.', 404);
  }
  const org = db.organizations.find((o) => o.id === stored.organizationId);
  if (!org) throw new DomainError('Organization not found.', 404);
  const user = stripPassword(stored);
  const token = signSessionToken({
    userId: user.id,
    organizationId: org.id,
    email: user.email,
  });
  return { token, user, organization: org };
}

export async function listDemoDirectory() {
  if (isSupabaseConfigured() || process.env.NODE_ENV === 'production' || process.env.SIGMA_DISABLE_DEMO_SWITCH === 'true') {
    return { enabled: false, users: [] as User[] };
  }
  const db = await readLocalDb();
  const demoUsers = db.users
    .filter((u) => u.email.endsWith('@sigma.demo'))
    .map(stripPassword);
  return { enabled: demoUsers.length > 0, users: demoUsers };
}

async function resolveSupabaseContext(session: SessionPayload) {
  const [userRows, orgRows, teamRows, taskRows, eventRows, commentRows, notifRows, prefRows] =
    await Promise.all([
      supabaseRest<Record<string, unknown>[]>(
        `users?organization_id=eq.${encodeURIComponent(session.organizationId)}&select=*&order=created_at.asc`,
      ),
      supabaseRest<Record<string, unknown>[]>(
        `organizations?id=eq.${encodeURIComponent(session.organizationId)}&select=*`,
      ),
      supabaseRest<Record<string, unknown>[]>(
        `teams?organization_id=eq.${encodeURIComponent(session.organizationId)}&select=*&order=created_at.asc`,
      ),
      supabaseRest<Record<string, unknown>[]>(
        `tasks?organization_id=eq.${encodeURIComponent(session.organizationId)}&select=*&order=created_at.desc`,
      ),
      supabaseRest<Record<string, unknown>[]>(
        `task_events?organization_id=eq.${encodeURIComponent(session.organizationId)}&select=*&order=created_at.asc`,
      ),
      supabaseRest<Record<string, unknown>[]>(
        `task_comments?organization_id=eq.${encodeURIComponent(session.organizationId)}&select=*&order=created_at.asc`,
      ),
      supabaseRest<Record<string, unknown>[]>(
        `notifications_inbox?user_id=eq.${encodeURIComponent(session.userId)}&select=*&order=created_at.desc&limit=50`,
      ),
      supabaseRest<Record<string, unknown>[]>(
        `user_preferences?user_id=eq.${encodeURIComponent(session.userId)}&select=*`,
      ),
    ]);

  const users = userRows.map(mapSqlUser);
  const currentUser = users.find((u) => u.id === session.userId);
  if (!currentUser || !orgRows[0]) {
    throw new DomainError('Session user no longer exists.', 401);
  }
  const organization = mapSqlOrg(orgRows[0]);
  const teams = teamRows.map(mapSqlTeam);
  const events = eventRows.map(mapSqlEvent);
  const eventsByTask = new Map<string, TaskEvent[]>();
  for (const e of events) {
    const list = eventsByTask.get(e.taskId) || [];
    list.push(e);
    eventsByTask.set(e.taskId, list);
  }
  const allTasks = taskRows.map((row) => {
    const id = String(row.id);
    const taskEvents = eventsByTask.get(id) || [];
    const chain: string[] = [];
    for (const ev of taskEvents) {
      if (ev.fromUserId && chain[chain.length - 1] !== ev.fromUserId) {
        chain.push(ev.fromUserId);
      }
      if (ev.toUserId && chain[chain.length - 1] !== ev.toUserId) {
        chain.push(ev.toUserId);
      }
    }
    return mapSqlTask(row, chain);
  });

  const visibleTasks = allTasks.filter((t) =>
    canViewTask(currentUser, t, eventsByTask.get(t.id) || [], users),
  );
  const visibleIds = new Set(visibleTasks.map((t) => t.id));
  const visibleEvents = events.filter((e) => visibleIds.has(e.taskId));
  const comments = commentRows
    .map(mapSqlComment)
    .filter((c) => visibleIds.has(c.taskId));
  const notifications = notifRows.map(mapSqlNotification).filter((n) => !n.taskId || visibleIds.has(n.taskId));
  const settings = mapSqlPreferences(prefRows[0], currentUser.name);

  return {
    users,
    currentUser,
    organization,
    teams,
    allTasks,
    visibleTasks,
    visibleEvents,
    comments,
    notifications,
    settings,
  };
}

export async function getWorkspaceSnapshot(
  session: SessionPayload,
): Promise<WorkspaceSnapshot> {
  // Run automatic daily rollover seamlessly on workspace load if needed
  await runRolloverForOrganization(session.organizationId);

  if (isSupabaseConfigured()) {
    const ctx = await resolveSupabaseContext(session);
    return {
      mode: 'supabase',
      organization: ctx.organization,
      currentUser: ctx.currentUser,
      users: ctx.users,
      teams: ctx.teams,
      tasks: ctx.visibleTasks,
      events: ctx.visibleEvents,
      comments: ctx.comments,
      notifications: ctx.notifications,
      settings: ctx.settings,
    };
  }

  const db = await readLocalDb();
  const org = db.organizations.find((o) => o.id === session.organizationId);
  const currentStored = db.users.find((u) => u.id === session.userId);
  if (!org || !currentStored || currentStored.organizationId !== session.organizationId) {
    throw new DomainError('Session invalid or user removed.', 401);
  }
  const currentUser = stripPassword(currentStored);
  const users = db.users
    .filter((u) => u.organizationId === org.id)
    .map(stripPassword);
  const teams = db.teams.filter((t) => t.organizationId === org.id);
  const orgEvents = db.events.filter((e) => e.organizationId === org.id);
  const eventsByTask = new Map<string, TaskEvent[]>();
  for (const e of orgEvents) {
    const list = eventsByTask.get(e.taskId) || [];
    list.push(e);
    eventsByTask.set(e.taskId, list);
  }

  const visibleTasks = db.tasks
    .filter(
      (t) =>
        t.organizationId === org.id &&
        canViewTask(currentUser, t, eventsByTask.get(t.id) || [], users),
    )
    .map((t) => ({
      ...t,
      chain: buildDelegationChain(t, eventsByTask.get(t.id) || []),
    }));
  const visibleIds = new Set(visibleTasks.map((t) => t.id));

  return {
    mode: 'local',
    organization: org,
    currentUser,
    users,
    teams,
    tasks: visibleTasks,
    events: orgEvents.filter((e) => visibleIds.has(e.taskId)),
    comments: db.comments.filter((c) => visibleIds.has(c.taskId)),
    notifications: db.notifications
      .filter((n) => n.userId === currentUser.id && (!n.taskId || visibleIds.has(n.taskId)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 60),
    settings: db.preferences[currentUser.id] || {
      ...DEFAULT_SETTINGS,
      name: currentUser.name,
    },
  };
}

export async function createTaskForSession(
  session: SessionPayload,
  input: CreateTaskInput,
): Promise<{ task: Task; events: TaskEvent[] }> {
  if (isSupabaseConfigured()) {
    const ctx = await resolveSupabaseContext(session);
    const targetId = input.assignTo || ctx.currentUser.id;
    const target = ctx.users.find((u) => u.id === targetId);
    if (!target) throw new DomainError('Assignee not found in organization.', 404);

    const [idsRes] = await Promise.all([
      Promise.all([
        supabaseRest<string>('rpc/next_sigma_task_id', { method: 'POST' }),
        supabaseRest<string>('rpc/next_sigma_event_id', { method: 'POST' }),
        supabaseRest<string>('rpc/next_sigma_event_id', { method: 'POST' }),
      ]),
    ]);
    const [taskId, ev1, ev2] = idsRes;
    const built = buildCreateTaskState({
      taskId,
      eventIds: [ev1, ev2],
      actor: ctx.currentUser,
      target,
      users: ctx.users,
      existingTasks: ctx.allTasks,
      input,
    });

    await supabaseRest('tasks', {
      method: 'POST',
      body: JSON.stringify({
        id: built.task.id,
        organization_id: built.task.organizationId,
        title: built.task.title,
        category: built.task.category || null,
        description: built.task.description || null,
        created_by: built.task.createdBy,
        original_assignee: built.task.originalAssignee,
        assigned_by: built.task.assignedBy,
        current_owner: built.task.currentOwner,
        priority: built.task.priority,
        status: built.task.status,
        due_date: built.task.date,
        due_time: built.task.time || null,
        due_at: built.task.dueAt || null,
        original_date: built.task.originalDate,
        original_time: built.task.originalTime || null,
        original_due_at: built.task.originalDueAt || null,
        repeat: built.task.repeat,
        repeat_every: built.task.repeatEvery || null,
        repeat_unit: built.task.repeatUnit || null,
        reminder: built.task.reminder,
        parent_task_id: built.task.parentTaskId || null,
      }),
    });

    await supabaseRest('task_events', {
      method: 'POST',
      body: JSON.stringify(
        built.events.map((e) => ({
          id: e.id,
          task_id: e.taskId,
          organization_id: e.organizationId,
          actor_id: e.actorId,
          event_type: e.eventType,
          from_user_id: e.fromUserId,
          to_user_id: e.toUserId,
          reason: e.reason || null,
          metadata: e.metadata || {},
        })),
      ),
    });

    if (built.notifications.length) {
      await supabaseRest('notifications_inbox', {
        method: 'POST',
        body: JSON.stringify(
          built.notifications.map((n) => ({
            organization_id: n.organizationId,
            user_id: n.userId,
            task_id: n.taskId || null,
            kind: n.kind,
            title: n.title,
            body: n.body,
          })),
        ),
      });
    }

    return { task: built.task, events: built.events };
  }

  return mutateLocalDb((db) => {
    const actorStored = db.users.find((u) => u.id === session.userId);
    if (!actorStored || actorStored.organizationId !== session.organizationId) throw new DomainError('Authenticated user not found.', 401);
    const actor = stripPassword(actorStored);
    const orgUsers = db.users
      .filter((u) => u.organizationId === actor.organizationId)
      .map(stripPassword);
    const targetId = input.assignTo || actor.id;
    const target = orgUsers.find((u) => u.id === targetId);
    if (!target) throw new DomainError('Assignee not found in organization.', 404);

    const taskId = nextTaskId(db);
    const ev1 = nextEventId(db);
    const ev2 = nextEventId(db);

    const built = buildCreateTaskState({
      taskId,
      eventIds: [ev1, ev2],
      actor,
      target,
      users: orgUsers,
      existingTasks: db.tasks.filter((t) => t.organizationId === actor.organizationId),
      input,
    });

    db.tasks.unshift(built.task);
    db.events.push(...built.events);
    db.notifications.unshift(...built.notifications);
    return { task: built.task, events: built.events };
  });
}

export async function performTaskActionForSession(
  session: SessionPayload,
  taskId: string,
  input: TaskActionInput,
): Promise<{ task: Task; events: TaskEvent[] }> {
  if (isSupabaseConfigured()) {
    const ctx = await resolveSupabaseContext(session);
    const task = ctx.allTasks.find((t) => t.id === taskId);
    if (!task) throw new DomainError('Task not found.', 404);
    const taskEvents = ctx.visibleEvents.filter((e) => e.taskId === taskId);
    let seqOffset = 0;
    const generatedIds: string[] = [];
    // Pre-generate up to 3 event IDs safely
    const evPool = await Promise.all([
      supabaseRest<string>('rpc/next_sigma_event_id', { method: 'POST' }),
      supabaseRest<string>('rpc/next_sigma_event_id', { method: 'POST' }),
      supabaseRest<string>('rpc/next_sigma_event_id', { method: 'POST' }),
    ]);
    generatedIds.push(...evPool);

    const { updatedTask, newEvents, notifications } = applyTaskAction({
      task,
      taskEvents,
      actor: ctx.currentUser,
      users: ctx.users,
      allTasks: ctx.allTasks,
      input,
      nextEventId: () => generatedIds[seqOffset++] || `SG-E-${Date.now()}`,
    });

    await supabaseRest(`tasks?id=eq.${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: updatedTask.title,
        category: updatedTask.category || null,
        description: updatedTask.description || null,
        assigned_by: updatedTask.assignedBy,
        current_owner: updatedTask.currentOwner,
        priority: updatedTask.priority,
        status: updatedTask.status,
        due_date: updatedTask.date,
        due_time: updatedTask.time || null,
        due_at: updatedTask.dueAt || null,
        escalation_count: updatedTask.escalationCount,
        rejection_count: updatedTask.rejectionCount,
        repeat: updatedTask.repeat,
        repeat_every: updatedTask.repeatEvery || null,
        repeat_unit: updatedTask.repeatUnit || null,
        reminder: updatedTask.reminder,
        snoozed_until: updatedTask.snoozedUntil || null,
        completed_at: updatedTask.completedAt || null,
        completed_by: updatedTask.completedBy || null,
        updated_at: updatedTask.updatedAt,
      }),
    });

    if (newEvents.length) {
      await supabaseRest('task_events', {
        method: 'POST',
        body: JSON.stringify(
          newEvents.map((e) => ({
            id: e.id,
            task_id: e.taskId,
            organization_id: e.organizationId,
            actor_id: e.actorId,
            event_type: e.eventType,
            from_user_id: e.fromUserId,
            to_user_id: e.toUserId,
            reason: e.reason || null,
            comment: e.comment || null,
            metadata: e.metadata || {},
          })),
        ),
      });
    }

    if (notifications.length) {
      await supabaseRest('notifications_inbox', {
        method: 'POST',
        body: JSON.stringify(
          notifications.map((n) => ({
            organization_id: n.organizationId,
            user_id: n.userId,
            task_id: n.taskId || null,
            kind: n.kind,
            title: n.title,
            body: n.body,
          })),
        ),
      });
    }

    return { task: updatedTask, events: newEvents };
  }

  return mutateLocalDb((db) => {
    const actorStored = db.users.find((u) => u.id === session.userId);
    if (!actorStored || actorStored.organizationId !== session.organizationId) throw new DomainError('Authenticated user not found.', 401);
    const actor = stripPassword(actorStored);
    const orgUsers = db.users
      .filter((u) => u.organizationId === actor.organizationId)
      .map(stripPassword);
    const idx = db.tasks.findIndex(
      (t) => t.id === taskId && t.organizationId === actor.organizationId,
    );
    if (idx === -1) throw new DomainError('Task not found.', 404);

    const task = db.tasks[idx];
    const taskEvents = db.events.filter((e) => e.taskId === taskId);

    const { updatedTask, newEvents, notifications } = applyTaskAction({
      task,
      taskEvents,
      actor,
      users: orgUsers,
      allTasks: db.tasks.filter((t) => t.organizationId === actor.organizationId),
      input,
      nextEventId: () => nextEventId(db),
    });

    db.tasks[idx] = updatedTask;
    db.events.push(...newEvents);
    db.notifications.unshift(...notifications);
    return { task: updatedTask, events: newEvents };
  });
}

export async function addTaskCommentForSession(
  session: SessionPayload,
  taskId: string,
  body: string,
): Promise<{ comment: TaskComment; event: TaskEvent }> {
  const clean = body.trim().slice(0, 1000);
  if (!clean) throw new DomainError('Comment cannot be empty.');

  if (isSupabaseConfigured()) {
    const ctx = await resolveSupabaseContext(session);
    const task = ctx.allTasks.find((t) => t.id === taskId);
    if (!task) throw new DomainError('Task not found.', 404);
    const taskEvents = ctx.visibleEvents.filter((e) => e.taskId === taskId);
    if (!canViewTask(ctx.currentUser, task, taskEvents, ctx.users)) {
      throw new DomainError('Forbidden', 403);
    }
    const eventId = await supabaseRest<string>('rpc/next_sigma_event_id', {
      method: 'POST',
    });
    const commentRows = await supabaseRest<Record<string, unknown>[]>('task_comments', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        task_id: taskId,
        organization_id: task.organizationId,
        author_id: ctx.currentUser.id,
        body: clean,
      }),
    });
    const comment = mapSqlComment(commentRows[0]);
    const event: TaskEvent = {
      id: eventId,
      taskId,
      organizationId: task.organizationId,
      actorId: ctx.currentUser.id,
      eventType: 'COMMENTED',
      fromUserId: ctx.currentUser.id,
      toUserId: task.currentOwner,
      comment: clean,
      createdAt: comment.createdAt,
    };
    await supabaseRest('task_events', {
      method: 'POST',
      body: JSON.stringify({
        id: event.id,
        task_id: event.taskId,
        organization_id: event.organizationId,
        actor_id: event.actorId,
        event_type: event.eventType,
        from_user_id: event.fromUserId,
        to_user_id: event.toUserId,
        comment: event.comment,
      }),
    });
    return { comment, event };
  }

  return mutateLocalDb((db) => {
    const actorStored = db.users.find((u) => u.id === session.userId);
    if (!actorStored || actorStored.organizationId !== session.organizationId) throw new DomainError('Unauthorized', 401);
    const actor = stripPassword(actorStored);
    const orgUsers = db.users
      .filter((u) => u.organizationId === actor.organizationId)
      .map(stripPassword);
    const task = db.tasks.find(
      (t) => t.id === taskId && t.organizationId === actor.organizationId,
    );
    if (!task) throw new DomainError('Task not found.', 404);
    const taskEvents = db.events.filter((e) => e.taskId === taskId);
    if (!canViewTask(actor, task, taskEvents, orgUsers)) {
      throw new DomainError('Forbidden', 403);
    }

    const nowIso = new Date().toISOString();
    const comment: TaskComment = {
      id: `cmt_${crypto.randomUUID().slice(0, 8)}`,
      taskId,
      organizationId: task.organizationId,
      authorId: actor.id,
      body: clean,
      createdAt: nowIso,
    };
    const event: TaskEvent = {
      id: nextEventId(db),
      taskId,
      organizationId: task.organizationId,
      actorId: actor.id,
      eventType: 'COMMENTED',
      fromUserId: actor.id,
      toUserId: task.currentOwner,
      comment: clean,
      createdAt: nowIso,
    };
    db.comments.push(comment);
    db.events.push(event);

    const notifyTargets = new Set([task.createdBy, task.currentOwner, task.assignedBy]);
    notifyTargets.delete(actor.id);
    for (const uid of notifyTargets) {
      db.notifications.unshift(
        makeNotification({
          organizationId: task.organizationId,
          userId: uid,
          taskId,
          kind: 'comment',
          title: `${actor.name} commented`,
          body: `"${task.title}": ${clean.slice(0, 90)}`,
        }),
      );
    }

    return { comment, event };
  });
}

export async function runRolloverForOrganization(
  organizationId: string,
  targetDate?: string,
): Promise<{ movedCount: number }> {
  const today = targetDate || zonedParts(new Date(), process.env.SIGMA_TIMEZONE || 'Asia/Kolkata').date;
  if (isSupabaseConfigured()) {
    const taskRows = await supabaseRest<Record<string, unknown>[]>(
      `tasks?organization_id=eq.${encodeURIComponent(organizationId)}&due_date=lt.${encodeURIComponent(today)}&repeat=eq.none&status=not.in.(COMPLETED,CANCELLED)&select=*`,
    );
    if (!taskRows.length) return { movedCount: 0 };

    const tasks = taskRows.map((r) => mapSqlTask(r, []));
    const idsNeeded = tasks.length * 2;
    const eventIds = await Promise.all(
      Array.from({ length: idsNeeded }, () =>
        supabaseRest<string>('rpc/next_sigma_event_id', { method: 'POST' }),
      ),
    );
    let idx = 0;
    const rollover = computeOrgRollover({
      tasks,
      organizationId,
      targetDate: today,
      nextEventId: () => eventIds[idx++] || `SG-E-${Date.now()}`,
    });

    for (const t of rollover.updatedTasks) {
      await supabaseRest(`tasks?id=eq.${encodeURIComponent(t.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          due_date: t.date,
          due_at: t.dueAt || null,
          rollover_count: t.rolloverCount,
          pending_days: t.pendingDays,
          status: t.status,
          updated_at: t.updatedAt,
        }),
      });
    }
    if (rollover.newEvents.length) {
      await supabaseRest('task_events', {
        method: 'POST',
        body: JSON.stringify(
          rollover.newEvents.map((e) => ({
            id: e.id,
            task_id: e.taskId,
            organization_id: e.organizationId,
            actor_id: e.actorId,
            event_type: e.eventType,
            from_user_id: e.fromUserId,
            to_user_id: e.toUserId,
            reason: e.reason || null,
            metadata: e.metadata || {},
          })),
        ),
      });
    }
    if (rollover.notifications.length) {
      await supabaseRest('notifications_inbox', {
        method: 'POST',
        body: JSON.stringify(
          rollover.notifications.map((n) => ({
            organization_id: n.organizationId,
            user_id: n.userId,
            task_id: n.taskId || null,
            kind: n.kind,
            title: n.title,
            body: n.body,
          })),
        ),
      });
    }
    return { movedCount: rollover.movedCount };
  }

  return mutateLocalDb((db) => {
    const hasCandidates = db.tasks.some(
      (t) =>
        t.organizationId === organizationId &&
        !t.archived &&
        t.repeat === 'none' &&
        t.status !== 'COMPLETED' &&
        t.status !== 'CANCELLED' &&
        t.date < today &&
        !t.completions?.[t.date],
    );
    if (!hasCandidates) return { movedCount: 0 };

    const rollover = computeOrgRollover({
      tasks: db.tasks,
      organizationId,
      targetDate: today,
      nextEventId: () => nextEventId(db),
    });
    db.tasks = rollover.updatedTasks;
    db.events.push(...rollover.newEvents);
    db.notifications.unshift(...rollover.notifications);
    return { movedCount: rollover.movedCount };
  });
}

export async function moveSpecificUnfinishedToTomorrow(
  session: SessionPayload,
  fromDate: string,
): Promise<{ movedCount: number }> {
  const tomorrow = addDays(fromDate, 1);
  if (isSupabaseConfigured()) {
    const ctx = await resolveSupabaseContext(session);
    const candidates = ctx.visibleTasks.filter(
      (t) =>
        t.currentOwner === session.userId &&
        t.repeat === 'none' &&
        t.date === fromDate &&
        t.status !== 'COMPLETED' &&
        t.status !== 'CANCELLED',
    );
    for (const task of candidates) {
      await performTaskActionForSession(session, task.id, {
        action: 'RESCHEDULE',
        date: tomorrow,
        time: task.time,
        reason: 'Moved to tomorrow from Daily Summary',
      });
    }
    return { movedCount: candidates.length };
  }

  return mutateLocalDb((db) => {
    const nowIso = new Date().toISOString();
    let movedCount = 0;
    for (let i = 0; i < db.tasks.length; i += 1) {
      const task = db.tasks[i];
      if (
        task.organizationId === session.organizationId &&
        task.currentOwner === session.userId &&
        task.repeat === 'none' &&
        task.date === fromDate &&
        task.status !== 'COMPLETED' &&
        task.status !== 'CANCELLED' &&
        !task.completions?.[fromDate]
      ) {
        movedCount += 1;
        db.tasks[i] = {
          ...task,
          date: tomorrow,
          dueAt: task.time ? `${tomorrow}T${task.time}:00` : undefined,
          rolloverCount: (task.rolloverCount || 0) + 1,
          pendingDays: (task.pendingDays || 0) + 1,
          status: 'RESCHEDULED',
          updatedAt: nowIso,
        };
        db.events.push({
          id: nextEventId(db),
          taskId: task.id,
          organizationId: task.organizationId,
          actorId: session.userId,
          eventType: 'ROLLED_OVER',
          fromUserId: session.userId,
          toUserId: session.userId,
          reason: 'Moved from Daily Summary',
          metadata: { fromDate, toDate: tomorrow },
          createdAt: nowIso,
        });
      }
    }
    return { movedCount };
  });
}

export async function updatePreferencesForSession(
  session: SessionPayload,
  patch: Partial<Settings>,
): Promise<Settings> {
  if (isSupabaseConfigured()) {
    const ctx = await resolveSupabaseContext(session);
    const merged: Settings = { ...ctx.settings, ...patch };
    if (patch.name !== undefined && patch.name.trim()) {
      await supabaseRest(`users?id=eq.${encodeURIComponent(session.userId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: patch.name.trim().slice(0, 80) }),
      });
    }
    await supabaseRest('user_preferences', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify({
        user_id: session.userId,
        theme: merged.theme,
        task_reminders: merged.taskReminders,
        smart_reminders: merged.smartReminders,
        reminder_interval_min: merged.reminderIntervalMin,
        motivation_enabled: merged.motivationEnabled,
        motivation_style: merged.motivationStyle,
        motivation_frequency: merged.motivationFrequency,
        quiet_start: merged.quietStart,
        quiet_end: merged.quietEnd,
        evening_review_hour: merged.eveningReviewHour,
        updated_at: new Date().toISOString(),
      }),
    });
    return merged;
  }

  return mutateLocalDb((db) => {
    const existing = db.preferences[session.userId] || { ...DEFAULT_SETTINGS };
    const merged: Settings = { ...existing, ...patch };
    db.preferences[session.userId] = merged;
    if (patch.name !== undefined && patch.name.trim()) {
      const user = db.users.find((u) => u.id === session.userId);
      if (user) user.name = patch.name.trim().slice(0, 80);
    }
    return merged;
  });
}

export async function markNotificationsReadForSession(
  session: SessionPayload,
  notificationIds?: string[],
): Promise<void> {
  if (isSupabaseConfigured()) {
    if (notificationIds?.length) {
      await supabaseRest(
        `notifications_inbox?user_id=eq.${encodeURIComponent(session.userId)}&id=in.(${notificationIds.map(encodeURIComponent).join(',')})`,
        { method: 'PATCH', body: JSON.stringify({ read: true }) },
      );
    } else {
      await supabaseRest(
        `notifications_inbox?user_id=eq.${encodeURIComponent(session.userId)}`,
        { method: 'PATCH', body: JSON.stringify({ read: true }) },
      );
    }
    return;
  }

  await mutateLocalDb((db) => {
    for (const n of db.notifications) {
      if (n.userId !== session.userId) continue;
      if (!notificationIds || notificationIds.includes(n.id)) {
        n.read = true;
      }
    }
  });
}

export async function adminUpsertOrgMember(session: SessionPayload, payload: MemberInput): Promise<User> {
  if (isSupabaseConfigured()) {
    const ctx = await resolveSupabaseContext(session);
    requireCompanyAdmin(ctx.currentUser, session.organizationId);
    const permissions = validateMemberInput(payload, ctx.users, ctx.teams, session.organizationId);
    if (payload.userId) {
      const rows = await supabaseRest<Record<string, unknown>[]>(
        `users?id=eq.${encodeURIComponent(payload.userId)}&organization_id=eq.${encodeURIComponent(session.organizationId)}`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            name: payload.name.trim().slice(0, 80), role: payload.role,
            job_title: payload.jobTitle.trim(), department: payload.department.trim(),
            team_id: payload.teamId, manager_id: payload.managerId, permissions,
          }),
        });
      return mapSqlUser(rows[0]);
    }
    const email = payload.email.trim().toLowerCase();
    const duplicates = await supabaseRest<Record<string, unknown>[]>(`users?email=eq.${encodeURIComponent(email)}&select=id`);
    if (duplicates.length) throw new DomainError('An account with this email already exists.', 409);
    const authUser = await supabaseAuthSignUp(email, payload.password!);
    const rows = await supabaseRest<Record<string, unknown>[]>('users', {
      method: 'POST', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        auth_user_id: authUser.id, organization_id: session.organizationId,
        team_id: payload.teamId, name: payload.name.trim().slice(0, 80), email,
        role: payload.role, job_title: payload.jobTitle.trim() || 'Team Member',
        department: payload.department.trim() || 'General', manager_id: payload.managerId, permissions,
      }),
    });
    return mapSqlUser(rows[0]);
  }

  return mutateLocalDb((db) => {
    const actor = db.users.find((u) => u.id === session.userId);
    requireCompanyAdmin(actor, session.organizationId);
    const orgUsers = db.users.filter((u) => u.organizationId === session.organizationId).map(stripPassword);
    const permissions = validateMemberInput(payload, orgUsers, db.teams, session.organizationId);
    if (payload.userId) {
      const target = db.users.find((u) => u.id === payload.userId && u.organizationId === session.organizationId)!;
      Object.assign(target, {
        name: payload.name.trim().slice(0, 80), role: payload.role,
        jobTitle: payload.jobTitle.trim() || 'Team Member', department: payload.department.trim() || 'General',
        teamId: payload.teamId, managerId: payload.managerId, permissions,
      });
      return stripPassword(target);
    }
    const email = payload.email.trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === email)) throw new DomainError('An account with this email already exists.', 409);
    const id = nextUserId(db);
    const created = {
      id, organizationId: session.organizationId, teamId: payload.teamId,
      name: payload.name.trim().slice(0, 80), email, role: payload.role,
      jobTitle: payload.jobTitle.trim() || 'Team Member', department: payload.department.trim() || 'General',
      managerId: payload.managerId, permissions,
      passwordHash: hashPassword(payload.password!), createdAt: new Date().toISOString(),
    };
    db.users.push(created);
    db.preferences[id] = { ...DEFAULT_SETTINGS, name: created.name };
    return stripPassword(created);
  });
}

export async function adminCreateTeam(session: SessionPayload, payload: {
  teamId?: string; name: string; department: string; managerId: string | null;
}): Promise<Team> {
  const cleanName = payload.name?.trim().slice(0, 120);
  if (!cleanName) throw new DomainError('Team name is required.');
  if (isSupabaseConfigured()) {
    const ctx = await resolveSupabaseContext(session);
    requireCompanyAdmin(ctx.currentUser, session.organizationId);
    validateCompanyLinks(ctx.users, ctx.teams, session.organizationId, payload.teamId || null, payload.managerId);
    const rows = await supabaseRest<Record<string, unknown>[]>(
      payload.teamId ? `teams?id=eq.${encodeURIComponent(payload.teamId)}&organization_id=eq.${encodeURIComponent(session.organizationId)}` : 'teams', {
        method: payload.teamId ? 'PATCH' : 'POST', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ organization_id: session.organizationId, name: cleanName, department: payload.department.trim() || 'General', manager_id: payload.managerId }),
      });
    return mapSqlTeam(rows[0]);
  }
  return mutateLocalDb((db) => {
    requireCompanyAdmin(db.users.find((u) => u.id === session.userId), session.organizationId);
    validateCompanyLinks(db.users.filter((u) => u.organizationId === session.organizationId), db.teams, session.organizationId, payload.teamId || null, payload.managerId);
    if (payload.teamId) {
      const team = db.teams.find((t) => t.id === payload.teamId && t.organizationId === session.organizationId)!;
      Object.assign(team, { name: cleanName, department: payload.department.trim() || 'General', managerId: payload.managerId });
      return team;
    }
    const team: Team = {
      id: `team_${crypto.randomUUID().slice(0, 8)}`, organizationId: session.organizationId,
      name: cleanName, department: payload.department.trim() || 'General',
      managerId: payload.managerId, createdAt: new Date().toISOString(),
    };
    db.teams.push(team);
    return team;
  });
}

export async function savePushSubscription(
  session: SessionPayload,
  payload: {
    platform?: 'web' | 'ios' | 'android';
    endpoint?: string;
    keys?: Record<string, string>;
    deviceToken?: string;
  },
) {
  let normalizedEndpoint: string;
  let normalizedPlatform: 'web' | 'ios' | 'android' = payload.platform || 'web';
  let normalizedKeys: Record<string, string> | undefined;
  let normalizedToken: string | undefined;

  if (typeof payload.deviceToken === 'string') {
    const valid = validateFcmDevice(payload.deviceToken);
    normalizedEndpoint = valid.endpoint;
    normalizedToken = valid.deviceToken;
    normalizedPlatform = 'android';
  } else {
    const valid = validatePushDevice(payload.endpoint, payload.keys);
    normalizedEndpoint = valid.endpoint;
    normalizedKeys = valid.keys;
  }

  // Resolve the caller from the server session before binding a device.
  await getWorkspaceSnapshot(session);
  if (isSupabaseConfigured()) {
    await supabaseRest('push_subscriptions?on_conflict=endpoint', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify({
        user_id: session.userId,
        platform: normalizedPlatform,
        endpoint: normalizedEndpoint,
        p256dh: normalizedKeys?.p256dh || null,
        auth_secret: normalizedKeys?.auth || null,
        device_token: normalizedToken || null,
      }),
    });
    return;
  }

  await mutateLocalDb((db) => {
    const existing = db.pushSubscriptions.find(
      (s) => s.endpoint === normalizedEndpoint,
    );
    if (existing) {
      existing.userId = session.userId;
      existing.platform = normalizedPlatform;
      existing.keys = normalizedKeys;
      existing.deviceToken = normalizedToken;
    } else {
      db.pushSubscriptions.push({
        id: `push_${crypto.randomUUID().slice(0, 8)}`,
        userId: session.userId,
        platform: normalizedPlatform,
        endpoint: normalizedEndpoint,
        keys: normalizedKeys,
        deviceToken: normalizedToken,
        createdAt: new Date().toISOString(),
      });
    }
  });
}
