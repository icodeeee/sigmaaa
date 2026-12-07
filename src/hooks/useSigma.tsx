'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { connectBackgroundPush, disconnectBackgroundPush, type PushConnection } from '@/services/backgroundPush';
import { clearNativeAlarms, syncNativeAlarms } from '@/services/nativeAlarms';
import { playAlarmRing, playCompletionChime } from '@/lib/alarmSound';
import { ApiError, apiFetch, setStoredBearerToken } from '@/lib/api';
import {
  buildExport,
  loadPersistedState,
  parseImport,
  persistAll,
  persistMeta,
  persistSettings,
  persistTasks,
} from '@/lib/db';
import type { ExportPayload, ImportResult } from '@/lib/db';
import { todayKey } from '@/lib/date';
import { planNotifications } from '@/lib/reminders';
import {
  currentStreak,
  isCompleted,
  makeTaskId,
  toggleFocus,
  MAX_FOCUS,
} from '@/lib/tasks';
import type { TimeSlotSuggestion } from '@/lib/scheduling';
import type {
  AppMeta,
  Organization,
  Settings,
  Task,
  TaskComment,
  TaskDraft,
  TaskEvent,
  Team,
  TeamNotification,
  ToastTone,
  User,
  UserPermissions,
  UserRole,
  WorkspaceSnapshot,
} from '@/lib/types';
import { DEFAULT_META, DEFAULT_SETTINGS } from '@/lib/types';
import {
  isStandalone,
  isIOS,
  isNativeAndroid,
  motivationNotification,
  notificationPermission,
  requestAppNotificationPermission,
  resolveNotificationPermission,
  showLocalNotification,
  taskNotification,
} from '@/services/notifications';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

export interface ConflictErrorDetails {
  message: string;
  conflictingTasks: Array<{ id: string; title: string; time?: string }>;
  suggestedSlots: TimeSlotSuggestion[];
}

export interface MutationResult {
  ok: boolean;
  task?: Task;
  conflict?: ConflictErrorDetails;
  error?: string;
}

interface AuthResponsePayload {
  token: string;
  user: User;
  organization: Organization;
}

interface SigmaContextValue {
  ready: boolean;
  authenticated: boolean;
  mode: 'local' | 'supabase';
  organization: Organization | null;
  currentUser: User | null;
  users: User[];
  teams: Team[];
  tasks: Task[];
  myTasks: Task[];
  events: TaskEvent[];
  comments: TaskComment[];
  notifications: TeamNotification[];
  unreadCount: number;
  demoDirectory: { enabled: boolean; users: User[] };
  settings: Settings;
  meta: AppMeta;
  permission: NotificationPermission | 'unsupported';
  installed: boolean;
  pushConnection: PushConnection;
  focusToday: string[];
  streak: number;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    organizationName?: string;
    inviteCode?: string;
    jobTitle?: string;
    department?: string;
  }) => Promise<void>;
  switchDemoUser: (userId: string) => Promise<void>;
  logout: () => Promise<void>;
  createTask: (draft: TaskDraft) => Promise<MutationResult>;
  performTaskAction: (
    taskId: string,
    payload: Record<string, unknown>,
    options?: { silent?: boolean; toastMessage?: string },
  ) => Promise<MutationResult>;
  toggleComplete: (id: string, key: string) => Promise<void>;
  snoozeTask: (id: string, key: string, minutes: number) => Promise<void>;
  addComment: (taskId: string, body: string) => Promise<boolean>;
  moveUnfinishedToTomorrow: (key: string) => Promise<number>;
  markNotificationsRead: (ids?: string[]) => Promise<void>;
  upsertMember: (payload: {
    userId?: string;
    name: string;
    email: string;
    password?: string;
    role: UserRole;
    jobTitle: string;
    department: string;
    teamId: string | null;
    managerId: string | null;
    permissions?: Partial<UserPermissions>;
  }) => Promise<User | null>;
  createTeam: (payload: {
    teamId?: string;
    name: string;
    department?: string;
    managerId?: string | null;
  }) => Promise<boolean>;
  updateSettings: (patch: Partial<Settings>) => void;
  dismissReview: (key: string) => void;
  setFocusForDate: (key: string, ids: string[]) => void;
  toggleFocusTask: (key: string, id: string) => void;
  importBackup: (raw: string) => Promise<ImportResult>;
  exportData: () => ExportPayload;
  dismissInstallTip: () => void;
  enableNotifications: (options?: {
    silent?: boolean;
  }) => Promise<NotificationPermission | 'unsupported'>;
  refresh: () => Promise<void>;
  toast: (message: string, tone?: ToastTone) => void;
}

