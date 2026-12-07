import { isTaskCategory } from '@/lib/taskCategories';
import { DomainError } from './domain';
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
} from '@/lib/types';

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
}

function baseUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
}

function serviceHeaders(extra?: Record<string, string>): Record<string, string> {
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return {
    apikey: key,
    // Opaque sb_secret_* keys are exchanged at the Supabase gateway and must not be sent as Bearer JWTs.
    ...(!key.startsWith('sb_') ? { Authorization: `Bearer ${key}` } : {}),
    'Content-Type': 'application/json',
    ...extra,
  };
}

function anonHeaders(token?: string): Record<string, string> {
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  return {
    apikey: key,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    'Content-Type': 'application/json',
  };
}

export async function supabaseRest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${baseUrl()}/rest/v1/${path}`, {
    ...init,
    headers: {
      ...serviceHeaders(),
      ...(init.headers as Record<string, string> | undefined),
    },
    cache: 'no-store',
    signal: init.signal ?? AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    // Never return database responses or credentials to clients.
    console.error('[SIGMA database] REST request failed', res.status);
    throw new DomainError(
      res.status === 401 || res.status === 403
        ? 'The company database connection needs attention. Please contact your admin.'
        : 'The company database is temporarily unavailable. Please try again.',
      503, 'DATABASE_UNAVAILABLE',
    );
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : (undefined as T);
}

export async function supabaseAuthSignUp(email: string, password: string) {
  const res = await fetch(`${baseUrl()}/auth/v1/admin/users`, {
    method: 'POST',
    headers: serviceHeaders(),
    body: JSON.stringify({ email, password, email_confirm: true }),
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.msg || data.message || 'Could not create auth account');
  }
  return data as { id: string; email: string };
}

export async function supabaseAuthSignIn(email: string, password: string) {
  const res = await fetch(`${baseUrl()}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: anonHeaders(),
    body: JSON.stringify({ email, password }),
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok) {
    if (data.error_code === 'invalid_credentials' || (res.status === 400 && /invalid login credentials/i.test(data.error_description || data.msg || ''))) {
      throw new DomainError('Invalid ID or password.', 401, 'INVALID_CREDENTIALS');
    }
    throw new DomainError('Sign-in is temporarily unavailable. Please try again or contact your admin.', 503, 'AUTH_UNAVAILABLE');
  }
  return data as {
    access_token: string;
    user: { id: string; email: string };
  };
}

export async function supabaseGetAuthUser(accessToken: string) {
  const res = await fetch(`${baseUrl()}/auth/v1/user`, {
    headers: anonHeaders(accessToken),
    cache: 'no-store',
  });
  if (!res.ok) return null;
  return (await res.json()) as { id: string; email: string };
}

export function mapSqlUser(row: Record<string, unknown>): User {
  const role = (row.role as User['role']) || 'member';
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    teamId: row.team_id ? String(row.team_id) : null,
    name: String(row.name),
    email: String(row.email),
    phone: row.phone ? String(row.phone) : undefined,
    profileImage: row.profile_image ? String(row.profile_image) : undefined,
    role,
    jobTitle: String(row.job_title || 'Team Member'),
    department: String(row.department || 'General'),
    managerId: row.manager_id ? String(row.manager_id) : null,
    permissions:
      (row.permissions as User['permissions']) || DEFAULT_PERMISSIONS_BY_ROLE[role],
    createdAt: String(row.created_at),
  };
}

export function mapSqlOrg(row: Record<string, unknown>): Organization {
  return {
    id: String(row.id),
    name: String(row.name),
    inviteCode: String(row.invite_code),
    createdAt: String(row.created_at),
  };
}

export function mapSqlTeam(row: Record<string, unknown>): Team {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    name: String(row.name),
    department: String(row.department || 'General'),
    managerId: row.manager_id ? String(row.manager_id) : null,
    createdAt: String(row.created_at),
  };
}

export function mapSqlEvent(row: Record<string, unknown>): TaskEvent {
  return {
    id: String(row.id),
    taskId: String(row.task_id),
    organizationId: String(row.organization_id),
    actorId: String(row.actor_id),
    eventType: row.event_type as TaskEvent['eventType'],
    fromUserId: row.from_user_id ? String(row.from_user_id) : null,
    toUserId: row.to_user_id ? String(row.to_user_id) : null,
    reason: row.reason ? String(row.reason) : undefined,
    comment: row.comment ? String(row.comment) : undefined,
    metadata: (row.metadata as Record<string, unknown>) || undefined,
    createdAt: String(row.created_at),
  };
}

