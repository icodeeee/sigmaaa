'use client';

import { useMemo, useState } from 'react';
import { useSigma } from '@/hooks/useSigma';
import { formatTime, shortDate } from '@/lib/date';
import {
  formatChainNames,
  getSubordinateIds,
  userDisplayName,
  canManageTask,
} from '@/lib/hierarchy';
import { getUserAvailability } from '@/lib/scheduling';
import { STATUS_LABELS } from '@/lib/tasks';
import type {
  Task,
  User,
} from '@/lib/types';
import { cn } from '@/lib/cn';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { TaskArtwork, TaskCategoryLabel } from '@/components/tasks/TaskArtwork';
import { Icon } from '@/components/ui/Icons';

type TeamTab = 'reports' | 'assigned' | 'people';

export function TeamView({
  onOpenTask,
  onDelegateTask,
}: {
  onOpenTask: (id: string) => void;
  onDelegateTask: (task: Task) => void;
}) {
  const {
    organization,
    currentUser,
    users,
    tasks,
    performTaskAction,
  } = useSigma();

  const [tab, setTab] = useState<TeamTab>('reports');
  const [selectedPerson, setSelectedPerson] = useState<User | null>(null);

  // Tasks I Assigned / Participated in
  const assignedByMe = useMemo(() => {
    if (!currentUser) return [];
    return tasks.filter(
      (t) =>
        t.status !== 'CANCELLED' &&
        (t.createdBy === currentUser.id || t.assignedBy === currentUser.id) &&
        !(t.createdBy === currentUser.id && t.currentOwner === currentUser.id && t.chain.length <= 1),
    );
  }, [currentUser, tasks]);

  const reportTasks = useMemo(() => {
    if (!currentUser) return [];
    const reports = getSubordinateIds(currentUser.id, users);
    const admin = currentUser.role === 'admin' || currentUser.permissions.canManageOrg;
    return tasks.filter((task) => !task.archived && task.status !== 'CANCELLED'
      && task.currentOwner !== currentUser.id && (admin || reports.has(task.currentOwner)));
  }, [currentUser, users, tasks]);
  const displayedTasks = tab === 'assigned' ? assignedByMe : reportTasks;

  const metrics = useMemo(() => {
    let completed = 0;
    let pending = 0;
    let overdue = 0;
    let delegated = 0;
    for (const t of displayedTasks) {
      if (t.status === 'COMPLETED') completed += 1;
      else if (t.status === 'OVERDUE' || t.status === 'ESCALATED' || t.status === 'REJECTED') {
        overdue += 1;
      } else pending += 1;
      if (t.chain.length > 2) delegated += 1;
    }
    return { total: displayedTasks.length, completed, pending, overdue, delegated };
  }, [displayedTasks]);

  const visiblePeople = useMemo(() => {
    if (!currentUser) return [];
    const subs = getSubordinateIds(currentUser.id, users);
    return users
      .filter(
        (u) =>
          u.id === currentUser.id ||
          subs.has(u.id) ||
          currentUser.role === 'admin' ||
          currentUser.permissions.canManageOrg,
      )
      .map((u) => {
        const avail = getUserAvailability(tasks, u);
        const delegatedCount = tasks.filter(
          (t) => t.assignedBy === u.id && t.currentOwner !== u.id && t.status !== 'COMPLETED',
        ).length;
        return { user: u, avail, delegatedCount };
      });
  }, [currentUser, tasks, users]);

  const selectedPersonTasks = useMemo(() => {
    if (!selectedPerson) return [];
    return tasks.filter(
      (t) => t.currentOwner === selectedPerson.id && t.status !== 'CANCELLED',
    );
  }, [selectedPerson, tasks]);

  if (!currentUser || !organization) return null;


  return (
    <div className="animate-fade-in">
      <header className="mb-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-[31px] font-semibold leading-[1.08] tracking-[-0.038em]">
              Team
            </h1>
            <p className="mt-1.5 text-[13.5px] text-muted">
              {organization.name} · {users.length} members
            </p>
          </div>

        </div>
      </header>

      <div className="no-scrollbar -mx-5 mb-6 flex gap-2 overflow-x-auto px-5 pb-0.5">
        <Chip selected={tab === 'reports'} onClick={() => setTab('reports')}>
          Team tasks ({reportTasks.length})
        </Chip>
        <Chip selected={tab === 'assigned'} onClick={() => setTab('assigned')}>
          Assigned by me ({assignedByMe.length})
        </Chip>
        <Chip selected={tab === 'people'} onClick={() => setTab('people')}>
          People & Load ({visiblePeople.length})
        </Chip>

      </div>

      {tab !== 'people' && (
        <div className="space-y-6">
          <section className="grid grid-cols-4 gap-2 rounded-[22px] border border-line bg-surface p-3.5 text-center">
            <Metric label="Completed" value={metrics.completed} />
            <Metric label="Pending" value={metrics.pending} />
            <Metric
              label="Overdue"
              value={metrics.overdue}
              danger={metrics.overdue > 0}
            />
            <Metric label="Delegated" value={metrics.delegated} />
          </section>

          {displayedTasks.length === 0 ? (
            <div className="rounded-[22px] border border-line bg-surface px-5 py-9 text-center">
              <p className="text-[16px] font-semibold">No tasks in this view yet.</p>
              <p className="mt-1 text-[13px] text-muted">
                Tasks owned by your reports appear here. Use My work to create and assign a task.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {displayedTasks.map((task) => {
                const owner = userDisplayName(task.currentOwner, users);
                const chainText = formatChainNames(task.chain, users);
                const isIssue =
                  task.status === 'OVERDUE' ||
                  task.status === 'ESCALATED' ||
                  task.status === 'REJECTED';
                return (
                  <div
                    key={task.id}
                    className={cn(
                      'task-visual rounded-[22px] border bg-surface p-4',
                      isIssue ? 'border-high/35' : 'border-line',
                    )}
                  >
                    <TaskArtwork task={task} />
                    <TaskCategoryLabel task={task} />
                    <button
                      type="button"
                      onClick={() => onOpenTask(task.id)}
                      className="w-full text-left"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                        <span
                          className={cn(
                            'rounded-full px-2.5 py-0.5 uppercase tracking-wider',
                            task.status === 'COMPLETED'
                              ? 'bg-accent/40 text-ink dark:bg-accent/20 dark:text-accent'
                              : isIssue
                                ? 'bg-high/15 text-high'
                                : 'bg-canvas text-muted',
                          )}
                        >
                          {STATUS_LABELS[task.status]}
                        </span>
                        <span className="num text-muted">{task.id}</span>
                      </div>
                      <p className="mt-2 text-[16px] font-semibold">{task.title}</p>
                      <p className="mt-1 text-[12.5px] text-muted">
                        Owner: <strong className="text-ink">{owner}</strong> · Due{' '}
                        {shortDate(task.date)}
                        {task.time ? ` ${formatTime(task.time)}` : ''}
                      </p>
                      <p className="mt-2 truncate rounded-xl bg-canvas px-3 py-1.5 text-[11.5px] font-medium text-muted">
                        Chain: {chainText}
                      </p>
                    </button>

                    {isIssue && canManageTask(currentUser, task, users) && task.currentOwner !== currentUser.id && (
                      <div className="mt-3 flex flex-wrap gap-2 border-t border-line/60 pt-3">
                        <Button
                          size="sm"
                          onClick={() =>
                            void performTaskAction(
                              task.id,
                              { action: 'RECALL', reason: 'Taken back from Team Dashboard' },
                              { toastMessage: 'Task taken back' },
                            )
                          }
                        >
                          Take back
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onDelegateTask(task)}
                        >
                          Reassign
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'people' && (
        <div className="space-y-2.5">
          {visiblePeople.map(({ user, avail, delegatedCount }) => (
            <button
              key={user.id}
              type="button"
              onClick={() => setSelectedPerson(user)}
              className="tap flex w-full items-center justify-between gap-3 rounded-[22px] border border-line bg-surface p-4 text-left hover:border-ink/30"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[15.5px] font-semibold">{user.name}</p>
                  <span className="num text-[11px] font-medium text-muted">
                    {user.id}
                  </span>
                </div>
                <p className="mt-0.5 text-[12px] text-muted">
                  {user.jobTitle} · {user.department}
                </p>
                <div className="mt-2 flex flex-wrap gap-2 text-[11.5px] font-medium">
                  <span>{avail.activeCount} Active</span>
                  <span className="text-muted">·</span>
                  <span>{avail.completedCount} Completed</span>
                  {avail.overdueCount > 0 && (
                    <>
                      <span className="text-muted">·</span>
                      <span className="text-high">{avail.overdueCount} Overdue</span>
                    </>
                  )}
                  {delegatedCount > 0 && (
                    <>
                      <span className="text-muted">·</span>
                      <span className="text-muted">{delegatedCount} Delegated</span>
                    </>
                  )}
                </div>
              </div>
              <Icon name="chevronRight" size={18} className="shrink-0 text-muted" />
            </button>
          ))}
        </div>
      )}

      {/* Person Tasks Drill-down Sheet */}
      <Sheet
        open={Boolean(selectedPerson)}
        onClose={() => setSelectedPerson(null)}
        title={selectedPerson?.name}
        description={
          selectedPerson
            ? `${selectedPerson.id} · ${selectedPerson.jobTitle} · ${selectedPerson.department}`
            : undefined
        }
      >
        <div className="space-y-2.5">
          {selectedPersonTasks.length === 0 ? (
            <p className="py-6 text-center text-[13.5px] text-muted">
              No active or recent tasks for this member.
            </p>
          ) : (
            selectedPersonTasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setSelectedPerson(null);
                  onOpenTask(t.id);
                }}
                className="task-visual tap flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-left"
              >
                <TaskArtwork task={t} />
                <div className="min-w-0">
                  <TaskCategoryLabel task={t} />
                  <p className="mt-1 truncate text-[14.5px] font-semibold">{t.title}</p>
                  <p className="mt-0.5 text-[11.5px] text-muted">
                    {t.id} · {STATUS_LABELS[t.status]} · {shortDate(t.date)}
                  </p>
                </div>
                <Icon name="chevronRight" size={16} className="shrink-0 text-muted" />
              </button>
            ))
          )}
        </div>
      </Sheet>

    </div>
  );
}

function Metric({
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
        className={`num text-[22px] font-semibold leading-tight ${
          danger ? 'text-high' : 'text-ink'
        }`}
      >
        {value}
      </p>
      <p className="mt-1 text-[10.5px] font-medium uppercase tracking-wider text-muted">
        {label}
      </p>
    </div>
  );
}

