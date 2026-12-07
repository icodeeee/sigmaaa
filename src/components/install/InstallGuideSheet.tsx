'use client';

import { useInstall } from '@/hooks/useInstall';
import { useSigma } from '@/hooks/useSigma';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { Icon, SigmaMark } from '@/components/ui/Icons';

export function InstallGuideSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { platform, canPrompt, isInstalled, promptInstall } = useInstall();
  const { toast } = useSigma();

  const handleInstall = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      toast('SIGMA is installing', 'success');
      onClose();
    }
  };

  const steps =
    platform === 'ios'
      ? [
          'Open SIGMA in Safari.',
          'Tap the Share button in the toolbar.',
          'Scroll down and choose "Add to Home Screen". Keep "Open as Web App" on if shown.',
          'Tap "Add" — then open SIGMA from your Home Screen.',
          'Sign in, open Profile, tap Enable notifications and choose Allow.',
        ]
      : platform === 'android'
        ? [
            'Tap "Download Android App (.apk)" below to download SIGMA.',
            'Open the downloaded SIGMA.apk file and allow installation if prompted.',
            'Launch SIGMA from your home screen, sign in, and allow notifications for background reminders.',
          ]
        : [
            'Open SIGMA in Chrome or Edge.',
            'Click the install icon in the address bar — or open the browser menu.',
            'Choose "Install SIGMA".',
            'On Safari for Mac: File → Add to Dock.',
          ];

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Install SIGMA"
      description="One URL, one icon. No app store required."
      footer={
        platform === 'android' ? (
          <div className="flex flex-col gap-2">
            <a
              href="/downloads/SIGMA.apk"
              download="SIGMA.apk"
              className="tap inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-[14px] font-semibold text-canvas transition hover:opacity-90 dark:bg-accent dark:text-[#111]"
            >
              <Icon name="install" size={17} />
              Download Android App (.apk)
            </a>
            {canPrompt ? (
              <Button variant="secondary" full onClick={() => void handleInstall()}>
                Install web app instead
              </Button>
            ) : (
              <Button variant="secondary" full onClick={onClose}>
                Got it
              </Button>
            )}
          </div>
        ) : canPrompt ? (
          <div className="flex gap-2.5">
            <Button variant="secondary" onClick={onClose}>
              Later
            </Button>
            <Button full onClick={() => void handleInstall()}>
              <Icon name="install" size={17} />
              Install now
            </Button>
          </div>
        ) : (
          <Button full onClick={onClose}>
            Got it
          </Button>
        )
      }
    >
      <div className="mb-5 flex items-center gap-3.5 rounded-2xl border border-line bg-canvas p-4 dark:bg-elevated">
        <SigmaMark size={48} />
        <div>
          <p className="text-[15px] font-semibold">SIGMA</p>
          <p className="text-[12px] text-muted">Remember less. Do more.</p>
        </div>
        {isInstalled && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-[10.5px] font-medium text-canvas dark:bg-accent dark:text-[#111]">
            <Icon name="check" size={11} strokeWidth={3} />
            Installed
          </span>
        )}
      </div>

      <ol className="space-y-3.5">
        {steps.map((step, index) => (
          <li key={step} className="flex gap-3">
            <span className="num grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-semibold text-canvas dark:bg-accent dark:text-[#111]">
              {index + 1}
            </span>
            <p className="pt-0.5 text-[13.5px] leading-relaxed">{step}</p>
          </li>
        ))}
      </ol>

      <div className="mt-5 flex gap-2.5 rounded-2xl bg-canvas p-3.5 text-[11.5px] leading-relaxed text-muted dark:bg-elevated">
        <Icon name="bell" size={14} className="mt-0.5 shrink-0" />
        <p>
          If you opened this inside WhatsApp, Telegram, or another app’s built-in viewer, tap <strong>Open in Safari / Chrome</strong> first — in-app browsers block installation. On iPhone, launch the installed Home Screen icon before enabling notifications (iOS 16.4+).
        </p>
      </div>
    </Sheet>
  );
}
