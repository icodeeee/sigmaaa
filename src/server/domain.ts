import { isTaskCategory } from '@/lib/taskCategories';
import { diffDays, formatTime, todayKey } from '@/lib/date';
import {
  canAssignTask,
  canViewTask,
  canManageTask,
} from '@/lib/hierarchy';
import { checkScheduleConflict } from '@/lib/scheduling';
import type {
  Task,
  TaskEvent,
  TaskEventType,
  TaskStatus,
  TeamNotification,
  User,
} from '@/lib/types';

export class DomainError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    status = 400,
    code = 'BAD_REQUEST',
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface CreateTaskInput {
  title: string;
  category?: Task['category'];
  description?: string;
  date: string;
  time?: string;
  priority: Task['priority'];
  repeat: Task['repeat'];
  repeatEvery?: number;
  repeatUnit?: Task['repeatUnit'];
  reminder: boolean;
  assignTo?: string;
  forceAssign?: boolean;
  parentTaskId?: string;
}

export type TaskActionInput =
  | { action: 'ACCEPT' }
  | { action: 'START' }
  | { action: 'COMPLETE'; dateKey?: string }
  | { action: 'UNCOMPLETE'; dateKey?: string }
  | { action: 'REJECT'; reason: string }
  | { action: 'DELEGATE'; toUserId: string; reason?: string; forceAssign?: boolean; date?: string; time?: string }
  | { action: 'RESCHEDULE'; date: string; time?: string; reason?: string }
  | { action: 'SNOOZE'; minutes: number }
  | { action: 'ESCALATE'; reason?: string; toUserId?: string }
  | { action: 'RECALL'; reason?: string }
  | { action: 'CANCEL'; reason?: string }
  | {
      action: 'UPDATE';
      title?: string;
      category?: Task['category'] | 'auto';
      description?: string;
      priority?: Task['priority'];
      date?: string;
      time?: string;
      reminder?: boolean;
      repeat?: Task['repeat'];
      repeatEvery?: number;
      repeatUnit?: Task['repeatUnit'];
    };

