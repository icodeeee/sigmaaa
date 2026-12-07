export type TaskCategory = 'call' | 'meeting' | 'general';
export type Priority = 'high' | 'medium' | 'low';
export type Repeat = 'none' | 'daily' | 'weekdays' | 'weekly' | 'custom';
export type RepeatUnit = 'days' | 'weeks';
export type Theme = 'light' | 'dark' | 'system';
export type MotivationStyle =
  | 'tough'
  | 'calm'
  | 'discipline'
  | 'inspirational'
  | 'minimal';
export type MotivationFrequency = 'low' | 'medium' | 'high';

export type Tab = 'home' | 'tasks' | 'team' | 'history' | 'profile' | 'admin';

export type UserRole = 'admin' | 'manager' | 'lead' | 'member';

export type AssignmentScope =
  | 'all'
  | 'team_and_reports'
  | 'hierarchy_and_peers'
  | 'reports_only'
  | 'self_only';

export interface UserPermissions {
  canAssignScope: AssignmentScope;
  canDelegate: boolean;
  canEscalate: boolean;
  canViewTeamDashboard: boolean;
  canManageOrg: boolean;
  canCreateTasks: boolean;
}

export interface Organization {
  id: string;
  name: string;
  inviteCode: string;
  createdAt: string;
}

export interface Team {
  id: string;
  organizationId: string;
  name: string;
  department: string;
  managerId: string | null;
  createdAt: string;
}

export interface User {
  /** Permanent immutable SIGMA ID, e.g. SG-10482 */
  id: string;
  organizationId: string;
  teamId: string | null;
  name: string;
  email: string;
  phone?: string;
  profileImage?: string;
  role: UserRole;
  jobTitle: string;
  department: string;
  managerId: string | null;
  permissions: UserPermissions;
  createdAt: string;
}

export type TaskStatus =
  | 'CREATED'
  | 'ASSIGNED'
  | 'ACCEPTED'
  | 'IN_PROGRESS'
  | 'SNOOZED'
  | 'RESCHEDULED'
  | 'DELEGATED'
  | 'REJECTED'
  | 'ESCALATED'
  | 'OVERDUE'
  | 'COMPLETED'
  | 'CANCELLED';

export type TaskEventType =
  | 'CREATED'
  | 'ASSIGNED'
  | 'ACCEPTED'
  | 'IN_PROGRESS'
  | 'REJECTED'
  | 'DELEGATED'
  | 'RESCHEDULED'
  | 'SNOOZED'
  | 'ESCALATED'
  | 'COMPLETED'
  | 'MISSED'
  | 'ROLLED_OVER'
  | 'CANCELLED'
  | 'COMMENTED'
  | 'RECALLED';

