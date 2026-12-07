import type { MotivationFrequency, MotivationStyle } from './types';

export const MOTIVATION_STYLES: {
  id: MotivationStyle;
  label: string;
  sample: string;
}[] = [
  { id: 'tough', label: 'Tough love', sample: 'Stop scrolling. Do the task.' },
  { id: 'calm', label: 'Calm', sample: 'One thing at a time. You’ve got this.' },
  { id: 'discipline', label: 'Discipline', sample: 'Discipline beats motivation.' },
  {
    id: 'inspirational',
    label: 'Inspirational',
    sample: 'Small progress is still progress.',
  },
  { id: 'minimal', label: 'Minimal', sample: 'Do it.' },
];

const QUOTES: Record<MotivationStyle, string[]> = {
  tough: [
    'Stop thinking. Start.',
    'One task. Right now.',
    'You said you’d do it. Do it.',
    'Stop scrolling. Do the task.',
    'Future you is watching.',
    'No more negotiating with yourself.',
    'The task is still there. Go.',
    'Less planning. More doing.',
    'You don’t need motivation. You need to start.',
    'Close the app. Open the task.',
  ],
  calm: [
    'One thing at a time. You’ve got this.',
    'Breathe. Then begin.',
    'Small steps still move you forward.',
    'You don’t have to do it all. Just the next thing.',
    'Slow is okay. Stopped is not.',
    'A quiet start is still a start.',
    'Pick the easiest next step.',
    'Be kind to yourself — and keep going.',
    'One task, done well.',
    'There’s no rush. There is only now.',
  ],
  discipline: [
    'Discipline beats motivation.',
    'Keep the promise you made to yourself.',
    'Do it when you don’t feel like it.',
    'Consistency is a form of self-respect.',
    'Show up. Especially today.',
    'Motivation fades. Habits stay.',
    'The standard is the standard.',
    'You don’t need a perfect day. Just a completed task.',
    'Action first. Feelings follow.',
    'Repeat the boring thing. That’s the secret.',
  ],
  inspirational: [
    'Small progress is still progress.',
    'Future you will thank you.',
    'One completed task changes the direction of a day.',
    'You’re closer than you think.',
    'Start where you are. Use what you have.',
    'A little every day becomes a lot.',
    'The best time to begin is quietly, now.',
    'Your future is built in ordinary moments.',
    'Keep going. It’s working.',
    'Done is a gift to tomorrow.',
  ],
  minimal: [
    'Do it.',
    'Now.',
    'One thing.',
    'Start.',
    'Go.',
    'Next task.',
    'Begin.',
    'Move.',
  ],
};

/** Stable quote of the day, keyed by date and style. */
export function dailyQuote(style: MotivationStyle, key: string): string {
  const list = QUOTES[style];
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return list[hash % list.length];
}

export function randomQuote(style: MotivationStyle): string {
  const list = QUOTES[style];
  return list[Math.floor(Math.random() * list.length)];
}

export const FREQUENCY_CONFIG: Record<
  MotivationFrequency,
  { label: string; maxPerDay: number; minGapMs: number; hint: string }
> = {
  low: {
    label: 'Low',
    maxPerDay: 1,
    minGapMs: 5 * 60 * 60 * 1000,
    hint: 'About once a day',
  },
  medium: {
    label: 'Medium',
    maxPerDay: 3,
    minGapMs: 3 * 60 * 60 * 1000,
    hint: 'A few times a day',
  },
  high: {
    label: 'High',
    maxPerDay: 5,
    minGapMs: 90 * 60 * 1000,
    hint: 'Every few hours',
  },
};

/** Motivational nudges only arrive during waking hours. */
export const MOTIVATION_START_HOUR = 9;
export const MOTIVATION_END_HOUR = 21;
