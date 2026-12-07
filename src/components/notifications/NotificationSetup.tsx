'use client';

import { useState } from 'react';
import { useSigma } from '@/hooks/useSigma';
import { Button } from '@/components/ui/Button';

export function NotificationSetup({ onInstall, onSettings }: { onInstall: () => void; onSettings: () => void }) {
  const { permission, pushConnection, enableNotifications } = useSigma();
  const [busy, setBusy] = useState(false);
  if (pushConnection.state === 'active' || pushConnection.state === 'checking') return null;

  const needsInstall = pushConnection.state === 'needs-install';
  const needsSettings = permission === 'denied' || ['unsupported', 'not-configured'].includes(pushConnection.state);
  return (
    <section aria-label="Set up mobile notifications" className="mb-5 rounded-2xl border border-line bg-surface p-4">
      <p className="text-[14px] font-semibold">Get task alerts on your phone</p>
      <p className="mt-1 text-[12px] leading-relaxed text-muted">
        {permission === 'denied'
          ? 'Notifications are blocked. Allow them in your browser or phone settings, then reconnect from Profile.'
          : pushConnection.message}
      </p>
      <Button size="sm" className="mt-3" disabled={busy} onClick={async () => {
        if (needsInstall) { onInstall(); return; }
        if (needsSettings) { onSettings(); return; }
        setBusy(true);
        try { await enableNotifications(); } finally { setBusy(false); }
      }}>
        {busy ? 'Connecting…' : needsInstall ? 'Install on this phone' : needsSettings ? 'Notification settings' : 'Enable notifications'}
      </Button>
    </section>
  );
}
