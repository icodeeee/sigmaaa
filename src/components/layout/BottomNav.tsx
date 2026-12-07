'use client';

import type { Tab } from '@/lib/types';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icons';
import type { IconName } from '@/components/ui/Icons';

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'tasks', label: 'My work', icon: 'tasks' },
  { id: 'team', label: 'Team', icon: 'team' },
  { id: 'history', label: 'History', icon: 'history' },
  { id: 'profile', label: 'Profile', icon: 'user' },
];

export function BottomNav({
  active,
  onChange,
  isAdmin = false,
}: {
  active: Tab;
  isAdmin?: boolean;
  onChange: (tab: Tab) => void;
}) {
  return (
    <nav
      className="glass fixed inset-x-0 bottom-0 z-40 border-t border-line"
      aria-label="Main navigation"
    >
      <div
        className="mx-auto flex max-w-app items-center gap-0.5 px-2 pt-1.5"
        style={{ paddingBottom: 'calc(6px + env(safe-area-inset-bottom))' }}
      >
        {[...TABS, ...(isAdmin ? [{id: 'admin' as Tab, label: 'Admin', icon: 'shield' as IconName}] : [])].map((tab) => {
          const isActive = active === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'tap flex h-[52px] flex-1 flex-col items-center justify-center gap-[3px] rounded-2xl',
                isActive
                  ? 'bg-ink/[0.06] text-ink dark:bg-white/[0.07]'
                  : 'text-muted hover:text-ink',
              )}
            >
              <Icon name={tab.icon} size={20} strokeWidth={isActive ? 2 : 1.8} />
              <span
                className={cn(
                  'text-[10px] leading-none tracking-[0.01em]',
                  isActive ? 'font-semibold' : 'font-medium',
                )}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function AddButton({ onClick }: { onClick: () => void }) {
  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-40"
      style={{ bottom: 'calc(env(safe-area-inset-bottom) + 82px)' }}
    >
      <div className="mx-auto flex max-w-app justify-end px-5">
        <button
          type="button"
          onClick={onClick}
          aria-label="Add task"
          className="tap pointer-events-auto grid h-14 w-14 place-items-center rounded-full bg-accent text-[#101010] shadow-fab"
        >
          <Icon name="plus" size={25} strokeWidth={2.1} />
        </button>
      </div>
    </div>
  );
}
