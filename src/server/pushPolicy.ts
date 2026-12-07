import { DEFAULT_SETTINGS, type Settings, type Task, type TaskEvent, type TeamNotification, type User } from '@/lib/types';
import { canViewTask } from '@/lib/hierarchy';
import { occursOn, isCompleted } from '@/lib/tasks';
import { DomainError } from './domain';

export interface PushDevice {
  id: string; userId: string; endpoint: string;
  platform?: 'web' | 'ios' | 'android';
  keys?: { p256dh: string; auth: string };
  deviceToken?: string;
  createdAt: string;
}
export interface PushJob {
  key: string; userId: string; title: string; body: string; url: string; tag: string;
  channelId?: 'sigma_alarms' | 'sigma_tasks';
}
export interface PushContext {
  users: User[]; tasks: Task[]; events: TaskEvent[]; notifications: TeamNotification[];
  devices: PushDevice[]; preferences: Record<string, Settings>;
}

export function validateFcmDevice(deviceToken: unknown) {
  if (typeof deviceToken !== 'string') throw new DomainError('Invalid device notification token.');
  const trimmed = deviceToken.trim();
  if (trimmed.length < 20 || trimmed.length > 4096 || !/^[A-Za-z0-9:_-]+$/.test(trimmed)) {
    throw new DomainError('Invalid device notification token.');
  }
  return { endpoint: `fcm:${trimmed}`, deviceToken: trimmed };
}

export function validatePushDevice(endpoint: unknown, keys: unknown) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048) throw new DomainError('Invalid push subscription.');
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new DomainError('Invalid push endpoint.'); }
  const trusted = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(url.hostname)
    || url.hostname.endsWith('.notify.windows.com') || url.hostname.endsWith('.push.apple.com');
  if (url.protocol !== 'https:' || !trusted || url.username || url.password || (url.port && url.port !== '443')) throw new DomainError('Unsupported push endpoint.');
  const value = keys as Record<string, unknown> | null;
  const validKey = (key: unknown, length: number) => typeof key === 'string' && /^[A-Za-z0-9_-]+$/.test(key) && Buffer.from(key, 'base64url').length === length;
  if (!validKey(value?.p256dh, 65) || !validKey(value?.auth, 16)) throw new DomainError('Invalid push encryption keys.');
  return { endpoint, keys: { p256dh: value!.p256dh as string, auth: value!.auth as string } };
}

export function zonedParts(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (key: string) => parts.find((part) => part.type === key)!.value;
  return { date: get('year') + '-' + get('month') + '-' + get('day'), time: get('hour') + ':' + get('minute') };
}

/** Convert an organization's wall-clock deadline into an epoch independently of server timezone. */
export function zonedDeadline(date: string, time: string, timeZone: string): number {
  const wall = Date.parse(date + 'T' + time + ':00Z');
  let epoch = wall;
  for (let i = 0; i < 3; i++) {
    const local = zonedParts(new Date(epoch), timeZone);
    epoch += wall - Date.parse(local.date + 'T' + local.time + ':00Z');
  }
  return epoch;
}

export function quietAt(time: string, settings: Settings): boolean {
  const start = settings.quietStart, end = settings.quietEnd;
  if (start === end) return false;
  return start < end ? time >= start && time < end : time >= start || time < end;
}

function occurrenceDone(task: Task, date: string, events: TaskEvent[]): boolean {
  const latest = events.filter((event) => event.taskId === task.id && event.metadata?.dateKey === date && ['COMPLETED', 'IN_PROGRESS'].includes(event.eventType))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || String(b.id).localeCompare(String(a.id)))[0];
  return latest ? latest.eventType === 'COMPLETED' : isCompleted(task, date);
}

