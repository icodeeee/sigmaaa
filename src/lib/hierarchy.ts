import type { Task, TaskEvent, User } from './types';

/**
 * Returns all subordinate user IDs (direct and indirect reports) under `managerId`.
 * Guards against cycles in manager_id chains.
 */
export function getSubordinateIds(managerId: string, users: User[]): Set<string> {
  const childrenByManager = new Map<string, string[]>();
  for (const user of users) {
    if (!user.managerId) continue;
    const list = childrenByManager.get(user.managerId) || [];
    list.push(user.id);
    childrenByManager.set(user.managerId, list);
  }

  const result = new Set<string>();
  const queue: string[] = [managerId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const children = childrenByManager.get(current) || [];
    for (const childId of children) {
      if (!result.has(childId) && childId !== managerId) {
        result.add(childId);
        queue.push(childId);
      }
    }
  }
  return result;
}

/**
 * Returns ancestor user IDs above `userId` (manager, manager's manager, ...).
 */
export function getAncestorIds(userId: string, users: User[]): Set<string> {
  const byId = new Map(users.map((u) => [u.id, u]));
  const result = new Set<string>();
  let cursor = byId.get(userId)?.managerId || null;
  let guard = 0;
  while (cursor && !result.has(cursor) && guard < 50) {
    result.add(cursor);
    cursor = byId.get(cursor)?.managerId || null;
    guard += 1;
  }
  return result;
}

/**
 * Determines whether `actor` is allowed to assign or delegate a task to `target`
 * within the organization based on configured permissions and reporting tree.
 */
export function canAssignTask(
  actor: User,
  target: User,
  users: User[],
): boolean {
  if (actor.organizationId !== target.organizationId) return false;
  if (!actor.permissions.canCreateTasks && actor.id !== target.id) return false;
  if (actor.id === target.id) return true;
  if (actor.role === 'admin' || actor.permissions.canAssignScope === 'all') {
    return true;
  }

  const scope = actor.permissions.canAssignScope;
  if (scope === 'self_only') return false;

  const subordinates = getSubordinateIds(actor.id, users);
  if (scope === 'reports_only') {
    return subordinates.has(target.id);
  }

  const sameTeam = Boolean(actor.teamId && actor.teamId === target.teamId);
  const directOrHigherManager = getAncestorIds(actor.id, users).has(target.id);
  const sameManagerPeer = Boolean(
    actor.managerId && actor.managerId === target.managerId,
  );

  if (scope === 'team_and_reports') {
    return subordinates.has(target.id) || sameTeam || target.id === actor.managerId;
  }

  // 'hierarchy_and_peers': supports downward reports, upward escalation/delegation (D -> C -> B -> A), and team peers
  return (
    subordinates.has(target.id) ||
    directOrHigherManager ||
    sameManagerPeer ||
    sameTeam
  );
}

/** Returns the sorted list of users `actor` is permitted to assign or delegate to. */
export function assignableUsersFor(actor: User, users: User[]): User[] {
  return users
    .filter((u) => canAssignTask(actor, u, users))
    .sort((a, b) => {
      if (a.id === actor.id) return -1;
      if (b.id === actor.id) return 1;
      return a.name.localeCompare(b.name);
    });
}

/**
 * Determines whether `actor` can inspect a given task and its audit trail.
 * Enforces company isolation, downward reporting visibility and explicit participation.
 * Superiors' current tasks are private even after an upward handoff.
 */
export function canViewTask(
  actor: User,
  task: Task,
  events: TaskEvent[],
  users: User[],
): boolean {
  if (task.organizationId !== actor.organizationId) return false;
  if (actor.role === 'admin' || actor.permissions.canManageOrg) return true;

  if (task.currentOwner === actor.id) return true;

  // Historical participation must never reveal a superior's current work.
  if (getAncestorIds(actor.id, users).has(task.currentOwner)) return false;

  // Reporting lines, not a broad role/team flag, determine downward visibility.
  if (getSubordinateIds(actor.id, users).has(task.currentOwner)) return true;

  if (
    task.createdBy === actor.id || task.originalAssignee === actor.id ||
    task.assignedBy === actor.id || task.chain.includes(actor.id)
  ) return true;

  if (
    events.some(
      (e) =>
        e.taskId === task.id &&
        (e.actorId === actor.id ||
          e.fromUserId === actor.id ||
          e.toUserId === actor.id),
    )
  ) {
    return true;
  }


  return false;
}

