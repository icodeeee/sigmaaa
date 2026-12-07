'use client';

import { useMemo, useState } from 'react';
import { triggerHaptic, useSigma } from '@/hooks/useSigma';
import { useInstall } from '@/hooks/useInstall';
import { useNow } from '@/hooks/useNow';
import { addDays, formatTime, greeting, prettyDate, todayKey } from '@/lib/date';
import { dailyQuote } from '@/lib/motivation';
import {
  buildSmartQueue,
  dayStats,
  focusTasksForDay,
  missedDurationLabel,
} from '@/lib/tasks';
import type { Task } from '@/lib/types';
import { cn } from '@/lib/cn';
import { Icon, SigmaMark } from '@/components/ui/Icons';
import { Button } from '@/components/ui/Button';
import { TaskRow } from '@/components/tasks/TaskRow';
import { SwipeDecisionDeck } from './SwipeDecisionDeck';
import { FocusPickerSheet } from './FocusPickerSheet';
import { EveningReviewSheet } from './EveningReviewSheet';

export function HomeView({
  onAddTask,
  onOpenTask,
  onDelegateTask,
  onCantDoTask,
  onInstall,
}: {
  onAddTask: (date?: string) => void;
  onOpenTask: (id: string) => void;
  onDelegateTask: (task: Task) => void;
  onCantDoTask: (task: Task) => void;
  onInstall: () => void;
}) {
  const {
    myTasks,
    users,
    currentUser,
    settings,
    meta,
    permission,
    pushConnection,
    installed,
    toggleComplete,
    performTaskAction,
    enableNotifications,
    dismissReview,
    dismissInstallTip,
    streak,
  } = useSigma();
  const { platform } = useInstall();
  const now = useNow();
  const today = todayKey();

  const [focusOpen, setFocusOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  const stats = useMemo(() => dayStats(myTasks, today), [myTasks, today]);
  const queue = useMemo(
    () =>
      currentUser
        ? buildSmartQueue(myTasks, currentUser.id, now)
        : {
            decisionQueue: [],
            missed: [],
            nowBucket: [],
            nextBucket: [],
            laterBucket: [],
            completedToday: [],
          },
    [currentUser, myTasks, now],
  );
  const focus = useMemo(
    () => focusTasksForDay(myTasks, meta, today),
    [myTasks, meta, today],
  );

  const firstName = (currentUser?.name || settings.name).trim().split(/\s+/)[0];
  const remaining = stats.total - stats.done;
  const allDone = stats.total > 0 && remaining === 0;
  const daily = dailyQuote(settings.motivationStyle, today);
  const showEvening =
    now.getHours() >= settings.eveningReviewHour &&
    stats.total > 0 &&
    !meta.reviewDismissed[today];

  const iosNeedsInstall = platform === 'ios' && !installed;
  const showInstallTip = iosNeedsInstall && !meta.installTipDismissed;
  const showEnableTip = !iosNeedsInstall && permission === 'default' && pushConnection.state === 'off';

  const handleAccept = async (task: Task) => {
    triggerHaptic(15);
    await performTaskAction(
      task.id,
      { action: 'ACCEPT' },
      { toastMessage: `✓ Accepted: ${task.title}` },
    );
  };

  return (
    <div className="animate-fade-in">
      <header className="home-header mb-7">
        <h1 className="text-balance text-[30px] font-semibold leading-[1.08] tracking-[-0.038em]">
          {greeting(now)}
          {firstName ? `, ${firstName}` : ''}{' '}
          <span className="inline-block text-[26px]">👋</span>
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <p className="text-[13.5px] text-muted">{prettyDate(today)}</p>
          {currentUser && (
            <>
              <span className="h-1 w-1 rounded-full bg-line" aria-hidden="true" />
              <span className="num text-[12px] font-semibold text-muted">
                {currentUser.id}
              </span>
            </>
          )}
          {streak >= 2 && (
            <>
              <span className="h-1 w-1 rounded-full bg-line" aria-hidden="true" />
              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-muted">
                <Icon name="flame" size={13} className="text-ink" />
                {streak} day streak
              </span>
            </>
          )}
        </div>
      </header>

      <section aria-label="Today’s progress" className="home-progress mb-7">
        <div className="mb-2.5 flex items-end justify-between gap-4">
          <div>
            <p className="label-xs text-muted">Today’s Progress</p>
            <p className="mt-1.5 text-[14px] text-muted">
              <span className="num text-[19px] font-semibold text-ink">
                {stats.done}
              </span>
              <span className="num"> / {stats.total} completed</span>
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {stats.total > 0 && (
              <button
                type="button"
                onClick={() => setReviewOpen(true)}
                className="tap rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-ink"
              >
                Summary
              </button>
            )}
            <p className="num text-[28px] font-semibold leading-none tracking-[-0.045em]">
              {stats.percent}
              <span className="text-[14px] font-medium text-muted">%</span>
            </p>
          </div>
        </div>
        <div
          className="h-[6px] overflow-hidden rounded-full bg-line/80"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={stats.percent}
        >
          <div
            className="h-full rounded-full bg-ink transition-[width] duration-500 ease-out dark:bg-accent"
            style={{ width: `${stats.percent}%` }}
          />
        </div>
      </section>

      {(showInstallTip || showEnableTip) && (
        <div className="mb-7">
          {showInstallTip ? (
            <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3.5 py-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-canvas text-ink dark:bg-elevated">
                <Icon name="install" size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium">Install SIGMA</p>
                <p className="mt-0.5 text-[12px] leading-snug text-muted">
                  Add it to your Home Screen to get team & task alerts.
                </p>
              </div>
              <button
                type="button"
                onClick={onInstall}
                className="tap shrink-0 rounded-full bg-ink px-3 py-1.5 text-[12px] font-semibold text-canvas"
              >
                How
              </button>
              <button
                type="button"
                onClick={dismissInstallTip}
                aria-label="Dismiss install tip"
                className="tap grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted"
              >
                <Icon name="x" size={15} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3.5 py-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-canvas text-ink dark:bg-elevated">
                <Icon name="bell" size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium">Turn on reminders</p>
                <p className="mt-0.5 text-[12px] leading-snug text-muted">
                  Get instant nudges for deadlines and assigned tasks.
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="h-8 shrink-0 rounded-full px-3 text-[12px]"
                onClick={() => void enableNotifications()}
              >
                Enable
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Signature Decision Swipe Card Deck */}
      <SwipeDecisionDeck
        tasks={queue.decisionQueue}
        users={users}
        onAccept={(t) => void handleAccept(t)}
        onCantDo={onCantDoTask}
        onDelegate={onDelegateTask}
        onOpenTask={onOpenTask}
      />

      {showEvening && (
        <div className="relative mb-7">
          <button
            type="button"
            onClick={() => setReviewOpen(true)}
            className="tap flex w-full items-center gap-4 rounded-[24px] bg-ink px-5 py-4 text-left text-canvas dark:bg-surface dark:text-ink dark:ring-1 dark:ring-line"
          >
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-canvas/50 dark:text-muted">
                Daily summary
              </p>
              <p className="mt-1.5 text-[18px] font-semibold leading-tight tracking-[-0.02em]">
                {allDone ? 'A clean sweep.' : 'Review & roll over'}
              </p>
              <p className="mt-1 text-[12.5px] text-canvas/60 dark:text-muted">
                {allDone
                  ? 'Every task completed.'
                  : `${stats.done} of ${stats.total} completed · move pending to tomorrow`}
              </p>
            </div>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-[#101010]">
              <Icon name="arrowRight" size={18} />
            </span>
          </button>
          <button
            type="button"
            onClick={() => dismissReview(today)}
            aria-label="Dismiss daily summary"
            className="tap absolute -right-1 -top-1 grid h-8 w-8 place-items-center rounded-full bg-canvas text-muted shadow-sm ring-1 ring-line"
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      )}

      {/* MISSED / OVERDUE QUEUE */}
      {queue.missed.length > 0 && (
        <section aria-label="Missed tasks" className="mb-8">
          <SectionHeading
            title="Missed"
            meta={`${queue.missed.length} need action`}
            tone="danger"
          />
          <div className="space-y-2.5">
            {queue.missed.map((task) => {
              const missedFor = missedDurationLabel(task, now);
              return (
                <div
                  key={task.id}
                  className="rounded-[20px] border border-high/30 bg-surface p-4"
                >
                  <button
                    type="button"
                    onClick={() => onOpenTask(task.id)}
                    className="w-full text-left"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-high">
                      <span>⚠️ Missed{missedFor ? ` by ${missedFor}` : ''}</span>
                      <span className="num text-muted">{task.id}</span>
                    </div>
                    <p className="mt-1.5 text-[16px] font-semibold leading-snug">
                      {task.title}
                    </p>
                    <p className="mt-0.5 text-[12px] text-muted">
                      {task.time ? formatTime(task.time) : 'Anytime'}
                      {task.pendingDays > 0
                        ? ` · Pending ${task.pendingDays} day${task.pendingDays === 1 ? '' : 's'}`
                        : ''}
                    </p>
                  </button>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => void toggleComplete(task.id, task.date)}
                      className="tap rounded-full bg-ink px-3 py-1.5 text-[11.5px] font-semibold text-canvas dark:bg-accent dark:text-[#101010]"
                    >
                      Do now
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void performTaskAction(
                          task.id,
                          {
                            action: 'RESCHEDULE',
                            date: addDays(today, 1),
                            time: task.time || '09:00',
                            reason: 'Rescheduled from Missed queue',
                          },
                          { toastMessage: 'Moved to tomorrow' },
                        )
                      }
                      className="tap rounded-full border border-line bg-canvas px-3 py-1.5 text-[11.5px] font-semibold"
                    >
                      Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelegateTask(task)}
                      className="tap rounded-full border border-line bg-canvas px-3 py-1.5 text-[11.5px] font-semibold"
                    >
                      Delegate
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void performTaskAction(
                          task.id,
                          { action: 'CANCEL', reason: 'Dismissed from Missed queue' },
                          { toastMessage: 'Task dismissed' },
                        )
                      }
                      className="tap rounded-full px-2.5 py-1.5 text-[11.5px] font-medium text-muted hover:text-ink"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Focus Strip */}
      {focus.length > 0 && (
        <section aria-label="What matters today" className="mb-7">
          <SectionHeading
            title="What matters today?"
            icon="flame"
            action="Edit"
            onAction={() => setFocusOpen(true)}
          />
          <div className="divide-y divide-line/70 rounded-[20px] border border-line bg-surface px-3.5">
            {focus.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                dateKey={today}
                users={users}
                onAssign={onDelegateTask}
                onToggle={toggleComplete}
                onOpen={onOpenTask}
              />
            ))}
          </div>
        </section>
      )}

      {/* Smart Queue: NOW / NEXT / LATER */}
      {queue.nowBucket.length === 0 &&
      queue.nextBucket.length === 0 &&
      queue.laterBucket.length === 0 &&
      queue.decisionQueue.length === 0 &&
      queue.missed.length === 0 ? (
        allDone ? (
          <div className="rounded-[22px] border border-line bg-surface px-5 py-6 text-center">
            <span className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-accent text-[#101010]">
              <Icon name="check" size={17} strokeWidth={3} />
            </span>
            <h2 className="mt-3.5 text-[19px] font-semibold tracking-[-0.02em]">
              You’re clear for today.
            </h2>
            <p className="mx-auto mt-1.5 max-w-[260px] text-[13px] text-muted">
              All {stats.total} tasks completed. Tap + anytime to create or assign a task.
            </p>
          </div>
        ) : (
          <EmptyToday onAdd={() => onAddTask(today)} />
        )
      ) : (
        <div className="space-y-7">
          {queue.nowBucket.length > 0 && (
            <section aria-label="Now">
              <SectionHeading
                title="Now"
                meta={`${queue.nowBucket.length} immediate`}
              />
              <div className="divide-y divide-line/60 rounded-[20px] border border-line bg-surface px-3.5">
                {queue.nowBucket.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    dateKey={today}
                    users={users}
                onAssign={onDelegateTask}
                    onToggle={toggleComplete}
                    onOpen={onOpenTask}
                  />
                ))}
              </div>
            </section>
          )}

          {queue.nextBucket.length > 0 && (
            <section aria-label="Next">
              <SectionHeading title="Next" meta="Up next" />
              <div className="divide-y divide-line/60">
                {queue.nextBucket.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    dateKey={today}
                    users={users}
                onAssign={onDelegateTask}
                    onToggle={toggleComplete}
                    onOpen={onOpenTask}
                  />
                ))}
              </div>
            </section>
          )}

          {queue.laterBucket.length > 0 && (
            <section aria-label="Later">
              <SectionHeading title="Later" meta="Later today" />
              <div className="divide-y divide-line/60">
                {queue.laterBucket.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    dateKey={today}
                    users={users}
                onAssign={onDelegateTask}
                    onToggle={toggleComplete}
                    onOpen={onOpenTask}
                  />
                ))}
              </div>
            </section>
          )}

          {focus.length === 0 && stats.total > 0 && (
            <button
              type="button"
              onClick={() => setFocusOpen(true)}
              className="tap flex w-full items-center justify-between rounded-2xl border border-dashed border-ink/15 px-4 py-3 text-left dark:border-white/15"
            >
              <span className="text-[13px] font-medium">
                Pick up to 3 focus tasks for today
              </span>
              <span className="text-[12px] font-semibold text-muted">Pick →</span>
            </button>
          )}
        </div>
      )}

      <footer className="mt-14 flex flex-col items-center px-6 text-center">
        <div className="mb-3 h-px w-8 bg-line" />
        <p className="text-balance text-[13px] leading-relaxed text-muted">
          “{daily}”
        </p>
        <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted/60">
          Decide what happens to every task
        </p>
      </footer>

      <FocusPickerSheet
        open={focusOpen}
        date={today}
        onClose={() => setFocusOpen(false)}
      />
      <EveningReviewSheet
        open={reviewOpen}
        date={today}
        onClose={() => setReviewOpen(false)}
      />
    </div>
  );
}

