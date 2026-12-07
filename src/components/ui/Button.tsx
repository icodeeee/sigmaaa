'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  full?: boolean;
  children: ReactNode;
}

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-ink text-canvas hover:opacity-90 active:opacity-80 disabled:opacity-35',
  secondary:
    'bg-surface text-ink border border-line hover:bg-elevated disabled:opacity-40',
  ghost: 'bg-transparent text-ink hover:bg-ink/[0.045] disabled:opacity-40',
  danger: 'bg-high text-white hover:opacity-90 disabled:opacity-40',
  accent: 'bg-accent text-[#111110] hover:brightness-[0.97] disabled:opacity-40',
};

const SIZES: Record<Size, string> = {
  sm: 'h-10 rounded-xl px-4 text-[13px] font-semibold',
  md: 'h-12 rounded-2xl px-5 text-[14px] font-semibold',
  lg: 'h-[52px] rounded-2xl px-6 text-[15px] font-semibold',
};

export function Button({
  variant = 'primary',
  size = 'md',
  full = false,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'tap inline-flex select-none items-center justify-center gap-2 whitespace-nowrap disabled:cursor-not-allowed',
        VARIANTS[variant],
        SIZES[size],
        full && 'w-full',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'tap inline-grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted',
        'hover:bg-ink/[0.05] hover:text-ink active:bg-ink/10',
        'dark:hover:bg-white/[0.07]',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
