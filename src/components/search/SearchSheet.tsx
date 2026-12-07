'use client';

import { useMemo, useState } from 'react';
import { useSigma } from '@/hooks/useSigma';
import { formatChainNames, userDisplayName } from '@/lib/hierarchy';
import { STATUS_LABELS } from '@/lib/tasks';
import { Sheet } from '@/components/ui/Sheet';
import { Icon } from '@/components/ui/Icons';

export function SearchSheet({
  open,
  onClose,
  onOpenTask,
}: {
  open: boolean;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
}) {
  const { tasks, users } = useSigma();
  const [query, setQuery] = useState('');

  const { matchedTasks, matchedUsers } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        matchedTasks: tasks.slice(0, 6),
        matchedUsers: [],
      };
    }
    const matchedUsers = users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q),
    );
    const matchedTasks = tasks.filter((t) => {
      const chainText = formatChainNames(t.chain, users).toLowerCase();
      return (
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q) ||
        chainText.includes(q)
      );
    });
    return { matchedTasks: matchedTasks.slice(0, 20), matchedUsers };
  }, [query, tasks, users]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Search SIGMA"
      description="Find tasks, SG-T IDs, teammates, or delegation chains."
    >
      <div className="space-y-4">
        <div className="relative">
          <Icon
            name="search"
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. SG-T-000124, Call Piyush, Divya…"
            autoFocus
            className="w-full rounded-2xl border border-line bg-canvas py-3 pl-10 pr-4 text-[14.5px] focus:border-ink focus:outline-none"
          />
        </div>

        {matchedUsers.length > 0 && (
          <div>
            <p className="label-xs mb-2 text-muted">People</p>
            <div className="space-y-1.5">
              {matchedUsers.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-[13px]"
                >
                  <div>
                    <p className="font-semibold">{u.name}</p>
                    <p className="text-[11.5px] text-muted">
                      {u.jobTitle} · {u.department}
                    </p>
                  </div>
                  <span className="num text-[11px] font-semibold text-muted">
                    {u.id}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="label-xs mb-2 text-muted">Tasks</p>
          <div className="space-y-2">
            {matchedTasks.length === 0 ? (
              <p className="py-4 text-center text-[13px] text-muted">
                No matching tasks found.
              </p>
            ) : (
              matchedTasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTask(t.id);
                  }}
                  className="tap w-full rounded-2xl border border-line bg-canvas p-3.5 text-left"
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold text-muted">
                    <span>{STATUS_LABELS[t.status]}</span>
                    <span className="num">{t.id}</span>
                  </div>
                  <p className="mt-1 text-[14.5px] font-semibold">{t.title}</p>
                  <p className="mt-0.5 text-[11.5px] text-muted">
                    Owner: {userDisplayName(t.currentOwner, users)} ·{' '}
                    {formatChainNames(t.chain, users)}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
