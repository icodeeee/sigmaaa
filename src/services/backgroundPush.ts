import { apiFetch } from '@/lib/api';
import { isIOS, isStandalone, notificationPermission, registerServiceWorker } from './notifications';

export type PushState = 'checking' | 'active' | 'off' | 'needs-install' | 'not-configured' | 'unsupported' | 'error';
export interface PushConnection { state: PushState; message: string }

async function connect(): Promise<PushConnection> {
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
