'use client';

import { useState } from 'react';
import { useInstall } from '@/hooks/useInstall';
import { useSigma } from '@/hooks/useSigma';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Icon, SigmaMark } from '@/components/ui/Icons';
import { InstallGuideSheet } from '@/components/install/InstallGuideSheet';

export function AuthScreen() {
  const { demoDirectory, login, register, switchDemoUser, toast } = useSigma();
  const { canPrompt, isInstalled, promptInstall } = useInstall();
  const [installOpen, setInstallOpen] = useState(false);

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('Sales');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      if (tab === 'login') {
        await login(email, password);
      } else {
        await register({
          name,
          email,
          password,
          organizationName: orgName,
          jobTitle: jobTitle || undefined,
          department: department || undefined,
        });
      }
    } catch (error) {
      toast(
        error instanceof Error ? error.message : 'Authentication failed.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async (userId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await switchDemoUser(userId);
    } catch (error) {
      toast(
        error instanceof Error ? error.message : 'Could not switch persona.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-app flex-col px-5 pb-10">
        <div
          className="flex h-10 items-center justify-between"
          style={{ marginTop: 'calc(env(safe-area-inset-top) + 18px)' }}
        >
          <div className="flex items-center gap-2.5">
            <SigmaMark size={28} />
            <span className="label-xs pt-0.5">SIGMA</span>
          </div>
          <div className="flex items-center gap-2">
            {!isInstalled && (
              <button
                type="button"
                onClick={async () => {
                  if (canPrompt) {
                    const outcome = await promptInstall();
                    if (outcome === 'accepted') toast('SIGMA is installing', 'success');
                    else if (outcome === 'unavailable') setInstallOpen(true);
                  } else {
                    setInstallOpen(true);
                  }
                }}
                className="tap inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-[11px] font-semibold text-canvas dark:bg-accent dark:text-[#101010]"
              >
                <Icon name="install" size={13} />
                Install App
              </button>
            )}
            <span className="hidden rounded-full border border-line bg-surface px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted sm:inline-flex">
              Team Accountability
            </span>
          </div>
        </div>

        <div className="mt-8">
          <div className="mb-3 flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-accent ring-1 ring-ink/10" />
            <span className="label-xs text-muted">Decide what happens to every task</span>
          </div>
          <h1 className="text-balance text-[34px] font-semibold leading-[1.04] tracking-[-0.04em]">
            Remember less.
            <br />
            Keep the chain clear.
          </h1>
          <p className="mt-3 text-[13.5px] leading-relaxed text-muted">
            One company workspace. Your people, your structure, and every task in the right hands.
          </p>
        </div>


        <div className="mt-6 rounded-[24px] border border-line bg-surface p-5">
          <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-2xl bg-canvas p-1">
            {(['login', 'register'] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setTab(item)}
                className={cn(
                  'tap h-9 rounded-xl text-[13px] font-semibold',
                  tab === item
                    ? 'bg-surface text-ink shadow-sm ring-1 ring-line'
                    : 'text-muted hover:text-ink',
                )}
              >
                {item === 'login' ? 'Employee sign in' : 'Set up company'}
              </button>
            ))}
          </div>

          {tab === 'login' && <p className="mb-4 text-[12px] leading-relaxed text-muted">Use the SIGMA ID and password issued by your company admin. Need an account? Contact your admin.</p>}
          <form onSubmit={handleSubmit} className="space-y-3">
            {tab === 'register' && (
              <>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  required
                  className="w-full rounded-2xl border border-line bg-canvas px-4 py-3 text-[15px] focus:border-ink focus:outline-none"
                />
                <input
                  aria-label="Company name" value={orgName} onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Company name" required minLength={2}
                  className="w-full rounded-2xl border border-line bg-canvas px-4 py-3 text-[15px] focus:border-ink focus:outline-none"
                />
                <p className="text-[12px] leading-relaxed text-muted">You will be this company’s first admin. Create teams and employee accounts from the admin panel after setup.</p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Role (e.g. Team Lead)"
                    className="w-full rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-[14px] focus:border-ink focus:outline-none"
                  />
                  <input
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Department"
                    className="w-full rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-[14px] focus:border-ink focus:outline-none"
                  />
                </div>
              </>
            )}

            <input
              type={tab === 'login' ? 'text' : 'email'}
              aria-label={tab === 'login' ? 'SIGMA ID or work email' : 'Admin work email'}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={tab === 'login' ? 'SIGMA ID or work email' : 'Admin work email'}
              required
              autoComplete="username"
              className="w-full rounded-2xl border border-line bg-canvas px-4 py-3 text-[15px] focus:border-ink focus:outline-none"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                tab === 'login' ? 'Password' : 'Create admin password (8+ characters)'
              }
              required
              minLength={tab === 'register' ? 8 : undefined}
              aria-label="Password"
              autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              className="w-full rounded-2xl border border-line bg-canvas px-4 py-3 text-[15px] focus:border-ink focus:outline-none"
            />

            <Button type="submit" full size="lg" disabled={busy} className="mt-1">
              {busy
                ? (tab === 'login' ? 'Signing in…' : 'Creating company…')
                : tab === 'login'
                  ? 'Sign in to SIGMA'
                  : 'Create company workspace'}
              <Icon name="arrowRight" size={17} />
            </Button>
          </form>
        </div>
        {demoDirectory.enabled && demoDirectory.users.length > 0 && (
          <section
            aria-label="Instant Demo Workspace"
            className="mt-6 rounded-[22px] border border-line bg-surface p-4"
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="label-xs text-muted">Instant Demo · Apex Operations</p>
                <p className="mt-1 text-[12px] text-muted">
                  Tap any hierarchy role (A → B → C → D → E) to test live delegation.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {demoDirectory.users.slice(0, 5).map((u) => {
                const isRecommended = u.id === 'SG-10482';
                return (
                  <button
                    key={u.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDemo(u.id)}
                    className={cn(
                      'tap flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left transition-colors',
                      isRecommended
                        ? 'border-ink bg-ink text-canvas dark:border-accent dark:bg-accent dark:text-[#101010]'
                        : 'border-line bg-canvas text-ink hover:border-ink/30',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold">{u.name}</p>
                      <p
                        className={cn(
                          'truncate text-[11px]',
                          isRecommended
                            ? 'text-canvas/75 dark:text-[#101010]/75'
                            : 'text-muted',
                        )}
                      >
                        {u.jobTitle} · {u.id}
                      </p>
                    </div>
                    <Icon name="arrowRight" size={15} className="shrink-0" />
                  </button>
                );
              })}
            </div>
          </section>
        )}

      </div>
      <InstallGuideSheet open={installOpen} onClose={() => setInstallOpen(false)} />
    </div>
  );
}
