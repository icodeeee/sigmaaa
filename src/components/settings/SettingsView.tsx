'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useSigma } from '@/hooks/useSigma';
import { useInstall } from '@/hooks/useInstall';
import { todayKey } from '@/lib/date';
import { userDisplayName } from '@/lib/hierarchy';
import {
  FREQUENCY_CONFIG,
  MOTIVATION_STYLES,
  dailyQuote,
} from '@/lib/motivation';
import { parseImport } from '@/lib/db';
import type { MotivationFrequency, Theme } from '@/lib/types';
import { cn } from '@/lib/cn';
import { Icon, SigmaMark } from '@/components/ui/Icons';
import { Button } from '@/components/ui/Button';
import { Chip, Segmented, Toggle } from '@/components/ui/Chip';
import { ConfirmSheet } from '@/components/ui/Sheet';
import { testBackgroundPush } from '@/services/backgroundPush';
import { sendTestNotification } from '@/services/notifications';

export function SettingsView({ onInstall }: { onInstall: () => void }) {
  const {
    mode,
    organization,
    currentUser,
    users,
    tasks,
    demoDirectory,
    settings,
    permission,
    installed,
    pushConnection,
    updateSettings,
    enableNotifications,
    exportData,
    importBackup,
    switchDemoUser,
    logout,
    toast,
  } = useSigma();
  const { platform, canPrompt, isInstalled, promptInstall } = useInstall();

  const [nameValue, setNameValue] = useState(
    currentUser?.name || settings.name,
  );
  const [testing, setTesting] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    raw: string;
    count: number;
    skipped: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNameValue(currentUser?.name || settings.name);
  }, [currentUser?.name, settings.name]);

  const commitName = () => {
    const clean = nameValue.trim().slice(0, 60);
    setNameValue(clean);
    if (clean && clean !== (currentUser?.name || settings.name)) {
      updateSettings({ name: clean });
    }
  };

  const handleTest = async () => {
    setTesting(true);
    let result = permission;
    if (result !== 'granted') {
      result = await enableNotifications();
    }
    if (result === 'granted') {
      const sent = pushConnection.state === 'active' ? await testBackgroundPush().catch(() => false) : await sendTestNotification();
      if (sent) toast(pushConnection.state === 'active' ? 'Server test sent. Check your device notification centre.' : 'Local test sent. Background delivery is not connected yet.');
      if (!sent) {
        toast('Could not show a test notification on this device.', 'error');
      }
    }
    setTesting(false);
  };

  const handleExport = () => {
    const payload = exportData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `sigma-backup-${todayKey()}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('Backup exported', 'success');
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    try {
      const raw = await file.text();
      const result = parseImport(raw);
      setPendingImport({ raw, count: result.tasks.length, skipped: result.skipped });
    } catch (error) {
      toast(
        error instanceof Error ? error.message : 'Could not read that backup.',
        'error',
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleInstall = async () => {
    if (canPrompt) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') toast('SIGMA is installing', 'success');
      if (outcome === 'unavailable') onInstall();
    } else {
      onInstall();
    }
  };

  const iosNeedsInstall = platform === 'ios' && !installed;
  const today = todayKey();
  const initial = (currentUser?.name || settings.name).trim().charAt(0).toUpperCase();

  return (
    <div className="animate-fade-in">
      <header className="mb-6">
        <h1 className="text-[31px] font-semibold leading-[1.08] tracking-[-0.038em]">
          Profile
        </h1>
        <p className="mt-1.5 text-[13.5px] text-muted">
          Identity, team switching, reminders, and preferences.
        </p>
      </header>

      <Section label="Account Identity">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center gap-3.5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent text-[18px] font-semibold text-[#101010]">
              {initial || 'Σ'}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="num rounded-full bg-ink px-2.5 py-0.5 text-[10.5px] font-bold text-canvas dark:bg-accent dark:text-[#101010]">
                  {currentUser?.id || 'SG-LOCAL'}
                </span>
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
                  {mode === 'supabase' ? 'Supabase Sync' : 'Local Server DB'}
                </span>
              </div>
              <input
                id="sigma-name"
                value={nameValue}
                onChange={(event) => setNameValue(event.target.value)}
                onBlur={commitName}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur();
                }}
                maxLength={60}
                placeholder="Your name"
                className="mt-1.5 w-full border-0 bg-transparent p-0 text-[17px] font-semibold tracking-[-0.01em] text-ink focus:outline-none"
              />
            </div>
          </div>

          {currentUser && organization && (
            <div className="mt-3.5 grid grid-cols-2 gap-2 border-t border-line/70 pt-3 text-[12px]">
              <div>
                <span className="text-muted">Role:</span>{' '}
                <strong className="font-medium">
                  {currentUser.jobTitle} ({currentUser.role})
                </strong>
              </div>
              <div>
                <span className="text-muted">Dept:</span>{' '}
                <strong className="font-medium">{currentUser.department}</strong>
              </div>
              <div>
                <span className="text-muted">Org:</span>{' '}
                <strong className="font-medium">{organization.name}</strong>
              </div>
              <div>
                <span className="text-muted">Manager:</span>{' '}
                <strong className="font-medium">
                  {currentUser.managerId
                    ? userDisplayName(currentUser.managerId, users)
                    : 'Top level'}
                </strong>
              </div>
            </div>
          )}
        </div>
      </Section>

      {demoDirectory.enabled && demoDirectory.users.length > 0 && (
        <Section label="Switch Demo Hierarchy (A → B → C → D → E)">
          <div className="rounded-2xl border border-line bg-surface p-3.5">
            <p className="mb-2.5 text-[12px] text-muted">
              Test assigning, rejecting, delegating, and escalating across users in real time.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {demoDirectory.users.map((u) => {
                const active = u.id === currentUser?.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => void switchDemoUser(u.id)}
                    className={cn(
                      'tap rounded-full border px-3 py-1.5 text-[12px] font-semibold',
                      active
                        ? 'border-ink bg-ink text-canvas dark:border-accent dark:bg-accent dark:text-[#101010]'
                        : 'border-line bg-canvas text-ink hover:border-ink/35',
                    )}
                  >
                    {u.name}
                  </button>
                );
              })}
            </div>
          </div>
        </Section>
      )}

      <Section label="Notifications & Persistent Reminders">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-canvas text-ink dark:bg-elevated">
              <Icon
                name={permission === 'granted' ? 'bell' : 'bellOff'}
                size={17}
              />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium">
                {iosNeedsInstall
                  ? 'Install SIGMA to enable notifications'
                  : permission === 'granted'
                    ? (pushConnection.state === 'active' ? 'Background notifications are on' : 'Device permission is on')
                    : permission === 'denied'
                      ? 'Notifications are blocked'
                      : 'Notifications are off'}
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted">
                {pushConnection.message}
              </p>
            </div>
          </div>
          <div className="mt-3.5 flex gap-2">
            {iosNeedsInstall ? (
              <Button size="sm" onClick={onInstall}>
                <Icon name="install" size={15} />
                Install SIGMA first
              </Button>
            ) : ['checking', 'not-configured'].includes(pushConnection.state) ? (
              <Button size="sm" disabled>{pushConnection.state === 'checking' ? 'Checking notifications…' : 'Awaiting notification setup'}</Button>
            ) : permission === 'granted' && pushConnection.state !== 'active' ? (
              <Button size="sm" onClick={() => void enableNotifications()}>Connect background notifications</Button>
            ) : permission === 'granted' ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void handleTest()}
                disabled={testing}
              >
                <Icon name="bell" size={15} />
                {testing ? 'Sending…' : 'Send test'}
              </Button>
            ) : permission === 'default' ? (
              <Button size="sm" onClick={() => void enableNotifications()}>
                Enable notifications
              </Button>
            ) : null}
          </div>
        </div>

        <div className="mt-2 divide-y divide-line/70 rounded-2xl border border-line bg-surface px-4">
          <SettingToggle
            title="Task reminders"
            description="A nudge when a task is due."
            checked={settings.taskReminders}
            onChange={(value) => updateSettings({ taskReminders: value })}
          />
          <SettingToggle
            title="Persistent follow-ups"
            description="Keep nudging gently until completed or snoozed."
            checked={settings.smartReminders}
            onChange={(value) => updateSettings({ smartReminders: value })}
            disabled={!settings.taskReminders}
          />
          <div className="py-3.5">
            <p className="text-[13.5px] font-medium">Follow-up cadence</p>
            <div className="mt-2 flex gap-1.5">
              {[15, 30, 60].map((mins) => (
                <Chip
                  key={mins}
                  selected={settings.reminderIntervalMin === mins}
                  onClick={() => updateSettings({ reminderIntervalMin: mins })}
                >
                  Every {mins}m
                </Chip>
              ))}
            </div>
          </div>
        </div>
      </Section>

      <Section label="Motivation">
        <div className="rounded-2xl border border-line bg-surface">
          <div className="px-4">
            <SettingToggle
              title="Motivation nudges"
              description="Short, quiet pushes to keep moving."
              checked={settings.motivationEnabled}
              onChange={(value) => updateSettings({ motivationEnabled: value })}
              borderless
            />
          </div>

          <div className="border-t border-line px-4 py-4">
            <p className="mb-2.5 text-[13px] font-medium">Style</p>
            <div className="flex flex-wrap gap-1.5">
              {MOTIVATION_STYLES.map((style) => (
                <Chip
                  key={style.id}
                  selected={settings.motivationStyle === style.id}
                  onClick={() => updateSettings({ motivationStyle: style.id })}
                >
                  {style.label}
                </Chip>
              ))}
            </div>
            <div className="mt-3 rounded-xl bg-canvas px-3.5 py-3 dark:bg-elevated">
              <p className="text-[12.5px] leading-relaxed text-muted">
                “{dailyQuote(settings.motivationStyle, today)}”
              </p>
            </div>
          </div>

          <div className="border-t border-line px-4 py-4">
            <p className="mb-2.5 text-[13px] font-medium">Frequency</p>
            <Segmented<MotivationFrequency>
              value={settings.motivationFrequency}
              label="Motivation frequency"
              options={[
                { value: 'low', label: 'Low' },
                { value: 'medium', label: 'Medium' },
                { value: 'high', label: 'High' },
              ]}
              onChange={(value) => updateSettings({ motivationFrequency: value })}
            />
            <p className="mt-2 text-[11.5px] text-muted">
              {FREQUENCY_CONFIG[settings.motivationFrequency].hint}, only between 9 AM and 9 PM.
            </p>
          </div>

          <div className="border-t border-line px-4 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[13px] font-medium">Quiet hours</p>
                <p className="mt-0.5 text-[11.5px] text-muted">
                  Silence alerts during this window.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  value={settings.quietStart}
                  onChange={(event) =>
                    updateSettings({ quietStart: event.target.value || '22:00' })
                  }
                  aria-label="Quiet hours start"
                  className="h-9 w-[92px] rounded-xl border border-line bg-canvas px-2 text-[11.5px] focus:outline-none dark:bg-elevated"
                />
                <span className="text-[11px] text-muted">→</span>
                <input
                  type="time"
                  value={settings.quietEnd}
                  onChange={(event) =>
                    updateSettings({ quietEnd: event.target.value || '07:00' })
                  }
                  aria-label="Quiet hours end"
                  className="h-9 w-[92px] rounded-xl border border-line bg-canvas px-2 text-[11.5px] focus:outline-none dark:bg-elevated"
                />
              </div>
            </div>
          </div>
        </div>
      </Section>

      <Section label="Appearance">
        <Segmented<Theme>
          value={settings.theme}
          label="Theme"
          options={[
            { value: 'light', label: 'Light', icon: <Icon name="sun" size={14} /> },
            { value: 'dark', label: 'Dark', icon: <Icon name="moon" size={14} /> },
            {
              value: 'system',
              label: 'System',
              icon: <Icon name="monitor" size={14} />,
            },
          ]}
          onChange={(value) => updateSettings({ theme: value })}
        />
      </Section>

      <Section label="Install as App">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center gap-3">
            <SigmaMark size={40} />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium">
                {isInstalled ? 'SIGMA is installed' : 'SIGMA on your Home Screen'}
              </p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
                {isInstalled
                  ? 'Running in standalone app mode.'
                  : platform === 'ios'
                    ? 'Safari → Share → Add to Home Screen.'
                    : 'Install as a full-screen mobile app.'}
              </p>
            </div>
            {isInstalled ? (
              <span className="grid h-8 w-8 place-items-center rounded-full bg-accent text-[#101010]">
                <Icon name="check" size={15} strokeWidth={3} />
              </span>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0"
                onClick={() => void handleInstall()}
              >
                Install
              </Button>
            )}
          </div>
        </div>
      </Section>

      <Section label="Data & Session">
        <div className="divide-y divide-line/70 rounded-2xl border border-line bg-surface">
          <ActionRow
            title="Export workspace tasks"
            description={`Download JSON backup (${tasks.length} visible tasks).`}
            icon="download"
            onClick={handleExport}
          />
          <ActionRow
            title="Import backup"
            description="Restore tasks into your account."
            icon="upload"
            onClick={() => fileInputRef.current?.click()}
          />
          <ActionRow
            title="Sign out"
            description={`Signed in as ${currentUser?.email || ''}`}
            icon="logout"
            danger
            onClick={() => void logout()}
          />
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => void handleFile(event.target.files?.[0])}
        />
      </Section>

      <footer className="mt-10 flex flex-col items-center pb-2 text-center">
        <SigmaMark size={28} />
        <p className="mt-3 text-[12px] font-semibold tracking-[-0.01em]">SIGMA 2.0</p>
        <p className="mt-1 text-[11.5px] text-muted">
          Team task delegation & accountability.
        </p>
      </footer>

      <ConfirmSheet
        open={Boolean(pendingImport)}
        onClose={() => setPendingImport(null)}
        onConfirm={() => {
          if (!pendingImport) return;
          void importBackup(pendingImport.raw);
          setPendingImport(null);
        }}
        title="Import tasks into your account?"
        description={
          pendingImport
            ? `${pendingImport.count} tasks will be created under your SG ID.${
                pendingImport.skipped
                  ? ` ${pendingImport.skipped} invalid entries skipped.`
                  : ''
              }`
            : ''
        }
        confirmLabel="Import tasks"
      />
    </div>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="mb-7">
      <h2 className="label-xs mb-2.5 px-1 text-muted">{label}</h2>
      {children}
    </section>
  );
}

function SettingToggle({
  title,
  description,
  checked,
  onChange,
  disabled,
  borderless = false,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  borderless?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 py-3.5',
        !borderless && 'border-b border-line/70 last:border-b-0',
      )}
    >
      <div className="min-w-0">
        <p className={cn('text-[13.5px] font-medium', disabled && 'opacity-50')}>
          {title}
        </p>
        <p
          className={cn(
            'mt-0.5 text-[11.5px] leading-relaxed text-muted',
            disabled && 'opacity-50',
          )}
        >
          {description}
        </p>
      </div>
      <Toggle
        checked={checked}
        onChange={onChange}
        label={title}
        disabled={disabled}
      />
    </div>
  );
}

function ActionRow({
  title,
  description,
  icon,
  onClick,
  danger = false,
}: {
  title: string;
  description: string;
  icon: 'download' | 'upload' | 'logout';
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="tap flex w-full items-center gap-3.5 px-4 py-3.5 text-left"
    >
      <span
        className={cn(
          'grid h-8 w-8 shrink-0 place-items-center rounded-full',
          danger
            ? 'bg-high/10 text-high'
            : 'bg-canvas text-muted dark:bg-elevated',
        )}
      >
        <Icon name={icon} size={15} />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block text-[13.5px] font-medium',
            danger && 'text-high',
          )}
        >
          {title}
        </span>
        <span className="mt-0.5 block text-[11.5px] leading-relaxed text-muted">
          {description}
        </span>
      </span>
      <Icon name="chevronRight" size={16} className="shrink-0 text-muted/50" />
    </button>
  );
}
