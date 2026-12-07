'use client';

import { useState } from 'react';
import { addDays, todayKey } from '@/lib/date';
import type { Task } from '@/lib/types';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icons';

const QUICK_REASONS = [
  'Busy',
  'Already committed',
  'Not available',
  'Not my responsibility',
  'Need more time',
];

export function CantDoSheet({
  open,
  task,
  onClose,
  onReject,
  onSwitchToDelegate,
  onReschedule,
}: {
  open: boolean;
  task: Task | null;
  onClose: () => void;
  onReject: (task: Task, reason: string) => Promise<void>;
  onSwitchToDelegate: (task: Task) => void;
  onReschedule: (task: Task, date: string, time?: string, reason?: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [customReason, setCustomReason] = useState('');

  if (!task) return null;

  const chooseReason = async (reason: string) => {
    if (busy) return;
    setBusy(true);
    await onReject(task, reason);
    setBusy(false);
    setCustomReason('');
    onClose();
  };

  const quickReschedule = async (minutesFromNow: number | 'tomorrow') => {
    if (busy) return;
    setBusy(true);
    if (minutesFromNow === 'tomorrow') {
      await onReschedule(
        task,
        addDays(todayKey(), 1),
        task.time || '09:00',
        'Need more time — moved to tomorrow',
      );
    } else {
      const target = new Date(Date.now() + minutesFromNow * 60_000);
      const key = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
      const hhmm = `${String(target.getHours()).padStart(2, '0')}:${String(target.getMinutes()).padStart(2, '0')}`;
      await onReschedule(task, key, hhmm, `Need more time (+${minutesFromNow}m)`);
    }
    setBusy(false);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Why can’t you do it?"
      description={`“${task.title}” · Tap a reason, delegate, or reschedule.`}
    >
      <div className="space-y-2">
        {QUICK_REASONS.map((reason) => (
          <button
            key={reason}
            type="button"
            disabled={busy}
            onClick={() => void chooseReason(reason)}
            className="tap flex w-full items-center justify-between rounded-2xl border border-line bg-canvas px-4 py-3 text-left text-[14.5px] font-medium hover:border-ink/35"
          >
            <span>{reason}</span>
            <Icon name="chevronRight" size={16} className="text-muted" />
          </button>
        ))}

        <div className="pt-2">
          <p className="label-xs mb-2 text-muted">Or take another path</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              variant="primary"
              full
              onClick={() => {
                onClose();
                onSwitchToDelegate(task);
              }}
            >
              <Icon name="arrowUp" size={16} />
              Delegate to someone else
            </Button>
            <Button
              variant="secondary"
              full
              disabled={busy}
              onClick={() => void quickReschedule('tomorrow')}
            >
              <Icon name="clock" size={16} />
              Reschedule tomorrow
            </Button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void quickReschedule(30)}
            >
              +30 min
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void quickReschedule(60)}
            >
              +1 hour
            </Button>
          </div>
        </div>

        <div className="pt-2">
          <div className="flex gap-2">
            <input
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="Optional short note…"
              maxLength={140}
              className="min-w-0 flex-1 rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-[14px] focus:border-ink focus:outline-none"
            />
            <Button
              size="sm"
              disabled={!customReason.trim() || busy}
              onClick={() => void chooseReason(customReason)}
            >
              Send
            </Button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
