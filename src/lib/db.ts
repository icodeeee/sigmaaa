import { isTaskCategory } from './taskCategories';
import { DEFAULT_META, DEFAULT_SETTINGS } from './types';
import type {
  AppMeta,
  MotivationFrequency,
  MotivationStyle,
  Priority,
  Repeat,
  RepeatUnit,
  Settings,
  Task,
  TaskStatus,
  Theme,
} from './types';

const TASK_STATUSES: TaskStatus[] = [
  'CREATED',
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
  'SNOOZED',
  'RESCHEDULED',
  'DELEGATED',
  'REJECTED',
  'ESCALATED',
  'OVERDUE',
  'COMPLETED',
  'CANCELLED',
];

const DB_NAME = 'sigma';
const DB_VERSION = 1;
const STORE = 'state';
const LS_PREFIX = 'sigma:';

export interface PersistedState {
  tasks: Task[];
  settings: Settings;
  meta: AppMeta;
}

type StorageMode = 'idb' | 'local' | 'memory';

let mode: StorageMode | null = null;
let memory: Record<string, unknown> = {};
let dbPromise: Promise<IDBDatabase> | null = null;

function hasWindow(): boolean {
  return typeof window !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  const created = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB error'));
    request.onblocked = () => reject(new Error('IndexedDB blocked'));
  }).catch((error) => {
    dbPromise = null;
    throw error;
  });

  dbPromise = created;
  return created;
}

async function resolveMode(): Promise<StorageMode> {
  if (mode) return mode;
  if (!hasWindow()) {
    mode = 'memory';
    return mode;
  }
  try {
    await openDb();
    mode = 'idb';
  } catch {
    try {
      const probe = `${LS_PREFIX}probe`;
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      mode = 'local';
    } catch {
      mode = 'memory';
    }
  }
  return mode;
}

function lsRead<T>(key: string): T | null {
  if (!hasWindow()) return null;
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function lsWrite(key: string, value: unknown): void {
  if (!hasWindow()) return;
  try {
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage can be full or disabled. The in-memory copy still works.
  }
}

async function rawGet<T>(key: string): Promise<T | null> {
  const currentMode = await resolveMode();
  if (currentMode === 'idb') {
    try {
      const db = await openDb();
      return await new Promise<T | null>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const request = tx.objectStore(STORE).get(key);
        request.onsuccess = () => resolve((request.result as T) ?? null);
        request.onerror = () => reject(request.error);
      });
    } catch {
      return lsRead<T>(key);
    }
  }
  if (currentMode === 'local') return lsRead<T>(key);
  return (memory[key] as T) ?? null;
}

async function rawSet(key: string, value: unknown): Promise<void> {
  const currentMode = await resolveMode();
  if (currentMode === 'idb') {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch {
      lsWrite(key, value);
      return;
    }
  }
  if (currentMode === 'local') {
    lsWrite(key, value);
    return;
  }
  memory[key] = value;
}

async function rawDeleteAll(): Promise<void> {
  const currentMode = await resolveMode();
  if (currentMode === 'idb') {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // fall through to local cleanup
    }
  }
  if (hasWindow()) {
    for (const key of ['tasks', 'settings', 'meta']) {
      try {
        localStorage.removeItem(LS_PREFIX + key);
      } catch {
        // ignore
      }
    }
  }
  memory = {};
}

/* ------------------------------------------------------------------ */
/* Validation — persisted data is untrusted (imports, old versions).   */
/* ------------------------------------------------------------------ */

const PRIORITIES: Priority[] = ['high', 'medium', 'low'];
const REPEATS: Repeat[] = ['none', 'daily', 'weekdays', 'weekly', 'custom'];
const THEMES: Theme[] = ['light', 'dark', 'system'];
const STYLES: MotivationStyle[] = [
  'tough',
  'calm',
  'discipline',
  'inspirational',
  'minimal',
];
const FREQUENCIES: MotivationFrequency[] = ['low', 'medium', 'high'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function cleanStringMap(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(value)) {
    if (DATE_RE.test(key) && typeof val === 'string' && val.length < 64) {
      out[key] = val;
    }
  }
  return out;
}

function cleanNumberMap(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(value)) {
    if (DATE_RE.test(key) && typeof val === 'number' && Number.isFinite(val)) {
      out[key] = val;
    }
  }
  return out;
}