export function mapSqlTask(
  row: Record<string, unknown>,
  chain: string[],
): Task {
  const date = String(row.due_date);
  const time = row.due_time ? String(row.due_time) : undefined;
  const completedAt = row.completed_at ? String(row.completed_at) : undefined;
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    title: String(row.title),
    category: isTaskCategory(row.category) ? row.category : undefined,
    description: row.description ? String(row.description) : undefined,
    createdBy: String(row.created_by),
    originalAssignee: String(row.original_assignee),
    assignedBy: String(row.assigned_by),
    currentOwner: String(row.current_owner),
    chain: chain.length ? chain : [String(row.current_owner)],
    priority: (row.priority as Task['priority']) || 'medium',
    status: (row.status as Task['status']) || 'CREATED',
    date,
    time,
    dueAt: row.due_at ? String(row.due_at) : undefined,
    originalDate: String(row.original_date || date),
    originalTime: row.original_time ? String(row.original_time) : time,
    originalDueAt: row.original_due_at ? String(row.original_due_at) : undefined,
    rolloverCount: Number(row.rollover_count) || 0,
    pendingDays: Number(row.pending_days) || 0,
    escalationCount: Number(row.escalation_count) || 0,
    rejectionCount: Number(row.rejection_count) || 0,
    snoozedUntil: row.snoozed_until ? String(row.snoozed_until) : undefined,
    parentTaskId: row.parent_task_id ? String(row.parent_task_id) : undefined,
    repeat: (row.repeat as Task['repeat']) || 'none',
    repeatEvery: row.repeat_every ? Number(row.repeat_every) : undefined,
    repeatUnit: (row.repeat_unit as Task['repeatUnit']) || undefined,
    reminder: Boolean(row.reminder),
    completions: completedAt ? { [date]: completedAt } : {},
    reminded: {},
    snoozed: {},
    followUps: {},
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at || row.created_at),
    completedAt,
    completedBy: row.completed_by ? String(row.completed_by) : undefined,
  };
}

export function mapSqlComment(row: Record<string, unknown>): TaskComment {
  return {
    id: String(row.id),
    taskId: String(row.task_id),
    organizationId: String(row.organization_id),
    authorId: String(row.author_id),
    body: String(row.body),
    createdAt: String(row.created_at),
  };
}

export function mapSqlNotification(row: Record<string, unknown>): TeamNotification {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    userId: String(row.user_id),
    taskId: row.task_id ? String(row.task_id) : undefined,
    kind: row.kind as TeamNotification['kind'],
    title: String(row.title),
    body: String(row.body),
    read: Boolean(row.read),
    createdAt: String(row.created_at),
  };
}

export function mapSqlPreferences(
  row: Record<string, unknown> | undefined,
  fallbackName: string,
): Settings {
  if (!row) return { ...DEFAULT_SETTINGS, name: fallbackName };
  return {
    name: fallbackName,
    theme: (row.theme as Settings['theme']) || DEFAULT_SETTINGS.theme,
    taskReminders:
      typeof row.task_reminders === 'boolean'
        ? row.task_reminders
        : DEFAULT_SETTINGS.taskReminders,
    smartReminders:
      typeof row.smart_reminders === 'boolean'
        ? row.smart_reminders
        : DEFAULT_SETTINGS.smartReminders,
    reminderIntervalMin:
      Number(row.reminder_interval_min) || DEFAULT_SETTINGS.reminderIntervalMin,
    motivationEnabled:
      typeof row.motivation_enabled === 'boolean'
        ? row.motivation_enabled
        : DEFAULT_SETTINGS.motivationEnabled,
    motivationStyle:
      (row.motivation_style as Settings['motivationStyle']) ||
      DEFAULT_SETTINGS.motivationStyle,
    motivationFrequency:
      (row.motivation_frequency as Settings['motivationFrequency']) ||
      DEFAULT_SETTINGS.motivationFrequency,
    quietStart: String(row.quiet_start || DEFAULT_SETTINGS.quietStart),
    quietEnd: String(row.quiet_end || DEFAULT_SETTINGS.quietEnd),
    eveningReviewHour:
      Number(row.evening_review_hour) || DEFAULT_SETTINGS.eveningReviewHour,
  };
}
