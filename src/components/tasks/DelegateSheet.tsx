'use client';

import { useMemo, useState } from 'react';
import { formatTime, relativeDay } from '@/lib/date';
import { assignableUsersFor, canViewUserWork } from '@/lib/hierarchy';
import { getUserAvailability } from '@/lib/scheduling';
import type { ConflictErrorDetails } from '@/hooks/useSigma';
import type { Task, User } from '@/lib/types';
import { cn } from '@/lib/cn';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';

export function DelegateSheet({ open, task, currentUser, users, tasks, onClose, onDelegate, onRescheduleAndDelegate }: {
  open: boolean; task: Task | null; currentUser: User | null; users: User[]; tasks: Task[];
  onClose: () => void;
  onDelegate: (task: Task, toUserId: string, reason?: string, forceAssign?: boolean) => Promise<{ok: boolean; conflict?: ConflictErrorDetails}>;
  onRescheduleAndDelegate: (task: Task, toUserId: string, date: string, time: string, reason?: string) => Promise<boolean>;
}) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<ConflictErrorDetails | null>(null);
  const candidates = useMemo(() => {
    if (!currentUser || !task) return [];
    const q = query.trim().toLowerCase();
    return assignableUsersFor(currentUser, users).filter((u) => u.id !== task.currentOwner
      && (!q || [u.name, u.id, u.department, u.jobTitle].some((s) => s.toLowerCase().includes(q))));
  }, [currentUser, task, users, query]);
  if (!task || !currentUser) return null;
  const selectedUser = users.find((u) => u.id === selectedId);
  const close = () => { if (busy) return; setQuery(''); setSelectedId(''); setReason(''); setConflict(null); onClose(); };
  const confirm = async (force = false) => {
    if (!selectedUser || busy) return;
    setBusy(true);
    const result = await onDelegate(task, selectedUser.id, reason || undefined, force);
    setBusy(false);
    if (result.ok) { setQuery(''); setSelectedId(''); setReason(''); setConflict(null); onClose(); }
    else setConflict(result.conflict || null);
  };
  return (
    <Sheet open={open} onClose={close} title="Assign task" description={task.title} footer={<Button full size="lg" disabled={!selectedUser || busy} onClick={() => void confirm()}>{busy ? 'Assigning…' : selectedUser ? 'Assign to ' + selectedUser.name.split(' ')[0] : 'Choose a person'}</Button>}>
      <p className="mb-3 text-[12px] text-muted">Due {relativeDay(task.date)}{task.time ? ' · ' + formatTime(task.time) : ' · No fixed time'}</p>
      <input aria-label="Search assignee" value={query} disabled={busy} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, team or SIGMA ID…" className="mb-3 w-full rounded-2xl border border-line bg-canvas px-4 py-3 text-[14px]" />
      {selectedUser && <p className="mb-2 text-[12px] font-semibold">Selected: {selectedUser.name}</p>}
      <div className="max-h-[32dvh] space-y-2 overflow-y-auto">
        {candidates.map((u) => {
          const availability = getUserAvailability(tasks, u, task.date, task.time);
          return <button type="button" key={u.id} disabled={busy} aria-pressed={selectedId === u.id} onClick={() => { setSelectedId(u.id); setConflict(null); }} className={cn('tap flex w-full items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left', selectedId === u.id ? 'border-ink bg-ink text-canvas dark:border-accent dark:bg-accent dark:text-[#101010]' : 'border-line bg-canvas')}>
            <span className="min-w-0"><span className="block truncate text-[14px] font-semibold">{u.name}</span><span className="block truncate text-[11px] opacity-65">{u.jobTitle} · {u.id}</span></span><span className="shrink-0 text-[11px]">{!canViewUserWork(currentUser, u, users) ? 'Workload private' : task.time ? availability.statusLabel : 'No fixed time'}</span>
          </button>;
        })}
        {!candidates.length && <p className="py-5 text-center text-[13px] text-muted">No matching teammates.</p>}
      </div>
      <input aria-label="Handoff note" value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)} maxLength={140} placeholder="Optional handoff note" className="mt-4 w-full rounded-2xl border border-line bg-canvas px-4 py-3 text-[14px]" />
      {conflict && <div role="alert" className="mt-3 rounded-2xl border border-medium/40 bg-medium/10 p-3">
        <p className="text-[13px] font-semibold">{conflict.message}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {conflict.suggestedSlots.map((slot) => <button type="button" disabled={busy} key={slot.date + slot.time} onClick={async () => {
            if (!selectedId || busy) return;
            setBusy(true);
            const ok = await onRescheduleAndDelegate(task, selectedId, slot.date, slot.time, reason);
            setBusy(false);
            if (ok) { setSelectedId(''); setQuery(''); setReason(''); setConflict(null); onClose(); }
          }} className="tap rounded-full border border-line px-3 py-1.5 text-[11px] font-semibold">Use {slot.label}</button>)}
          <button type="button" disabled={busy} onClick={() => void confirm(true)} className="tap rounded-full border border-line px-3 py-1.5 text-[11px] font-semibold">Assign anyway</button>
        </div>
      </div>}
    </Sheet>
  );
}
