'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSigma } from '@/hooks/useSigma';
import type { Tab, Task } from '@/lib/types';
import { AdminView } from '@/components/admin/AdminView';
import { BootSplash } from '@/components/layout/BootSplash';
import { TopBar } from '@/components/layout/TopBar';
import { AddButton, BottomNav } from '@/components/layout/BottomNav';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { HomeView } from '@/components/home/HomeView';
import { TasksView } from '@/components/tasks/TasksView';
import { TeamView } from '@/components/team/TeamView';
import { HistoryView } from '@/components/history/HistoryView';
import { SettingsView } from '@/components/settings/SettingsView';
import { AddTaskSheet } from '@/components/tasks/AddTaskSheet';
import { TaskDetailSheet } from '@/components/tasks/TaskDetailSheet';
import { DelegateSheet } from '@/components/tasks/DelegateSheet';
import { CantDoSheet } from '@/components/tasks/CantDoSheet';
import { NotificationsSheet } from '@/components/notifications/NotificationsSheet';
import { NotificationSetup } from '@/components/notifications/NotificationSetup';
import { SearchSheet } from '@/components/search/SearchSheet';
import { InstallGuideSheet } from '@/components/install/InstallGuideSheet';
import { PwaRuntime } from '@/components/pwa/PwaRuntime';

const VALID_TABS: Tab[] = ['home', 'tasks', 'team', 'history', 'profile', 'admin'];

