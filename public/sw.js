/* SIGMA service worker — offline shell + local notification actions. */
/* eslint-disable no-restricted-globals */

const VERSION = 'sigma-v2.1.0';
const APP_CACHE = `${VERSION}-app`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const PRECACHE = [
  '/',
  '/offline',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/favicon.svg',
  '/icons/badge-96.png',
];

const OFFLINE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
<title>Offline — SIGMA</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100dvh; display: grid; place-items: center;
    background: #F6F6F3; color: #121211; padding: 32px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  @media (prefers-color-scheme: dark) {
    body { background: #0B0B0C; color: #F4F4F0; }
    .copy { color: #9E9E96; }
    a.secondary { border-color: #2A2A2E; background: #141416; color: #F4F4F0; }
  }
  main { text-align: center; max-width: 320px; }
  .mark {
    width: 58px; height: 58px; margin: 0 auto 26px; border-radius: 17px;
    background: #111110; display: grid; place-items: center;
    color: #D3FF41; font-size: 31px; font-weight: 700; line-height: 1;
  }
  h1 { font-size: 27px; letter-spacing: -0.035em; margin: 0 0 10px; }
  .copy { color: #6F6F67; font-size: 14px; line-height: 1.6; margin: 0 0 26px; }
  .actions { display: flex; gap: 10px; justify-content: center; }
  a {
    display: inline-flex; align-items: center; justify-content: center;
    height: 44px; padding: 0 18px; border-radius: 14px; text-decoration: none;
    font-size: 13px; font-weight: 600; background: #121211; color: #F6F6F3;
  }
  a.secondary { background: #fff; color: #121211; border: 1px solid #E2E2DC; }
  .tag { margin-top: 44px; font-size: 10px; letter-spacing: 0.2em; color: #888; text-transform: uppercase; }
</style>
</head>
<body>
<main>
  <div class="mark">Σ</div>
  <h1>You're offline.</h1>
  <p class="copy">SIGMA keeps your tasks on this device. Reconnect to load the latest version, or head back to what's already here.</p>
  <div class="actions">
    <a href="/">Back to SIGMA</a>
    <a class="secondary" href="/offline">Retry</a>
  </div>
  <p class="tag">Remember less. Do more.</p>
</main>
<script>window.addEventListener('online', function () { location.reload(); });</script>
</body>
</html>`;

function offlineResponse() {
  return new Response(OFFLINE_HTML, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP_CACHE);
      await Promise.allSettled(
        PRECACHE.map(async (url) => {
          try {
            const response = await fetch(new Request(url, { cache: 'reload' }));
            if (response.ok) await cache.put(url, response.clone());
          } catch {
            // A missing asset must not block installation.
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== APP_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/sw.js') return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (
    url.pathname.startsWith('/_next/static/') ||
    /\.(?:css|js|woff2?|png|svg|ico|webp|avif|jpg|jpeg)$/i.test(url.pathname)
  ) {
    event.respondWith(cacheFirst(request));
    return;
  }
});

async function networkFirstNavigation(request) {
  const runtime = await caches.open(RUNTIME_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      runtime.put(request, response.clone()).catch(() => {});
      if (new URL(request.url).pathname === '/') {
        runtime.put('/', response.clone()).catch(() => {});
      }
    }
    return response;
  } catch {
    const exact = await caches.match(request, { ignoreSearch: true });
    if (exact) return exact;
    const shell = await caches.match('/');
    if (shell) return shell;
    return offlineResponse();
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const runtime = await caches.open(RUNTIME_CACHE);
      runtime.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    // Never serve HTML in place of a script, stylesheet, or image.
    return Response.error();
  }
}

/* ------------------------------------------------------------------ */
/* Local notification actions                                          */
/* ------------------------------------------------------------------ */

const DB_NAME = 'sigma';
const DB_VERSION = 1;
const STORE = 'state';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readTasks() {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const request = tx.objectStore(STORE).get('tasks');
        request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
        request.onerror = () => reject(request.error);
      }),
  );
}

function writeTasks(tasks) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(tasks, 'tasks');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
  );
}

async function notifyClients() {
  try {
    const channel = new BroadcastChannel('sigma:sync');
    channel.postMessage({ type: 'sigma:sync', source: 'service-worker' });
    channel.close();
  } catch {
    // BroadcastChannel is unavailable in some older WebViews.
  }
  try {
    const clientsList = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    clientsList.forEach((client) =>
      client.postMessage({ type: 'sigma:sync', source: 'service-worker' }),
    );
  } catch {
    // Ignore.
  }
}

async function mutateTask(taskId, dateKey, action) {
  if (!taskId || !dateKey) return;

  // Attempt online server action first so audit log & team chain update cleanly.
  try {
    const payload =
      action === 'done'
        ? { action: 'COMPLETE', dateKey }
        : action === 'snooze15'
          ? { action: 'SNOOZE', minutes: 15 }
          : { action: 'SNOOZE', minutes: 60 };
    const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      await notifyClients();
      return;
    }
  } catch {
    // Offline fallback below updates IndexedDB locally.
  }

  const tasks = await readTasks();
  const index = tasks.findIndex((task) => task.id === taskId);
  if (index === -1) return;

  const task = { ...tasks[index] };
  task.completions = { ...(task.completions || {}) };
  task.snoozed = { ...(task.snoozed || {}) };

  if (action === 'done') {
    task.completions[dateKey] = new Date().toISOString();
  } else if (action === 'snooze15') {
    task.snoozed[dateKey] = Date.now() + 15 * 60 * 1000;
  } else if (action === 'snooze60') {
    task.snoozed[dateKey] = Date.now() + 60 * 60 * 1000;
  }

  tasks[index] = task;
  await writeTasks(tasks);
  await notifyClients();
}

async function focusOrOpen(url) {
  const clientsList = await self.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  });
  for (const client of clientsList) {
    if ('focus' in client) {
      if (url && 'navigate' in client) {
        try {
          await client.navigate(url);
        } catch {
          // ignore
        }
      }
      await client.focus();
      return;
    }
  }
  if (self.clients.openWindow) {
    await self.clients.openWindow(url || '/');
  }
}

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const data = notification.data || {};
  const action = event.action;
  notification.close();

  event.waitUntil(
    (async () => {
      if (action === 'delegate' && data.taskId) {
        await focusOrOpen(`/?task=${encodeURIComponent(data.taskId)}&action=delegate`);
        return;
      }
      if (action === 'done' || action === 'snooze15' || action === 'snooze60') {
        try {
          await mutateTask(data.taskId, data.dateKey, action);
        } catch {
          await focusOrOpen(data.url || '/');
        }
        return;
      }
      await focusOrOpen(data.url || '/');
    })(),
  );
});

/* Account-bound Web Push: always show a notification, with private text only for
 * the currently signed-in account. A stale delivery gets a generic message. */
async function pushBinding(userId, write = false) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, write ? 'readwrite' : 'readonly');
      const store = tx.objectStore(STORE);
      if (write) {
        store.put(userId, 'pushUserId');
        tx.oncomplete = () => resolve(userId);
      } else {
        const request = store.get('pushUserId');
        request.onsuccess = () => resolve(request.result || null);
      }
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let payload = {};
    try { payload = event.data ? event.data.json() : {}; } catch { /* Generic fallback. */ }
    const account = await pushBinding(null).catch(() => null);
    const sameAccount = Boolean(account && payload.userId === account);
    let url = '/';
    if (sameAccount && typeof payload.url === 'string') {
      try { const target = new URL(payload.url, self.location.origin); if (target.origin === self.location.origin) url = target.pathname + target.search; } catch { /* Stay on home. */ }
    }
    await self.registration.showNotification(sameAccount ? payload.title || 'SIGMA' : 'SIGMA', {
      body: sameAccount ? payload.body || '' : 'Open SIGMA to view your notifications.',
      icon: '/icons/icon-192.png', badge: '/icons/badge-96.png',
      tag: sameAccount ? payload.tag || 'sigma-push' : 'sigma-push-account',
      data: { url, kind: 'push', userId: sameAccount ? account : null },
    });
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SIGMA_SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'SIGMA_PUSH_BIND') {
    event.waitUntil(pushBinding(typeof event.data.userId === 'string' ? event.data.userId : null, true)
      .then(() => event.ports[0]?.postMessage({ ok: true }))
      .catch(() => event.ports[0]?.postMessage({ ok: false })));
  }
});
