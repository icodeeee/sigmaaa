import { taskCategory } from '@/lib/taskCategories';
import type { Task } from '@/lib/types';

/** Decorative, local artwork. Category text remains available without the image. */
export function TaskArtwork({ task }: { task: Pick<Task, 'title' | 'category'> }) {
  const category = taskCategory(task);
  return <span aria-hidden="true" className="task-artwork" data-category={category.value} style={{ backgroundImage: 'url("' + category.image + '")' }} />;
}

export function TaskCategoryLabel({ task }: { task: Pick<Task, 'title' | 'category'> }) {
  return <span className="rounded-full border border-line/70 bg-surface/80 px-2 py-0.5 text-[10px] font-semibold text-muted">{taskCategory(task).label}</span>;
}
