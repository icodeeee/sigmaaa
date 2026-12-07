'use client';

import { useMemo, useState } from 'react';
import { useSigma } from '@/hooks/useSigma';
import { formatTime } from '@/lib/date';
import { isCompleted, tasksForDate } from '@/lib/tasks';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icons';

export function EveningReviewSheet({
  open,
  date,
  onClose,
}: {
  open: boolean;
  date: string;
  onClose: () => void;
}) {
  const {
    myTasks,
    events,
    currentUser,
    toggleComplete,
    moveUnfinishedToTomorrow,
    dismissReview,
  } = useSigma();
  const [busy, setBusy] = useState(false);

  const summary = useMemo(() => {
    const due = tasksForDate(myTasks, date);
    const done = due.filter((t) => isCompleted(t, date));
    const pending = due.filter(
      (t) => !isCompleted(t, date) && t.status !== 'CANCELLED',
    );
    const missed = pending.filter((t) => t.status === 'OVERDUE');

    const todayEvents = events.filter(
      (e) => e.createdAt.slice(0, 10) === date,
    );
    const delegated = currentUser
      ? todayEvents.filter(
          (e) =>
            e.eventType === 'DELEGATED' && e.actorId === currentUser.id,
        ).length
      : 0;
    const received = currentUser
      ? todayEvents.filter(
          (e) =>
            (e.eventType === 'ASSIGNED' || e.eventType === 'DELEGATED') &&
            e.toUserId === currentUser.id,
        ).length
      : 0;

    return {
      completed: done.length,
      missed: missed.length,
      delegated,
      received,
      pending,
    };
  }, [currentUser, date, events, myTasks]);

  const moveAll = async () => {
    setBusy(true);
    await moveUnfinishedToTomorrow(date);
    dismissReview(date);
    setBusy(false);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="SIGMA Daily Summary"
      description="Unfinished tasks move automatically at day’s end with full history intact."
      footer={
        summary.pending.length > 0 ? (
          <div className="flex flex-col gap-2">
            <Button full size="lg" disabled={busy} onClick={() => void moveAll()}>
              <Icon name="arrowRight" size={16} />
              Move all to tomorrow ({summary.pending.length})
            </Button>
            <Button
              variant="secondary"
              full
              onClick={() => {
                dismissReview(date);
                onClose();
              }}
            >
              Keep on today
            </Button>
          </div>
        ) : (
          <Button
            full
            size="lg"
            onClick={() => {
              dismissReview(date);
              onClose();
            }}
          >
            Finish day
          </Button>
        )
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-5 gap-1.5 rounded-2xl border border-line bg-canvas p-3 text-center">
          <StatCell label="Done" value={summary.completed} />
          <StatCell label="Missed" value={summary.missed} danger={summary.missed > 0} />
          <StatCell label="Delegated" value={summary.delegated} />
          <StatCell label="Received" value={summary.received} />
          <StatCell label="Pending" value={summary.pending.length} />
        </div>

        {summary.pending.length > 0 ? (
          <div>
            <p className="label-xs mb-2 text-muted">Still pending</p>
            <div className="divide-y divide-line/70 rounded-2xl border border-line bg-canvas px-3.5">
              {summary.pending.map((task) => (
                <div
                  key={task.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[14.5px] font-medium">
                      {task.title}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      {task.id}
                      {task.time ? ` · ${formatTime(task.time)}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleComplete(task.id, date)}
                    className="tap shrink-0 rounded-full border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold"
                  >
                    Complete
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-line bg-canvas p-5 text-center">
            <p className="text-[15px] font-semibold">Clean sweep today.</p>
            <p className="mt-1 text-[13px] text-muted">
              Every task on your list is completed.
            </p>
          </div>
        )}
      </div>
    </Sheet>
  );
}

function StatCell({
  label,
  value,
  danger = false,
}: {
  label: string;
  value: number;
  danger?: boolean;
}) {
  return (
    <div>
      <p
        className={`num text-[18px] font-semibold leading-tight ${
          danger ? 'text-high' : 'text-ink'
        }`}
      >
        {value}
      </p>
      <p className="mt-1 text-[10px] font-medium uppercase tracking-wider text-muted">
        {label}
      </p>
    </div>
  );
}
