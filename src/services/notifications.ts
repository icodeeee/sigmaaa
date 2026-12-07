import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { formatTime } from '@/lib/date';
import type { Task } from '@/lib/types';

export interface NotificationAction {
  action: string;
  title: string;
  icon?: string;
}

export interface SigmaNotificationOptions extends NotificationOptions {
  actions?: NotificationAction[];
  vibrate?: number[];
  renotify?: boolean;
  timestamp?: number;
}

const ICON = '/icons/icon-192.png';
const BADGE = '/icons/badge-96.png';

export function isNativeAndroid(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

function mapCapacitorPermission(receive: string | undefined): NotificationPermission {
  if (receive === 'granted') return 'granted';
  if (receive === 'denied') return 'denied';
  return 'default';
}

export async function resolveNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (isNativeAndroid()) {
    try {
      const status = await PushNotifications.checkPermissions();
      return mapCapacitorPermission(status.receive);
    } catch {
      return 'default';
    }
  }
  return notificationPermission();
}

export async function requestAppNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (isNativeAndroid()) {
    try {
      const status = await PushNotifications.requestPermissions();
      return mapCapacitorPermission(status.receive);
    } catch {
      return 'denied';
    }
  }
  return requestNotificationPermission();
}

export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua);
  const iPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return iOS || iPadOS;
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (!existing) return null;
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1200)),
    ]);
  } catch {
    return null;
  }
}

/** Show a notification via the service worker, with a plain fallback. */
export async function showLocalNotification(
  title: string,
  options: SigmaNotificationOptions = {},
): Promise<boolean> {
  if (!notificationsSupported() || Notification.permission !== 'granted') return false;

  const registration = await getRegistration();
  if (registration) {
    try {
      await registration.showNotification(title, options as NotificationOptions);
      return true;
    } catch {
      // Fall through to the window Notification constructor.
    }
  }

  try {
    new Notification(title, {
      icon: options.icon,
      badge: options.badge,
      body: options.body,
      tag: options.tag,
      data: options.data,
    });
    return true;
  } catch {
    return false;
  }
}

export function taskNotification(
  task: Task,
  dateKey: string,
  followUp: boolean,
  slot?: 'pre10' | 'due' | 'followup' | 'pm1' | 'pm5',
  startsInMin?: number,
): { title: string; options: SigmaNotificationOptions } {
  const timeLabel = task.time ? `Was due at ${formatTime(task.time)}.` : '';
  const title =
    slot === 'pre10'
      ? `Alarm: ${task.title}`
      : slot === 'pm1' || slot === 'pm5'
        ? `Reminder: ${task.title}`
        : task.title;
  const body =
    slot === 'pre10'
      ? `Starts in ${startsInMin || 10} min (${task.time ? formatTime(task.time) : ''}). Tap to open SIGMA.`
      : slot === 'pm1'
        ? 'Midday check-in for today’s anytime task.'
        : slot === 'pm5'
          ? '5 PM reminder — complete before day ends.'
          : followUp
            ? 'Still pending. Do it now?'
            : `${timeLabel} Tap to open SIGMA.`.trim();
  return {
    title,
    options: {
      body,
      icon: ICON,
      badge: BADGE,
      tag: slot ? `sigma-${slot}-${task.id}-${dateKey}` : `sigma-task-${task.id}-${dateKey}`,
      renotify: followUp || slot === 'pre10',
      requireInteraction: slot === 'pre10',
      timestamp: Date.now(),
      vibrate: slot === 'pre10' ? [160, 80, 160, 80, 160] : [80, 40, 80],
      actions: [
        { action: 'done', title: 'Done' },
        { action: 'snooze15', title: 'Snooze' },
        { action: 'delegate', title: 'Delegate' },
      ],
      data: {
        kind: 'task',
        taskId: task.id,
        dateKey,
        url: `/?task=${encodeURIComponent(task.id)}`,
      },
    },
  };
}

export function motivationNotification(
  quote: string,
  pendingCount: number,
): { title: string; options: SigmaNotificationOptions } {
  const plural = pendingCount === 1 ? 'task' : 'tasks';
  return {
    title: quote,
    options: {
      body: `${pendingCount} ${plural} still waiting today.`,
      icon: ICON,
      badge: BADGE,
      tag: 'sigma-motivation',
      renotify: true,
      timestamp: Date.now(),
      vibrate: [60],
      data: { kind: 'motivation', url: '/' },
    },
  };
}

export async function sendTestNotification(): Promise<boolean> {
  if (notificationPermission() !== 'granted') return false;
  return showLocalNotification('SIGMA reminders are on', {
    body: 'This is how a nudge will look. Calm, clear, and only when it matters.',
    icon: ICON,
    badge: BADGE,
    tag: 'sigma-test',
    timestamp: Date.now(),
    data: { kind: 'test', url: '/' },
  });
}

/** Registers the service worker in production (and unregisters stale dev SWs). */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (isNativeAndroid()) return null;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;

  if (process.env.NODE_ENV !== 'production') {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    } catch {
      // Ignore.
    }
    return null;
  }

  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch (error) {
    console.error('SIGMA service worker registration failed', error);
    return null;
  }
}
