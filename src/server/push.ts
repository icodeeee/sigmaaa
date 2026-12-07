import crypto from 'node:crypto';
import { sendNotification, type RequestOptions } from 'web-push';
import { planPushJobs, validateFcmDevice, validatePushDevice, type PushDevice, type PushJob } from './pushPolicy';
import { claimPush, finishPush, loadPushContext, pushOrganizations, removePushDevice, blockedPushIds, deliveryId } from './pushStore';

export function pushConfiguration() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  try {
    const url = new URL(subject);
    if (!['https:', 'mailto:'].includes(url.protocol) || /YOUR_/i.test(subject)) return null;
    if (url.protocol === 'mailto:' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(url.pathname)) return null;
    const pair = crypto.createECDH('prime256v1');
    pair.setPrivateKey(Buffer.from(privateKey, 'base64url'));
    if (!pair.getPublicKey().equals(Buffer.from(publicKey, 'base64url'))) return null;
    return { publicKey, privateKey, subject };
  } catch { return null; }
}

export interface FcmConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export function fcmConfiguration(): FcmConfig | null {
  try {
    let projectId = process.env.FIREBASE_PROJECT_ID?.trim() || '';
    let clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim() || '';
    let privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
    const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    if (rawJson) {
      const decoded = rawJson.startsWith('{') ? rawJson : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(decoded) as Record<string, unknown>;
      projectId = String(parsed.project_id || parsed.projectId || projectId).trim();
      clientEmail = String(parsed.client_email || parsed.clientEmail || clientEmail).trim();
      privateKey = String(parsed.private_key || parsed.privateKey || privateKey).replace(/\\n/g, '\n').trim();
    }
    if (!projectId || !clientEmail || !privateKey || /YOUR_/i.test(projectId) || /YOUR_/i.test(privateKey)) {
      return null;
    }
    crypto.createPrivateKey(privateKey);
    return { projectId, clientEmail, privateKey };
  } catch {
    return null;
  }
}

export function anyPushConfigured(): boolean {
  return Boolean(pushConfiguration() || fcmConfiguration());
}

let cachedOAuth: { cacheKey: string; token: string; expiresAt: number } | null = null;

async function getFcmAccessToken(config: FcmConfig): Promise<string> {
  const cacheKey = `${config.projectId}:${config.clientEmail}`;
  if (cachedOAuth && cachedOAuth.cacheKey === cacheKey && Date.now() < cachedOAuth.expiresAt - 300_000) {
    return cachedOAuth.token;
  }
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claims = Buffer.from(JSON.stringify({
    iss: config.clientEmail,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })).toString('base64url');
  const input = `${header}.${claims}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(input), config.privateKey).toString('base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${input}.${signature}`,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!res.ok || !data.access_token) {
    throw Object.assign(new Error('Could not authorize Firebase Messaging.'), { statusCode: res.status || 503 });
  }
  cachedOAuth = {
    cacheKey,
    token: data.access_token,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
  };
  return data.access_token;
}

