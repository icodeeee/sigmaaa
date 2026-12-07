'use client';

import { useMemo, useState } from 'react';
import { useSigma } from '@/hooks/useSigma';
import { addDays, formatTime, shortDate, todayKey } from '@/lib/date';
import { buildDelegationChain, userDisplayName, canManageTask } from '@/lib/hierarchy';
import { STATUS_LABELS } from '@/lib/tasks';
import type { Task, TaskEvent } from '@/lib/types';
import { cn } from '@/lib/cn';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { TaskArtwork, TaskCategoryLabel } from './TaskArtwork';
import { Icon } from '@/components/ui/Icons';

const EVENT_VERB: Record<TaskEvent['eventType'], string> = {
  CREATED: 'created task',
  ASSIGNED: 'assigned to',
  ACCEPTED: 'accepted task',
  IN_PROGRESS: 'started working',
  REJECTED: 'couldn’t complete',
  DELEGATED: 'delegated to',
  RESCHEDULED: 'rescheduled',
  SNOOZED: 'snoozed',
  ESCALATED: 'escalated to',
  COMPLETED: 'completed task',
  MISSED: 'missed deadline',
  ROLLED_OVER: 'auto-moved to next day',
  CANCELLED: 'cancelled task',
  COMMENTED: 'commented',
  RECALLED: 'took task back',
};

