import type { PluginListenerHandle } from '@capacitor/core';
import { PushNotifications, type ActionPerformed } from '@capacitor/push-notifications';
import { apiFetch } from '@/lib/api';
import { isIOS, isNativeAndroid, isStandalone, notificationPermission, registerServiceWorker } from './notifications';

export type PushState = 'checking' | 'active' | 'off' | 'needs-install' | 'not-configured' | 'unsupported' | 'error';
export interface PushConnection { state: PushState; message: string }

const FCM_TOKEN_KEY = 'sigma:fcm-token';
let nativeListenersAttached = false;

function safeAppPath(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '/';
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  return trimmed;
}

async function ensureNativeListeners() {
  if (nativeListenersAttached) return;
  nativeListenersAttached = true;
  await PushNotifications.addListener('pushNotificationReceived', () => {
    window.dispatchEvent(new Event('sigma:push-received'));
  });
  await PushNotifications.addListener('pushNotificationActionPerformed', (event: ActionPerformed) => {
    const target = safeAppPath(event.notification?.data?.url);
    window.dispatchEvent(new Event('sigma:push-received'));
    if (target && window.location.pathname + window.location.search !== target) {
      window.history.pushState(null, '', target);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  });
}

async function obtainFcmToken(): Promise<string> {
  let regHandle: PluginListenerHandle | undefined;
  let errHandle: PluginListenerHandle | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<string>(async (resolve, reject) => {
      let settled = false;
      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        fn();
      };
      timer = setTimeout(() => done(() => reject(new Error('Push registration timed out.'))), 12000);
      regHandle = await PushNotifications.addListener('registration', (token) => {
        done(() => resolve(token.value));
      });
      errHandle = await PushNotifications.addListener('registrationError', (err) => {
        done(() => reject(new Error(err?.error || 'Could not register this device for push alerts.')));
      });
      await PushNotifications.register();
    });
  } finally {
    await regHandle?.remove().catch(() => undefined);
    await errHandle?.remove().catch(() => undefined);
  }
}

async function connectNativeAndroid(): Promise<PushConnection> {
  const config = await pushApi<{ enabled: boolean; publicKey: string | null; fcmEnabled?: boolean }>('/api/push');
  if (!config.fcmEnabled) {
    return {
      state: 'not-configured',
      message: 'Native Android notifications are not configured on this server yet. Contact your company admin.',
    };
  }
  const status = await PushNotifications.checkPermissions();
  if (status.receive === 'denied') {
    return { state: 'off', message: 'Notifications are blocked. Enable them for SIGMA in Android Settings.' };
  }
  if (status.receive !== 'granted') {
    return { state: 'off', message: 'Tap Enable notifications to allow alerts on this phone.' };
  }
  await Promise.all([
    PushNotifications.createChannel({
      id: 'sigma_alarms',
      name: 'SIGMA Task Alarms',
      description: '10-minute pre-task alarms and anytime reminders',
      importance: 5,
      visibility: 1,
      sound: 'sigma_alarm.wav',
      vibration: true,
    }),
    PushNotifications.createChannel({
      id: 'sigma_tasks',
      name: 'SIGMA Task Alerts',
      description: 'Task completions, updates, and comments',
      importance: 4,
      visibility: 1,
      sound: 'default',
      vibration: true,
    }),
  ]).catch(() => undefined);
  await ensureNativeListeners();
  const token = await obtainFcmToken();
  try { localStorage.setItem(FCM_TOKEN_KEY, token); } catch { /* ignore storage errors */ }
  await pushApi<{ userId: string }>('/api/push', {
    method: 'POST',
    body: JSON.stringify({ action: 'subscribe', platform: 'android', deviceToken: token }),
  });
  return { state: 'active', message: 'Native Android alerts and due-time reminders can reach this phone even when SIGMA is closed.' };
}

async function disconnectNativeAndroid() {
  let token: string | null = null;
  try { token = localStorage.getItem(FCM_TOKEN_KEY); } catch { /* ignore */ }
  const work: Promise<unknown>[] = [
    PushNotifications.removeAllDeliveredNotifications().catch(() => undefined),
    PushNotifications.unregister().catch(() => undefined),
  ];
  if (token) {
    work.push(pushApi('/api/push', { method: 'POST', body: JSON.stringify({ action: 'unsubscribe', deviceToken: token }) }));
  }
  try { localStorage.removeItem(FCM_TOKEN_KEY); } catch { /* ignore */ }
  await Promise.allSettled(work);
}

