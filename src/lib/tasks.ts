import {
  addDays,
  diffDays,
  isWeekday,
  parseKey,
  timestampFor,
  todayKey,
} from './date';
import { needsDecisionByUser } from './hierarchy';
import type { AppMeta, DayStats, Repeat, RepeatUnit, Task } from './types';

export const MAX_FOCUS = 3;

export function isRecurring(task: Task): boolean {
  return task.repeat !== 'none';
}

/** Does this task have an occurrence on the given local date? */
export function occursOn(task: Task, key: string): boolean {
  if (task.archived || task.status === 'CANCELLED') return false;
  if (key < task.date) return false;
  if (task.repeat === 'none') return key === task.date;

  const diff = diffDays(task.date, key);
  if (diff < 0) return false;

  switch (task.repeat) {
    case 'daily':
      return true;
    case 'weekdays':
      return isWeekday(key);
    case 'weekly':
      return diff % 7 === 0;
    case 'custom': {
      const every = Math.max(1, Math.floor(task.repeatEvery || 1));
      const unit = task.repeatUnit === 'weeks' ? 7 : 1;
      return diff % (every * unit) === 0;
    }
    default:
      return false;
  }
}

export function isCompleted(task: Task, key: string): boolean {
  if (task.repeat === 'none' && task.status === 'COMPLETED') return true;
  return Boolean(task.completions?.[key]);
}

export function tasksForDate(tasks: Task[], key: string): Task[] {
  return tasks.filter((t) => occursOn(t, key));
}

export function tasksOwnedBy(tasks: Task[], userId: string): Task[] {
  return tasks.filter((t) => t.currentOwner === userId && !t.archived);
}

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 } as const;

/** Stable, human ordering: open before done, timed first, priority, age. */
export function sortTasksForDay(tasks: Task[], key: string): Task[] {
  return [...tasks].sort((a, b) => {
    const doneA = isCompleted(a, key);
    const doneB = isCompleted(b, key);
    if (doneA !== doneB) return doneA ? 1 : -1;

    if (doneA && doneB) {
      return (
        (b.completions[key] || b.completedAt || '').localeCompare(
          a.completions[key] || a.completedAt || '',
        ) || a.title.localeCompare(b.title)
      );
    }

    if (a.time && b.time) {
      const timeDiff = a.time.localeCompare(b.time);
      if (timeDiff !== 0) return timeDiff;
    } else if (a.time) {
      return -1;
    } else if (b.time) {
      return 1;
    }

    const priorityDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (priorityDiff !== 0) return priorityDiff;

    return a.createdAt.localeCompare(b.createdAt);
  });
}

export function sortTasksChronologically(tasks: Task[], key: string): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.time && b.time) return a.time.localeCompare(b.time);
    if (a.time) return -1;
    if (b.time) return 1;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export function dayStats(tasks: Task[], key: string): DayStats {
  const due = tasksForDate(tasks, key);
  const done = due.filter((t) => isCompleted(t, key)).length;
  const total = due.length;
  return {
    total,
    done,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
  };
}

/** True when there was at least one task and all of them are done. */
export function isPerfectDay(tasks: Task[], key: string): boolean {
  const stats = dayStats(tasks, key);
  return stats.total > 0 && stats.done === stats.total;
}

/** True when a past day had tasks and at least one was missed. */
export function isMissedDay(tasks: Task[], key: string): boolean {
  if (key >= todayKey()) return false;
  const stats = dayStats(tasks, key);
  return stats.total > 0 && stats.done < stats.total;
}

/**
 * Consecutive fully-completed days. Today counts once complete; an unfinished
 * today never breaks the streak that was earned yesterday.
 */
export function currentStreak(tasks: Task[]): number {
  const today = todayKey();
  let cursor = today;
  let streak = 0;

  const todayStats = dayStats(tasks, today);
  if (todayStats.total > 0 && todayStats.done === todayStats.total) {
    streak += 1;
  }
  cursor = addDays(today, -1);

  for (let i = 0; i < 366; i += 1) {
    const stats = dayStats(tasks, cursor);
    if (stats.total === 0) break;
    if (stats.done !== stats.total) break;
    streak += 1;
    cursor = addDays(cursor, -1);
  }

  return streak;
}

