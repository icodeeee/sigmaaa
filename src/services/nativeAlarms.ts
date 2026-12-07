import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';
import { playAlarmRing } from '@/lib/alarmSound';
import { addDays, formatTime, inQuietHours, timestampFor, todayKey } from '@/lib/date';
import { isCompleted, occursOn } from '@/lib/tasks';
import type { Settings, Task } from '@/lib/types';
import { isNativeAndroid } from './notifications';

const PRE_ALARM_MS = 10 * 60 * 1000;

function stableNotificationId(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // Keep positive signed 32-bit int >= 100_000 for Android AlarmManager.
  return 100_000 + (Math.abs(hash) % 2_000_000_000);
}

let listenersRegistered = false;

export async function ensureNativeAlarmListeners() {
  if (!isNativeAndroid() || listenersRegistered) return;
  listenersRegistered = true;
  await LocalNotifications.addListener('localNotificationReceived', () => {
    playAlarmRing();
    window.dispatchEvent(new Event('sigma:push-received'));
  }).catch(() => undefined);
  await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const rawUrl = event.notification?.extra?.url;
    const target = typeof rawUrl === 'string' && rawUrl.startsWith('/') && !rawUrl.startsWith('//') ? rawUrl : '/';
    window.dispatchEvent(new Event('sigma:push-received'));
    if (window.location.pathname + window.location.search !== target) {
      window.history.pushState(null, '', target);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  }).catch(() => undefined);
}

export async function clearNativeAlarms() {
  if (!isNativeAndroid()) return;
  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }
  } catch {
    // Ignore when native plugin is unavailable.
  }
}

export async function syncNativeAlarms(params: {
  tasks: Task[];
  settings: Settings;
  userId?: string;
  permission: NotificationPermission | 'unsupported';
}) {
  if (!isNativeAndroid()) return;
  const { tasks, settings, userId, permission } = params;
  if (!userId || permission !== 'granted' || !settings.taskReminders) {
    await clearNativeAlarms();
    return;
  }

  try {
    await ensureNativeAlarmListeners();
    await LocalNotifications.createChannel({
      id: 'sigma_alarms',
      name: 'SIGMA Task Alarms',
      description: '10-minute task alarms and anytime reminders',
      importance: 5,
      visibility: 1,
      sound: 'sigma_alarm.wav',
      vibration: true,
    }).catch(() => undefined);

    const nowMs = Date.now();
    const today = todayKey();
    const dates = [today, addDays(today, 1)];
    const desired: LocalNotificationSchema[] = [];

    for (const date of dates) {
      for (const task of tasks) {
        if (
          task.currentOwner !== userId ||
          task.archived ||
          task.status === 'COMPLETED' ||
          task.status === 'CANCELLED' ||
          isCompleted(task, date) ||
          !occursOn(task, date)
        ) {
          continue;
        }

        if (task.time && task.reminder) {
          if (task.snoozedUntil && Date.parse(task.snoozedUntil) > nowMs) {
            const snoozeAt = Date.parse(task.snoozedUntil);
            if (!inQuietHours(settings.quietStart, settings.quietEnd, new Date(snoozeAt))) {
              desired.push({
                id: stableNotificationId(`snooze:${task.id}:${date}`),
                title: `Alarm: ${task.title}`,
                body: `Snoozed task due at ${formatTime(task.time)}. Tap to open SIGMA.`,
                schedule: { at: new Date(snoozeAt), allowWhileIdle: true },
                channelId: 'sigma_alarms',
                sound: 'sigma_alarm.wav',
                smallIcon: 'ic_stat_sigma',
                iconColor: '#111110',
                extra: { url: `/?task=${encodeURIComponent(task.id)}` },
              });
            }
            continue;
          }
          const preAlarmAt = timestampFor(date, task.time) - PRE_ALARM_MS;
          if (
            preAlarmAt > nowMs + 2000 &&
            !inQuietHours(settings.quietStart, settings.quietEnd, new Date(preAlarmAt))
          ) {
            desired.push({
              id: stableNotificationId(`pre10:${task.id}:${date}:${task.time}`),
              title: `Alarm: ${task.title}`,
              body: `Starts in 10 min (${formatTime(task.time)}). Tap to open SIGMA.`,
              schedule: { at: new Date(preAlarmAt), allowWhileIdle: true },
              channelId: 'sigma_alarms',
              sound: 'sigma_alarm.wav',
              smallIcon: 'ic_stat_sigma',
              iconColor: '#111110',
              extra: { url: `/?task=${encodeURIComponent(task.id)}` },
            });
          }
        } else if (!task.time) {
          const slots: Array<{ key: 'pm1' | 'pm5'; hhmm: string; body: string }> = [
            { key: 'pm1', hhmm: '13:30', body: 'Midday check-in for your anytime task.' },
            { key: 'pm5', hhmm: '17:00', body: '5 PM reminder — complete before day ends.' },
          ];
          for (const slot of slots) {
            const slotAt = timestampFor(date, slot.hhmm);
            if (
              slotAt > nowMs + 2000 &&
              !inQuietHours(settings.quietStart, settings.quietEnd, new Date(slotAt))
            ) {
              desired.push({
                id: stableNotificationId(`anytime:${slot.key}:${task.id}:${date}`),
                title: `Reminder: ${task.title}`,
                body: slot.body,
                schedule: { at: new Date(slotAt), allowWhileIdle: true },
                channelId: 'sigma_alarms',
                sound: 'sigma_alarm.wav',
                smallIcon: 'ic_stat_sigma',
                iconColor: '#111110',
                extra: { url: `/?task=${encodeURIComponent(task.id)}` },
              });
            }
          }
        }
      }
    }

    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }
    if (desired.length > 0) {
      // Android limits concurrent AlarmManager schedules; keep earliest 48 upcoming alarms.
      const nextAlarms = desired
        .sort((a, b) => (a.schedule?.at?.getTime() || 0) - (b.schedule?.at?.getTime() || 0))
        .slice(0, 48);
      await LocalNotifications.schedule({ notifications: nextAlarms });
    }
  } catch {
    // Ignore when native scheduling is restricted or denied.
  }
}
