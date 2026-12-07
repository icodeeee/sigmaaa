'use client';

import { useMemo } from 'react';
import { useSigma } from '@/hooks/useSigma';
import { formatTime } from '@/lib/date';
import {
  isCompleted,
  MAX_FOCUS,
  sortTasksForDay,
  tasksForDate,
} from '@/lib/tasks';
import { cn } from '@/lib/cn';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icons';

export function FocusPickerSheet({
  open,
  date,
  onClose,
}: {
  open: boolean;
  date: string;
  onClose: () => void;
}) {
  const { myTasks, meta, toggleFocusTask } = useSigma();
  const focusIds = meta.focusByDate[date] || [];

  const candidates = useMemo(
    () => sortTasksForDay(tasksForDate(myTasks, date), date),
    [date, myTasks],
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="What matters today?"
      description={`Choose up to ${MAX_FOCUS} tasks to prioritize.`}
      footer={
        <Button full size="lg" onClick={onClose}>
          Done ({focusIds.length}/{MAX_FOCUS})
        </Button>
      }
    >
      {candidates.length === 0 ? (
        <p className="py-6 text-center text-[13.5px] text-muted">
          No tasks scheduled for today yet.
        </p>
      ) : (
        <div className="space-y-2">
          {candidates.map((task) => {
            const selected = focusIds.includes(task.id);
            const done = isCompleted(task, date);
            return (
              <button
                key={task.id}
                type="button"
                onClick={() => toggleFocusTask(date, task.id)}
                className={cn(
                  'tap flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left',
                  selected
                    ? 'border-ink bg-ink text-canvas dark:border-accent dark:bg-accent dark:text-[#101010]'
                    : 'border-line bg-canvas text-ink',
                )}
              >
                <div className="min-w-0">
                  <p
                    className={cn(
                      'truncate text-[14.5px] font-medium',
                      done && 'line-through opacity-70',
                    )}
                  >
                    {task.title}
                  </p>
                  <p
                    className={cn(
                      'mt-0.5 text-[11.5px]',
                      selected ? 'opacity-75' : 'text-muted',
                    )}
                  >
                    {task.time ? formatTime(task.time) : 'Anytime'} · {task.id}
                  </p>
                </div>
                {selected && <Icon name="check" size={17} strokeWidth={2.5} />}
              </button>
            );
          })}
        </div>
      )}
    </Sheet>
  );
}