function formatClock(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function TaskDetailSheet({
  taskId,
  open,
  onClose,
  onEdit,
  onDelegate,
  onCantDo,
}: {
  taskId: string | null;
  open: boolean;
  onClose: () => void;
  onEdit: (id: string) => void;
  onDelegate: (task: Task) => void;
  onCantDo: (task: Task) => void;
}) {
  const {
    tasks,
    events,
    comments,
    users,
    currentUser,
    performTaskAction,
    toggleComplete,
    addComment,
  } = useSigma();

  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);

  const task = useMemo(
    () => (taskId ? tasks.find((t) => t.id === taskId) || null : null),
    [taskId, tasks],
  );

  const taskEvents = useMemo(
    () =>
      task
        ? events
            .filter((e) => e.taskId === task.id)
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        : [],
    [events, task],
  );

  const taskComments = useMemo(
    () =>
      task
        ? comments
            .filter((c) => c.taskId === task.id)
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        : [],
    [comments, task],
  );

  if (!task || !currentUser) return null;

  const chain = buildDelegationChain(task, taskEvents);
  const isOwner = task.currentOwner === currentUser.id;
  const canManage = canManageTask(currentUser, task, users);
  const isAssignerOrManager = canManage && !isOwner;
  const isDone = task.status === 'COMPLETED';
  const canRecall = isAssignerOrManager && !isOwner && !isDone && task.status !== 'CANCELLED';
  const needsEscalationAttention =
    (task.status === 'OVERDUE' ||
      task.status === 'ESCALATED' ||
      task.status === 'REJECTED') &&
    isAssignerOrManager &&
    !isDone;

  const postComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || busy) return;
    setBusy(true);
    const ok = await addComment(task.id, commentText);
    if (ok) setCommentText('');
    setBusy(false);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={task.title}
      description={`${task.id} · ${STATUS_LABELS[task.status]}`}
    >
      <div className="space-y-5">
        <div className="task-visual flex min-h-[110px] items-end rounded-2xl border border-line bg-surface p-4">
          <TaskArtwork task={task} />
          <TaskCategoryLabel task={task} />
        </div>
        {task.description && (
          <p className="text-[13.5px] leading-relaxed text-muted">
            {task.description}
          </p>
        )}

        {/* Accountability Summary */}
        <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-line bg-canvas p-3.5 text-[12.5px]">
          <div>
            <p className="label-xs text-muted">Created by</p>
            <p className="mt-1 font-semibold">
              {userDisplayName(task.createdBy, users)}
            </p>
          </div>
          <div>
            <p className="label-xs text-muted">Current owner</p>
            <p className="mt-1 font-semibold">
              {userDisplayName(task.currentOwner, users)}
            </p>
          </div>
          <div>
            <p className="label-xs text-muted">Original deadline</p>
            <p className="mt-1 font-medium">
              {shortDate(task.originalDate)}
              {task.originalTime ? ` · ${formatTime(task.originalTime)}` : ''}
            </p>
          </div>
          <div>
            <p className="label-xs text-muted">Current deadline</p>
            <p className="mt-1 font-medium">
              {shortDate(task.date)}
              {task.time ? ` · ${formatTime(task.time)}` : ''}
            </p>
          </div>
          {task.pendingDays > 0 && (
            <div className="col-span-2 border-t border-line pt-2 text-[12px] font-medium text-high">
              Pending for {task.pendingDays} day{task.pendingDays === 1 ? '' : 's'} ·
              Rolled over {task.rolloverCount}×
            </div>
          )}
        </div>

        {/* Visual Delegation Chain */}
        <div>
          <p className="label-xs mb-2 text-muted">Delegation chain</p>
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-line bg-canvas px-3.5 py-3">
            {chain.map((uid, idx) => {
              const member = users.find((u) => u.id === uid);
              const isCurrent = idx === chain.length - 1;
              return (
                <div key={`${uid}-${idx}`} className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      'rounded-full px-2.5 py-1 text-[12px] font-semibold',
                      isCurrent
                        ? 'bg-ink text-canvas dark:bg-accent dark:text-[#101010]'
                        : 'bg-surface text-ink ring-1 ring-line',
                    )}
                    title={uid}
                  >
                    {member?.name || uid}
                  </span>
                  {idx < chain.length - 1 && (
                    <Icon name="arrowRight" size={13} className="text-muted" />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Escalation / Assigner Recovery Controls */}
        {(needsEscalationAttention || canRecall) && (
          <div className="rounded-2xl border border-high/35 bg-high/5 p-3.5">
            <p className="label-xs text-high">Assigner / Escalation controls</p>
            <p className="mt-1 text-[12.5px] text-muted">
              {userDisplayName(task.currentOwner, users)} currently holds this task.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={async () => {
                  await performTaskAction(
                    task.id,
                    { action: 'RECALL', reason: 'Taken back by assigner' },
                    { toastMessage: 'Task taken back' },
                  );
                }}
              >
                Take task back
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  onClose();
                  onDelegate(task);
                }}
              >
                Assign again
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  await performTaskAction(
                    task.id,
                    {
                      action: 'RESCHEDULE',
                      date: addDays(todayKey(), 1),
                      time: task.time || '10:00',
                      reason: 'Deadline extended by assigner',
                    },
                    { toastMessage: 'Deadline extended to tomorrow' },
                  );
                }}
              >
                Extend deadline
              </Button>
            </div>
          </div>
        )}

        {/* Owner Quick Action Row */}
        {canManage && task.status !== 'CANCELLED' && (
          <div className="flex flex-wrap gap-2">
            {isOwner && !isDone && (
              <>
                <Button
                  size="sm"
                  onClick={() => void toggleComplete(task.id, task.date)}
                >
                  <Icon name="check" size={14} />
                  Mark completed
                </Button>
                {task.status !== 'IN_PROGRESS' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void performTaskAction(
                        task.id,
                        { action: 'START' },
                        { toastMessage: 'In progress' },
                      )
                    }
                  >
                    In Progress
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onClose();
                    onDelegate(task);
                  }}
                >
                  Delegate
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onClose();
                    onCantDo(task);
                  }}
                >
                  Can’t do
                </Button>
              </>
            )}
            {isDone && (isOwner || currentUser.role === 'admin') && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void toggleComplete(task.id, task.date)}
              >
                Reopen task
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                onClose();
                onEdit(task.id);
              }}
            >
              <Icon name="pen" size={14} />
              Edit
            </Button>
          </div>
        )}

        {/* Task Comments */}
        <div>
          <p className="label-xs mb-2 text-muted">Comments</p>
          {taskComments.length > 0 && (
            <div className="mb-2.5 space-y-2">
              {taskComments.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-line bg-canvas px-3.5 py-2.5"
                >
                  <div className="flex items-center justify-between text-[11px] text-muted">
                    <span className="font-semibold text-ink">
                      {userDisplayName(c.authorId, users)}
                    </span>
                    <span>{formatClock(c.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-[13px]">{c.body}</p>
                </div>
              ))}
            </div>
          )}
          <form onSubmit={postComment} className="flex gap-2">
            <input
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Add an update or note…"
              maxLength={400}
              className="min-w-0 flex-1 rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-[13.5px] focus:border-ink focus:outline-none"
            />
            <Button
              type="submit"
              size="sm"
              disabled={!commentText.trim() || busy}
            >
              <Icon name="send" size={14} />
            </Button>
          </form>
        </div>

        {/* Immutable Audit Timeline */}
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <p className="label-xs text-muted">Task history · Immutable</p>
            <span className="text-[11px] text-muted">
              {taskEvents.length} events
            </span>
          </div>
          <ol className="relative space-y-3 border-l border-line pl-4">
            {taskEvents.map((ev) => {
              const actorName = userDisplayName(ev.actorId, users);
              const targetName =
                ev.toUserId && ev.toUserId !== ev.actorId
                  ? userDisplayName(ev.toUserId, users)
                  : null;
              return (
                <li key={ev.id} className="relative text-[12.5px]">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface',
                      ev.eventType === 'COMPLETED'
                        ? 'bg-accent'
                        : ev.eventType === 'REJECTED' || ev.eventType === 'ESCALATED' || ev.eventType === 'MISSED'
                          ? 'bg-high'
                          : 'bg-ink',
                    )}
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                    <span className="num font-medium">{formatClock(ev.createdAt)}</span>
                    <span className="num opacity-75">{ev.id}</span>
                  </div>
                  <p className="mt-0.5 font-medium text-ink">
                    {actorName} {EVENT_VERB[ev.eventType]}
                    {targetName ? ` ${targetName}` : ''}
                  </p>
                  {ev.reason && (
                    <p className="mt-0.5 text-[12px] text-muted">
                      Reason: “{ev.reason}”
                    </p>
                  )}
                  {ev.comment && (
                    <p className="mt-0.5 text-[12px] italic text-muted">
                      “{ev.comment}”
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </Sheet>
  );
}
