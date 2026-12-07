import crypto from 'node:crypto';
import { readLocalDb, mutateLocalDb, stripPassword } from './localStore';
import { isSupabaseConfigured, supabaseRest, mapSqlUser, mapSqlTask, mapSqlEvent, mapSqlNotification, mapSqlPreferences } from './supabaseStore';
import type { PushContext, PushDevice } from './pushPolicy';

async function rows(route: string): Promise<Record<string, unknown>[]> {
  const result: Record<string, unknown>[] = [];
  for (let offset = 0; ; offset += 500) {
    const page = await supabaseRest<Record<string, unknown>[]>(route + (route.includes('?') ? '&' : '?') + 'limit=500&offset=' + offset);
    result.push(...page);
    if (page.length < 500) return result;
  }
}

export async function pushOrganizations() {
  if (isSupabaseConfigured()) return (await rows('organizations?select=id')).map((row) => String(row.id));
  return (await readLocalDb()).organizations.map((org) => org.id);
}

export async function loadPushContext(organizationId: string): Promise<PushContext> {
  if (!isSupabaseConfigured()) {
    const db = await readLocalDb();
    const users = db.users.filter((user) => user.organizationId === organizationId).map(stripPassword);
    const userIds = new Set(users.map((user) => user.id));
    return {
      users, tasks: db.tasks.filter((task) => task.organizationId === organizationId),
      events: db.events.filter((event) => event.organizationId === organizationId),
      notifications: db.notifications.filter((notification) => notification.organizationId === organizationId),
      devices: db.pushSubscriptions
        .filter((device) => userIds.has(device.userId) && ((device.keys?.auth && device.keys?.p256dh) || device.deviceToken))
        .map((device): PushDevice => device.deviceToken
          ? {
              id: device.id, userId: device.userId, endpoint: device.endpoint,
              platform: 'android', deviceToken: device.deviceToken, createdAt: device.createdAt,
            }
          : {
              id: device.id, userId: device.userId, endpoint: device.endpoint,
              platform: device.platform, keys: { auth: device.keys!.auth, p256dh: device.keys!.p256dh },
              createdAt: device.createdAt,
            }),
      preferences: db.preferences,
    };
  }
  const orgFilter = 'organization_id=eq.' + encodeURIComponent(organizationId);
  const [userRows, taskRows, eventRows, inboxRows, deviceRows, prefRows] = await Promise.all([
    rows('users?' + orgFilter + '&select=*'),
    rows('tasks?' + orgFilter + '&select=*'),
    rows('task_events?' + orgFilter + '&select=*&order=created_at.asc'),
    rows('notifications_inbox?' + orgFilter + '&read=eq.false&created_at=gte.' + encodeURIComponent(new Date(Date.now() - 86400000).toISOString()) + '&select=*'),
    rows('push_subscriptions?select=*,users!inner(organization_id)&users.organization_id=eq.' + encodeURIComponent(organizationId)),
    rows('user_preferences?select=*,users!inner(organization_id)&users.organization_id=eq.' + encodeURIComponent(organizationId)),
  ]);
  const users = userRows.map(mapSqlUser);
  const events = eventRows.map(mapSqlEvent);
  return {
    users, events, notifications: inboxRows.map(mapSqlNotification),
    tasks: taskRows.map((row) => {
      const chain: string[] = [];
      for (const event of events.filter((event) => event.taskId === row.id)) {
        if (event.fromUserId && chain[chain.length - 1] !== event.fromUserId) chain.push(event.fromUserId);
        if (event.toUserId && chain[chain.length - 1] !== event.toUserId) chain.push(event.toUserId);
      }
      return mapSqlTask(row, chain);
    }),
    devices: deviceRows.flatMap((row): PushDevice[] => {
      if (row.p256dh && row.auth_secret) {
        return [{
          id: String(row.id), userId: String(row.user_id),
          platform: (row.platform as PushDevice['platform']) || 'web',
          endpoint: String(row.endpoint),
          keys: { p256dh: String(row.p256dh), auth: String(row.auth_secret) },
          createdAt: String(row.created_at),
        }];
      }
      const endpoint = String(row.endpoint || '');
      const token = row.device_token ? String(row.device_token) : (endpoint.startsWith('fcm:') ? endpoint.slice(4) : '');
      if (!token) return [];
      return [{
        id: String(row.id), userId: String(row.user_id),
        platform: 'android',
        endpoint: endpoint || `fcm:${token}`,
        deviceToken: token,
        createdAt: String(row.created_at),
      }];
    }),
    preferences: Object.fromEntries(users.map((user) => [user.id, mapSqlPreferences(prefRows.find((row) => row.user_id === user.id), user.name)])),
  };
}