export function makeNotification(
  params: Omit<TeamNotification, 'id' | 'read' | 'createdAt'>,
): TeamNotification {
  return {
    id: `ntf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    read: false,
    createdAt: new Date().toISOString(),
    ...params,
  };
}

export function buildCreateTaskState(params: {
  taskId: string;
  eventIds: [string, string];
  actor: User;
  target: User;
  users: User[];
  existingTasks: Task[];
  input: CreateTaskInput;
}): {
  task: Task;
  events: TaskEvent[];
  notifications: TeamNotification[];
} {
  const { taskId, eventIds, actor, target, users, existingTasks, input } = params;
  const title = input.title.trim().slice(0, 280);
  if (!title) throw new DomainError('Task title is required.');
  if (input.category !== undefined && !isTaskCategory(input.category)) throw new DomainError('Invalid task category.');

  if (!actor.permissions.canCreateTasks && actor.role !== 'admin') {
    throw new DomainError('Your account cannot create tasks.', 403);
  }
  if (!canAssignTask(actor, target, users)) {
    throw new DomainError(
      `You do not have permission to assign tasks to ${target.name}.`,
      403,
      'ASSIGN_FORBIDDEN',
    );
  }

  if (input.time && !input.forceAssign) {
    const conflict = checkScheduleConflict(
      existingTasks,
      target.id,
      input.date,
      input.time,
    );
    if (conflict.hasConflict) {
      throw new DomainError(
        `${target.name} already has a task around ${formatTime(input.time)}.`,
        409,
        'SCHEDULE_CONFLICT',
        {
          conflictingTasks: conflict.conflictingTasks.filter((t) => canViewTask(actor, t, [], users)).map((t) => ({
            id: t.id,
            title: t.title,
            time: t.time,
          })),
          suggestedSlots: conflict.suggestedSlots,
        },
      );
    }
  }

  const nowIso = new Date().toISOString();
  const isSelf = target.id === actor.id;
  const dueAt = input.time ? `${input.date}T${input.time}:00` : undefined;
  const status: TaskStatus = isSelf ? 'CREATED' : 'ASSIGNED';

  const task: Task = {
    id: taskId,
    organizationId: actor.organizationId,
    title,
    category: input.category,
    description: input.description?.trim().slice(0, 1000) || undefined,
    createdBy: actor.id,
    originalAssignee: target.id,
    assignedBy: actor.id,
    currentOwner: target.id,
    chain: isSelf ? [actor.id] : [actor.id, target.id],
    priority: input.priority || 'medium',
    status,
    date: input.date,
    time: input.time || undefined,
    dueAt,
    originalDate: input.date,
    originalTime: input.time || undefined,
    originalDueAt: dueAt,
    rolloverCount: 0,
    pendingDays: 0,
    escalationCount: 0,
    rejectionCount: 0,
    parentTaskId: input.parentTaskId,
    repeat: input.repeat || 'none',
    repeatEvery: input.repeat === 'custom' ? Math.max(1, input.repeatEvery || 1) : undefined,
    repeatUnit: input.repeat === 'custom' ? input.repeatUnit || 'days' : undefined,
    reminder: Boolean(input.reminder && input.time),
    completions: {},
    reminded: {},
    snoozed: {},
    followUps: {},
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const events: TaskEvent[] = [
    {
      id: eventIds[0],
      taskId,
      organizationId: actor.organizationId,
      actorId: actor.id,
      eventType: 'CREATED',
      fromUserId: null,
      toUserId: actor.id,
      metadata: { date: input.date, time: input.time || null },
      createdAt: nowIso,
    },
  ];

  const notifications: TeamNotification[] = [];
  if (!isSelf) {
    events.push({
      id: eventIds[1],
      taskId,
      organizationId: actor.organizationId,
      actorId: actor.id,
      eventType: 'ASSIGNED',
      fromUserId: actor.id,
      toUserId: target.id,
      metadata: { date: input.date, time: input.time || null },
      createdAt: nowIso,
    });

    notifications.push(
      makeNotification({
        organizationId: actor.organizationId,
        userId: target.id,
        taskId,
        kind: 'assigned',
        title: `New task from ${actor.name}`,
        body: input.time
          ? `${title} at ${formatTime(input.time)}.`
          : `${title}. Swipe to accept or delegate.`,
      }),
    );
  }

  return { task, events, notifications };
}

export function applyTaskAction(params: {
  task: Task;
  taskEvents: TaskEvent[];
  actor: User;
  users: User[];
  allTasks: Task[];
  input: TaskActionInput;
  nextEventId: () => string;
}): {
  updatedTask: Task;
  newEvents: TaskEvent[];
  notifications: TeamNotification[];
} {
  const { task, taskEvents, actor, users, allTasks, input, nextEventId } = params;

  if (!canViewTask(actor, task, taskEvents, users)) {
    throw new DomainError('You cannot access this task.', 403, 'FORBIDDEN');
  }

  if (!canManageTask(actor, task, users)) {
    throw new DomainError('You do not have permission to change this task.', 403, 'FORBIDDEN');
  }
  if (['ACCEPT', 'START', 'COMPLETE', 'UNCOMPLETE', 'REJECT', 'SNOOZE'].includes(input.action)
      && task.currentOwner !== actor.id && actor.role !== 'admin') {
    throw new DomainError('Only the current owner can perform this action.', 403, 'FORBIDDEN');
  }
  if (['COMPLETED', 'CANCELLED'].includes(task.status) && input.action === 'DELEGATE') {
    throw new DomainError('Reopen this task before assigning it.');
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const today = todayKey();
  const newEvents: TaskEvent[] = [];
  const notifications: TeamNotification[] = [];
  let updated: Task = { ...task, updatedAt: nowIso };

  const emit = (
    eventType: TaskEventType,
    extra: Partial<Omit<TaskEvent, 'id' | 'taskId' | 'organizationId' | 'actorId' | 'eventType' | 'createdAt'>> = {},
  ) => {
    newEvents.push({
      id: nextEventId(),
      taskId: task.id,
      organizationId: task.organizationId,
      actorId: actor.id,
      eventType,
      fromUserId: extra.fromUserId ?? null,
      toUserId: extra.toUserId ?? null,
      reason: extra.reason,
      comment: extra.comment,
      metadata: extra.metadata,
      createdAt: nowIso,
    });
  };

  switch (input.action) {
    case 'ACCEPT': {
      if (task.currentOwner !== actor.id && actor.role !== 'admin') {
        throw new DomainError('Only the current owner can accept this task.', 403);
      }
      updated.status = 'ACCEPTED';
      emit('ACCEPTED', { fromUserId: actor.id, toUserId: actor.id });
      if (task.assignedBy !== actor.id) {
        notifications.push(
          makeNotification({
            organizationId: task.organizationId,
            userId: task.assignedBy,
            taskId: task.id,
            kind: 'accepted',
            title: `${actor.name} accepted`,
            body: `"${task.title}" is now in progress.`,
          }),
        );
      }
      break;
    }

    case 'START': {
      updated.status = 'IN_PROGRESS';
      emit('IN_PROGRESS', { fromUserId: actor.id, toUserId: actor.id });
      break;
    }

    case 'COMPLETE': {
      const key = input.dateKey || task.date || today;
      updated.completions = { ...task.completions, [key]: nowIso };
      if (task.repeat === 'none') {
        updated.status = 'COMPLETED';
        updated.completedAt = nowIso;
        updated.completedBy = actor.id;
      } else {
        updated.status = 'ACCEPTED';
      }
      emit('COMPLETED', {
        fromUserId: actor.id,
        toUserId: actor.id,
        metadata: { dateKey: key },
      });

      const notifySet = new Set([task.createdBy, task.assignedBy]);
      notifySet.delete(actor.id);
      for (const uid of notifySet) {
        notifications.push(
          makeNotification({
            organizationId: task.organizationId,
            userId: uid,
            taskId: task.id,
            kind: 'completed',
            title: 'Task completed',
            body: `"${task.title}" was completed by ${actor.name}.`,
          }),
        );
      }
      break;
    }

    case 'UNCOMPLETE': {
      const key = input.dateKey || task.date || today;
      const nextCompletions = { ...task.completions };
      delete nextCompletions[key];
      updated.completions = nextCompletions;
      updated.status = task.createdBy === task.currentOwner ? 'CREATED' : 'ACCEPTED';
      updated.completedAt = undefined;
      updated.completedBy = undefined;
      emit('IN_PROGRESS', {
        fromUserId: actor.id,
        toUserId: actor.id,
        reason: 'Reopened task',
        metadata: { dateKey: key },
      });
      break;
    }

    case 'REJECT': {
      const reason = input.reason.trim().slice(0, 280) || 'Cannot complete at this time';
      const nextRejections = (task.rejectionCount || 0) + 1;
      updated.rejectionCount = nextRejections;
      updated.lastRejectReason = reason;
      updated.status = 'REJECTED';
      emit('REJECTED', {
        fromUserId: actor.id,
        toUserId: task.assignedBy !== actor.id ? task.assignedBy : task.createdBy,
        reason,
      });

      const targetNotify = task.assignedBy !== actor.id ? task.assignedBy : task.createdBy;
      if (targetNotify && targetNotify !== actor.id) {
        notifications.push(
          makeNotification({
            organizationId: task.organizationId,
            userId: targetNotify,
            taskId: task.id,
            kind: 'rejected',
            title: `${actor.name} couldn't take this task`,
            body: `"${task.title}" — Reason: ${reason}`,
          }),
        );
      }

      // Automatic escalation when rejected multiple times
      if (nextRejections >= 2) {
        const manager =
          users.find((u) => u.id === actor.managerId) ||
          users.find((u) => u.id === task.createdBy);
        updated.escalationCount = (task.escalationCount || 0) + 1;
        updated.status = 'ESCALATED';
        emit('ESCALATED', {
          fromUserId: actor.id,
          toUserId: manager?.id || task.createdBy,
          reason: `Repeated rejection (${nextRejections}x): ${reason}`,
        });
        const escalateNotifyIds = new Set(
          [task.createdBy, manager?.id].filter(
            (id): id is string => Boolean(id && id !== actor.id),
          ),
        );
        for (const uid of escalateNotifyIds) {
          notifications.push(
            makeNotification({
              organizationId: task.organizationId,
              userId: uid,
              taskId: task.id,
              kind: 'escalated',
              title: 'Task escalated',
              body: `"${task.title}" was declined ${nextRejections} times. Take back, reassign, or extend.`,
            }),
          );
        }
      }
      break;
    }

    case 'DELEGATE': {
      if (!actor.permissions.canDelegate && actor.role !== 'admin') {
        throw new DomainError('Your role does not permit delegation.', 403);
      }
      const target = users.find((u) => u.id === input.toUserId);
      if (!target) throw new DomainError('Target user not found.', 404);
      if (!canAssignTask(actor, target, users)) {
        throw new DomainError(
          `You do not have permission to delegate to ${target.name}.`,
          403,
          'ASSIGN_FORBIDDEN',
        );
      }
      if (target.id === task.currentOwner) {
        throw new DomainError(`${target.name} already owns this task.`);
      }

      const assignmentDate = input.date || task.date;
      const assignmentTime = input.time ?? task.time;
      if (assignmentTime && !input.forceAssign) {
        const conflict = checkScheduleConflict(
          allTasks,
          target.id,
          assignmentDate,
          assignmentTime,
          task.id,
        );
        if (conflict.hasConflict) {
          throw new DomainError(
            `${target.name} already has a task around ${formatTime(assignmentTime)}.`,
            409,
            'SCHEDULE_CONFLICT',
            {
              conflictingTasks: conflict.conflictingTasks.filter((t) => canViewTask(actor, t, [], users)).map((t) => ({
                id: t.id,
                title: t.title,
                time: t.time,
              })),
              suggestedSlots: conflict.suggestedSlots,
            },
          );
        }
      }

      if (input.date !== undefined || input.time !== undefined) {
        updated.date = assignmentDate;
        updated.time = assignmentTime;
        updated.dueAt = assignmentTime ? `${assignmentDate}T${assignmentTime}:00` : undefined;
        updated.reminder = Boolean(assignmentTime);
        emit('RESCHEDULED', { fromUserId: actor.id, toUserId: task.currentOwner,
          reason: input.reason || 'Rescheduled during assignment',
          metadata: { previousDate: task.date, previousTime: task.time || null, newDate: assignmentDate, newTime: assignmentTime || null },
        });
      }
      const prevOwner = task.currentOwner;
      updated.assignedBy = actor.id;
      updated.currentOwner = target.id;
      updated.status = 'DELEGATED';
      updated.chain =
        task.chain[task.chain.length - 1] === target.id
          ? task.chain
          : [...task.chain, target.id];

      emit('DELEGATED', {
        fromUserId: prevOwner,
        toUserId: target.id,
        reason: input.reason?.trim() || undefined,
      });

      notifications.push(
        makeNotification({
          organizationId: task.organizationId,
          userId: target.id,
          taskId: task.id,
          kind: 'delegated',
          title: 'Task reassigned to you',
          body: `${actor.name} delegated "${task.title}" to you.`,
        }),
      );
      if (task.createdBy !== actor.id && task.createdBy !== target.id) {
        notifications.push(
          makeNotification({
            organizationId: task.organizationId,
            userId: task.createdBy,
            taskId: task.id,
            kind: 'delegated',
            title: 'Task chain updated',
            body: `${actor.name} delegated "${task.title}" to ${target.name}.`,
          }),
        );
      }
      break;
    }

    case 'RESCHEDULE': {
      const prevDate = task.date;
      const prevTime = task.time;
      updated.date = input.date;
      updated.time = input.time || undefined;
      updated.dueAt = input.time ? `${input.date}T${input.time}:00` : undefined;
      updated.reminder = Boolean(updated.time);
      updated.snoozedUntil = undefined;
      updated.status = 'RESCHEDULED';
      emit('RESCHEDULED', {
        fromUserId: actor.id,
        toUserId: task.currentOwner,
        reason: input.reason?.trim() || undefined,
        metadata: {
          previousDate: prevDate,
          previousTime: prevTime || null,
          newDate: updated.date,
          newTime: updated.time || null,
        },
      });
      break;
    }

    case 'SNOOZE': {
      const mins = Math.max(5, Math.min(720, Math.round(input.minutes || 15)));
      const targetDate = new Date(now.getTime() + mins * 60_000);
      const key = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(targetDate.getDate()).padStart(2, '0')}`;
      const hhmm = `${String(targetDate.getHours()).padStart(2, '0')}:${String(targetDate.getMinutes()).padStart(2, '0')}`;
      updated.date = key;
      updated.time = hhmm;
      updated.dueAt = `${key}T${hhmm}:00`;
      updated.reminder = true;
      updated.snoozedUntil = targetDate.toISOString();
      updated.snoozed = { ...task.snoozed, [key]: targetDate.getTime() };
      updated.status = 'SNOOZED';
      emit('SNOOZED', {
        fromUserId: actor.id,
        toUserId: task.currentOwner,
        reason: `Snoozed for ${mins} min`,
        metadata: { minutes: mins, snoozedUntil: targetDate.toISOString() },
      });
      break;
    }

    case 'ESCALATE': {
      const owner = users.find((u) => u.id === task.currentOwner);
      const targetEscalate =
        (input.toUserId && users.find((u) => u.id === input.toUserId)) ||
        users.find((u) => u.id === task.createdBy) ||
        users.find((u) => u.id === owner?.managerId);

      updated.escalationCount = (task.escalationCount || 0) + 1;
      updated.status = 'ESCALATED';
      const reason = input.reason?.trim() || 'Escalated for overdue / blocked status';

      emit('ESCALATED', {
        fromUserId: task.currentOwner,
        toUserId: targetEscalate?.id || task.createdBy,
        reason,
      });

      const notifyTarget = targetEscalate?.id || task.createdBy;
      if (notifyTarget !== actor.id) {
        notifications.push(
          makeNotification({
            organizationId: task.organizationId,
            userId: notifyTarget,
            taskId: task.id,
            kind: 'escalated',
            title: 'Task not completed',
            body: `"${task.title}" escalated (${owner?.name || task.currentOwner}). Take back, reassign, or extend.`,
          }),
        );
      }
      break;
    }

    case 'RECALL': {
      const canRecall =
        task.createdBy === actor.id ||
        task.assignedBy === actor.id ||
        actor.role === 'admin' ||
        actor.role === 'manager';
      if (!canRecall) {
        throw new DomainError('Only the assigner or manager can take this task back.', 403);
      }
      const prevOwner = task.currentOwner;
      updated.currentOwner = actor.id;
      updated.assignedBy = actor.id;
      updated.status = 'ACCEPTED';
      updated.chain =
        task.chain[task.chain.length - 1] === actor.id
          ? task.chain
          : [...task.chain, actor.id];

      emit('RECALLED', {
        fromUserId: prevOwner,
        toUserId: actor.id,
        reason: input.reason?.trim() || 'Assigner took task back',
      });

      if (prevOwner !== actor.id) {
        notifications.push(
          makeNotification({
            organizationId: task.organizationId,
            userId: prevOwner,
            taskId: task.id,
            kind: 'recalled',
            title: 'Task taken back',
            body: `${actor.name} reclaimed "${task.title}".`,
          }),
        );
      }
      break;
    }

    case 'CANCEL': {
      const canCancel =
        task.createdBy === actor.id || actor.role === 'admin';
      if (!canCancel) {
        throw new DomainError('Only the task creator or an admin can cancel it.', 403);
      }
      updated.status = 'CANCELLED';
      emit('CANCELLED', {
        fromUserId: actor.id,
        toUserId: task.currentOwner,
        reason: input.reason?.trim() || 'Cancelled',
      });
      break;
    }

    case 'UPDATE': {
      if (input.category !== undefined) {
        if (input.category !== 'auto' && !isTaskCategory(input.category)) throw new DomainError('Invalid task category.');
        updated.category = input.category === 'auto' ? undefined : input.category;
      }
      if (input.title !== undefined) {
        const clean = input.title.trim().slice(0, 280);
        if (!clean) throw new DomainError('Task title cannot be empty.');
        updated.title = clean;
      }
      if (input.description !== undefined) {
        updated.description = input.description.trim().slice(0, 1000) || undefined;
      }
      if (input.priority !== undefined) updated.priority = input.priority;
      if (input.date !== undefined) updated.date = input.date;
      if (input.time !== undefined) updated.time = input.time || undefined;
      if (input.reminder !== undefined) {
        updated.reminder = Boolean(input.reminder && updated.time);
      }
      if (input.repeat !== undefined) updated.repeat = input.repeat;
      if (input.repeatEvery !== undefined) updated.repeatEvery = input.repeatEvery;
      if (input.repeatUnit !== undefined) updated.repeatUnit = input.repeatUnit;
      updated.dueAt = updated.time ? `${updated.date}T${updated.time}:00` : undefined;
      if (input.date !== undefined || input.time !== undefined) {
        emit('RESCHEDULED', {
          fromUserId: actor.id,
          toUserId: task.currentOwner,
          reason: 'Updated schedule',
          metadata: { date: updated.date, time: updated.time || null },
        });
      }
      break;
    }
  }

  return { updatedTask: updated, newEvents, notifications };
}

/**
 * Automatic next-day rollover for an organization:
 * Moves unfinished one-time tasks from past dates to `targetDate` (today),
 * preserving `originalDate`, `originalTime`, `originalDueAt`, and full chain.
 */
export function computeOrgRollover(params: {
  tasks: Task[];
  organizationId: string;
  targetDate?: string;
  nextEventId: () => string;
}): {
  movedCount: number;
  updatedTasks: Task[];
  newEvents: TaskEvent[];
  notifications: TeamNotification[];
} {
  const today = params.targetDate || todayKey();
  const nowIso = new Date().toISOString();
  const newEvents: TaskEvent[] = [];
  const notifications: TeamNotification[] = [];
  let movedCount = 0;

  const updatedTasks = params.tasks.map((task) => {
    if (task.organizationId !== params.organizationId) return task;
    if (task.archived || task.repeat !== 'none') return task;
    if (task.status === 'COMPLETED' || task.status === 'CANCELLED') return task;
    if (task.date >= today) return task;
    if (task.completions?.[task.date]) return task;

    movedCount += 1;
    const fromDate = task.date;
    const pendingDays = Math.max(1, diffDays(task.originalDate || fromDate, today));

    newEvents.push({
      id: params.nextEventId(),
      taskId: task.id,
      organizationId: task.organizationId,
      actorId: task.currentOwner,
      eventType: 'MISSED',
      fromUserId: task.currentOwner,
      toUserId: task.currentOwner,
      reason: `Missed deadline on ${fromDate}`,
      metadata: { missedDate: fromDate },
      createdAt: nowIso,
    });

    newEvents.push({
      id: params.nextEventId(),
      taskId: task.id,
      organizationId: task.organizationId,
      actorId: task.currentOwner,
      eventType: 'ROLLED_OVER',
      fromUserId: task.currentOwner,
      toUserId: task.currentOwner,
      reason: 'Not completed',
      metadata: {
        fromDate,
        toDate: today,
        originalDate: task.originalDate || fromDate,
        pendingDays,
      },
      createdAt: nowIso,
    });

    notifications.push(
      makeNotification({
        organizationId: task.organizationId,
        userId: task.currentOwner,
        taskId: task.id,
        kind: 'rollover',
        title: 'Yesterday’s task is still pending',
        body: `"${task.title}" moved to today (${pendingDays} day${pendingDays === 1 ? '' : 's'} pending).`,
      }),
    );

    return {
      ...task,
      date: today,
      dueAt: task.time ? `${today}T${task.time}:00` : undefined,
      rolloverCount: (task.rolloverCount || 0) + 1,
      pendingDays,
      status: 'OVERDUE' as TaskStatus,
      updatedAt: nowIso,
    };
  });

  return { movedCount, updatedTasks, newEvents, notifications };
}