/**
 * Reconstructs the complete ownership chain from immutable task_events,
 * preserving cycles (e.g. D → C → B → A → C) without ever losing history.
 */
export function buildDelegationChain(task: Task, events: TaskEvent[]): string[] {
  const ordered = [...events]
    .filter((e) => e.taskId === task.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const chain: string[] = [];
  const push = (userId: string | null | undefined) => {
    if (!userId) return;
    if (chain[chain.length - 1] !== userId) {
      chain.push(userId);
    }
  };

  push(task.createdBy);
  for (const event of ordered) {
    if (
      event.eventType === 'CREATED' ||
      event.eventType === 'ASSIGNED' ||
      event.eventType === 'DELEGATED' ||
      event.eventType === 'RECALLED' ||
      event.eventType === 'ESCALATED'
    ) {
      if (event.fromUserId) push(event.fromUserId);
      if (event.toUserId) push(event.toUserId);
    }
  }

  if (chain.length === 0) {
    return task.chain.length ? task.chain : [task.currentOwner];
  }
  return chain;
}

export function formatChainNames(chain: string[], users: User[]): string {
  const byId = new Map(users.map((u) => [u.id, u.name]));
  return chain.map((id) => byId.get(id) || id).join(' → ');
}

export function userDisplayName(userId: string | null | undefined, users: User[]): string {
  if (!userId) return 'Unknown';
  return users.find((u) => u.id === userId)?.name || userId;
}

export function isPersonalTask(task: Task): boolean {
  return (
    task.createdBy === task.currentOwner &&
    task.originalAssignee === task.createdBy &&
    task.chain.length <= 1
  );
}

export function isAssignedToUser(task: Task, userId: string): boolean {
  return task.currentOwner === userId && !isPersonalTask(task);
}

/**
 * Tasks awaiting the current user's swipe decision (assigned/delegated/escalated
 * to them and not yet accepted, completed, or cancelled).
 */
export function needsDecisionByUser(task: Task, userId: string): boolean {
  if (task.archived) return false;
  if (task.currentOwner !== userId) return false;
  if (
    task.status === 'COMPLETED' ||
    task.status === 'CANCELLED' ||
    task.status === 'ACCEPTED' ||
    task.status === 'IN_PROGRESS'
  ) {
    return false;
  }
  if (isPersonalTask(task)) {
    return false;
  }
  return (
    task.status === 'ASSIGNED' ||
    task.status === 'DELEGATED' ||
    task.status === 'ESCALATED' ||
    task.status === 'RESCHEDULED' ||
    task.status === 'OVERDUE'
  );
}


/** Mutation authority is narrower than visibility: viewing a peer's task does not grant control. */
export function canManageTask(actor: User, task: Task, users: User[]): boolean {
  if (!canViewTask(actor, task, [], users)) return false;
  return actor.role === 'admin' || actor.permissions.canManageOrg
    || task.currentOwner === actor.id || task.createdBy === actor.id
    || task.assignedBy === actor.id
    || ((actor.role === 'manager' || actor.role === 'lead') && getSubordinateIds(actor.id, users).has(task.currentOwner));
}


/** Whether someone's full workload (rather than explicitly shared tasks) is visible. */
export function canViewUserWork(actor: User, target: User, users: User[]): boolean {
  return actor.organizationId === target.organizationId && (
    actor.id === target.id || actor.role === 'admin' || actor.permissions.canManageOrg ||
    getSubordinateIds(actor.id, users).has(target.id)
  );
}
