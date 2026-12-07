'use client';

import { useCallback, useEffect, useState } from 'react';
import { isIOS, isStandalone } from '@/services/notifications';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallPlatform = 'ios' | 'android' | 'desktop';

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let initialized = false;
const listeners = new Set<() => void>();

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return isStandalone();
}

function emit() {
  listeners.forEach((listener) => listener());
}

function init() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  installed = detectStandalone();

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    emit();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    emit();
  });

  const media = window.matchMedia('(display-mode: standalone)');
  media.addEventListener?.('change', () => {
    installed = detectStandalone();
    emit();
  });
}

export function installPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  if (isIOS()) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export function useInstall() {
  const [canPrompt, setCanPrompt] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    init();
    const update = () => {
      setCanPrompt(Boolean(deferredPrompt));
      setIsInstalled(installed || detectStandalone());
    };
    update();
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'unavailable'
  > => {
    if (!deferredPrompt) return 'unavailable';
    const prompt = deferredPrompt;
    deferredPrompt = null;
    emit();
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      return choice.outcome;
    } catch {
      return 'dismissed';
    }
  }, []);

  return {
    canPrompt,
    isInstalled,
    promptInstall,
    platform: installPlatform(),
  };
}
