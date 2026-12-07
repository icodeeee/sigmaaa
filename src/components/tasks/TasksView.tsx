'use client';

import { useMemo, useState } from 'react';
import { useSigma } from '@/hooks/useSigma';
import { addDays, relativeDay, todayKey, timestampFor } from '@/lib/date';
import { needsDecisionByUser } from '@/lib/hierarchy';
import { isCompleted, isRecurring, nextOccurrence, sortTasksForDay } from '@/lib/tasks';
import type { Task } from '@/lib/types';
import { cn } from '@/lib/cn';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icons';
import { TaskRow } from './TaskRow';
import { QuickTaskInput } from './QuickTaskInput';

type Filter = 'all' | 'today' | 'upcoming' | 'repeating' | 'done';
type Item = { task: Task; date: string };

export function TasksView({ onAddTask, onOpenTask, onDelegateTask }: {
  onAddTask: (date?: string, title?: string, ownerId?: string) => void;
  onOpenTask: (id: string) => void;
  onDelegateTask: (task: Task) => void;
}) {
  const { tasks, users, currentUser, toggleComplete, performTaskAction } = useSigma();
  const [scope, setScope] = useState<'mine' | 'given'>('mine');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [accepting, setAccepting] = useState<string | null>(null);
  const today = todayKey();

  const scopedTasks = useMemo(() => {
    if (!currentUser) return [];
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => !t.archived && t.status !== 'CANCELLED'
      && (scope === 'mine' ? t.currentOwner === currentUser.id : (t.createdBy === currentUser.id || t.assignedBy === currentUser.id) && t.currentOwner !== currentUser.id)
      && (!q || [t.title, t.id, t.description, users.find((u) => u.id === t.currentOwner)?.name].some((s) => s?.toLowerCase().includes(q))));
  }, [tasks, currentUser, scope, query, users]);

  const groups = useMemo(() => {
    const sections = new Map<string, Item[]>();
    const put = (label: string, item: Item) => sections.set(label, [...(sections.get(label) || []), item]);
    for (const task of sortTasksForDay(scopedTasks, today)) {
      const done = isCompleted(task, today);
      if (filter === 'done') { if (done) put('Completed', { task, date: isRecurring(task) ? today : task.date }); continue; }
      if (done && !isRecurring(task)) continue;
      const date = nextOccurrence(task, done ? addDays(today, 1) : today) || task.date;
      if (filter === 'today' && date > today) continue;
      if (filter === 'upcoming' && date <= today) continue;
      if (filter === 'repeating' && !isRecurring(task)) continue;
      const needsResponse = !done && scope === 'mine' && currentUser && needsDecisionByUser(task, currentUser.id);
      const overdue = date < today || task.status === 'OVERDUE' || (date === today && task.time && timestampFor(date, task.time) < Date.now());
      put(needsResponse ? 'Needs response' : overdue ? 'Overdue' : date === today ? 'Today' : date, { task, date });
    }
    const rank = (key: string) => key === 'Needs response' ? '0' : key === 'Overdue' ? '1' : key === 'Today' ? '2' : key === 'Completed' ? '4' : '3' + key;
    return [...sections.entries()].sort(([a], [b]) => rank(a).localeCompare(rank(b)));
  }, [scopedTasks, today, scope, currentUser, filter]);
  const visibleCount = groups.reduce((n, [, items]) => n + items.length, 0);

  return (
    <div className="animate-fade-in">
      <header className="mb-5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-[31px] font-semibold leading-[1.08] tracking-[-0.038em]">My work</h1>
          <button type="button" aria-label="Search this task list" aria-expanded={searchOpen} onClick={() => { setSearchOpen(!searchOpen); if (searchOpen) setQuery(''); }} className="tap grid h-10 w-10 place-items-center rounded-full border border-line bg-surface text-muted"><Icon name="search" size={17} /></button>
        </div>
        <p className="mt-1.5 text-[13.5px] text-muted">Every task you own, together in one place.</p>
      </header>
      <QuickTaskInput onMore={(title, ownerId) => onAddTask(undefined, title, ownerId)} />
      <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-2xl border border-line bg-surface p-1">
        {(['mine', 'given'] as const).map((item) => <button key={item} type="button" onClick={() => setScope(item)} aria-pressed={scope === item} className={cn('tap rounded-xl px-2 py-2.5 text-[12px] font-semibold', scope === item ? 'bg-ink text-canvas dark:bg-accent dark:text-[#101010]' : 'text-muted')}>{item === 'mine' ? 'My work' : 'Assigned by me'}</button>)}
      </div>
      {searchOpen && <div className="relative mb-4">
        <Icon name="search" size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input autoFocus aria-label="Filter tasks" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a task or owner…" className="w-full rounded-2xl border border-line bg-surface py-2.5 pl-9 pr-4 text-[13.5px] focus:border-ink focus:outline-none" />
      </div>}
      <div className="no-scrollbar -mx-5 mb-3 flex gap-2 overflow-x-auto px-5 pb-1">
        {(['all', 'today', 'upcoming', 'repeating', 'done'] as Filter[]).map((item) => <Chip key={item} selected={filter === item} onClick={() => setFilter(item)}>{item === 'all' ? 'All open' : item === 'done' ? 'Completed' : item[0].toUpperCase() + item.slice(1)}</Chip>)}
      </div>
      <p className="mb-5 text-[11px] text-muted">{visibleCount} {filter === 'done' ? 'completed' : 'open'} task{visibleCount === 1 ? '' : 's'}{query ? ' matching your search' : ''}</p>
      {groups.length === 0 ? <div className="rounded-[22px] border border-line bg-surface px-5 py-9 text-center"><p className="text-[16px] font-semibold">Nothing here right now.</p><p className="mt-1 text-[13px] text-muted">Add a task above or choose another filter.</p></div> : (
        <div className="space-y-6">
          {groups.map(([label, items]) => <section key={label} aria-label={label}>
            <h2 className={cn('label-xs mb-2', label === 'Overdue' ? 'text-high' : 'text-muted')}>{/^\d{4}-/.test(label) ? relativeDay(label) : label} <span className="ml-1 opacity-60">{items.length}</span></h2>
            <div className="divide-y divide-line/60">{items.map(({task, date}) => <div key={task.id}>
              <TaskRow task={task} dateKey={date} users={users} showAssignee={scope === 'given'} disableToggle={scope === 'given' || date > today} overdue={label === 'Overdue' || task.status === 'OVERDUE'} onToggle={toggleComplete} onOpen={onOpenTask} onAssign={onDelegateTask} />
              {label === 'Needs response' && <div className="mb-3 ml-11 flex gap-2">
                <button type="button" disabled={accepting !== null} onClick={async () => { setAccepting(task.id); await performTaskAction(task.id, {action:'ACCEPT'}, {toastMessage:'Task accepted'}); setAccepting(null); }} className="tap rounded-full bg-accent px-3 py-1.5 text-[11px] font-semibold text-[#101010]">{accepting === task.id ? 'Accepting…' : 'Accept'}</button>
                <button type="button" onClick={() => onOpenTask(task.id)} className="tap rounded-full border border-line px-3 py-1.5 text-[11px] font-semibold text-muted">Other actions</button>
              </div>}
            </div>)}</div>
          </section>)}
        </div>
      )}
    </div>
  );
}
