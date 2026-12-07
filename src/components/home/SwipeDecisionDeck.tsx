'use client';

import { useEffect, useRef, useState } from 'react';
import { formatTime, relativeDay, timestampFor } from '@/lib/date';
import { formatChainNames, userDisplayName } from '@/lib/hierarchy';
import { STATUS_LABELS } from '@/lib/tasks';
import type { Task, User } from '@/lib/types';
import { cn } from '@/lib/cn';
import { TaskArtwork, TaskCategoryLabel } from '@/components/tasks/TaskArtwork';
import { Icon } from '@/components/ui/Icons';

interface SwipeDecisionDeckProps {
  tasks: Task[];
  users: User[];
  onAccept: (task: Task) => void;
  onCantDo: (task: Task) => void;
  onDelegate: (task: Task) => void;
  onOpenTask: (taskId: string) => void;
}

const HORIZONTAL_THRESHOLD = 88;
const UPWARD_THRESHOLD = -78;

function dueCountdown(task: Task): string {
  if (!task.time) return relativeDay(task.date);
  const target = timestampFor(task.date, task.time);
  const diffMin = Math.round((target - Date.now()) / 60_000);
  if (diffMin < 0) {
    const abs = Math.abs(diffMin);
    return abs < 60 ? `Overdue by ${abs}m` : `Overdue by ${Math.floor(abs / 60)}h`;
  }
  if (diffMin <= 60) return `Due in ${Math.max(1, diffMin)} minutes`;
  return `${relativeDay(task.date)} · ${formatTime(task.time)}`;
}

