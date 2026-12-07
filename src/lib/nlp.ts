import { addDays, dateKey, formatTime, minutesToHHMM, nowHHMM, todayKey } from './date';
import type { Priority, Repeat, User } from './types';

export interface ParsedTaskInput {
  title: string;
  date: string;
  time?: string;
  dateExplicit: boolean;
  timeExplicit: boolean;
  priority: Priority;
  repeat: Repeat;
  suggestedAssigneeId?: string;
  suggestedAssigneeName?: string;
  suggestedTime: string;
  quickAdjustTimes: { label: string; date: string; time: string }[];
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

function hhmm(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function nextWeekdayKey(targetDow: number, forceNextWeek: boolean, now: Date): string {
  const today = dateKey(now);
  const currentDow = now.getDay();
  let diff = (targetDow - currentDow + 7) % 7;
  if (diff === 0 || forceNextWeek) {
    diff = diff === 0 ? 7 : diff + (forceNextWeek && diff <= 3 ? 7 : 0);
  }
  return addDays(today, diff);
}

function resolveAmPmHour(hour: number, minute: number, meridiem: string | undefined, isFutureDay: boolean, now: Date): string {
  let h = hour;
  const m = Math.max(0, Math.min(59, minute));
  if (meridiem) {
    const lower = meridiem.toLowerCase();
    if (lower === 'pm' && h < 12) h += 12;
    if (lower === 'am' && h === 12) h = 0;
  } else {
    // Smart inference when AM/PM is omitted (e.g., "Call Piyush at 12" -> 12:00 PM; "at 3" -> 15:00)
    if (h === 12) {
      h = 12;
    } else if (h >= 1 && h <= 6) {
      h += 12; // Business hours 1-6 without AM/PM are usually PM
    } else if (!isFutureDay && h >= 7 && h <= 11) {
      const candidateToday = h * 60 + m;
      const currentMins = now.getHours() * 60 + now.getMinutes();
      if (candidateToday <= currentMins && h + 12 <= 23) {
        h += 12;
      }
    }
  }
  return `${String(Math.max(0, Math.min(23, h))).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Parses natural-language task phrases (typed or spoken via voice) into
 * structured task fields and smart timing suggestions.
 */
export function parseNaturalTaskInput(
  rawInput: string,
  assignableUsers: User[] = [],
  now = new Date(),
): ParsedTaskInput {
  let text = rawInput.trim().replace(/\s+/g, ' ');
  const today = dateKey(now);
  let targetDate = today;
  let dateExplicit = false;
  let targetTime: string | undefined;
  let timeExplicit = false;
  let priority: Priority = 'medium';
  let repeat: Repeat = 'none';

  // Strip polite voice prefixes like "Remind me to ..." / "Please ..."
  text = text
    .replace(/^(?:hey\s+sigma[,\s]+)?(?:please\s+)?remind\s+me\s+(?:to\s+)?/i, '')
    .replace(/^(?:create|add)\s+(?:a\s+)?task\s+(?:to\s+)?/i, '');

  // Priority extraction
  if (/\b(urgent|asap|immediately|critical|high\s+priority)\b/i.test(text)) {
    priority = 'high';
    text = text.replace(/\b(urgent|asap|high\s+priority)\b/gi, '');
  } else if (/\b(low\s+priority|whenever|someday)\b/i.test(text)) {
    priority = 'low';
    text = text.replace(/\b(low\s+priority)\b/gi, '');
  }

  // Repeat extraction
  if (/\b(every\s*day|daily)\b/i.test(text)) {
    repeat = 'daily';
    text = text.replace(/\b(every\s*day|daily)\b/gi, '');
  } else if (/\b(weekdays|every\s+weekday)\b/i.test(text)) {
    repeat = 'weekdays';
    text = text.replace(/\b(every\s+weekday|weekdays)\b/gi, '');
  } else if (/\b(every\s*week|weekly)\b/i.test(text)) {
    repeat = 'weekly';
    text = text.replace(/\b(every\s*week|weekly)\b/gi, '');
  }

  // Relative offset: "in 15 min", "in 2 hours", "+30m"
  const relMatch = text.match(
    /\b(?:in\s+)?(\d+)\s*(min|mins|minute|minutes|hr|hrs|hour|hours)\b/i,
  );
  if (relMatch) {
    const qty = Math.min(720, Math.max(1, Number(relMatch[1])));
    const isHour = /^hr|^hour/i.test(relMatch[2]);
    const future = new Date(now.getTime() + qty * (isHour ? 60 : 1) * 60_000);
    targetDate = dateKey(future);
    targetTime = hhmm(future);
    dateExplicit = true;
    timeExplicit = true;
    text = text.replace(relMatch[0], '');
  }

  // "now"
  if (!timeExplicit && /\b(right\s+now|now)\b/i.test(text)) {
    targetDate = today;
    targetTime = nowHHMM(1);
    dateExplicit = true;
    timeExplicit = true;
    text = text.replace(/\b(right\s+now|now)\b/gi, '');
  }

  // Date keywords
  if (/\b(day\s+after\s+tomorrow)\b/i.test(text)) {
    targetDate = addDays(today, 2);
    dateExplicit = true;
    text = text.replace(/\b(day\s+after\s+tomorrow)\b/gi, '');
  } else if (/\b(tomorrow|tmrw|tmr)\b/i.test(text)) {
    targetDate = addDays(today, 1);
    dateExplicit = true;
    text = text.replace(/\b(tomorrow|tmrw|tmr)\b/gi, '');
  } else if (/\b(today)\b/i.test(text)) {
    targetDate = today;
    dateExplicit = true;
    text = text.replace(/\b(today)\b/gi, '');
  } else if (/\b(tonight)\b/i.test(text)) {
    targetDate = today;
    dateExplicit = true;
    if (!timeExplicit) {
      targetTime = '20:00';
      timeExplicit = true;
    }
    text = text.replace(/\b(tonight)\b/gi, '');
  } else {
    const dayMatch = text.match(
      /\b(?:(next|this)\s+)?(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun)\b/i,
    );
    if (dayMatch) {
      const dow = WEEKDAYS[dayMatch[2].toLowerCase()];
      if (typeof dow === 'number') {
        targetDate = nextWeekdayKey(dow, dayMatch[1]?.toLowerCase() === 'next', now);
        dateExplicit = true;
        text = text.replace(dayMatch[0], '');
      }
    }
  }

  // Explicit time: "at 12", "at 10:30 AM", "10 AM", "14:30", "by 5pm"
  if (!timeExplicit) {
    const timeMatch = text.match(
      /\b(?:at|by|around|@)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i,
    );
    // Avoid matching standalone numbers inside sentences unless preceded by at/by/@ or followed by am/pm or :mm
    if (timeMatch) {
      const full = timeMatch[0];
      const hasMarker =
        /^(?:at|by|around|@)/i.test(full.trim()) ||
        Boolean(timeMatch[2]) ||
        Boolean(timeMatch[3]);
      const hour = Number(timeMatch[1]);
      const minute = timeMatch[2] ? Number(timeMatch[2]) : 0;
      if (hasMarker && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
        targetTime = resolveAmPmHour(
          hour,
          minute,
          timeMatch[3],
          targetDate > today,
          now,
        );
        timeExplicit = true;
        text = text.replace(full, '');
      }
    }
  }

  // Part-of-day hints: "morning", "afternoon", "evening", "noon", "midnight"
  if (!timeExplicit) {
    if (/\b(this\s+)?morning\b/i.test(text)) {
      targetTime = '09:00';
      timeExplicit = true;
      text = text.replace(/\b(this\s+)?morning\b/gi, '');
    } else if (/\b(this\s+)?afternoon\b/i.test(text)) {
      targetTime = '14:00';
      timeExplicit = true;
      text = text.replace(/\b(this\s+)?afternoon\b/gi, '');
    } else if (/\b(this\s+)?evening\b/i.test(text)) {
      targetTime = '18:00';
      timeExplicit = true;
      text = text.replace(/\b(this\s+)?evening\b/gi, '');
    } else if (/\bnoon\b/i.test(text)) {
      targetTime = '12:00';
      timeExplicit = true;
      text = text.replace(/\bnoon\b/gi, '');
    }
  }

  // Cleanup dangling prepositions after extraction
  let cleanTitle = text
    .replace(/\bremind\s+me\s+(?:to\s+)?/gi, '')
    .replace(/\s+(?:at|on|by|for|in)\s*$/i, '')
    .replace(/^(?:to|on|at)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanTitle) {
    cleanTitle = rawInput.trim().slice(0, 280);
  }
  // Capitalize first character nicely if lowercase
  if (cleanTitle.length > 0 && /^[a-z]/.test(cleanTitle)) {
    cleanTitle = cleanTitle[0].toUpperCase() + cleanTitle.slice(1);
  }

  // Detect mentioned teammate for quick assign suggestion (without overriding self unless chosen)
  let suggestedAssigneeId: string | undefined;
  let suggestedAssigneeName: string | undefined;
  const lowerClean = cleanTitle.toLowerCase();
  for (const candidate of assignableUsers) {
    const first = candidate.name.split(/\s+/)[0].replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (first.length >= 3 && new RegExp(`\\b${first}\\b`, 'i').test(lowerClean)) {
      suggestedAssigneeId = candidate.id;
      suggestedAssigneeName = candidate.name;
      break;
    }
  }

  // Smart default time suggestion (rounded up to next 30-minute block)
  const mins = now.getHours() * 60 + now.getMinutes();
  const nextHalfHour = Math.ceil((mins + 10) / 30) * 30;
  const suggestedTime =
    targetTime ||
    (targetDate > today
      ? '09:00'
      : nextHalfHour < 22 * 60
        ? minutesToHHMM(nextHalfHour)
        : '20:00');

  // Quick 1-tap adjustment chips centered around suggestedTime
  const baseMin = Number(suggestedTime.split(':')[0]) * 60 + Number(suggestedTime.split(':')[1]);
  const quickAdjustTimes = [
    {
      label: formatTime(minutesToHHMM(baseMin)),
      date: targetDate,
      time: minutesToHHMM(baseMin),
    },
    {
      label: formatTime(minutesToHHMM(Math.min(23 * 60 + 30, baseMin + 30))),
      date: targetDate,
      time: minutesToHHMM(Math.min(23 * 60 + 30, baseMin + 30)),
    },
    {
      label: formatTime(minutesToHHMM(Math.min(23 * 60 + 30, baseMin + 60))),
      date: targetDate,
      time: minutesToHHMM(Math.min(23 * 60 + 30, baseMin + 60)),
    },
    {
      label: 'Tonight',
      date: today,
      time: '20:00',
    },
    {
      label: 'Tomorrow',
      date: addDays(today, 1),
      time: '09:00',
    },
  ];

  return {
    title: cleanTitle.slice(0, 280),
    date: targetDate,
    time: targetTime,
    dateExplicit,
    timeExplicit,
    priority,
    repeat,
    suggestedAssigneeId,
    suggestedAssigneeName,
    suggestedTime,
    quickAdjustTimes,
  };
}
