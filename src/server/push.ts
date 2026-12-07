import crypto from 'node:crypto';
import { sendNotification, type RequestOptions } from 'web-push';
import { planPushJobs, validatePushDevice, type PushDevice, type PushJob } from './pushPolicy';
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

export type PushSender = (device: PushDevice, payload: string, options: RequestOptions) => Promise<unknown>;
const send: PushSender = (device, payload, options) => sendNotification({ endpoint: device.endpoint, keys: device.keys }, payload, options);

async function deliver(device: PushDevice, job: PushJob, sender: PushSender) {
  const config = pushConfiguration();
  if (!config) return 'disabled';
  try { validatePushDevice(device.endpoint, device.keys); } catch {
    await removePushDevice(device.endpoint, device.userId);
    return 'expired';
  }
  const id = await claimPush(device, job.key);
  if (!id) return 'skipped';
  try {
    await sender(device, JSON.stringify({
      title: job.title, body: job.body, url: job.url, tag: job.tag,
      userId: device.userId, kind: 'push',
    }), {
      vapidDetails: config, TTL: 3600, urgency: 'normal', timeout: 8000,
      // The push service replaces a queued retry for this same notification.
      topic: crypto.createHash('sha256').update(job.key).digest('base64url').slice(0, 32),
    });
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
  const result = { enabled: Boolean(pushConfiguration()), sent: 0, skipped: 0, failed: 0, expired: 0 };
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
  if (!pushConfiguration()) return { enabled: false, sent: 0 };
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