export function normalizeTask(value: unknown): Task | null {
  if (!isRecord(value)) return null;
  const title = str(value.title).trim().slice(0, 280);
  const date = str(value.date);
  if (!title || !DATE_RE.test(date)) return null;

  const time =
    typeof value.time === 'string' && TIME_RE.test(value.time) ? value.time : undefined;
  const priority = PRIORITIES.includes(value.priority as Priority)
    ? (value.priority as Priority)
    : 'medium';
  const repeat = REPEATS.includes(value.repeat as Repeat)
    ? (value.repeat as Repeat)
    : 'none';
  const repeatEveryRaw = Number(value.repeatEvery);
  const repeatEvery =
    Number.isFinite(repeatEveryRaw) && repeatEveryRaw >= 1
      ? Math.min(365, Math.floor(repeatEveryRaw))
      : undefined;
  const repeatUnit: RepeatUnit = value.repeatUnit === 'weeks' ? 'weeks' : 'days';

  const id = str(value.id) || crypto.randomUUID();
  const createdBy = str(value.createdBy, 'LOCAL');
  const currentOwner = str(value.currentOwner, createdBy);
  const originalAssignee = str(value.originalAssignee, currentOwner);
  const assignedBy = str(value.assignedBy, createdBy);
  const status: TaskStatus = TASK_STATUSES.includes(value.status as TaskStatus)
    ? (value.status as TaskStatus)
    : Object.keys(cleanStringMap(value.completions)).length > 0 && repeat === 'none'
      ? 'COMPLETED'
      : 'CREATED';
  const chain = Array.isArray(value.chain)
    ? value.chain.filter((item): item is string => typeof item === 'string' && item.length > 0)
    : [createdBy === currentOwner ? createdBy : createdBy, ...(currentOwner !== createdBy ? [currentOwner] : [])];

  return {
    id,
    organizationId: str(value.organizationId, 'local'),
    title,
    category: isTaskCategory(value.category) ? value.category : undefined,
    description: str(value.description) || undefined,
    createdBy,
    originalAssignee,
    assignedBy,
    currentOwner,
    chain: chain.length ? chain : [currentOwner],
    priority,
    status,
    date,
    time,
    dueAt: str(value.dueAt) || undefined,
    originalDate: DATE_RE.test(str(value.originalDate)) ? str(value.originalDate) : date,
    originalTime:
      typeof value.originalTime === 'string' && TIME_RE.test(value.originalTime)
        ? value.originalTime
        : time,
    originalDueAt: str(value.originalDueAt) || undefined,
    rolloverCount: Number(value.rolloverCount) || 0,
    pendingDays: Number(value.pendingDays) || 0,
    escalationCount: Number(value.escalationCount) || 0,
    rejectionCount: Number(value.rejectionCount) || 0,
    lastRejectReason: str(value.lastRejectReason) || undefined,
    snoozedUntil: str(value.snoozedUntil) || undefined,
    parentTaskId: str(value.parentTaskId) || undefined,
    repeat,
    repeatEvery: repeat === 'custom' ? repeatEvery || 1 : undefined,
    repeatUnit: repeat === 'custom' ? repeatUnit : undefined,
    reminder: bool(value.reminder, Boolean(time)),
    completions: cleanStringMap(value.completions),
    reminded: cleanNumberMap(value.reminded),
    snoozed: cleanNumberMap(value.snoozed),
    followUps: cleanNumberMap(value.followUps),
    createdAt: str(value.createdAt, new Date().toISOString()),
    updatedAt: str(value.updatedAt, str(value.createdAt, new Date().toISOString())),
    completedAt: str(value.completedAt) || undefined,
    completedBy: str(value.completedBy) || undefined,
    archived: bool(value.archived, false),
  };
}

export function normalizeSettings(value: unknown): Settings {
  if (!isRecord(value)) return { ...DEFAULT_SETTINGS };
  const time = (v: unknown, fallback: string) =>
    typeof v === 'string' && TIME_RE.test(v) ? v : fallback;
  const hour = Number(value.eveningReviewHour);
  const interval = Number(value.reminderIntervalMin);
  return {
    name: str(value.name).trim().slice(0, 60),
    theme: THEMES.includes(value.theme as Theme)
      ? (value.theme as Theme)
      : DEFAULT_SETTINGS.theme,
    taskReminders: bool(value.taskReminders, DEFAULT_SETTINGS.taskReminders),
    smartReminders: bool(value.smartReminders, DEFAULT_SETTINGS.smartReminders),
    reminderIntervalMin:
      Number.isFinite(interval) && interval >= 10 && interval <= 180
        ? Math.round(interval)
        : DEFAULT_SETTINGS.reminderIntervalMin,
    motivationEnabled: bool(
      value.motivationEnabled,
      DEFAULT_SETTINGS.motivationEnabled,
    ),
    motivationStyle: STYLES.includes(value.motivationStyle as MotivationStyle)
      ? (value.motivationStyle as MotivationStyle)
      : DEFAULT_SETTINGS.motivationStyle,
    motivationFrequency: FREQUENCIES.includes(
      value.motivationFrequency as MotivationFrequency,
    )
      ? (value.motivationFrequency as MotivationFrequency)
      : DEFAULT_SETTINGS.motivationFrequency,
    quietStart: time(value.quietStart, DEFAULT_SETTINGS.quietStart),
    quietEnd: time(value.quietEnd, DEFAULT_SETTINGS.quietEnd),
    eveningReviewHour:
      Number.isInteger(hour) && hour >= 12 && hour <= 23
        ? hour
        : DEFAULT_SETTINGS.eveningReviewHour,
  };
}