export function planPushJobs(context: PushContext, now = new Date(), timeZone = 'Asia/Kolkata'): PushJob[] {
  const local = zonedParts(now, timeZone);
  const subscribed = new Set(context.devices.map((device) => device.userId));
  const jobs: PushJob[] = [];
  for (const user of context.users) {
    if (!subscribed.has(user.id)) continue;
    const settings = context.preferences[user.id] || DEFAULT_SETTINGS;
    if (quietAt(local.time, settings)) continue;
    for (const notification of context.notifications) {
      if (notification.userId !== user.id || notification.read || Date.parse(notification.createdAt) > now.getTime() || now.getTime() - Date.parse(notification.createdAt) > 86400000) continue;
      const task = notification.taskId ? context.tasks.find((item) => item.id === notification.taskId) : undefined;
      if (notification.taskId && (!task || !canViewTask(user, task, context.events.filter((event) => event.taskId === task.id), context.users))) continue;
      // Assignment bodies can become stale after another handoff; only the current owner gets them.
      if (task && ['assigned', 'delegated', 'rollover', 'overdue'].includes(notification.kind) && (task.currentOwner !== user.id || task.status === 'CANCELLED' || occurrenceDone(task, local.date, context.events))) continue;
      const channelId: PushJob['channelId'] = ['assigned', 'delegated'].includes(notification.kind) ? 'sigma_alarms' : 'sigma_tasks';
      jobs.push({ key: 'inbox:' + notification.id, userId: user.id, title: notification.title, body: notification.body, url: task ? '/?task=' + encodeURIComponent(task.id) : '/', tag: 'sigma-team-' + notification.id, channelId });
    }
    if (!settings.taskReminders) continue;
    for (const task of context.tasks) {
      if (task.currentOwner !== user.id || task.archived || task.status === 'CANCELLED' || occurrenceDone(task, local.date, context.events) || !occursOn(task, local.date)) continue;
      if (task.time && task.reminder) {
        const due = zonedDeadline(local.date, task.time, timeZone);
        const preDue = due - 10 * 60000;
        const age = now.getTime() - due;
        if (task.snoozedUntil && Date.parse(task.snoozedUntil) > now.getTime()) continue;
        if (now.getTime() >= preDue && age < 0) {
          jobs.push({
            key: 'pre10:' + task.id + ':' + user.id + ':' + local.date + ':' + task.time,
            userId: user.id,
            title: 'Alarm: ' + task.title,
            body: 'Starts in 10 min (' + task.time + '). Tap to open SIGMA.',
            url: '/?task=' + encodeURIComponent(task.id),
            tag: 'sigma-alarm-' + task.id + '-' + local.date,
            channelId: 'sigma_alarms',
          });
          continue;
        }
        if (age < 0 || age > (settings.smartReminders ? 4 : 2) * 3600000) continue;
        const reminderIndex = settings.smartReminders ? Math.min(2, Math.floor(age / (Math.max(10, settings.reminderIntervalMin || 30) * 60000))) : 0;
        const key = 'due:' + task.id + ':' + user.id + ':' + local.date + ':' + task.time + ':' + reminderIndex;
        jobs.push({ key, userId: user.id, title: task.title, body: reminderIndex > 0 ? 'This task is still pending. Tap to open SIGMA.' : 'Your task is due. Tap to open SIGMA.', url: '/?task=' + encodeURIComponent(task.id), tag: 'sigma-task-' + task.id + '-' + local.date, channelId: 'sigma_alarms' });
        continue;
      }
      if (!task.time) {
        const slots = [
          { slot: 'pm1', hhmm: '13:30', title: 'Reminder: ' + task.title, body: 'Midday check-in for today’s anytime task.' },
          { slot: 'pm5', hhmm: '17:00', title: 'Reminder: ' + task.title, body: '5 PM reminder — still pending today.' },
        ];
        for (const entry of slots) {
          const slotAt = zonedDeadline(local.date, entry.hhmm, timeZone);
          const diff = now.getTime() - slotAt;
          if (diff >= 0 && diff < 90 * 60000) {
            jobs.push({
              key: 'anytime:' + entry.slot + ':' + task.id + ':' + user.id + ':' + local.date,
              userId: user.id,
              title: entry.title,
              body: entry.body,
              url: '/?task=' + encodeURIComponent(task.id),
              tag: 'sigma-anytime-' + entry.slot + '-' + task.id + '-' + local.date,
              channelId: 'sigma_alarms',
            });
          }
        }
      }
    }
  }
  return jobs;
}