async function connect(): Promise<PushConnection> {
  if (isNativeAndroid()) return connectNativeAndroid();
  if (isIOS() && !isStandalone()) return { state: 'needs-install', message: 'Add SIGMA to your iPhone Home Screen, then open it from the icon to enable notifications.' };
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return { state: 'unsupported', message: 'Background notifications are not supported in this browser.' };
  const config = await pushApi<{ enabled: boolean; publicKey: string | null }>('/api/push');
  if (!config.enabled || !config.publicKey) return { state: 'not-configured', message: 'Background notifications are not connected on this server yet. Contact your company admin.' };
  if (notificationPermission() !== 'granted') return { state: 'off', message: 'Tap Enable notifications to allow alerts on this device.' };
  const registration = await registerServiceWorker();
  if (!registration) return { state: 'off', message: 'Background notifications are available in the installed, live version of SIGMA.' };
  const incoming = registration.installing || registration.waiting;
  if (incoming && incoming.state !== 'activated') {
    await new Promise<void>((resolve, reject) => {
      const finish = () => {
        if (incoming.state === 'activated' || incoming.state === 'redundant') {
          clearTimeout(timeout); incoming.removeEventListener('statechange', finish);
          if (incoming.state === 'activated') resolve(); else reject(new Error('Notification setup needs a retry.'));
        }
      };
      const timeout = setTimeout(() => { incoming.removeEventListener('statechange', finish); reject(new Error('Notification setup took too long. Please try again.')); }, 10000);
      incoming.addEventListener('statechange', finish); finish();
    });
  }

  const ready = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 10000)),
  ]);
  if (!ready) throw new Error('Notification setup took too long. Please try again.');
  const key = Uint8Array.from(atob(config.publicKey.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
  let subscription = await ready.pushManager.getSubscription();
  // A deployment with a deliberately rotated public key must renew its subscription.
  if (subscription?.options.applicationServerKey) {
    const current = new Uint8Array(subscription.options.applicationServerKey);
    if (current.length !== key.length || current.some((value, index) => value !== key[index])) {
      await subscription.unsubscribe();
      subscription = null;
    }
  }
  if (!subscription) subscription = await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key.buffer as ArrayBuffer });
  const serialized = subscription.toJSON();
  const binding = await pushApi<{userId:string}>('/api/push', { method: 'POST', body: JSON.stringify({
    action: 'subscribe', endpoint: serialized.endpoint, keys: serialized.keys,
    platform: isIOS() ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'web',
  }) });
  await updateWorkerBinding(ready, binding.userId);
  return { state: 'active', message: 'Task alerts and due-time reminders can reach this device even when SIGMA is closed.' };
}

async function disconnect() {
  if (isNativeAndroid()) {
    await disconnectNativeAndroid();
    return;
  }
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  // Each cleanup runs even if another step fails (for example, while offline).
  const work: Promise<unknown>[] = [];
  if (subscription) {
    work.push(subscription.unsubscribe());
    work.push(pushApi('/api/push', { method: 'POST', body: JSON.stringify({ action: 'unsubscribe', endpoint: subscription.endpoint }) }));
  }
  if (registration) {
    work.push(updateWorkerBinding(registration, null));
    work.push(registration.getNotifications().then((notifications) => notifications.forEach((notification) => notification.close())));
  }
  await Promise.allSettled(work);
}

export async function testBackgroundPush(): Promise<boolean> {
  const result = await pushApi<{ enabled: boolean; sent: number }>('/api/push', { method: 'POST', body: JSON.stringify({ action: 'test' }) });
  return result.enabled && result.sent > 0;
}


async function updateWorkerBinding(registration: ServiceWorkerRegistration, userId: string | null) {
  if (!registration.active) throw new Error('Notification worker is not active yet.');
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => reject(new Error('Could not finish notification setup. Try again.')), 5000);
    channel.port1.onmessage = (event) => { clearTimeout(timeout); channel.port1.close(); if (event.data?.ok) resolve(); else reject(new Error('Could not save notification setup.')); };
    registration.active!.postMessage({ type: 'SIGMA_PUSH_BIND', userId }, [channel.port2]);
  });
}

// Serialize account changes so an in-flight connection finishes before sign-out unsubscribes.
let operation: Promise<unknown> = Promise.resolve();
function queue<T>(run: () => Promise<T>): Promise<T> {
  const next = operation.catch(() => undefined).then(run);
  operation = next;
  return next;
}
export function connectBackgroundPush() { return queue(connect); }
export function disconnectBackgroundPush() { return queue(disconnect); }

async function pushApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 8000);
  try { return await apiFetch<T>(path, {...init, signal:abort.signal}); }
  finally { clearTimeout(timeout); }
}
