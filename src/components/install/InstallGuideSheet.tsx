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
            'Open SIGMA in Chrome (or your main browser).',
            'Tap the three-dot menu in the top-right corner.',
            'Choose "Install app" or "Add to Home screen".',
            'Confirm — SIGMA will appear with your apps.',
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
        canPrompt ? (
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
          After installing on iPhone, open SIGMA from the Home Screen before
          enabling notifications. iOS 16.4 or later supports background push for installed Home Screen web apps. Once enabled, alerts can arrive while the app is closed; device settings and connectivity affect delivery.
        </p>
      </div>
    </Sheet>
  );
}
