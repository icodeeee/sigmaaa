'use client';

import { useEffect } from 'react';
import { isNativeAndroid, registerServiceWorker } from '@/services/notifications';

/** Registers the service worker in production. Renders nothing. */
export function PwaRuntime() {
  useEffect(() => {
    if (isNativeAndroid()) return undefined;
    void registerServiceWorker();

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.serviceWorker
        ?.getRegistration()
        .then((registration) => registration?.update())
        .catch(() => {
          // Updates are opportunistic.
        });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  return null;
}
