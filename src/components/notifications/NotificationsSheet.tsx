'use client';

import { useSigma } from '@/hooks/useSigma';
import { cn } from '@/lib/cn';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';

function timeAgo(iso: string): string {
  const diffMin = Math.max(
    1,
    Math.floor((Date.now() - new Date(iso).getTime()) / 60_000),
  );
  if (diffMin < 60) return `${diffMin}m ago`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export function NotificationsSheet({
  open,
  onClose,
  onOpenTask,
}: {
  open: boolean;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
}) {
  const { notifications, unreadCount, markNotificationsRead } = useSigma();

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Notifications"
      description={
        unreadCount > 0
          ? `${unreadCount} unread team updates`
          : 'All caught up.'
      }
      footer={
        unreadCount > 0 ? (
          <Button
            variant="secondary"
            full
            onClick={() => void markNotificationsRead()}
          >
            Mark all as read
          </Button>
        ) : undefined
      }
    >
      {notifications.length === 0 ? (
        <p className="py-8 text-center text-[13.5px] text-muted">
          No notifications yet.
        </p>
      ) : (
        <div className="space-y-2">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => {
                if (!n.read) void markNotificationsRead([n.id]);
                if (n.taskId) {
                  onClose();
                  onOpenTask(n.taskId);
                }
              }}
              className={cn(
                'tap flex w-full flex-col rounded-2xl border p-3.5 text-left',
                n.read
                  ? 'border-line bg-canvas opacity-80'
                  : 'border-ink/25 bg-surface ring-1 ring-ink/10',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-semibold">{n.title}</span>
                <span className="text-[11px] text-muted">{timeAgo(n.createdAt)}</span>
              </div>
              <p className="mt-1 text-[12.5px] text-muted">{n.body}</p>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
