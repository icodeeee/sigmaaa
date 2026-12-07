import type { Task, TaskCategory } from './types';

export const TASK_CATEGORIES: { value: TaskCategory; label: string; image: string }[] = [
  { value: 'call', label: 'Call', image: '/task-categories/call.webp' },
  { value: 'meeting', label: 'Meeting', image: '/task-categories/meeting.webp' },
  { value: 'general', label: 'General work', image: '/task-categories/general.webp' },
];

export function isTaskCategory(value: unknown): value is TaskCategory {
  return TASK_CATEGORIES.some((category) => category.value === value);
}

export function inferTaskCategory(title: string): TaskCategory {
  // A conference call is a meeting; an ordinary call is a phone task.
  if (/\b(meet(?:ing|ings)?|conference|stand[ -]?up|workshop|webinar|interview|huddle|zoom|team sync)\b/i.test(title)) return 'meeting';
  if (/\b(call(?:ing)?|phone|ring|dial|telephone|callback)\b/i.test(title)) return 'call';
  return 'general';
}

export function taskCategory(task: Pick<Task, 'title' | 'category'>) {
  const value = isTaskCategory(task.category) ? task.category : inferTaskCategory(task.title);
  return TASK_CATEGORIES.find((category) => category.value === value)!;
}
