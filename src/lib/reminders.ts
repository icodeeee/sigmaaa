import {
  dateKey,
  hhmmToMinutes,
  inQuietHours,
  timestampFor,
  addDays,
} from './date';
import {
  FREQUENCY_CONFIG,
  MOTIVATION_END_HOUR,
  MOTIVATION_START_HOUR,
  randomQuote,
} from './motivation';
import { isCompleted, occursOn, tasksForDate } from './tasks';
import type { AppMeta, NotificationJob, Settings, Task } from './types';

const FIRST_REMINDER_WINDOW_MS = 2 * 60 * 60 * 1000;
const SMART_REMINDER_WINDOW_MS = 4 * 60 * 60 * 1000;
const MAX_FOLLOW_UPS = 2;

export interface ReminderInput {
  tasks: Task[];
  settings: Settings;
  meta: AppMeta;
  currentUserId?: string;
  now?: Date;
  permission: NotificationPermission | 'unsupported';
}

export interface ReminderResult {
  jobs: NotificationJob[];
  tasks: Task[];
  meta: AppMeta;
  tasksChanged: boolean;
  metaChanged: boolean;
  motivation: { quote: string; pendingCount: number } | null;
}

/**
 * Pure-ish planner: decides which reminders and motivation nudges are due,
 * and returns updated bookkeeping. Team/task reminders always take priority
 * over motivational nudges.
 */
export function planNotifications({
  tasks,
  settings,
  meta,
  currentUserId,
  now = new Date(),
  permission,
}: ReminderInput): ReminderResult {
  const result: ReminderResult = {
    jobs: [],
    tasks,
    meta,
    tasksChanged: false,
    metaChanged: false,
    motivation: null,
  };

  if (permission !== 'granted') return result;

  const quiet = inQuietHours(settings.quietStart, settings.quietEnd, now);
  if (quiet) return result;

  const today = dateKey(now);
  const nowTs = now.getTime();
  const changed = new Map<string, Task>();
  const gapMs = Math.max(10, settings.reminderIntervalMin || 30) * 60 * 1000;

  const ownedTasks = currentUserId
    ? tasks.filter((t) => t.currentOwner === currentUserId)
    : tasks;

  if (settings.taskReminders) {
    const dueToday = tasksForDate(ownedTasks, today).filter(
      (task) =>
        task.reminder &&
        task.time &&
        task.status !== 'CANCELLED' &&
        !isCompleted(task, today),
    );

    for (const task of dueToday) {
      const dueTs = timestampFor(today, task.time as string);
      const snoozeTs = task.snoozed?.[today];
      const remindedTs = task.reminded?.[today];
      const followUps = task.followUps?.[today] ?? 0;

      let shouldFire = false;
      let followUp = false;

      if (snoozeTs && nowTs < snoozeTs) {
        continue;
      }

      if (snoozeTs && nowTs >= snoozeTs) {
        shouldFire = true;
      } else if (nowTs < dueTs) {
        continue;
      } else if (!remindedTs) {
        shouldFire = nowTs - dueTs <= FIRST_REMINDER_WINDOW_MS;
      } else if (settings.smartReminders) {
        const beyondDue = nowTs - dueTs;
        const sinceLast = nowTs - remindedTs;
        shouldFire =
          followUps < MAX_FOLLOW_UPS &&
          beyondDue <= SMART_REMINDER_WINDOW_MS &&
          sinceLast >= gapMs;
        followUp = shouldFire;
      }

      if (!shouldFire) continue;

      const next: Task = {
        ...task,
        reminded: { ...task.reminded, [today]: nowTs },
        snoozed: { ...task.snoozed },
        followUps: {
          ...task.followUps,
          [today]: followUp ? followUps + 1 : followUps,
        },
      };
      delete next.snoozed[today];

      changed.set(task.id, next);
      result.jobs.push({ task: next, dateKey: today, followUp });
    }
  }

  if (changed.size) {
    result.tasks = tasks.map((task) => changed.get(task.id) ?? task);
    result.tasksChanged = true;
  }

  // Team/task notifications take priority over motivation nudges.
  if (result.jobs.length === 0 && settings.motivationEnabled) {
    const hour = now.getHours();
    const inWindow = hour >= MOTIVATION_START_HOUR && hour < MOTIVATION_END_HOUR;
    const myResultTasks = currentUserId
      ? result.tasks.filter((t) => t.currentOwner === currentUserId)
      : result.tasks;
    const pending = tasksForDate(myResultTasks, today).filter(
      (task) => !isCompleted(task, today) && task.status !== 'CANCELLED',
    );

    if (inWindow && pending.length > 0) {
      const config = FREQUENCY_CONFIG[settings.motivationFrequency];
      const log = meta.motivationLog[today] || [];
      const last = Math.max(
        meta.lastMotivationAt || 0,
        log.length ? log[log.length - 1] : 0,
      );

      if (!meta.lastMotivationAt) {
        result.meta = { ...meta, lastMotivationAt: nowTs };
        result.metaChanged = true;
      } else if (log.length < config.maxPerDay && nowTs - last >= config.minGapMs) {
        result.meta = {
          ...meta,
          lastMotivationAt: nowTs,
          motivationLog: {
            ...meta.motivationLog,
            [today]: [...log, nowTs].slice(-10),
          },
        };
        result.metaChanged = true;
        result.motivation = {
          quote: randomQuote(settings.motivationStyle),
          pendingCount: pending.length,
        };
      }
    }
  }

  return result;
}

export function firstReminderMinute(task: Task): number | null {
  if (!task.time) return null;
  return hhmmToMinutes(task.time);
}

/** For tests/debugging: the next date on which a task can remind. */
export function nextReminderDate(
  task: Task,
  from = dateKey(new Date()),
): string | null {
  if (!task.time || !task.reminder || task.archived) return null;
  if (occursOn(task, from)) return from;
  for (let i = 1; i <= 30; i += 1) {
    const key = addDays(from, i);
    if (occursOn(task, key)) return key;
  }
  return null;
}
