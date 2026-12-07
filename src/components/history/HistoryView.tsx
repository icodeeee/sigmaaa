'use client';

import { useMemo, useState } from 'react';
import { useSigma } from '@/hooks/useSigma';
import { shortDate } from '@/lib/date';
import { formatChainNames, userDisplayName } from '@/lib/hierarchy';
import { STATUS_LABELS } from '@/lib/tasks';
import { cn } from '@/lib/cn';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icons';
import { CalendarView } from '@/components/calendar/CalendarView';

type HistoryFilter = 'all' | 'completed' | 'missed' | 'escalated' | 'calendar';

export function HistoryView({
  onAddTask,
  onOpenTask,
}: {
  onAddTask: (date?: string) => void;
  onOpenTask: (id: string) => void;
}) {
  const { tasks, users } = useSigma();
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks
      .filter((task) => {
        if (filter === 'completed' && task.status !== 'COMPLETED') return false;
        if (
          filter === 'missed' &&
          task.status !== 'OVERDUE' &&
          task.rolloverCount === 0
        ) {
          return false;
        }
        if (
          filter === 'escalated' &&
          task.status !== 'ESCALATED' &&
          task.escalationCount === 0 &&
          task.rejectionCount === 0
        ) {
          return false;
        }
        if (!q) return true;
        const chainText = formatChainNames(task.chain, users).toLowerCase();
        const ownerName = userDisplayName(task.currentOwner, users).toLowerCase();
        const creatorName = userDisplayName(task.createdBy, users).toLowerCase();
        return (
          task.id.toLowerCase().includes(q) ||
          task.title.toLowerCase().includes(q) ||
          ownerName.includes(q) ||
          creatorName.includes(q) ||
          chainText.includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [filter, query, tasks, users]);

  return (
    <div className="animate-fade-in">
      <header className="mb-5">
        <h1 className="text-[31px] font-semibold leading-[1.08] tracking-[-0.038em]">
          History
        </h1>
        <p className="mt-1.5 text-[13.5px] text-muted">
          Search tasks, people, SG-T IDs, or inspect the calendar.
        </p>
      </header>

      <div className="relative mb-4">
        <Icon
          name="search"
          size={15}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search SG-T-000124, Piyush, delegation chain…"
          className="w-full rounded-2xl border border-line bg-surface py-2.5 pl-9 pr-4 text-[13.5px] focus:border-ink focus:outline-none"
        />
      </div>

      <div className="no-scrollbar -mx-5 mb-6 flex gap-2 overflow-x-auto px-5 pb-0.5">
        {(
          [
            ['all', 'All Audit'],
            ['completed', 'Completed'],
            ['missed', 'Missed / Rolled Over'],
            ['escalated', 'Escalated'],
            ['calendar', 'Calendar'],
          ] as [HistoryFilter, string][]
        ).map(([id, label]) => (
          <Chip
            key={id}
            selected={filter === id}
            onClick={() => setFilter(id)}
          >
            {label}
          </Chip>
        ))}
      </div>

      {filter === 'calendar' ? (
        <CalendarView onAddTask={onAddTask} onEditTask={onOpenTask} />
      ) : (
        <div className="space-y-2.5">
          {results.length === 0 ? (
            <p className="py-10 text-center text-[13.5px] text-muted">
              No matching records found.
            </p>
          ) : (
            results.map((task) => {
              const chainText = formatChainNames(task.chain, users);
              const isAlert =
                task.status === 'OVERDUE' ||
                task.status === 'ESCALATED' ||
                task.status === 'REJECTED';
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onOpenTask(task.id)}
                  className="tap w-full rounded-[20px] border border-line bg-surface p-4 text-left hover:border-ink/30"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 uppercase tracking-wider',
                        task.status === 'COMPLETED'
                          ? 'bg-accent/40 text-ink dark:bg-accent/20 dark:text-accent'
                          : isAlert
                            ? 'bg-high/15 text-high'
                            : 'bg-canvas text-muted',
                      )}
                    >
                      {STATUS_LABELS[task.status]}
                    </span>
                    <span className="num text-muted">{task.id}</span>
                  </div>
                  <p className="mt-2 text-[15.5px] font-semibold">{task.title}</p>
                  <p className="mt-1 text-[12px] text-muted">
                    Owner: {userDisplayName(task.currentOwner, users)} ·{' '}
                    {shortDate(task.date)}
                    {task.rolloverCount > 0 ? ` · ${task.rolloverCount}× rolled over` : ''}
                  </p>
                  <p className="mt-2 truncate rounded-xl bg-canvas px-3 py-1.5 text-[11px] font-medium text-muted">
                    {chainText}
                  </p>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