export function nextOccurrence(task: Task, from = todayKey()): string | null {
  if (task.archived || task.status === 'CANCELLED') return null;
  if (task.repeat === 'none') return task.date >= from ? task.date : null;
  if (occursOn(task, from)) return from;

  const horizon =
    task.repeat === 'custom'
      ? Math.max(14, (task.repeatEvery || 1) * (task.repeatUnit === 'weeks' ? 7 : 1) * 2)
      : 21;
  for (let i = 1; i <= horizon; i += 1) {
    const key = addDays(from, i);
    if (occursOn(task, key)) return key;
  }
  return null;
}

export function repeatLabel(task: Task): string {
  switch (task.repeat) {
    case 'daily':
      return 'Every day';
    case 'weekdays':
      return 'Weekdays';
    case 'weekly': {
      const day = parseKey(task.date).toLocaleDateString(undefined, {
        weekday: 'long',
      });
      return `Every ${day}`;
    }
    case 'custom': {
      const every = Math.max(1, Math.floor(task.repeatEvery || 1));
      const unit = task.repeatUnit === 'weeks' ? 'week' : 'day';
      return every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`;
    }
    default:
      return 'One time';
  }
}

export function repeatShort(repeat: Repeat, every?: number, unit?: RepeatUnit): string {
  switch (repeat) {
    case 'daily':
      return 'Daily';
    case 'weekdays':
      return 'Weekdays';
    case 'weekly':
      return 'Weekly';
    case 'custom':
      if ((unit || 'days') === 'weeks') {
        return every && every > 1 ? `Every ${every} weeks` : 'Weekly';
      }
      return every && every > 1 ? `Every ${every} days` : 'Daily';
    default:
      return 'Once';
  }
}

export function focusTasksForDay(tasks: Task[], meta: AppMeta, key: string): Task[] {
  const ids = meta.focusByDate[key] || [];
  if (!ids.length) return [];
  const byId = new Map(tasks.map((t) => [t.id, t]));
  return ids
    .map((id) => byId.get(id))
    .filter((t): t is Task => Boolean(t && occursOn(t, key)));
}

export function toggleFocus(ids: string[], taskId: string): string[] {
  if (ids.includes(taskId)) return ids.filter((id) => id !== taskId);
  if (ids.length >= MAX_FOCUS) return ids;
  return [...ids, taskId];
}

export function overdueTasks(tasks: Task[], nowKey = todayKey()): Task[] {
  return sortTasksChronologically(
    tasks.filter(
      (t) =>
        !t.archived &&
        t.status !== 'CANCELLED' &&
        t.repeat === 'none' &&
        t.date < nowKey &&
        !isCompleted(t, t.date),
    ),
    nowKey,
  );
}

/**
 * Checks whether a task (past-date OR past-time today) is currently missed/overdue.
 */
export function isTaskMissedNow(task: Task, now = new Date()): boolean {
  if (task.archived || task.status === 'CANCELLED' || task.status === 'COMPLETED') {
    return false;
  }
  const today = todayKey();
  if (task.repeat === 'none' && task.date < today) {
    return !isCompleted(task, task.date);
  }
  if (occursOn(task, today) && task.time && !isCompleted(task, today)) {
    const dueTs = timestampFor(today, task.time);
    return now.getTime() - dueTs >= 60_000;
  }
  return false;
}

export function missedDurationLabel(task: Task, now = new Date()): string | null {
  if (!isTaskMissedNow(task, now)) return null;
  const dueTs = task.time
    ? timestampFor(task.date, task.time)
    : timestampFor(task.date, '23:59');
  const diffMin = Math.max(1, Math.floor((now.getTime() - dueTs) / 60_000));
  if (diffMin < 60) return `${diffMin} minute${diffMin === 1 ? '' : 's'}`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} hour${diffHours === 1 ? '' : 's'}`;
  const days = Math.max(1, Math.floor(diffHours / 24));
  return `${days} day${days === 1 ? '' : 's'}`;
}

export interface SmartQueue {
  decisionQueue: Task[];
  missed: Task[];
  nowBucket: Task[];
  nextBucket: Task[];
  laterBucket: Task[];
  completedToday: Task[];
}

/**
 * Organizes the user's tasks into the Home decision deck and smart queue:
 * Decision Deck -> Missed -> NOW -> NEXT -> LATER.
 */
export function buildSmartQueue(
  tasks: Task[],
  userId: string,
  now = new Date(),
): SmartQueue {
  const today = todayKey();
  const nowTs = now.getTime();
  const owned = tasksOwnedBy(tasks, userId);

  const decisionQueue = sortTasksForDay(
    owned.filter((t) => needsDecisionByUser(t, userId)),
    today,
  );
  const decisionIds = new Set(decisionQueue.map((t) => t.id));

  const missed = sortTasksChronologically(
    owned.filter((t) => !decisionIds.has(t.id) && isTaskMissedNow(t, now)),
    today,
  );
  const missedIds = new Set(missed.map((t) => t.id));

  const todayOpen = sortTasksForDay(
    tasksForDate(owned, today).filter(
      (t) =>
        !decisionIds.has(t.id) &&
        !missedIds.has(t.id) &&
        !isCompleted(t, today) &&
        t.status !== 'CANCELLED',
    ),
    today,
  );

  const completedToday = sortTasksForDay(
    tasksForDate(owned, today).filter((t) => isCompleted(t, today)),
    today,
  );

  const nowBucket: Task[] = [];
  const nextBucket: Task[] = [];
  const laterBucket: Task[] = [];

  for (const task of todayOpen) {
    if (task.status === 'SNOOZED' && task.snoozedUntil) {
      const snoozeTs = new Date(task.snoozedUntil).getTime();
      if (snoozeTs > nowTs + 90 * 60_000) {
        laterBucket.push(task);
        continue;
      }
      if (snoozeTs > nowTs) {
        nextBucket.push(task);
        continue;
      }
    }

    if (!task.time) {
      if (task.status === 'IN_PROGRESS' || task.priority === 'high') {
        nowBucket.push(task);
      } else if (task.priority === 'medium') {
        nextBucket.push(task);
      } else {
        laterBucket.push(task);
      }
      continue;
    }

    const dueTs = timestampFor(today, task.time);
    const deltaMin = (dueTs - nowTs) / 60_000;
    if (task.status === 'IN_PROGRESS' || deltaMin <= 60) {
      nowBucket.push(task);
    } else if (deltaMin <= 240) {
      nextBucket.push(task);
    } else {
      laterBucket.push(task);
    }
  }

  return {
    decisionQueue,
    missed,
    nowBucket,
    nextBucket,
    laterBucket,
    completedToday,
  };
}

export function latestCompletion(task: Task): { key: string; iso: string } | null {
  const entries = Object.entries(task.completions || {});
  if (entries.length) {
    entries.sort((a, b) => b[0].localeCompare(a[0]));
    const [key, iso] = entries[0];
    return { key, iso };
  }
  if (task.status === 'COMPLETED' && task.completedAt) {
    return { key: task.date, iso: task.completedAt };
  }
  return null;
}

export function makeTaskId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** Seconds-since-midnight helper for timers. */
export function dueTimestamp(task: Task, key: string): number | null {
  if (!task.time) return null;
  const d = parseKey(key);
  const [h, m] = task.time.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

export const STATUS_LABELS: Record<Task['status'], string> = {
  CREATED: 'Created',
  ASSIGNED: 'Assigned',
  ACCEPTED: 'Accepted',
  IN_PROGRESS: 'In Progress',
  SNOOZED: 'Snoozed',
  RESCHEDULED: 'Rescheduled',
  DELEGATED: 'Delegated',
  REJECTED: 'Rejected',
  ESCALATED: 'Escalated',
  OVERDUE: 'Overdue',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};
