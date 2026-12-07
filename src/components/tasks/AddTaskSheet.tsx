'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSigma } from '@/hooks/useSigma';
import type { ConflictErrorDetails } from '@/hooks/useSigma';
import {
  addDays,
  dateKey,
  formatTime,
  nowHHMM,
  relativeDay,
  todayKey,
} from '@/lib/date';
import { assignableUsersFor, canViewUserWork } from '@/lib/hierarchy';
import { parseNaturalTaskInput } from '@/lib/nlp';
import { checkScheduleConflict, getUserAvailability, suggestAvailableSlots } from '@/lib/scheduling';
import { TASK_CATEGORIES, inferTaskCategory } from '@/lib/taskCategories';
import type { Priority, Repeat, RepeatUnit, TaskCategory } from '@/lib/types';
import { cn } from '@/lib/cn';
import { TaskArtwork } from './TaskArtwork';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { Chip, Toggle } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icons';
import { isIOS, isStandalone } from '@/services/notifications';

type WhenChoice =
  | 'now'
  | '15'
  | '30'
  | '60'
  | 'today'
  | 'tonight'
  | 'tomorrow'
  | 'next_available'
  | 'custom';

const PRIORITY_OPTIONS: { value: Priority; label: string; dot: string }[] = [
  { value: 'high', label: 'High', dot: 'bg-high' },
  { value: 'medium', label: 'Medium', dot: 'bg-medium' },
  { value: 'low', label: 'Low', dot: 'bg-muted/50' },
];

const REPEAT_OPTIONS: { value: Repeat; label: string }[] = [
  { value: 'none', label: 'Never' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'custom', label: 'Custom' },
];

const WHEN_OPTIONS: { value: WhenChoice; label: string }[] = [
  { value: 'now', label: 'Now' },
  { value: '15', label: '+15m' },
  { value: '30', label: '+30m' },
  { value: '60', label: '+1h' },
  { value: 'today', label: 'Today' },
  { value: 'tonight', label: 'Tonight' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'next_available', label: 'Next free' },
  { value: 'custom', label: 'Custom' },
];