const SigmaContext = createContext<SigmaContextValue | null>(null);
const BROADCAST_KEY = 'sigma:sync';

export function triggerHaptic(pattern: number | number[] = 12) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Not supported on this browser/device.
  }
}

export function SigmaProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [mode, setMode] = useState<'local' | 'supabase'>('local');
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [events, setEvents] = useState<TaskEvent[]>([]);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [notifications, setNotifications] = useState<TeamNotification[]>([]);
  const [demoDirectory, setDemoDirectory] = useState<{
    enabled: boolean;
    users: User[];
  }>({ enabled: false, users: [] });
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [meta, setMeta] = useState<AppMeta>(DEFAULT_META);
  const [permission, setPermission] = useState<
    NotificationPermission | 'unsupported'
  >('default');
  const [pushConnection, setPushConnection] = useState<PushConnection>({state: 'checking', message: 'Checking background notifications…'});
  const pushActiveRef = useRef(false);
  const [installed, setInstalled] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const tasksRef = useRef<Task[]>([]);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  const metaRef = useRef<AppMeta>(DEFAULT_META);
  const currentUserRef = useRef<User | null>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const firstSyncDoneRef = useRef(false);
  const toastIdRef = useRef(0);
  const clientIdRef = useRef('');
  const channelRef = useRef<BroadcastChannel | null>(null);
  const mountedRef = useRef(true);

  const toast = useCallback((message: string, tone: ToastTone = 'default') => {
    const id = ++toastIdRef.current;
    setToasts([{ id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3000);
  }, []);

  const broadcast = useCallback(() => {
    try {
      channelRef.current?.postMessage({
        type: 'sigma:sync',
        source: clientIdRef.current,
      });
    } catch {
      // ignore
    }
  }, []);

  const applySnapshot = useCallback(
    (snap: WorkspaceSnapshot) => {
      setMode(snap.mode);
      setOrganization(snap.organization);
      setCurrentUser(snap.currentUser);
      currentUserRef.current = snap.currentUser;
      setUsers(snap.users);
      setTeams(snap.teams);
      setTasks(snap.tasks);
      tasksRef.current = snap.tasks;
      setEvents(snap.events);
      setComments(snap.comments);
      setNotifications(snap.notifications);
      setSettings(snap.settings);
      settingsRef.current = snap.settings;
      setAuthenticated(true);

      // Surface newly arrived unread team notifications (assignments, completions, reminders)
      if (firstSyncDoneRef.current) {
        const taskById = new Map(snap.tasks.map((t) => [t.id, t]));
        for (const n of snap.notifications) {
          if (!n.read && !seenNotifIdsRef.current.has(n.id)) {
            seenNotifIdsRef.current.add(n.id);
            const related = n.taskId ? taskById.get(n.taskId) : undefined;
            const relatedDone = related && (related.status === 'COMPLETED' || related.status === 'CANCELLED');
            if ((n.kind === 'assigned' || n.kind === 'delegated') && !relatedDone) {
              playAlarmRing();
              toast(`${n.title}: ${n.body}`);
            } else if (n.kind === 'completed') {
              playCompletionChime();
              toast(`${n.title}: ${n.body}`, 'success');
            }
            if (!isNativeAndroid() && notificationPermission() === 'granted' && !pushActiveRef.current) {
              if ((n.kind === 'assigned' || n.kind === 'delegated') && relatedDone) continue;
              void showLocalNotification(n.title, {
                body: n.body,
                tag: `sigma-team-${n.id}`,
                data: { taskId: n.taskId, url: n.taskId ? `/?task=${n.taskId}` : '/' },
              });
            }
          }
        }
      } else {
        for (const n of snap.notifications) {
          seenNotifIdsRef.current.add(n.id);
        }
        firstSyncDoneRef.current = true;
      }

      void persistAll({
        tasks: snap.tasks,
        settings: snap.settings,
        meta: { ...metaRef.current, onboardingComplete: true },
      }).catch(() => undefined);
    },
    [toast],
  );

  const refresh = useCallback(async () => {
    try {
      const snap = await apiFetch<WorkspaceSnapshot>('/api/workspace');
      if (!mountedRef.current) return;
      applySnapshot(snap);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        if (!mountedRef.current) return;
        setAuthenticated(false);
        setCurrentUser(null);
        currentUserRef.current = null;
      }
    }
  }, [applySnapshot]);

  const loadDemoDir = useCallback(async () => {
    try {
      const dir = await apiFetch<{ enabled: boolean; users: User[] }>(
        '/api/auth/demo',
      );
      if (mountedRef.current) setDemoDirectory(dir);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    clientIdRef.current = makeTaskId();

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(BROADCAST_KEY);
      channel.onmessage = (event: MessageEvent) => {
        if (event.data?.source !== clientIdRef.current) {
          void refresh();
        }
      };
      channelRef.current = channel;
    } catch {
      channelRef.current = null;
    }

    (async () => {
      try {
        const persisted = await loadPersistedState();
        if (mountedRef.current) {
          setMeta(persisted.meta);
          metaRef.current = persisted.meta;
          setSettings(persisted.settings);
          settingsRef.current = persisted.settings;
          if (persisted.tasks.length) {
            setTasks(persisted.tasks);
            tasksRef.current = persisted.tasks;
          }
        }
      } catch {
        // ignore offline read errors
      }

      const [, , initialPermission] = await Promise.all([
        refresh(),
        loadDemoDir(),
        resolveNotificationPermission(),
      ]);
      if (mountedRef.current) {
        setPermission(initialPermission);
        setInstalled(isStandalone() || isNativeAndroid());
        setReady(true);
      }
    })();

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      void resolveNotificationPermission().then((next) => {
        if (mountedRef.current) setPermission(next);
      });
      setInstalled(isStandalone() || isNativeAndroid());
      void refresh();
    };
    const onPushReceived = () => {
      void refresh();
    };

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('sigma:push-received', onPushReceived);
    return () => {
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('sigma:push-received', onPushReceived);
      channel?.close();
      channelRef.current = null;
    };
  }, [loadDemoDir, refresh]);

  // Background polling for real-time team updates when open
  useEffect(() => {
    if (!ready || !authenticated) return;
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    }, 15_000);
    return () => window.clearInterval(poll);
  }, [authenticated, ready, refresh]);

  // Theme application
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      const dark =
        settings.theme === 'dark' ||
        (settings.theme === 'system' && media.matches);
      root.classList.toggle('dark', dark);
      root.style.colorScheme = dark ? 'dark' : 'light';
      const color = dark ? '#0B0B0C' : '#F6F6F3';
      document
        .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
        .forEach((tag) => tag.setAttribute('content', color));
      try {
        localStorage.setItem('sigma-theme', settings.theme);
      } catch {
        // ignore
      }
    };

    apply();
    if (settings.theme === 'system') {
      media.addEventListener?.('change', apply);
      return () => media.removeEventListener?.('change', apply);
    }
    return undefined;
  }, [settings.theme]);

  const saveMeta = useCallback(
    (next: AppMeta) => {
      metaRef.current = next;
      setMeta(next);
      void persistMeta(next).catch(() => undefined);
    },
    [],
  );

  // Reminder + motivation loop
  const notificationTick = useCallback(async () => {
    if (!ready || !authenticated || !currentUserRef.current) return;

    if (pushConnection.state === 'checking') return;
    const result = planNotifications({
      tasks: tasksRef.current,
      settings: isNativeAndroid() ? {...settingsRef.current, taskReminders: false} : settingsRef.current,
      meta: metaRef.current,
      currentUserId: currentUserRef.current.id,
      permission: isNativeAndroid() ? permission : notificationPermission(),
    });

    if (result.tasksChanged) {
      tasksRef.current = result.tasks;
      setTasks(result.tasks);
      void persistTasks(result.tasks).catch(() => undefined);
    }
    if (result.metaChanged) saveMeta(result.meta);

    if (result.jobs.length) {
      playAlarmRing();
      await Promise.allSettled(
        result.jobs.map((job) => {
          const payload = taskNotification(
            job.task,
            job.dateKey,
            job.followUp,
            job.slot,
            job.startsInMin,
          );
          if (isNativeAndroid()) {
            toast(`${payload.title} — ${payload.options.body || ''}`);
            return Promise.resolve(true);
          }
          return showLocalNotification(payload.title, payload.options);
        }),
      );
    }

    if (result.motivation) {
      const payload = motivationNotification(
        result.motivation.quote,
        result.motivation.pendingCount,
      );
      await showLocalNotification(payload.title, payload.options);
    }
  }, [authenticated, permission, pushConnection.state, ready, saveMeta, toast]);

  useEffect(() => {
    if (!ready || !authenticated || !currentUser) return;
    void syncNativeAlarms({
      tasks,
      settings,
      userId: currentUser.id,
      permission,
    });
  }, [authenticated, currentUser, permission, ready, settings, tasks]);

  useEffect(() => {
    if (!ready || !authenticated) return;
    void notificationTick();
    const interval = window.setInterval(() => {
      void notificationTick();
    }, 20_000);
    return () => window.clearInterval(interval);
  }, [authenticated, notificationTick, ready]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiFetch<AuthResponsePayload>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setStoredBearerToken(res.token);
      firstSyncDoneRef.current = false;
      applySnapshot(await apiFetch<WorkspaceSnapshot>('/api/workspace'));
      toast(`Welcome back, ${res.user.name.split(' ')[0]}`, 'success');
    },
    [applySnapshot, toast],
  );

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      organizationName?: string;
      inviteCode?: string;
      jobTitle?: string;
      department?: string;
    }) => {
      const res = await apiFetch<AuthResponsePayload>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setStoredBearerToken(res.token);
      firstSyncDoneRef.current = false;
      applySnapshot(await apiFetch<WorkspaceSnapshot>('/api/workspace'));
      toast(`Joined ${res.organization.name} (${res.user.id})`, 'success');
    },
    [applySnapshot, toast],
  );

  const switchDemoUser = useCallback(
    async (userId: string) => {
      await disconnectBackgroundPush().catch(() => undefined);
      await clearNativeAlarms().catch(() => undefined);
      pushActiveRef.current = false;
      const res = await apiFetch<AuthResponsePayload>('/api/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      setStoredBearerToken(res.token);
      firstSyncDoneRef.current = false;
      await refresh();
      toast(`Signed in as ${res.user.name} · ${res.user.id}`);
    },
    [refresh, toast],
  );

  const logout = useCallback(async () => {
    await disconnectBackgroundPush().catch(() => undefined);
    await clearNativeAlarms().catch(() => undefined);
    pushActiveRef.current = false;
    setPushConnection({state: 'off', message: 'Sign in to connect notifications.'});
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setStoredBearerToken(null);
    setAuthenticated(false);
    setCurrentUser(null);
    currentUserRef.current = null;
    setTasks([]);
    tasksRef.current = [];
    setEvents([]);
    setComments([]);
    setNotifications([]);
    firstSyncDoneRef.current = false;
    toast('Signed out');
  }, [toast]);

  const createTask = useCallback(
    async (draft: TaskDraft): Promise<MutationResult> => {
      try {
        const res = await apiFetch<{ task: Task; events: TaskEvent[] }>(
          '/api/tasks',
          {
            method: 'POST',
            body: JSON.stringify(draft),
          },
        );
        await refresh();
        broadcast();
        triggerHaptic(12);
        const assignedOther =
          res.task.currentOwner !== currentUserRef.current?.id;
        toast(
          assignedOther ? `Assigned (${res.task.id})` : `Task created (${res.task.id})`,
          'success',
        );
        return { ok: true, task: res.task };
      } catch (error) {
        if (error instanceof ApiError && error.code === 'SCHEDULE_CONFLICT') {
          return {
            ok: false,
            error: error.message,
            conflict: {
              message: error.message,
              conflictingTasks:
                (error.details?.conflictingTasks as ConflictErrorDetails['conflictingTasks']) ||
                [],
              suggestedSlots:
                (error.details?.suggestedSlots as TimeSlotSuggestion[]) || [],
            },
          };
        }
        const msg =
          error instanceof Error ? error.message : 'Could not create task.';
        toast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [broadcast, refresh, toast],
  );

  const performTaskAction = useCallback(
    async (
      taskId: string,
      payload: Record<string, unknown>,
      options?: { silent?: boolean; toastMessage?: string },
    ): Promise<MutationResult> => {
      try {
        const res = await apiFetch<{ task: Task; events: TaskEvent[] }>(
          `/api/tasks/${encodeURIComponent(taskId)}/action`,
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
        );
        await refresh();
        broadcast();
        if (!options?.silent && options?.toastMessage) {
          toast(options.toastMessage, 'success');
        }
        return { ok: true, task: res.task };
      } catch (error) {
        if (error instanceof ApiError && error.code === 'SCHEDULE_CONFLICT') {
          return {
            ok: false,
            error: error.message,
            conflict: {
              message: error.message,
              conflictingTasks:
                (error.details?.conflictingTasks as ConflictErrorDetails['conflictingTasks']) ||
                [],
              suggestedSlots:
                (error.details?.suggestedSlots as TimeSlotSuggestion[]) || [],
            },
          };
        }
        const msg = error instanceof Error ? error.message : 'Action failed.';
        if (!options?.silent) toast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [broadcast, refresh, toast],
  );

  const toggleComplete = useCallback(
    async (id: string, key: string) => {
      const target = tasksRef.current.find((t) => t.id === id);
      if (!target) return;
      const done = isCompleted(target, key);
      triggerHaptic(done ? 5 : 15);
      await performTaskAction(
        id,
        { action: done ? 'UNCOMPLETE' : 'COMPLETE', dateKey: key },
        {
          toastMessage: done ? 'Task reopened' : 'Task completed',
        },
      );
    },
    [performTaskAction],
  );

  const snoozeTask = useCallback(
    async (id: string, _key: string, minutes: number) => {
      await performTaskAction(
        id,
        { action: 'SNOOZE', minutes },
        { toastMessage: `Snoozed for ${minutes} min` },
      );
    },
    [performTaskAction],
  );

  const addComment = useCallback(
    async (taskId: string, body: string): Promise<boolean> => {
      try {
        await apiFetch(`/api/tasks/${encodeURIComponent(taskId)}/comments`, {
          method: 'POST',
          body: JSON.stringify({ body }),
        });
        await refresh();
        broadcast();
        return true;
      } catch (error) {
        toast(
          error instanceof Error ? error.message : 'Could not post comment.',
          'error',
        );
        return false;
      }
    },
    [broadcast, refresh, toast],
  );

  const moveUnfinishedToTomorrow = useCallback(
    async (key: string) => {
      try {
        const res = await apiFetch<{ movedCount: number }>('/api/rollover', {
          method: 'POST',
          body: JSON.stringify({ mode: 'tomorrow', fromDate: key }),
        });
        await refresh();
        if (res.movedCount > 0) {
          toast(
            res.movedCount === 1
              ? 'Moved to tomorrow'
              : `${res.movedCount} tasks moved to tomorrow`,
            'success',
          );
        }
        return res.movedCount;
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Move failed', 'error');
        return 0;
      }
    },
    [refresh, toast],
  );

  const markNotificationsRead = useCallback(
    async (ids?: string[]) => {
      setNotifications((prev) =>
        prev.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)),
      );
      await apiFetch('/api/notifications', {
        method: 'POST',
        body: JSON.stringify({ type: 'read', notificationIds: ids }),
      }).catch(() => undefined);
    },
    [],
  );

  const upsertMember = useCallback(
    async (payload: {
      userId?: string;
      name: string;
      email: string;
      password?: string;
      role: UserRole;
      jobTitle: string;
      department: string;
      teamId: string | null;
      managerId: string | null;
      permissions?: Partial<UserPermissions>;
    }) => {
      try {
        const result = await apiFetch<{ user: User }>('/api/org', {
          method: 'POST',
          body: JSON.stringify({ kind: 'member', ...payload }),
        });
        await refresh();
        toast(payload.userId ? 'Member updated' : 'Member added', 'success');
        return result.user;
      } catch (error) {
        toast(
          error instanceof Error ? error.message : 'Could not save member.',
          'error',
        );
        return null;
      }
    },
    [refresh, toast],
  );

  const createTeam = useCallback(
    async (payload: {
      teamId?: string;
      name: string;
      department?: string;
      managerId?: string | null;
    }) => {
      try {
        await apiFetch('/api/org', {
          method: 'POST',
          body: JSON.stringify({ kind: 'team', ...payload }),
        });
        await refresh();
        toast(payload.teamId ? 'Team updated' : 'Team created', 'success');
        return true;
      } catch (error) {
        toast(
          error instanceof Error ? error.message : 'Could not create team.',
          'error',
        );
        return false;
      }
    },
    [refresh, toast],
  );

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      if (
        patch.motivationEnabled === true &&
        !settingsRef.current.motivationEnabled
      ) {
        saveMeta({ ...metaRef.current, lastMotivationAt: Date.now() });
      }
      const next = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      setSettings(next);
      void persistSettings(next).catch(() => undefined);
      void apiFetch('/api/preferences', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      })
        .then(() => {
          if (patch.name && currentUserRef.current) {
            void refresh();
          }
        })
        .catch(() => undefined);
    },
    [refresh, saveMeta],
  );

  const dismissReview = useCallback(
    (key: string) => {
      saveMeta({
        ...metaRef.current,
        reviewDismissed: { ...metaRef.current.reviewDismissed, [key]: true },
      });
    },
    [saveMeta],
  );

  const setFocusForDate = useCallback(
    (key: string, ids: string[]) => {
      const unique = Array.from(new Set(ids)).slice(0, MAX_FOCUS);
      saveMeta({
        ...metaRef.current,
        focusByDate: { ...metaRef.current.focusByDate, [key]: unique },
      });
    },
    [saveMeta],
  );

  const toggleFocusTask = useCallback(
    (key: string, id: string) => {
      const current = metaRef.current.focusByDate[key] || [];
      const next = toggleFocus(current, id);
      if (current.length >= MAX_FOCUS && !current.includes(id)) {
        toast('Focus on three things at a time.');
        return;
      }
      setFocusForDate(key, next);
    },
    [setFocusForDate, toast],
  );

  const exportData = useCallback(
    () =>
      buildExport({
        tasks: tasksRef.current,
        settings: settingsRef.current,
        meta: metaRef.current,
      }),
    [],
  );

  const importBackup = useCallback(
    async (raw: string) => {
      const result = parseImport(raw);
      for (const task of result.tasks) {
        await apiFetch('/api/tasks', {
          method: 'POST',
          body: JSON.stringify({
            title: task.title,
            category: task.category,
            description: task.description,
            date: task.date,
            time: task.time,
            priority: task.priority,
            repeat: task.repeat,
            repeatEvery: task.repeatEvery,
            repeatUnit: task.repeatUnit,
            reminder: task.reminder,
            forceAssign: true,
          }),
        }).catch(() => undefined);
      }
      if (result.settings) updateSettings(result.settings);
      await refresh();
      toast(`Imported ${result.tasks.length} tasks`, 'success');
      return result;
    },
    [refresh, toast, updateSettings],
  );

  const dismissInstallTip = useCallback(() => {
    saveMeta({ ...metaRef.current, installTipDismissed: true });
  }, [saveMeta]);

  useEffect(() => {
    if (!authenticated || !currentUser) return;
    let cancelled = false;
    pushActiveRef.current = false;
    setPushConnection({state: 'checking', message: 'Checking background notifications…'});
    void connectBackgroundPush().then((connection) => {
      if (!cancelled) { setPushConnection(connection); pushActiveRef.current = connection.state === 'active'; }
    }).catch(() => { if (!cancelled) setPushConnection({state:'error', message:'Could not connect background notifications. Tap Enable notifications to retry.'}); });
    return () => { cancelled = true; pushActiveRef.current = false; };
  }, [authenticated, currentUser?.id, permission]);

  const enableNotifications = useCallback(
    async (options?: { silent?: boolean }) => {
      if (isIOS() && !isStandalone()) {
        setPushConnection({state:'needs-install', message:'Install SIGMA from Safari → Share → Add to Home Screen, then open it from the icon.'});
        if (!options?.silent) toast('Install SIGMA on your iPhone Home Screen first.');
        return notificationPermission();
      }
      // Permission is requested only from an explicit Enable action, never during task capture.
      const result = options?.silent
        ? await resolveNotificationPermission()
        : await requestAppNotificationPermission();
      setPermission(result);
      if (result === 'granted') {
        try {
          const connection = await connectBackgroundPush();
          setPushConnection(connection);
          pushActiveRef.current = connection.state === 'active';
          if (!options?.silent) toast(connection.state === 'active' ? 'Background notifications connected' : connection.message, connection.state === 'active' ? 'success' : 'default');
        } catch {
          setPushConnection({state:'error',message:'Could not connect background notifications. Please try again.'});
          if (!options?.silent) toast('Could not connect notifications. Please try again.', 'error');
        }
      } else if (!options?.silent) {
        toast(result === 'denied' ? 'Notifications are blocked. Change the permission in your device settings.' : result === 'unsupported' ? 'Notifications are not supported in this browser.' : 'Notifications were not enabled.', result === 'default' ? 'default' : 'error');
      }
      return result;
    },
    [toast],
  );

  const myTasks = useMemo(() => {
    if (!currentUser) return [];
    return tasks.filter((t) => t.currentOwner === currentUser.id);
  }, [currentUser, tasks]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const focusToday = useMemo(
    () => meta.focusByDate[todayKey()] || [],
    [meta.focusByDate],
  );
  const streak = useMemo(() => currentStreak(myTasks), [myTasks]);

  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)');
    const update = () => setInstalled(isStandalone());
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);

  const value = useMemo<SigmaContextValue>(
    () => ({
      ready,
      authenticated,
      mode,
      organization,
      currentUser,
      users,
      teams,
      tasks,
      myTasks,
      events,
      comments,
      notifications,
      unreadCount,
      demoDirectory,
      settings,
      meta,
      permission,
      installed,
      pushConnection,
      focusToday,
      streak,
      login,
      register,
      switchDemoUser,
      logout,
      createTask,
      performTaskAction,
      toggleComplete,
      snoozeTask,
      addComment,
      moveUnfinishedToTomorrow,
      markNotificationsRead,
      upsertMember,
      createTeam,
      updateSettings,
      dismissReview,
      setFocusForDate,
      toggleFocusTask,
      importBackup,
      exportData,
      dismissInstallTip,
      enableNotifications,
      refresh,
      toast,
    }),
    [
      ready,
      authenticated,
      mode,
      organization,
      currentUser,
      users,
      teams,
      tasks,
      myTasks,
      events,
      comments,
      notifications,
      unreadCount,
      demoDirectory,
      settings,
      meta,
      permission,
      installed,
      pushConnection,
      focusToday,
      streak,
      login,
      register,
      switchDemoUser,
      logout,
      createTask,
      performTaskAction,
      toggleComplete,
      snoozeTask,
      addComment,
      moveUnfinishedToTomorrow,
      markNotificationsRead,
      upsertMember,
      createTeam,
      updateSettings,
      dismissReview,
      setFocusForDate,
      toggleFocusTask,
      importBackup,
      exportData,
      dismissInstallTip,
      enableNotifications,
      refresh,
      toast,
    ],
  );

  return (
    <SigmaContext.Provider value={value}>
      {children}
      <ToastHost toasts={toasts} />
    </SigmaContext.Provider>
  );
}

function ToastHost({ toasts }: { toasts: ToastItem[] }) {
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-[120] flex flex-col items-center gap-2 px-4"
      style={{ paddingTop: 'calc(env(safe-area-inset-top) + 12px)' }}
      role="status"
      aria-live="polite"
    >
      {toasts.map((item) => (
        <div
          key={item.id}
          className={[
            'animate-toast-in rounded-full px-4 py-2.5 text-center text-[13px] font-medium shadow-lift backdrop-blur-xl',
            item.tone === 'error'
              ? 'bg-surface text-high ring-1 ring-high/30'
              : 'bg-ink text-canvas',
          ].join(' ')}
        >
          {item.message}
        </div>
      ))}
    </div>
  );
}

export function useSigma(): SigmaContextValue {
  const context = useContext(SigmaContext);
  if (!context) throw new Error('useSigma must be used inside SigmaProvider');
  return context;
}