async function sendFcmNotification(config: FcmConfig, device: PushDevice, job: PushJob) {
  const accessToken = await getFcmAccessToken(config);
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/messages:send`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        token: device.deviceToken,
        notification: { title: job.title, body: job.body },
        data: {
          url: job.url,
          tag: job.tag,
          userId: device.userId,
          kind: 'push',
        },
        android: {
          priority: 'HIGH',
          ttl: '3600s',
          notification: {
            channel_id: job.channelId || 'sigma_tasks',
            sound: (job.channelId || 'sigma_tasks') === 'sigma_alarms' ? 'sigma_alarm' : 'default',
            tag: job.tag,
            icon: 'ic_stat_sigma',
            color: '#111110',
          },
        },
      },
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (res.ok) return;
  let errorCode = '';
  try {
    const body = (await res.json()) as { error?: { status?: string; details?: Array<{ errorCode?: string }> } };
    errorCode = body.error?.details?.find((detail) => detail.errorCode)?.errorCode || body.error?.status || '';
  } catch { /* ignore body parse failure */ }
  if (res.status === 404 || errorCode === 'UNREGISTERED' || errorCode === 'NOT_FOUND') {
    throw Object.assign(new Error('FCM registration token expired.'), { statusCode: 410 });
  }
  throw Object.assign(new Error(`FCM delivery failed (${res.status}).`), { statusCode: res.status });
}

export type PushSender = (device: PushDevice, payload: string, options: RequestOptions) => Promise<unknown>;
const send: PushSender = (device, payload, options) => sendNotification({ endpoint: device.endpoint, keys: device.keys! }, payload, options);

async function deliver(device: PushDevice, job: PushJob, sender: PushSender) {
  const isFcm = Boolean(device.deviceToken);
  const customSender = sender !== send;
  const vapid = isFcm ? null : pushConfiguration();
  const fcm = isFcm && !customSender ? fcmConfiguration() : null;
  if (isFcm) {
    if (!customSender && !fcm) return 'disabled';
    try { validateFcmDevice(device.deviceToken); } catch {
      await removePushDevice(device.endpoint, device.userId);
      return 'expired';
    }
  } else {
    if (!vapid) return 'disabled';
    try { validatePushDevice(device.endpoint, device.keys); } catch {
      await removePushDevice(device.endpoint, device.userId);
      return 'expired';
    }
  }
  const id = await claimPush(device, job.key);
  if (!id) return 'skipped';
  const payloadJson = JSON.stringify({
    title: job.title, body: job.body, url: job.url, tag: job.tag,
    userId: device.userId, kind: 'push',
  });
  try {
    if (isFcm && !customSender) {
      await sendFcmNotification(fcm!, device, job);
    } else {
      await sender(device, payloadJson, {
        ...(vapid ? { vapidDetails: vapid } : {}),
        TTL: 3600,
        urgency: 'normal',
        timeout: 8000,
        // The push service replaces a queued retry for this same notification.
        topic: crypto.createHash('sha256').update(job.key).digest('base64url').slice(0, 32),
      });
    }
    await finishPush(id, true);
    return 'sent';
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      await removePushDevice(device.endpoint, device.userId);
      return 'expired';
    }
    await finishPush(id, false);
    return 'failed';
  }
}

export async function dispatchPush(organizationId?: string, sender: PushSender = send) {
  const result = { enabled: anyPushConfigured(), sent: 0, skipped: 0, failed: 0, expired: 0 };
  if (!result.enabled) return result;
  const organizations = organizationId ? [organizationId] : await pushOrganizations();
  const started = Date.now();
  for (const orgId of organizations) {
    const context = await loadPushContext(orgId);
    const blocked = await blockedPushIds(orgId);
    const jobs = planPushJobs(context, new Date(), process.env.SIGMA_TIMEZONE || 'Asia/Kolkata');
    const pending = jobs.flatMap((job) => context.devices.filter((device) => device.userId === job.userId).map((device) => ({ job, device })));
    // Bound concurrency and execution time. Unclaimed work is picked up on the next cron run.
    for (let offset = 0; offset < pending.length; offset += 5) {
      if (Date.now() - started > 35000) return result;
      await Promise.all(pending.slice(offset, offset + 5).map(async ({ job, device }) => {
        if (blocked.has(deliveryId(device, job.key))) { result.skipped++; return; }
        const outcome = await deliver(device, job, sender);
        if (outcome !== 'disabled') result[outcome]++;
      }));
    }
  }
  return result;
}

export async function sendPushTest(organizationId: string, userId: string, sender: PushSender = send) {
  if (!anyPushConfigured()) return { enabled: false, sent: 0 };
  const context = await loadPushContext(organizationId);
  const devices = context.devices.filter((device) => device.userId === userId);
  let sent = 0;
  for (const device of devices) {
    const result = await deliver(device, {
      key: 'test:' + userId + ':' + Math.floor(Date.now() / 30000),
      userId, title: 'SIGMA notifications are connected',
      body: 'This notification was sent by the server to your device.',
      url: '/', tag: 'sigma-push-test',
    }, sender);
    if (result === 'sent') sent++;
  }
  return { enabled: true, sent };
}
