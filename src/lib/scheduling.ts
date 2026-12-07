import {
  addDays,
  dateKey,
  formatTime,
  hhmmToMinutes,
  minutesToHHMM,
  todayKey,
} from './date';
import { isCompleted, occursOn } from './tasks';
import type { Task, User } from './types';

export interface TimeSlotSuggestion {
  date: string;
  time: string;
  label: string;
}

export interface ConflictReport {
  hasConflict: boolean;
  conflictingTasks: Task[];
  busyTimes: string[];
  suggestedSlots: TimeSlotSuggestion[];
}

export interface UserAvailability {
  userId: string;
  available: boolean;
  statusLabel: string;
  nextFreeTime?: string;
  activeCount: number;
  overdueCount: number;
  completedCount: number;
}

const CONFLICT_WINDOW_MINUTES = 25;

/**
 * Checks whether `targetUserId` already has an active task within ±25 minutes
 * of `timeHHMM` on `targetDate`, and computes conflict-free suggestions.
 */
export function checkScheduleConflict(
  tasks: Task[],
  targetUserId: string,
  targetDate: string,
  timeHHMM?: string,
  excludeTaskId?: string,
  now = new Date(),
): ConflictReport {
  const userTasks = tasks.filter(
    (t) =>
      t.id !== excludeTaskId &&
      t.currentOwner === targetUserId &&
      !t.archived &&
      t.status !== 'CANCELLED' &&
      t.status !== 'COMPLETED' &&
      occursOn(t, targetDate) &&
      !isCompleted(t, targetDate),
  );

  const busyMinutes = userTasks
    .filter((t) => Boolean(t.time))
    .map((t) => hhmmToMinutes(t.time as string))
    .sort((a, b) => a - b);

  const busyTimes = Array.from(new Set(busyMinutes.map(minutesToHHMM)));

  if (!timeHHMM) {
    return {
      hasConflict: false,
      conflictingTasks: [],
      busyTimes,
      suggestedSlots: suggestAvailableSlots(
        tasks,
        targetUserId,
        targetDate,
        undefined,
        excludeTaskId,
        now,
      ),
    };
  }

  const targetMinutes = hhmmToMinutes(timeHHMM);
  const conflictingTasks = userTasks.filter((t) => {
    if (!t.time) return false;
    return Math.abs(hhmmToMinutes(t.time) - targetMinutes) <= CONFLICT_WINDOW_MINUTES;
  });

  const suggestedSlots = suggestAvailableSlots(
    tasks,
    targetUserId,
    targetDate,
    timeHHMM,
    excludeTaskId,
    now,
  );

  return {
    hasConflict: conflictingTasks.length > 0,
    conflictingTasks,
    busyTimes,
    suggestedSlots,
  };
}

/**
 * Suggests up to 4 conflict-free 30-minute slots for `targetUserId`.
 */
export function suggestAvailableSlots(
  tasks: Task[],
  targetUserId: string,
  targetDate: string,
  preferredTime?: string,
  excludeTaskId?: string,
  now = new Date(),
): TimeSlotSuggestion[] {
  const today = dateKey(now);
  const userTasksOnDay = tasks.filter(
    (t) =>
      t.id !== excludeTaskId &&
      t.currentOwner === targetUserId &&
      !t.archived &&
      t.status !== 'CANCELLED' &&
      t.status !== 'COMPLETED' &&
      occursOn(t, targetDate) &&
      !isCompleted(t, targetDate) &&
      Boolean(t.time),
  );
  const busyMins = userTasksOnDay.map((t) => hhmmToMinutes(t.time as string));

  const minAllowed =
    targetDate === today
      ? Math.max(9 * 60, Math.ceil((now.getHours() * 60 + now.getMinutes() + 15) / 30) * 30)
      : 9 * 60;
  const startMin = preferredTime
    ? Math.max(minAllowed, hhmmToMinutes(preferredTime) + 30)
    : minAllowed;

  const suggestions: TimeSlotSuggestion[] = [];
  for (let m = startMin; m <= 20 * 60 + 30 && suggestions.length < 4; m += 30) {
    const collides = busyMins.some((busy) => Math.abs(busy - m) <= CONFLICT_WINDOW_MINUTES);
    if (!collides) {
      const hhmm = minutesToHHMM(m);
      suggestions.push({
        date: targetDate,
        time: hhmm,
        label: formatTime(hhmm),
      });
    }
  }

  // Fallback to tomorrow morning if today has no free slots left
  if (suggestions.length === 0) {
    const tomorrow = addDays(targetDate, 1);
    suggestions.push(
      { date: tomorrow, time: '09:30', label: 'Tomorrow 9:30 AM' },
      { date: tomorrow, time: '10:30', label: 'Tomorrow 10:30 AM' },
    );
  }

  return suggestions;
}

/**
 * Computes real-time availability & workload summary for the Delegate & Team screens.
 */
export function getUserAvailability(
  tasks: Task[],
  user: User,
  requestedDate = todayKey(),
  requestedTime?: string,
  now = new Date(),
): UserAvailability {
  const today = todayKey();
  const owned = tasks.filter((t) => t.currentOwner === user.id && !t.archived);

  let activeCount = 0;
  let overdueCount = 0;
  let completedCount = 0;

  for (const t of owned) {
    if (t.status === 'COMPLETED' || isCompleted(t, today)) {
      completedCount += 1;
      continue;
    }
    if (t.status === 'CANCELLED') continue;
    activeCount += 1;
    if (
      t.status === 'OVERDUE' ||
      (t.repeat === 'none' && t.date < today) ||
      (t.date === today &&
        t.time &&
        hhmmToMinutes(t.time) < now.getHours() * 60 + now.getMinutes())
    ) {
      overdueCount += 1;
    }
  }

  const nowMins = now.getHours() * 60 + now.getMinutes();
  const checkTime =
    requestedTime || minutesToHHMM(Math.ceil(nowMins / 30) * 30);

  const conflict = checkScheduleConflict(
    tasks,
    user.id,
    requestedDate,
    checkTime,
    undefined,
    now,
  );

  if (!conflict.hasConflict && activeCount < 5) {
    return {
      userId: user.id,
      available: true,
      statusLabel: 'Available',
      activeCount,
      overdueCount,
      completedCount,
    };
  }

  const nextSlot = conflict.suggestedSlots[0];
  if (conflict.hasConflict && nextSlot && nextSlot.date === requestedDate) {
    return {
      userId: user.id,
      available: false,
      statusLabel: `Available at ${nextSlot.label}`,
      nextFreeTime: nextSlot.time,
      activeCount,
      overdueCount,
      completedCount,
    };
  }

  return {
    userId: user.id,
    available: !conflict.hasConflict,
    statusLabel: nextSlot ? `Busy until ${nextSlot.label}` : 'Busy',
    nextFreeTime: nextSlot?.time,
    activeCount,
    overdueCount,
    completedCount,
  };
}
