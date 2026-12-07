import type { Metadata } from 'next';
import { SigmaMark } from '@/components/ui/Icons';

export const metadata: Metadata = {
  title: 'Offline',
  description: 'SIGMA is offline right now.',
};

export default function OfflinePage() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-canvas px-6 text-center text-ink">
      <SigmaMark size={52} />
      <h1 className="mt-7 text-[28px] font-semibold tracking-[-0.035em]">
        You’re offline.
      </h1>
      <p className="mt-3 max-w-[290px] text-[14px] leading-relaxed text-muted">
        SIGMA keeps your tasks on this device. Reconnect to load the latest
        version, or head back to what’s already here.
      </p>
      <div className="mt-7 flex gap-2.5">
        <a
          href="/"
          className="inline-flex h-11 items-center justify-center rounded-2xl bg-ink px-5 text-[13px] font-semibold text-canvas dark:bg-accent dark:text-[#111]"
        >
          Back to SIGMA
        </a>
        <a
          href="/offline"
          className="inline-flex h-11 items-center justify-center rounded-2xl border border-line bg-surface px-5 text-[13px] font-semibold text-ink"
        >
          Retry
        </a>
      </div>
      <p className="mt-10 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted/60">
        Remember less. Do more.
      </p>
    </main>
  );
}
