'use client';

import { SigmaMark } from '@/components/ui/Icons';

export function BootSplash() {
  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center bg-canvas text-ink">
      <div className="animate-fade-in flex flex-col items-center">
        <SigmaMark size={46} />
        <p className="mt-5 text-[13px] font-semibold uppercase tracking-[0.24em]">
          SIGMA
        </p>
        <p className="mt-2 animate-soft-pulse text-[11px] text-muted">
          Remember less. Do more.
        </p>
      </div>
    </div>
  );
}