function timeFromDate(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function AddTaskSheet({
  open,
  onClose,
  editTaskId,
  initialDate,
  initialTitle,
  initialOwnerId,
}: {
  open: boolean;
  onClose: () => void;
  editTaskId?: string | null;
  initialDate?: string | null;
  initialTitle?: string;
  initialOwnerId?: string;
}) {
  const {
    tasks,
    users,
    currentUser,
    createTask,
    performTaskAction,
    enableNotifications,
    permission,
    toast,
  } = useSigma();

  const editingTask = editTaskId ? tasks.find((task) => task.id === editTaskId) : null;
  const editing = Boolean(editingTask);

  const [rawInput, setRawInput] = useState('');
  const [category, setCategory] = useState<TaskCategory | 'auto'>('auto');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(todayKey());
  const [time, setTime] = useState<string | undefined>(undefined);
  const [priority, setPriority] = useState<Priority>('medium');
  const [repeat, setRepeat] = useState<Repeat>('none');
  const [repeatEvery, setRepeatEvery] = useState(2);
  const [repeatUnit, setRepeatUnit] = useState<RepeatUnit>('days');
  const [reminder, setReminder] = useState(false);
  const [assignTo, setAssignTo] = useState<string>('');
  const [assigneeSearch, setAssigneeSearch] = useState('');
  const [ownerPickerOpen, setOwnerPickerOpen] = useState(false);
  const [moreOptions, setMoreOptions] = useState(false);
  const [whenChoice, setWhenChoice] = useState<WhenChoice | null>(null);
  const [manualPriority, setManualPriority] = useState(false);
  const [manualRepeat, setManualRepeat] = useState(false);
  const [manualScheduleOverride, setManualScheduleOverride] = useState(false);
  const [conflict, setConflict] = useState<ConflictErrorDetails | null>(null);
  const [listening, setListening] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);

  const assignable = useMemo(() => {
    if (!currentUser) return [];
    return assignableUsersFor(currentUser, users).filter(
      (u) => u.id !== currentUser.id,
    );
  }, [currentUser, users]);

  const parsedNlp = useMemo(() => {
    if (editing || !rawInput.trim()) return null;
    return parseNaturalTaskInput(rawInput, assignable);
  }, [assignable, editing, rawInput]);

  useEffect(() => {
    if (!open || !currentUser) return;
    const task = editTaskId ? tasks.find((t) => t.id === editTaskId) : null;
    if (task) {
      setRawInput(task.title);
      setCategory(task.category || 'auto');
      setDescription(task.description || '');
      setDate(task.date);
      setTime(task.time);
      setPriority(task.priority);
      setRepeat(task.repeat);
      setRepeatEvery(task.repeatEvery || 2);
      setRepeatUnit(task.repeatUnit || 'days');
      setReminder(task.reminder);
      setAssignTo(task.currentOwner);
      setMoreOptions(true);
      setWhenChoice(task.time ? 'custom' : task.date !== todayKey() ? 'custom' : null);
      setManualScheduleOverride(true);
    } else {
      const baseDate = initialDate || todayKey();
      setRawInput(initialTitle || '');
      setCategory('auto');
      setDescription('');
      setDate(baseDate);
      setTime(undefined);
      setPriority('medium');
      setRepeat('none');
      setRepeatEvery(2);
      setRepeatUnit('days');
      setReminder(false);
      setAssignTo(initialOwnerId && assignable.some((u) => u.id === initialOwnerId) ? initialOwnerId : currentUser.id);
      setMoreOptions(false);
      setAssigneeSearch('');
      setWhenChoice(initialDate ? 'custom' : 'today');
      setManualScheduleOverride(Boolean(initialDate));
    }
    setManualPriority(false);
    setManualRepeat(false);
    setOwnerPickerOpen(false);
    setConflict(null);
    setConfirmDelete(false);
    setSaving(false);
    window.setTimeout(() => inputRef.current?.focus(), 80);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editTaskId, initialDate, initialTitle, initialOwnerId, currentUser?.id]);

  // Natural-language values remain suggestions until a field is manually changed.
  useEffect(() => {
    if (!open || editing || !parsedNlp) return;
    if (!manualScheduleOverride) {
      setDate(initialDate || parsedNlp.date);
      setTime(parsedNlp.time);
      setReminder(Boolean(parsedNlp.time));
      setWhenChoice(parsedNlp.time ? 'custom' : parsedNlp.date === todayKey() ? 'today' : parsedNlp.date === addDays(todayKey(), 1) ? 'tomorrow' : 'custom');
    }
    if (!manualPriority) setPriority(parsedNlp.priority);
    if (!manualRepeat) setRepeat(parsedNlp.repeat);
  }, [editing, initialDate, manualScheduleOverride, manualPriority, manualRepeat, open, parsedNlp]);

  // Proactive conflict check when assigning to someone else at a specific time
  const targetOwnerId = assignTo || currentUser?.id || '';

  const liveConflict = useMemo(() => {
    if (!targetOwnerId || !time) return null;
    const report = checkScheduleConflict(
      tasks,
      targetOwnerId,
      date,
      time,
      editingTask?.id,
    );
    return report.hasConflict ? report : null;
  }, [date, editingTask?.id, targetOwnerId, tasks, time]);

  const applyQuickWhen = (choice: WhenChoice) => {
    setManualScheduleOverride(true);
    setWhenChoice(choice);
    setConflict(null);
    if (choice === 'now') {
      setDate(todayKey());
      setTime(nowHHMM(1));
      setReminder(true);
      return;
    }
    if (choice === '15' || choice === '30' || choice === '60') {
      const target = new Date(Date.now() + Number(choice) * 60_000);
      setDate(dateKey(target));
      setTime(timeFromDate(target));
      setReminder(true);
      return;
    }
    if (choice === 'today') {
      setDate(todayKey());
      setTime(undefined);
      setReminder(false);
      return;
    }
    if (choice === 'tonight') {
      const target = new Date();
      target.setHours(20, 0, 0, 0);
      if (target.getTime() <= Date.now()) {
        target.setTime(Date.now() + 60 * 60_000);
      }
      setDate(dateKey(target));
      setTime(timeFromDate(target));
      setReminder(true);
      return;
    }
    if (choice === 'tomorrow') {
      setDate(addDays(todayKey(), 1));
      setTime(undefined);
      setReminder(false);
      return;
    }
    if (choice === 'next_available') {
      const slots = suggestAvailableSlots(
        tasks,
        targetOwnerId || currentUser?.id || '',
        date,
        time,
      );
      if (slots[0]) {
        setDate(slots[0].date);
        setTime(slots[0].time);
        setReminder(true);
      }
      return;
    }
    setDate((c) => c || todayKey());
  };

  const toggleVoice = () => {
    if (listening) {
      speechRef.current?.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      toast('Voice capture isn’t supported in this browser — type naturally instead.');
      return;
    }
    const rec = new Rec();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      const transcript = last?.[0]?.transcript || '';
      if (transcript) {
        setManualScheduleOverride(false);
        setRawInput(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    speechRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleSave = async (forceAssign = false) => {
    const cleanTitle = (!editing && parsedNlp ? parsedNlp.title : rawInput).trim();
    if (!cleanTitle || saving || !currentUser) return;
    setSaving(true);

    if (
      reminder &&
      time &&
      permission === 'default' &&
      !(isIOS() && !isStandalone())
    ) {
      await enableNotifications({ silent: true });
    }

    if (editingTask) {
      const res = await performTaskAction(
        editingTask.id,
        {
          action: 'UPDATE',
          title: cleanTitle,
          category,
          description,
          date,
          time: time ?? '',
          priority,
          repeat,
          repeatEvery: repeat === 'custom' ? repeatEvery : undefined,
          repeatUnit: repeat === 'custom' ? repeatUnit : undefined,
          reminder: Boolean(reminder && time),
        },
        { toastMessage: 'Task updated' },
      );
      setSaving(false);
      if (res.ok) onClose();
      return;
    }

    const res = await createTask({
      title: cleanTitle,
      category: category === 'auto' ? undefined : category,
      description,
      date,
      time,
      priority,
      repeat,
      repeatEvery,
      repeatUnit,
      reminder: Boolean(reminder && time),
      assignTo: targetOwnerId,
      forceAssign,
    });

    setSaving(false);
    if (res.ok) {
      onClose();
    } else if (res.conflict) {
      setConflict(res.conflict);
    }
  };

  const filteredAssignees = useMemo(() => {
    const q = assigneeSearch.trim().toLowerCase();
    return assignable
      .filter(
        (u) =>
          !q ||
          u.name.toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q) ||
          u.department.toLowerCase().includes(q),
      )
      .map((u) => ({
        user: u,
        avail: getUserAvailability(tasks, u, date, time),
      }));
  }, [assignable, assigneeSearch, date, tasks, time]);

  const targetOwnerUser = users.find((u) => u.id === targetOwnerId) || currentUser;
  const whenSummary = `${relativeDay(date)} · ${time ? formatTime(time) : 'Any time'}`;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? 'Edit task' : 'Quick task'}
      ariaLabel={editing ? 'Edit task' : 'Create task'}
      footer={
        confirmDelete && editingTask ? (
          <div>
            <p className="mb-3 text-center text-[12.5px] text-muted">
              Cancel this task? Its history remains preserved in the audit log.
            </p>
            <div className="flex gap-2.5">
              <Button variant="secondary" full onClick={() => setConfirmDelete(false)}>
                Keep
              </Button>
              <Button
                variant="danger"
                full
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  await performTaskAction(
                    editingTask.id,
                    { action: 'CANCEL', reason: 'Cancelled by creator' },
                    { toastMessage: 'Task cancelled' },
                  );
                  setSaving(false);
                  onClose();
                }}
              >
                Cancel task
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            {editing && (
              <Button
                variant="secondary"
                className="px-4 text-high"
                onClick={() => setConfirmDelete(true)}
                aria-label="Cancel task"
              >
                <Icon name="trash" size={18} />
              </Button>
            )}
            <Button
              full
              size="lg"
              disabled={!rawInput.trim() || saving}
              onClick={() => void handleSave(false)}
            >
              {saving
                ? 'Saving…'
                : editing
                  ? 'Save changes'
                  : targetOwnerId !== currentUser?.id && targetOwnerUser
                    ? `Assign to ${targetOwnerUser.name.split(' ')[0]}`
                    : 'Create task'}
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="task-title-input" className="label-xs text-muted">
              {editing ? 'Task' : 'Speak or type naturally'}
            </label>
            {!editing && (
              <span className="text-[11px] text-muted">
                Enter to create
              </span>
            )}
          </div>
          <div className="mt-2 flex items-center gap-2 rounded-2xl border border-line bg-canvas px-3.5 py-2 focus-within:border-ink">
            <input
              ref={inputRef}
              id="task-title-input"
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSave(false);
                }
              }}
              placeholder="What needs doing?"
              maxLength={280}
              className="min-w-0 flex-1 bg-transparent py-1.5 text-[17px] font-medium tracking-[-0.01em] placeholder:text-muted/45 focus:outline-none"
            />
            {!editing && (
              <button
                type="button"
                onClick={toggleVoice}
                aria-label={listening ? 'Stop voice capture' : 'Voice task input'}
                className={cn(
                  'tap grid h-9 w-9 shrink-0 place-items-center rounded-full',
                  listening
                    ? 'animate-soft-pulse bg-high text-white'
                    : 'bg-surface text-ink ring-1 ring-line',
                )}
              >
                <Icon name="mic" size={16} />
              </button>
            )}
          </div>

          {!editing && parsedNlp && rawInput.trim().length > 2 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px]">
              <span className="rounded-full bg-accent/35 px-2.5 py-1 font-semibold text-ink dark:bg-accent/20 dark:text-accent">
                {parsedNlp.title}
              </span>
              <span className="rounded-full border border-line bg-canvas px-2.5 py-1 text-muted">
                {relativeDay(date)} · {time ? formatTime(time) : 'Anytime'}
              </span>
              {parsedNlp.suggestedAssigneeId &&
                parsedNlp.suggestedAssigneeId !== targetOwnerId && (
                  <button
                    type="button"
                    onClick={() => {
                      setAssignTo(parsedNlp.suggestedAssigneeId!);
                    }}
                    className="tap rounded-full border border-ink/25 bg-surface px-2.5 py-1 font-semibold text-ink"
                  >
                    Assign to {parsedNlp.suggestedAssigneeName}?
                  </button>
                )}
            </div>
          )}
        </div>

        {!editing && (
          <div>
            <p className="label-xs mb-2 text-muted">Owner</p>
            <div className="flex flex-wrap gap-2">
              <Chip selected={targetOwnerId === currentUser?.id} onClick={() => { setAssignTo(currentUser?.id || ''); setOwnerPickerOpen(false); }}>Me</Chip>
              {assignable.slice(0, 3).map((u) => (
                <Chip key={u.id} selected={targetOwnerId === u.id} onClick={() => { setAssignTo(u.id); setConflict(null); setOwnerPickerOpen(false); }}>{u.name.split(' ')[0]}</Chip>
              ))}
              {assignable.length > 0 && <Chip selected={ownerPickerOpen} onClick={() => setOwnerPickerOpen(!ownerPickerOpen)}>Search people</Chip>}
            </div>
            {targetOwnerId !== currentUser?.id && <p className="mt-2 text-[12px] text-muted">Assigned to {targetOwnerUser?.name}</p>}
            {ownerPickerOpen && (
              <div className="mt-2 space-y-2 rounded-2xl border border-line bg-canvas p-3">
                <input aria-label="Search task owner" value={assigneeSearch} onChange={(e) => setAssigneeSearch(e.target.value)} placeholder="Name, department or SIGMA ID…" className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-[13.5px] focus:outline-none" />
                <div className="max-h-40 space-y-1 overflow-y-auto">
                  {filteredAssignees.map(({user, avail}) => <button key={user.id} type="button" onClick={() => { setAssignTo(user.id); setOwnerPickerOpen(false); setConflict(null); }} className={cn('tap flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px]', targetOwnerId === user.id ? 'bg-accent text-[#101010]' : 'bg-surface')}><span>{user.name}</span><span className="text-[11px]">{currentUser && !canViewUserWork(currentUser, user, users) ? 'Workload private' : time ? avail.statusLabel : user.jobTitle}</span></button>)}
                  {filteredAssignees.length === 0 && <p className="p-2 text-[12px] text-muted">No matching teammates.</p>}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Smart Schedule + Quick Chips */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="label-xs text-muted">When</span>
            <span className="text-[12px] font-medium text-muted">{whenSummary}</span>
          </div>
          <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {WHEN_OPTIONS.filter((item) => moreOptions || ['today', 'tomorrow', 'custom'].includes(item.value)).map((item) => (
              <Chip
                key={item.value}
                selected={whenChoice === item.value}
                onClick={() => applyQuickWhen(item.value)}
              >
                {item.label}
              </Chip>
            ))}
          </div>

          {moreOptions && !editing && parsedNlp && parsedNlp.quickAdjustTimes.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {parsedNlp.quickAdjustTimes.map((chip) => (
                <button
                  key={`${chip.label}-${chip.date}-${chip.time}`}
                  type="button"
                  onClick={() => {
                    setManualScheduleOverride(true);
                    setDate(chip.date);
                    setTime(chip.time);
                    setReminder(true);
                    setConflict(null);
                  }}
                  className={cn(
                    'tap rounded-full border px-2.5 py-1 text-[11px] font-medium',
                    date === chip.date && time === chip.time
                      ? 'border-ink bg-ink/10 text-ink'
                      : 'border-line bg-canvas text-muted',
                  )}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}

          {whenChoice === 'custom' && (
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-muted">
                  Date
                </span>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setManualScheduleOverride(true);
                    setDate(e.target.value);
                  }}
                  className="h-11 w-full rounded-2xl border border-line bg-canvas px-3 text-[14px] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-muted">
                  Time
                </span>
                <input
                  type="time"
                  value={time || ''}
                  onChange={(e) => {
                    setManualScheduleOverride(true);
                    setTime(e.target.value || undefined);
                    setReminder(Boolean(e.target.value));
                  }}
                  className="h-11 w-full rounded-2xl border border-line bg-canvas px-3 text-[14px] focus:outline-none"
                />
              </label>
            </div>
          )}
        </div>

        {/* Live Smart Scheduling Conflict Banner */}
        {(conflict || liveConflict) && (
          <div className="rounded-2xl border border-medium/40 bg-medium/10 p-3.5">
            <p className="text-[13px] font-semibold">
              ⚠️{' '}
              {conflict
                ? conflict.message
                : `${targetOwnerUser?.name} already has a task at ${formatTime(time)}`}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(conflict?.suggestedSlots || liveConflict?.suggestedSlots || []).map(
                (slot) => (
                  <button
                    key={`${slot.date}-${slot.time}`}
                    type="button"
                    onClick={() => {
                      setManualScheduleOverride(true);
                      setDate(slot.date);
                      setTime(slot.time);
                      setReminder(true);
                      setConflict(null);
                    }}
                    className="tap rounded-full bg-ink px-3 py-1 text-[11.5px] font-semibold text-canvas dark:bg-accent dark:text-[#101010]"
                  >
                    Use {slot.label}
                  </button>
                ),
              )}
              {conflict && (
                <button
                  type="button"
                  onClick={() => void handleSave(true)}
                  className="tap rounded-full border border-ink/25 bg-surface px-3 py-1 text-[11.5px] font-semibold"
                >
                  Assign anyway
                </button>
              )}
            </div>
          </div>
        )}

        <label className="task-visual flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-3.5 py-2">
          <TaskArtwork task={{title: rawInput, category: category === 'auto' ? undefined : category}} />
          <span className="text-[12px] font-medium text-muted">Category</span>
          <select aria-label="Task category" value={category} onChange={(e) => setCategory(e.target.value as TaskCategory | 'auto')} className="min-w-0 rounded-xl border border-line bg-surface px-2 py-1.5 text-[12px]">
            <option value="auto">Auto · {TASK_CATEGORIES.find((c) => c.value === inferTaskCategory(rawInput))?.label}</option>
            {TASK_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>

        <button type="button" onClick={() => setMoreOptions(!moreOptions)} aria-expanded={moreOptions} className="tap flex flex-wrap items-center gap-2 text-[13px] font-semibold text-muted"><Icon name="settings" size={15} />{moreOptions ? 'Fewer options' : 'More options'}<span className="text-[11px] font-normal">Priority, notes, repeat & reminders</span></button>
        {moreOptions && <>
        {/* Priority */}
        <div>
          <p className="label-xs mb-2 text-muted">Priority</p>
          <div className="grid grid-cols-3 gap-2">
            {PRIORITY_OPTIONS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => { setManualPriority(true); setPriority(item.value); }}
                className={cn(
                  'tap flex h-10 items-center justify-center gap-2 rounded-2xl border text-[13px] font-semibold',
                  priority === item.value
                    ? 'border-ink bg-ink text-canvas dark:border-accent dark:bg-accent dark:text-[#101010]'
                    : 'border-line bg-canvas text-ink',
                )}
              >
                <span className={cn('h-2 w-2 rounded-full', item.dot)} />
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Optional note & Repeat */}
        <div className="space-y-3">
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional context / note"
            maxLength={400}
            className="w-full rounded-2xl border border-line bg-canvas px-4 py-2.5 text-[14px] focus:border-ink focus:outline-none"
          />

          <div>
            <p className="label-xs mb-2 text-muted">Repeat</p>
            <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
              {REPEAT_OPTIONS.map((item) => (
                <Chip
                  key={item.value}
                  selected={repeat === item.value}
                  onClick={() => { setManualRepeat(true); setRepeat(item.value); }}
                >
                  {item.label}
                </Chip>
              ))}
            </div>
            {repeat === 'custom' && (
              <div className="mt-2 flex items-center gap-2">
                <span className="text-[12.5px] text-muted">Every</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={repeatEvery}
                  onChange={(e) =>
                    setRepeatEvery(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="h-9 w-16 rounded-xl border border-line bg-canvas px-2 text-center text-[14px]"
                />
                <select
                  value={repeatUnit}
                  onChange={(e) => setRepeatUnit(e.target.value as RepeatUnit)}
                  className="h-9 rounded-xl border border-line bg-canvas px-3 text-[13.5px]"
                >
                  <option value="days">days</option>
                  <option value="weeks">weeks</option>
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-line bg-canvas px-4 py-3">
            <div>
              <p className="text-[13.5px] font-medium">
                {time ? 'Alarm 10 min before' : 'Anytime alerts'}
              </p>
              <p className="text-[11.5px] text-muted">
                {time
                  ? `Rings 10 min before ${formatTime(time)}`
                  : 'Rings on assign, around 1:30 PM & 5:00 PM'}
              </p>
            </div>
            <Toggle
              checked={time ? Boolean(reminder && time) : true}
              onChange={(val) => setReminder(val)}
              label={time ? 'Alarm 10 min before' : 'Anytime alerts'}
              disabled={!time}
            />
          </div>
        </div>
        </>}
      </div>
    </Sheet>
  );
}