export function AppShell() {
  const {
    ready,
    authenticated,
    currentUser,
    users,
    tasks,
    performTaskAction,
  } = useSigma();

  const [tab, setTab] = useState<Tab>('tasks');
  const [captureScrolledAway, setCaptureScrolledAway] = useState(false);
  useEffect(() => {
    const onScroll = () => setCaptureScrolledAway(window.scrollY > 260);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const [addOpen, setAddOpen] = useState(false);
  const [editTaskId, setEditTaskId] = useState<string | null>(null);
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [delegateTask, setDelegateTask] = useState<Task | null>(null);
  const [cantDoTask, setCantDoTask] = useState<Task | null>(null);
  const [initialTitle, setInitialTitle] = useState('');
  const [initialOwnerId, setInitialOwnerId] = useState('');
  const [initialDate, setInitialDate] = useState<string | null>(null);
  const [installOpen, setInstallOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const routedUserRef = useRef<string | null>(null);
  useEffect(() => {
    if (!authenticated) { routedUserRef.current = null; return; }
    if (!currentUser || routedUserRef.current === currentUser.id) return;
    routedUserRef.current = currentUser.id;
    setTab(currentUser.role === 'admin' && users.length === 1 ? 'admin' : 'tasks');
  }, [authenticated, currentUser, users.length]);
  const isAdmin = Boolean(currentUser && (currentUser.role === 'admin' || currentUser.permissions.canManageOrg));

  useEffect(() => {
    if (authenticated && tab === 'admin' && !isAdmin) setTab('tasks');
  }, [authenticated, tab, isAdmin]);

  const pendingAddRef = useRef(false);
  const queryHandledRef = useRef(false);

  const openAdd = useCallback((date?: string, title = '', ownerId = '') => {
    setInitialTitle(title);
    setInitialOwnerId(ownerId);
    setEditTaskId(null);
    setInitialDate(date || null);
    setAddOpen(true);
  }, []);

  const openEdit = useCallback((id: string) => {
    setEditTaskId(id);
    setInitialDate(null);
    setAddOpen(true);
  }, []);

  const closeAdd = useCallback(() => {
    setAddOpen(false);
    setEditTaskId(null);
    setInitialDate(null);
  }, []);

  useEffect(() => {
    if (!ready || !authenticated || queryHandledRef.current) return;
    queryHandledRef.current = true;
    try {
      const params = new URLSearchParams(window.location.search);
      const nextTab = params.get('tab');
      if (nextTab && VALID_TABS.includes(nextTab as Tab)) {
        setTab(nextTab as Tab);
      }
      if (params.get('add') === '1') pendingAddRef.current = true;
      const deepTaskId = params.get('task');
      const deepAction = params.get('action');
      if (deepTaskId) {
        if (deepAction === 'delegate') {
          const found = tasks.find((t) => t.id === deepTaskId);
          if (found) setDelegateTask(found);
          else setDetailTaskId(deepTaskId);
        } else {
          setDetailTaskId(deepTaskId);
        }
      }
      if (
        params.has('add') ||
        params.has('tab') ||
        params.has('source') ||
        params.has('task') ||
        params.has('action')
      ) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch {
      // Ignore malformed URLs.
    }
  }, [authenticated, ready, tasks]);

  useEffect(() => {
    if (!ready || !authenticated || !pendingAddRef.current) return;
    pendingAddRef.current = false;
    openAdd();
  }, [authenticated, openAdd, ready]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  // Press N on desktop to quickly capture a task, / to search
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (addOpen || detailTaskId || delegateTask || cantDoTask || !authenticated) {
        return;
      }
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key.toLowerCase() === 'n') {
        event.preventDefault();
        openAdd();
      } else if (event.key === '/') {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addOpen, authenticated, cantDoTask, delegateTask, detailTaskId, openAdd]);

  if (!ready) return <BootSplash />;
  if (!authenticated) {
    return (
      <>
        <PwaRuntime />
        <AuthScreen />
      </>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--outside)]">
      <PwaRuntime />
      <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-app flex-col bg-canvas sm:border-x sm:border-line/80 sm:shadow-[0_0_80px_rgba(0,0,0,0.07)]">
        <main
          id="main"
          className="safe-top flex-1 px-5"
          style={{
            paddingBottom: 'calc(env(safe-area-inset-bottom) + 122px)',
          }}
        >
          <TopBar
            onInstall={() => setInstallOpen(true)}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenNotifications={() => setNotificationsOpen(true)}
          />

          {tab !== 'profile' && <NotificationSetup onInstall={() => setInstallOpen(true)} onSettings={() => setTab('profile')} />}

          {tab === 'admin' && isAdmin && <AdminView />}
          {tab === 'home' && (
            <HomeView
              onAddTask={openAdd}
              onOpenTask={setDetailTaskId}
              onDelegateTask={setDelegateTask}
              onCantDoTask={setCantDoTask}
              onInstall={() => setInstallOpen(true)}
            />
          )}
          {tab === 'tasks' && (
            <TasksView onAddTask={openAdd} onOpenTask={setDetailTaskId} onDelegateTask={setDelegateTask} />
          )}
          {tab === 'team' && (
            <TeamView
              onOpenTask={setDetailTaskId}
              onDelegateTask={setDelegateTask}
            />
          )}
          {tab === 'history' && (
            <HistoryView onAddTask={openAdd} onOpenTask={setDetailTaskId} />
          )}
          {tab === 'profile' && (
            <SettingsView onInstall={() => setInstallOpen(true)} />
          )}
        </main>

        {tab !== 'profile' && tab !== 'admin' && (tab !== 'tasks' || captureScrolledAway) && currentUser?.permissions.canCreateTasks && <AddButton onClick={() => openAdd()} />}
        <BottomNav isAdmin={isAdmin} active={tab} onChange={setTab} />
      </div>

      <AddTaskSheet
        open={addOpen}
        onClose={closeAdd}
        editTaskId={editTaskId}
        initialDate={initialDate}
        initialTitle={initialTitle}
        initialOwnerId={initialOwnerId}
      />

      <TaskDetailSheet
        taskId={detailTaskId}
        open={Boolean(detailTaskId)}
        onClose={() => setDetailTaskId(null)}
        onEdit={openEdit}
        onDelegate={(t) => setDelegateTask(t)}
        onCantDo={(t) => setCantDoTask(t)}
      />

      <DelegateSheet
        key={delegateTask?.id || 'none'}
        open={Boolean(delegateTask)}
        task={delegateTask}
        currentUser={currentUser}
        users={users}
        tasks={tasks}
        onClose={() => setDelegateTask(null)}
        onDelegate={async (task, toUserId, reason, forceAssign) => {
          const res = await performTaskAction(
            task.id,
            { action: 'DELEGATE', toUserId, reason, forceAssign },
            { toastMessage: 'Task delegated' },
          );
          return { ok: res.ok, conflict: res.conflict };
        }}
        onRescheduleAndDelegate={async (task, toUserId, date, time, reason) => {
          const result = await performTaskAction(
            task.id, { action: 'DELEGATE', toUserId, date, time, reason },
            { toastMessage: 'Rescheduled & assigned' },
          );
          return result.ok;
        }}
      />

      <CantDoSheet
        open={Boolean(cantDoTask)}
        task={cantDoTask}
        onClose={() => setCantDoTask(null)}
        onReject={async (task, reason) => {
          await performTaskAction(
            task.id,
            { action: 'REJECT', reason },
            { toastMessage: 'Update sent to assigner' },
          );
        }}
        onSwitchToDelegate={(task) => setDelegateTask(task)}
        onReschedule={async (task, date, time, reason) => {
          await performTaskAction(
            task.id,
            { action: 'RESCHEDULE', date, time, reason },
            { toastMessage: 'Task rescheduled' },
          );
        }}
      />

      <NotificationsSheet
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        onOpenTask={(id) => setDetailTaskId(id)}
      />

      <SearchSheet
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpenTask={(id) => setDetailTaskId(id)}
      />

      <InstallGuideSheet
        open={installOpen}
        onClose={() => setInstallOpen(false)}
      />
    </div>
  );
}