function SectionHeading({
  title,
  meta,
  icon,
  action,
  onAction,
  tone = 'default',
}: {
  title: string;
  meta?: string;
  icon?: 'flame';
  action?: string;
  onAction?: () => void;
  tone?: 'default' | 'danger';
}) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-3">
      <h2
        className={cn(
          'flex items-center gap-1.5 text-[15px] font-semibold tracking-[-0.015em]',
          tone === 'danger' && 'text-high',
        )}
      >
        {icon === 'flame' && <Icon name="flame" size={16} />}
        {title}
      </h2>
      {action ? (
        <button
          type="button"
          onClick={onAction}
          className="tap text-[12.5px] font-medium text-muted hover:text-ink"
        >
          {action}
        </button>
      ) : meta ? (
        <span className="text-[11.5px] text-muted">{meta}</span>
      ) : null}
    </div>
  );
}

function EmptyToday({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="home-empty flex flex-col items-center px-6 py-10 text-center">
      <div className="home-empty-mark grid h-[72px] w-[72px] place-items-center rounded-full border border-line bg-surface">
        <SigmaMark size={36} />
      </div>
      <h2 className="mt-6 text-[21px] font-semibold tracking-[-0.025em]">
        A clear day.
      </h2>
      <p className="mt-1.5 max-w-[260px] text-balance text-[13.5px] leading-relaxed text-muted">
        Nothing waiting on your queue. Add a personal task or assign one to your team.
      </p>
      <Button className="mt-6" onClick={onAdd}>
        <Icon name="plus" size={17} />
        Add a task
      </Button>
    </div>
  );
}
