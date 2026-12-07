'use client';

import { useMemo, useState } from 'react';
import { useSigma } from '@/hooks/useSigma';
import { assignableUsersFor } from '@/lib/hierarchy';
import { parseNaturalTaskInput } from '@/lib/nlp';
import { relativeDay, todayKey } from '@/lib/date';
import { taskCategory } from '@/lib/taskCategories';
import { Icon } from '@/components/ui/Icons';

export function QuickTaskInput({ onMore }: { onMore: (title: string, ownerId: string) => void }) {
  const { currentUser, users, createTask } = useSigma();
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const candidates = useMemo(() => currentUser ? assignableUsersFor(currentUser, users) : [], [currentUser, users]);
  const parsed = useMemo(() => parseNaturalTaskInput(title, candidates), [title, candidates]);
  if (!currentUser || !currentUser.permissions.canCreateTasks) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !title.trim()) return;
    setSaving(true);
    setError('');
    const result = await createTask({
      title: parsed.title, date: parsed.date, time: parsed.time,
      priority: parsed.priority, repeat: parsed.repeat,
      reminder: Boolean(parsed.time), assignTo: owner || currentUser.id,
    });
    setSaving(false);
    if (result.ok) setTitle('');
    else setError(result.conflict ? 'That time is busy. Change the time in your task or open + for scheduling options.' : result.error || 'Task was not saved. Please try again.');
  };

  return (
    <form onSubmit={submit} aria-label="Quick task creation" className="mb-5 rounded-[22px] border border-line bg-surface p-3">
      <div className="flex items-center gap-2">
        <Icon name="plus" size={19} className="ml-1 shrink-0 text-muted" />
        <input aria-label="Quick task title" value={title} onChange={(e) => { setTitle(e.target.value); setError(''); }} readOnly={saving} aria-busy={saving} placeholder="Add a task… try “Send report tomorrow”" maxLength={280} className="min-w-0 flex-1 bg-transparent py-2 text-[14px] placeholder:text-muted focus:outline-none" />
        <button type="submit" aria-label="Create quick task" disabled={!title.trim() || saving} className="tap grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-[#101010] disabled:opacity-40"><Icon name={saving ? 'clock' : 'arrowRight'} size={18} /></button>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2">
        <select aria-label="Quick task owner" value={owner || currentUser.id} disabled={saving} onChange={(e) => setOwner(e.target.value)} className="max-w-[55%] rounded-full border border-line bg-canvas px-2 py-1 text-[12px]">
          {candidates.map((u) => <option key={u.id} value={u.id}>{u.id === currentUser.id ? 'Me' : u.name}</option>)}
        </select>
        <span className="text-[11px] text-muted">{title.trim() ? relativeDay(parsed.date) : 'Today'}{parsed.time ? ' · ' + parsed.time : ' · Anytime'}</span>
        <button type="button" disabled={saving} onClick={() => { onMore(title, owner || currentUser.id); setTitle(''); setError(''); }} className="tap text-[11px] font-semibold text-muted">Full form</button>
      </div>
      {title.trim() && <p className="mt-2 text-[11px] text-muted">Category: {taskCategory({ title: parsed.title }).label} · detected automatically</p>}
      {error && <p role="alert" className="mt-2 text-[12px] text-high">{error}</p>}
      {!title && <span className="sr-only">Defaults to {todayKey()}, no fixed time. Press Enter to save.</span>}
    </form>
  );
}
