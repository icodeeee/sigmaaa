'use client';

import { useSigma } from '@/hooks/useSigma';
import { Icon, SigmaMark } from '@/components/ui/Icons';

export function TopBar({
  onInstall,
  onOpenSearch,
  onOpenNotifications,
}: {
  onInstall: () => void;
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
}) {
  const { streak, installed, unreadCount, currentUser } = useSigma();

  return (
    <div className="mb-7 flex h-10 items-center justify-between">
      <div className="flex items-center gap-2.5">
        <SigmaMark size={27} />
        <span className="label-xs pt-0.5 text-ink">SIGMA</span>
        {currentUser && (
          <span className="hidden rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-semibold text-muted sm:inline-flex">
            {currentUser.id}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        {streak >= 2 && (
          <span
            className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-surface px-2.5 text-[11.5px] font-semibold"
            title={`${streak} day streak. Keep going.`}
          >
            <Icon name="flame" size={13} />
            {streak}
          </span>
        )}
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search tasks and people"
          className="tap grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-ink/[0.05] hover:text-ink dark:hover:bg-white/[0.06]"
        >
          <Icon name="search" size={17} />
        </button>
        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label="Team notifications"
          className="tap relative grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-ink/[0.05] hover:text-ink dark:hover:bg-white/[0.06]"
        >
          <Icon name="bell" size={17} />
          {unreadCount > 0 && (
            <span className="num absolute right-1 top-1 grid h-3.5 min-w-[14px] place-items-center rounded-full bg-accent px-1 text-[9px] font-bold text-[#101010]">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
        {!installed && (
          <button
            type="button"
            onClick={onInstall}
            aria-label="Install SIGMA"
            title="Install SIGMA"
            className="tap grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-ink/[0.05] hover:text-ink dark:hover:bg-white/[0.06]"
          >
            <Icon name="install" size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
