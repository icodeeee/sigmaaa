/** Date helpers. All date keys are local-time YYYY-MM-DD. */

export function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayKey(): string {
  return dateKey(new Date());
}

export function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: string, days: number): string {
  const d = parseKey(key);
  d.setDate(d.getDate() + days);
  return dateKey(d);
}

/** Whole calendar days between two date keys, safe across DST. */
export function diffDays(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  const from = Date.UTC(fy, fm - 1, fd);
  const to = Date.UTC(ty, tm - 1, td);
  return Math.round((to - from) / 86_400_000);
}

export function isWeekday(key: string): boolean {
  const dow = parseKey(key).getDay();
  return dow >= 1 && dow <= 5;
}

export function isToday(key: string): boolean {
  return key === todayKey();
}

export function isPast(key: string): boolean {
  return key < todayKey();
}

export function isFuture(key: string): boolean {
  return key > todayKey();
}

export function weekdayName(key: string, long = false): string {
  return parseKey(key).toLocaleDateString(undefined, {
    weekday: long ? 'long' : 'short',
  });
}

export function prettyDate(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

export function shortDate(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function monthDay(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function monthLabel(year: number, month: number): string {
  return new Date(year, month, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Friendly date label used in lists: Today, Tomorrow, or "Thu, Dec 4".
 */
export function relativeDay(key: string): string {
  const today = todayKey();
  if (key === today) return 'Today';
  if (key === addDays(today, 1)) return 'Tomorrow';
  if (key === addDays(today, -1)) return 'Yesterday';
  return shortDate(key);
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h < 5) return 'Still up';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 22) return 'Good evening';
  return 'Good night';
}

/** Minutes since local midnight for a HH:MM string. */
export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToHHMM(mins: number): string {
  const m = ((mins % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function nowMinutes(now = new Date()): number {
  return now.getHours() * 60 + now.getMinutes();
}

export function nowHHMM(roundTo = 1): string {
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const rounded = Math.ceil(mins / roundTo) * roundTo;
  return minutesToHHMM(rounded);
}

export function addMinutesToHHMM(hhmm: string, minutes: number): string {
  return minutesToHHMM(hhmmToMinutes(hhmm) + minutes);
}

/** True if `now` falls inside the quiet-hours window (handles overnight). */
export function inQuietHours(
  quietStart: string,
  quietEnd: string,
  now = new Date(),
): boolean {
  const s = hhmmToMinutes(quietStart);
  const e = hhmmToMinutes(quietEnd);
  const cur = now.getHours() * 60 + now.getMinutes();
  if (s === e) return false;
  if (s < e) return cur >= s && cur < e;
  return cur >= s || cur < e;
}

export function formatTime(hhmm?: string): string {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

/** Timestamp for a local date key + HH:MM. */
export function timestampFor(key: string, hhmm: string): number {
  const d = parseKey(key);
  const [h, m] = hhmm.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatTimestamp(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function startOfMonth(year: number, month: number): Date {
  return new Date(year, month, 1);
}

/** 0 = Monday … 6 = Sunday — used by the calendar grid. */
export function mondayIndex(d: Date): number {
  return (d.getDay() + 6) % 7;
}
