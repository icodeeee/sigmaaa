'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function Chip({
  selected,
  onClick,
  children,
  className,
  disabled,
  ariaLabel,
}: {
  selected?: boolean;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={Boolean(selected)}
      aria-label={ariaLabel}
      className={cn(
        'tap inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium',
        selected
          ? 'border-ink bg-ink text-canvas'
          : 'border-line bg-surface text-ink hover:border-ink/25',
        disabled && 'cursor-not-allowed opacity-40',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'tap relative h-[28px] w-[48px] shrink-0 rounded-full p-[3px] transition-colors',
        checked ? 'bg-ink dark:bg-accent' : 'bg-line',
        disabled && 'cursor-not-allowed opacity-40',
      )}
    >
      <span
        className={cn(
          'block h-[22px] w-[22px] rounded-full bg-white shadow-sm transition-transform duration-200 dark:bg-white',
          checked
            ? 'translate-x-[20px] dark:bg-[#101010]'
            : 'translate-x-0 bg-white',
        )}
      />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: { value: T; label: string; icon?: ReactNode }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'flex rounded-2xl bg-ink/[0.045] p-1 dark:bg-white/[0.06]',
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'tap flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[12px] px-2 py-2 text-[12.5px] font-medium',
              active
                ? 'bg-surface text-ink shadow-[0_1px_4px_rgba(0,0,0,0.09)]'
                : 'text-muted hover:text-ink',
            )}
          >
            {option.icon}
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