export function normalizeMeta(value: unknown): AppMeta {
  if (!isRecord(value)) return { ...DEFAULT_META };
  const focusByDate: Record<string, string[]> = {};
  if (isRecord(value.focusByDate)) {
    for (const [key, ids] of Object.entries(value.focusByDate)) {
      if (!DATE_RE.test(key) || !Array.isArray(ids)) continue;
      const clean = ids.filter((id): id is string => typeof id === 'string').slice(0, 3);
      if (clean.length) focusByDate[key] = clean;
    }
  }

  const reviewDismissed: Record<string, boolean> = {};
  if (isRecord(value.reviewDismissed)) {
    for (const [key, dismissed] of Object.entries(value.reviewDismissed)) {
      if (DATE_RE.test(key) && dismissed === true) reviewDismissed[key] = true;
    }
  }

  const motivationLog: Record<string, number[]> = {};
  if (isRecord(value.motivationLog)) {
    for (const [key, entries] of Object.entries(value.motivationLog)) {
      if (!DATE_RE.test(key) || !Array.isArray(entries)) continue;
      motivationLog[key] = entries
        .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
        .slice(-10);
    }
  }

  return {
    onboardingComplete: bool(value.onboardingComplete, false),
    focusByDate,
    reviewDismissed,
    motivationLog,
    lastMotivationAt: Number(value.lastMotivationAt) || 0,
    installTipDismissed: bool(value.installTipDismissed, false),
    lastRolloverDate: DATE_RE.test(str(value.lastRolloverDate))
      ? str(value.lastRolloverDate)
      : undefined,
  };
}

export function normalizeTasks(value: unknown): Task[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizeTask)
    .filter((task): task is Task => task !== null)
    .slice(0, 5000);
}

/* ------------------------------------------------------------------ */
/* Public storage API                                                  */
/* ------------------------------------------------------------------ */

export async function loadPersistedState(): Promise<PersistedState> {
  await resolveMode();

  let [tasksRaw, settingsRaw, metaRaw] = await Promise.all([
    rawGet<unknown>('tasks'),
    rawGet<unknown>('settings'),
    rawGet<unknown>('meta'),
  ]);

  // Bring forward data written by the localStorage fallback.
  if (tasksRaw === null && hasWindow()) {
    const fallback = lsRead<unknown>('tasks');
    if (fallback) {
      tasksRaw = fallback;
      const fallbackSettings = lsRead<unknown>('settings');
      const fallbackMeta = lsRead<unknown>('meta');
      if (fallbackSettings) settingsRaw = fallbackSettings;
      if (fallbackMeta) metaRaw = fallbackMeta;
      await Promise.all([
        rawSet('tasks', fallback),
        ...(fallbackSettings ? [rawSet('settings', fallbackSettings)] : []),
        ...(fallbackMeta ? [rawSet('meta', fallbackMeta)] : []),
      ]);
    }
  }

  return {
    tasks: normalizeTasks(tasksRaw),
    settings: normalizeSettings(settingsRaw),
    meta: normalizeMeta(metaRaw),
  };
}

export async function persistTasks(tasks: Task[]): Promise<void> {
  await rawSet('tasks', tasks);
}

export async function persistSettings(settings: Settings): Promise<void> {
  await rawSet('settings', settings);
}

export async function persistMeta(meta: AppMeta): Promise<void> {
  await rawSet('meta', meta);
}

export async function persistAll(state: PersistedState): Promise<void> {
  await Promise.all([
    rawSet('tasks', state.tasks),
    rawSet('settings', state.settings),
    rawSet('meta', state.meta),
  ]);
}

export async function clearPersistedState(): Promise<void> {
  await rawDeleteAll();
}

export interface ExportPayload {
  app: 'SIGMA';
  version: 1;
  exportedAt: string;
  tasks: Task[];
  settings: Settings;
}

export function buildExport(state: PersistedState): ExportPayload {
  return {
    app: 'SIGMA',
    version: 1,
    exportedAt: new Date().toISOString(),
    tasks: state.tasks,
    settings: state.settings,
  };
}

export interface ImportResult {
  tasks: Task[];
  settings: Settings | null;
  skipped: number;
}

export function parseImport(raw: string): ImportResult {
  const parsed: unknown = JSON.parse(raw);
  const record = isRecord(parsed) ? parsed : {};
  const tasksRaw = Array.isArray(record.tasks)
    ? record.tasks
    : Array.isArray(parsed)
      ? parsed
      : null;
  if (!tasksRaw) throw new Error('This file does not contain SIGMA tasks.');

  const tasks = normalizeTasks(tasksRaw);
  return {
    tasks,
    settings: record.settings ? normalizeSettings(record.settings) : null,
    skipped: Math.max(0, tasksRaw.length - tasks.length),
  };
}
