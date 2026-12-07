'use client';

import { useMemo, useState } from 'react';
import { useSigma } from '@/hooks/useSigma';
import {
  dateKey,
  mondayIndex,
  monthLabel,
  prettyDate,
  relativeDay,
  todayKey,
} from '@/lib/date';
import { dayStats, isCompleted, sortTasksForDay, tasksForDate } from '@/lib/tasks';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icons';
import { TaskRow } from '@/components/tasks/TaskRow';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function CalendarView({
  onAddTask,
  onEditTask,
}: {
  onAddTask: (date?: string) => void;
  onEditTask: (id: string) => void;
}) {
  const { myTasks: tasks, users, toggleComplete } = useSigma();
  const today = todayKey();
  const now = new Date();

  const [cursor, setCursor] = useState(() => ({
    year: now.getFullYear(),
    month: now.getMonth(),
  }));
  const [selected, setSelected] = useState(today);

  const cells = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1);
    const offset = mondayIndex(first);
    const start = new Date(cursor.year, cursor.month, 1 - offset);
    return Array.from({ length: 42 }, (_, i) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      return {
        date,
        key: dateKey(date),
        inMonth: date.getMonth() === cursor.month,
      };
    });
  }, [cursor]);

  const selectedTasks = useMemo(
    () => sortTasksForDay(tasksForDate(tasks, selected), selected),
    [tasks, selected],
  );
  const selectedStats = dayStats(tasks, selected);
  const isFuture = selected > today;
  const currentMonth =
    cursor.year === now.getFullYear() && cursor.month === now.getMonth();

  const goMonth = (delta: number) => {
    const next = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: next.getFullYear(), month: next.getMonth() });
    const monthKeyToday = todayKey();
    const inNextMonth =
      new Date(`${monthKeyToday}T12:00:00`).getFullYear() === next.getFullYear() &&
      new Date(`${monthKeyToday}T12:00:00`).getMonth() === next.getMonth();
    setSelected(
      inNextMonth ? monthKeyToday : dateKey(new Date(next.getFullYear(), next.getMonth(), 1)),
    );
  };

  const jumpToday = () => {
    const nowDate = new Date();
    setCursor({ year: nowDate.getFullYear(), month: nowDate.getMonth() });
    setSelected(todayKey());
  };

  return (
    <div className="animate-fade-in">
      <header className="mb-7">
        <h1 className="text-[31px] font-semibold leading-[1.08] tracking-[-0.038em]">
          Calendar
        </h1>
        <p className="mt-2 text-[13.5px] text-muted">
          History and what’s ahead.
        </p>
      </header>

      <section aria-label="Month calendar">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-[19px] font-semibold tracking-[-0.025em]">
            {monthLabel(cursor.year, cursor.month)}
          </h2>
          <div className="flex items-center gap-1">
            {!currentMonth && (
              <button
                type="button"
                onClick={jumpToday}
                className="tap mr-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium text-muted hover:bg-ink/5 hover:text-ink dark:hover:bg-white/5"
              >
                Today
              </button>
            )}
            <button
              type="button"
              onClick={() => goMonth(-1)}
              aria-label="Previous month"
              className="tap grid h-9 w-9 place-items-center rounded-full border border-line text-muted hover:text-ink"
            >
              <Icon name="chevronLeft" size={17} />
            </button>
            <button
              type="button"
              onClick={() => goMonth(1)}
              aria-label="Next month"
              className="tap grid h-9 w-9 place-items-center rounded-full border border-line text-muted hover:text-ink"
            >
              <Icon name="chevronRight" size={17} />
            </button>
          </div>
        </div>

        <div className="mb-1 grid grid-cols-7">
          {WEEKDAYS.map((day, index) => (
            <div
              key={`${day}-${index}`}
              className="grid h-8 place-items-center text-[10px] font-semibold uppercase tracking-[0.08em] text-muted/60"
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {cells.map(({ date, key, inMonth }) => {
            const stats = dayStats(tasks, key);
            const selectedDay = key === selected;
            const isTodayCell = key === today;
            const missed = key < today && stats.total > 0 && stats.done < stats.total;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSelected(key);
                  if (!inMonth) {
                    setCursor({ year: date.getFullYear(), month: date.getMonth() });
                  }
                }}
                aria-label={`${prettyDate(key)}${
                  stats.total
                    ? `, ${stats.done} of ${stats.total} completed`
                    : ', no tasks'
                }`}
                aria-pressed={selectedDay}
                className={cn(
                  'tap relative flex h-[47px] flex-col items-center justify-center rounded-xl',
                  !inMonth && 'opacity-35',
                  selectedDay && 'bg-ink/[0.035] dark:bg-white/[0.06]',
                )}
              >
                <span
                  className={cn(
                    'num grid h-[29px] w-[29px] place-items-center rounded-full text-[12.5px] font-medium',
                    selectedDay && 'bg-ink text-canvas dark:bg-accent dark:text-[#111]',
                    !selectedDay && isTodayCell && 'text-ink ring-1 ring-ink/30 dark:ring-white/40',
                  )}
                >
                  {date.getDate()}
                </span>
                <span className="mt-1 grid h-1 place-items-center">
                  {stats.total > 0 && (
                    <span
                      className={cn(
                        'block h-1 w-1 rounded-full',
                        stats.done === stats.total
                          ? 'bg-ink dark:bg-accent'
                          : stats.done > 0
                            ? 'bg-ink/35 dark:bg-white/40'
                            : missed
                              ? 'border border-ink/30 dark:border-white/40'
                              : 'border border-ink/20 dark:border-white/25',
                      )}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-label="Selected day" className="mt-8">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[21px] font-semibold tracking-[-0.025em]">
              {selected === today ? 'Today' : relativeDay(selected)}
            </h2>
            <p className="mt-0.5 text-[12px] text-muted">{prettyDate(selected)}</p>
          </div>
          {!isFuture && selected !== today && (
            <span className="mt-1 rounded-full bg-surface px-2.5 py-1 text-[10.5px] font-medium text-muted ring-1 ring-line">
              {selectedStats.done === selectedStats.total && selectedStats.total > 0
                ? 'Perfect day'
                : selectedStats.total === 0
                  ? 'Free'
                  : `${selectedStats.total - selectedStats.done} missed`}
            </span>
          )}
          {isFuture && (
            <button
              type="button"
              onClick={() => onAddTask(selected)}
              aria-label="Add a task for this day"
              className="tap grid h-9 w-9 place-items-center rounded-full bg-ink text-canvas dark:bg-accent dark:text-[#111]"
            >
              <Icon name="plus" size={17} />
            </button>
          )}
        </div>

        {selectedStats.total > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-[11.5px] text-muted">
              <span>
                {selectedStats.done} of {selectedStats.total}{' '}
                {isFuture ? 'planned' : 'completed'}
              </span>
              <span className="num">{selectedStats.percent}%</span>
            </div>
            <div className="h-[4px] overflow-hidden rounded-full bg-line/80">
              <div
                className="h-full rounded-full bg-ink dark:bg-accent"
                style={{ width: `${selectedStats.percent}%` }}
              />
            </div>
          </div>
        )}

        <div className="mt-3 divide-y divide-line/60">
          {selectedTasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              dateKey={selected}
              users={users}
              onToggle={toggleComplete}
              onOpen={onEditTask}
              disableToggle={isFuture}
            />
          ))}
        </div>

        {selectedTasks.length === 0 && (
          <div className="flex flex-col items-center px-6 py-9 text-center">
            <span className="grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-muted">
              <Icon name="calendar" size={19} />
            </span>
            <p className="mt-3 text-[14px] font-medium">Nothing on this day.</p>
            <p className="mt-1 text-[12px] text-muted">
              {isFuture
                ? 'A little planning goes a long way.'
                : 'The day is yours.'}
            </p>
            {!isFuture && selected >= today && (
              <button
                type="button"
                onClick={() => onAddTask(selected)}
                className="tap mt-3 inline-flex items-center gap-1 text-[12.5px] font-semibold text-ink"
              >
                <Icon name="plus" size={14} />
                Add a task
              </button>
            )}
          </div>
        )}

        {selected === today && selectedTasks.some((task) => !isCompleted(task, selected)) && (
          <p className="mt-4 text-center text-[11px] text-muted">
            Tap a task to edit it. Tap the circle to complete it.
          </p>
        )}
      </section>
    </div>
  );
}