export function SwipeDecisionDeck({
  tasks,
  users,
  onAccept,
  onCantDo,
  onDelegate,
  onOpenTask,
}: SwipeDecisionDeckProps) {
  const topTask = tasks[0];
  const nextTask = tasks[1];

  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const startRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const movedRef = useRef(false);

  useEffect(() => {
    setOffset({ x: 0, y: 0 });
    setDragging(false);
    startRef.current = null;
  }, [topTask?.id]);

  // Desktop keyboard shortcuts for fast decision deck processing
  useEffect(() => {
    if (!topTask) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        onAccept(topTask);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        onCantDo(topTask);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        onDelegate(topTask);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onAccept, onCantDo, onDelegate, topTask]);

  if (!topTask) return null;

  const intent: 'right' | 'left' | 'up' | null =
    offset.y < -42 && Math.abs(offset.x) < 70
      ? 'up'
      : offset.x > 36
        ? 'right'
        : offset.x < -36
          ? 'left'
          : null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    startRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    movedRef.current = false;
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startRef.current || startRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) movedRef.current = true;
    // Allow horizontal and upward drag; resist downward drag
    setOffset({ x: dx, y: dy > 16 ? 16 : dy });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startRef.current || startRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    startRef.current = null;
    setDragging(false);

    if (dy <= UPWARD_THRESHOLD && Math.abs(dx) < 80) {
      setOffset({ x: 0, y: 0 });
      onDelegate(topTask);
      return;
    }
    if (dx >= HORIZONTAL_THRESHOLD) {
      setOffset({ x: 0, y: 0 });
      onAccept(topTask);
      return;
    }
    if (dx <= -HORIZONTAL_THRESHOLD) {
      setOffset({ x: 0, y: 0 });
      onCantDo(topTask);
      return;
    }

    setOffset({ x: 0, y: 0 });
    if (!movedRef.current) {
      onOpenTask(topTask.id);
    }
  };

  const assignerName = userDisplayName(topTask.assignedBy, users);
  const chainPreview =
    topTask.chain.length > 1 ? formatChainNames(topTask.chain, users) : null;

  return (
    <section aria-label="Incoming task decisions" className="mb-8">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 animate-soft-pulse rounded-full bg-accent ring-1 ring-ink/20" />
          <h2 className="text-[15px] font-semibold tracking-[-0.015em]">
            Decide right now
          </h2>
        </div>
        <span className="num rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-muted">
          {tasks.length} {tasks.length === 1 ? 'card' : 'cards'}
        </span>
      </div>

      <div className="relative pt-1">
        {nextTask && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 top-3 h-[calc(100%-8px)] rounded-[26px] border border-line bg-surface/70 opacity-75"
          />
        )}

        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            startRef.current = null;
            setDragging(false);
            setOffset({ x: 0, y: 0 });
          }}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) rotate(${offset.x * 0.045}deg)`,
            transition: dragging
              ? 'none'
              : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            touchAction: 'pan-y',
          }}
          className={cn(
            'task-visual relative cursor-grab select-none rounded-[26px] border bg-surface p-5 shadow-lift active:cursor-grabbing',
            intent === 'right'
              ? 'border-accent ring-2 ring-accent/70'
              : intent === 'left'
                ? 'border-high ring-2 ring-high/40'
                : intent === 'up'
                  ? 'border-ink ring-2 ring-ink/30'
                  : 'border-line',
          )}
        >
          <TaskArtwork task={topTask} />
          {/* Gesture Stamp Overlays */}
          {intent === 'right' && (
            <div className="pointer-events-none absolute right-4 top-4 z-10 rounded-full bg-accent px-3 py-1 text-[11.5px] font-bold tracking-wide text-[#101010] shadow-sm">
              ✓ I’LL DO IT
            </div>
          )}
          {intent === 'left' && (
            <div className="pointer-events-none absolute left-4 top-4 z-10 rounded-full bg-high px-3 py-1 text-[11.5px] font-bold tracking-wide text-white shadow-sm">
              × CAN’T DO
            </div>
          )}
          {intent === 'up' && (
            <div className="pointer-events-none absolute left-1/2 top-4 z-10 -translate-x-1/2 rounded-full bg-ink px-3.5 py-1 text-[11.5px] font-bold tracking-wide text-canvas shadow-sm">
              ↑ DELEGATE
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider',
                  topTask.priority === 'high'
                    ? 'bg-high/15 text-high'
                    : topTask.priority === 'medium'
                      ? 'bg-medium/15 text-medium'
                      : 'bg-ink/[0.06] text-muted',
                )}
              >
                {topTask.priority === 'high' ? '🔥 HIGH' : topTask.priority.toUpperCase()}
              </span>
              <span className="rounded-full border border-line px-2 py-0.5 text-[10.5px] font-semibold text-muted">
                {STATUS_LABELS[topTask.status]}
              </span>
            </div>
            <span className="num text-[11px] font-semibold text-muted">
              {topTask.id}
            </span>
          </div>

          <div className="my-5 text-center">
            <TaskCategoryLabel task={topTask} />
            {topTask.time && (
              <p className="num text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">
                {formatTime(topTask.time)}
              </p>
            )}
            <h3 className="mt-1.5 text-balance text-[23px] font-semibold leading-tight tracking-[-0.03em]">
              {topTask.title}
            </h3>
            {topTask.description && (
              <p className="mx-auto mt-1.5 max-w-[360px] text-[13px] leading-snug text-muted">
                {topTask.description}
              </p>
            )}
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
              <span>
                Assigned by <strong className="font-semibold text-ink">{assignerName}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={cn(
                  'font-medium',
                  dueCountdown(topTask).startsWith('Overdue') && 'text-high',
                )}
              >
                {dueCountdown(topTask)}
              </span>
            </div>
            {chainPreview && (
              <p className="mt-2 inline-flex max-w-full items-center gap-1.5 truncate rounded-full bg-canvas px-3 py-1 text-[11px] font-medium text-muted">
                <Icon name="zap" size={11} />
                {chainPreview}
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 border-t border-line/70 pt-3.5">
            <button
              type="button"
              onClick={() => onCantDo(topTask)}
              className="tap flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-line bg-canvas text-[12.5px] font-semibold text-high hover:border-high/40"
            >
              <Icon name="arrowLeft" size={14} />
              Can’t
            </button>
            <button
              type="button"
              onClick={() => onDelegate(topTask)}
              className="tap flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-line bg-canvas text-[12.5px] font-semibold text-ink hover:border-ink/40"
            >
              <Icon name="arrowUp" size={14} />
              Delegate
            </button>
            <button
              type="button"
              onClick={() => onAccept(topTask)}
              className="tap flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-accent text-[12.5px] font-bold text-[#101010] shadow-sm"
            >
              I’ll Do
              <Icon name="arrowRight" size={14} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
