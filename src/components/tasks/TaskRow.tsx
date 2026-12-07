'use client';

import { TaskArtwork, TaskCategoryLabel } from './TaskArtwork';

import type { Task, User } from '@/lib/types';
import { formatTime, shortDate } from '@/lib/date';
import { isPersonalTask, userDisplayName, canManageTask } from '@/lib/hierarchy';
import {
  isCompleted,
  isRecurring,
  missedDurationLabel,
  repeatLabel,
  STATUS_LABELS,
} from '@/lib/tasks';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icons';
import { useSigma } from '@/hooks/useSigma';

const PRIORITY_COLOR = {
  high: 'bg-high',
  medium: 'bg-medium',
  low: 'bg-muted/45',
} as const;

export function TaskRow({
  task,
  dateKey,
  users = [],
  onToggle,
  onOpen,
  overdue = false,
  disableToggle = false,
  metaMode = 'default',
  showAssignee = false,
  onAssign,
}: {
  task: Task;
  dateKey: string;
  users?: User[];
  onToggle?: (id: string, key: string) => void;
  onOpen?: (id: string) => void;
  overdue?: boolean;
  disableToggle?: boolean;
  metaMode?: 'default' | 'done';
  showAssignee?: boolean;
  onAssign?: (task: Task) => void;
}) {
  const { currentUser } = useSigma();
  const canAssign = Boolean(onAssign && currentUser && canManageTask(currentUser, task, users) && (currentUser.role === 'admin' || currentUser.permissions.canDelegate) && !task.archived && task.status !== 'CANCELLED');
  const done = isCompleted(task, dateKey);
  const showBell = task.reminder && Boolean(task.time) && !done;
  const personal = isPersonalTask(task);
  const missedFor = overdue ? missedDurationLabel(task) : null;
  const assignerName = userDisplayName(task.assignedBy, users);
  const ownerName = userDisplayName(task.currentOwner, users);

  return (
    <div
      className={cn(
        'task-visual group my-2 flex min-h-[82px] items-center gap-2.5 rounded-2xl border border-line/60 bg-surface px-2.5 py-3',
        done && 'opacity-[0.58]',
      )}
    >
      <TaskArtwork task={task} />
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}
        disabled={disableToggle}
        onClick={() => onToggle?.(task.id, dateKey)}
        className="tap -ml-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-full disabled:cursor-default"
      >
        <span
          className={cn(
            'grid h-[25px] w-[25px] place-items-center rounded-full border-[1.7px] transition-colors',
            done
              ? 'border-ink bg-ink text-canvas dark:border-accent dark:bg-accent dark:text-[#101010]'
              : 'border-ink/25 bg-transparent dark:border-white/30',
            disableToggle && !done && 'border-ink/15 dark:border-white/15',
          )}
        >
          {done && (
            <Icon
              name="check"
              size={14}
              strokeWidth={3.2}
              className="animate-check-pop"
            />
          )}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onOpen?.(task.id)}
        className="min-w-0 flex-1 rounded-xl py-1 text-left focus-visible:outline-offset-2"
      >
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'line-clamp-2 text-[15px] font-medium leading-snug tracking-[-0.01em]',
              done && 'text-muted line-through decoration-[1.2px]',
            )}
          >
            {task.title}
          </span>

        </div>

        <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] leading-none text-muted">
          <span
            className={cn('h-1.5 w-1.5 shrink-0 rounded-full', PRIORITY_COLOR[task.priority])}
            aria-hidden="true"
          />

          <TaskCategoryLabel task={task} />
          {metaMode === 'done' ? (
            <span>
              Completed {shortDate(dateKey)} · {task.id}
            </span>
          ) : (
            <>
              {overdue ? (
                <span className="font-medium text-high">
                  Missed{missedFor ? ` by ${missedFor}` : ` · ${shortDate(task.date)}`}
                </span>
              ) : (
                <span>{task.time ? formatTime(task.time) : 'Anytime'}</span>
              )}

              {!personal && (
                <>
                  <span aria-hidden="true" className="text-muted/50">
                    ·
                  </span>
                  <span>
                    {showAssignee
                      ? `Owner: ${ownerName}`
                      : `From ${assignerName}`}
                  </span>
                </>
              )}

              {task.pendingDays > 0 && !done && (
                <>
                  <span aria-hidden="true" className="text-muted/50">
                    ·
                  </span>
                  <span className="text-high">{task.pendingDays}d pending</span>
                </>
              )}

              {isRecurring(task) && (
                <>
                  <span aria-hidden="true" className="text-muted/50">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Icon name="repeat" size={11} strokeWidth={2} />
                    {repeatLabel(task)}
                  </span>
                </>
              )}

              {!done && !personal && (
                <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', ['OVERDUE', 'ESCALATED', 'REJECTED'].includes(task.status) ? 'bg-high/15 text-high' : 'bg-ink/5 text-muted dark:bg-white/5')}>
                  {['ASSIGNED', 'DELEGATED'].includes(task.status) ? 'Awaiting response' : STATUS_LABELS[task.status]}
                </span>
              )}
            </>
          )}
        </span>
      </button>

      {canAssign && !done ? (
        <button type="button" aria-label={`Assign ${task.title}`} onClick={() => onAssign?.(task)} className="tap flex min-h-11 max-w-[96px] shrink-0 items-center gap-1 rounded-full border border-line bg-surface/90 px-2.5 text-[11px] font-semibold text-muted hover:text-ink"><Icon name="user" size={13} /><span className="truncate">{task.currentOwner === currentUser?.id ? 'Assign' : ownerName.split(' ')[0]}</span></button>
      ) : showBell && (
        <span className="grid h-7 w-7 shrink-0 place-items-center text-muted/70">
          <Icon name="bell" size={14} />
          <span className="sr-only">Reminder set</span>
        </span>
      )}
    </div>
  );
}