export interface TaskEvent {
  /** Permanent immutable event ID, e.g. SG-E-000001 */
  id: string;
  taskId: string;
  organizationId: string;
  actorId: string;
  eventType: TaskEventType;
  fromUserId: string | null;
  toUserId: string | null;
  reason?: string;
  comment?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface TaskComment {
  id: string;
  taskId: string;
  organizationId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export type TeamNotificationKind =
  | 'assigned'
  | 'delegated'
  | 'accepted'
  | 'rejected'
  | 'overdue'
  | 'escalated'
  | 'completed'
  | 'comment'
  | 'rollover'
  | 'recalled';

export interface TeamNotification {
  id: string;
  organizationId: string;
  userId: string;
  taskId?: string;
  kind: TeamNotificationKind;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

/**
 * A SIGMA task retains one permanent ID (e.g. SG-T-000124) across every
 * delegation, reschedule, escalation, and next-day rollover.
 */
export interface Task {
  id: string;
  organizationId: string;
  title: string;
  /** Omitted means automatically detect the category from the title. */
  category?: TaskCategory;
  description?: string;
  /** Immutable creator user ID */
  createdBy: string;
  /** First person assigned when created */
  originalAssignee: string;
  /** Most recent assigner / delegator */
  assignedBy: string;
  /** Current owner responsible for execution */
  currentOwner: string;
  /** Ordered ownership chain of user IDs (preserves loops e.g. D → C → B → A → C) */
  chain: string[];
  priority: Priority;
  status: TaskStatus;
  /** Current due YYYY-MM-DD */
  date: string;
  /** Current due HH:MM (24h) */
  time?: string;
  dueAt?: string;
  /** Original deadline preserved forever */
  originalDate: string;
  originalTime?: string;
  originalDueAt?: string;
  /** Rollover tracking */
  rolloverCount: number;
  pendingDays: number;
  escalationCount: number;
  rejectionCount: number;
  lastRejectReason?: string;
  snoozedUntil?: string;
  parentTaskId?: string;
  repeat: Repeat;
  repeatEvery?: number;
  repeatUnit?: RepeatUnit;
  reminder: boolean;
  /** dateKey (YYYY-MM-DD) → ISO timestamp of completion. */
  completions: Record<string, string>;
  /** dateKey → timestamp when a reminder was last delivered. */
  reminded: Record<string, number>;
  /** dateKey → timestamp when the user snoozed the reminder until. */
  snoozed: Record<string, number>;
  /** dateKey → number of smart follow-ups already sent. */
  followUps: Record<string, number>;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  completedBy?: string;
  archived?: boolean;
}

export interface Settings {
  name: string;
  theme: Theme;
  taskReminders: boolean;
  smartReminders: boolean;
  reminderIntervalMin: number;
  motivationEnabled: boolean;
  motivationStyle: MotivationStyle;
  motivationFrequency: MotivationFrequency;
  /** Quiet hours, HH:MM 24h. Notifications are silenced in this window. */
  quietStart: string;
  quietEnd: string;
  /** Hour (0-23) from which the daily summary / evening review appears. */
  eveningReviewHour: number;
}

export interface AppMeta {
  onboardingComplete: boolean;
  /** dateKey → up to 3 task ids chosen as the day's focus. */
  focusByDate: Record<string, string[]>;
  /** dateKey → true when the evening review banner was dismissed. */
  reviewDismissed: Record<string, boolean>;
  /** dateKey → timestamps of delivered motivation nudges. */
  motivationLog: Record<string, number[]>;
  lastMotivationAt: number;
  /** One-time in-app install tip dismissal. */
  installTipDismissed: boolean;
  /** Last dateKey when automatic rollover ran for this user/org. */
  lastRolloverDate?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  name: '',
  theme: 'system',
  taskReminders: true,
  smartReminders: true,
  reminderIntervalMin: 30,
  motivationEnabled: false,
  motivationStyle: 'calm',
  motivationFrequency: 'low',
  quietStart: '22:00',
  quietEnd: '07:00',
  eveningReviewHour: 20,
};

export const DEFAULT_META: AppMeta = {
  onboardingComplete: false,
  focusByDate: {},
  reviewDismissed: {},
  motivationLog: {},
  lastMotivationAt: 0,
  installTipDismissed: false,
};

export const DEFAULT_PERMISSIONS_BY_ROLE: Record<UserRole, UserPermissions> = {
  admin: {
    canAssignScope: 'all',
    canDelegate: true,
    canEscalate: true,
    canViewTeamDashboard: true,
    canManageOrg: true,
    canCreateTasks: true,
  },
  manager: {
    canAssignScope: 'hierarchy_and_peers',
    canDelegate: true,
    canEscalate: true,
    canViewTeamDashboard: true,
    canManageOrg: false,
    canCreateTasks: true,
  },
  lead: {
    canAssignScope: 'hierarchy_and_peers',
    canDelegate: true,
    canEscalate: true,
    canViewTeamDashboard: true,
    canManageOrg: false,
    canCreateTasks: true,
  },
  member: {
    canAssignScope: 'hierarchy_and_peers',
    canDelegate: true,
    canEscalate: true,
    canViewTeamDashboard: false,
    canManageOrg: false,
    canCreateTasks: true,
  },
};

export interface TaskDraft {
  title: string;
  /** Omitted means automatically detect the category from the title. */
  category?: TaskCategory;
  description?: string;
  date: string;
  time?: string;
  priority: Priority;
  repeat: Repeat;
  repeatEvery?: number;
  repeatUnit?: RepeatUnit;
  reminder: boolean;
  assignTo?: string;
  forceAssign?: boolean;
}

export interface DayStats {
  total: number;
  done: number;
  percent: number;
}

export interface NotificationJob {
  task: Task;
  dateKey: string;
  followUp: boolean;
  slot?: 'pre10' | 'due' | 'followup' | 'pm1' | 'pm5';
  startsInMin?: number;
}

export type ToastTone = 'default' | 'success' | 'error';

export interface WorkspaceSnapshot {
  mode: 'local' | 'supabase';
  organization: Organization;
  currentUser: User;
  users: User[];
  teams: Team[];
  tasks: Task[];
  events: TaskEvent[];
  comments: TaskComment[];
  notifications: TeamNotification[];
  settings: Settings;
}