export function deliveryId(device: PushDevice, key: string) {
  // Include the account binding so a reused browser subscription never inherits a previous user's delivery state.
  return crypto.createHash('sha256').update(device.id + ':' + device.userId + ':' + key).digest('hex');
}

export async function claimPush(device: PushDevice, key: string, now = Date.now()): Promise<string | null> {
  const id = deliveryId(device, key);
  if (isSupabaseConfigured()) {
    const claimed = await supabaseRest<boolean>('rpc/claim_sigma_push_delivery', {
      method: 'POST', body: JSON.stringify({ p_id: id, p_subscription_id: device.id, p_user_id: device.userId }),
    });
    return claimed ? id : null;
  }
  return mutateLocalDb((db) => {
    if (!db.pushSubscriptions.some((current) => current.id === device.id && current.userId === device.userId)) return null;
    db.pushDeliveries ||= {};
    const old = db.pushDeliveries[id];
    if (old && (old.status === 'sent' || old.leaseUntil > now || old.attempts >= 5)) return null;
    db.pushDeliveries[id] = { status: 'sending', leaseUntil: now + 90000, attempts: (old?.attempts || 0) + 1, updatedAt: now };
    for (const [oldId, delivery] of Object.entries(db.pushDeliveries)) if (delivery.updatedAt < now - 7 * 86400000) delete db.pushDeliveries[oldId];
    return id;
  });
}

export async function finishPush(id: string, sent: boolean) {
  if (isSupabaseConfigured()) {
    await supabaseRest('push_deliveries?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({
      status: sent ? 'sent' : 'failed', lease_until: new Date(Date.now() + (sent ? 0 : 60000)).toISOString(), updated_at: new Date().toISOString(),
    }) });
    return;
  }
  await mutateLocalDb((db) => {
    const delivery = db.pushDeliveries?.[id];
    if (delivery) Object.assign(delivery, { status: sent ? 'sent' : 'failed', leaseUntil: Date.now() + (sent ? 0 : 60000), updatedAt: Date.now() });
  });
}

export async function removePushDevice(endpoint: string, userId?: string) {
  if (isSupabaseConfigured()) {
    await supabaseRest('push_subscriptions?endpoint=eq.' + encodeURIComponent(endpoint) + (userId ? '&user_id=eq.' + encodeURIComponent(userId) : ''), { method: 'DELETE' });
    return;
  }
  await mutateLocalDb((db) => { db.pushSubscriptions = db.pushSubscriptions.filter((device) => !(device.endpoint === endpoint && (!userId || device.userId === userId))); });
}


export async function blockedPushIds(organizationId: string): Promise<Set<string>> {
  const now = Date.now();
  if (!isSupabaseConfigured()) {
    return new Set(Object.entries((await readLocalDb()).pushDeliveries || {})
      .filter(([, delivery]) => delivery.status === 'sent' || delivery.leaseUntil > now || delivery.attempts >= 5).map(([id]) => id));
  }
  const deliveries = await rows('push_deliveries?select=id,status,lease_until,attempts,users!inner(organization_id)&users.organization_id=eq.' + encodeURIComponent(organizationId));
  return new Set(deliveries.filter((row) => row.status === 'sent' || Date.parse(String(row.lease_until)) > now || Number(row.attempts) >= 5).map((row) => String(row.id)));
}
