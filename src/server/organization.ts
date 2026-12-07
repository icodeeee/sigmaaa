import type { Team, User, UserPermissions, UserRole } from '@/lib/types';
import { DEFAULT_PERMISSIONS_BY_ROLE } from '@/lib/types';
import { DomainError } from './domain';

export interface MemberInput {
  userId?: string;
  name: string;
  email: string;
  password?: string;
  role: UserRole;
  jobTitle: string;
  department: string;
  teamId: string | null;
  managerId: string | null;
  permissions?: Partial<UserPermissions>;
}

export function requireCompanyAdmin(actor: User | undefined, organizationId: string): asserts actor is User {
  if (!actor || actor.organizationId !== organizationId || (actor.role !== 'admin' && !actor.permissions.canManageOrg)) {
    throw new DomainError('Company admin permissions required.', 403, 'FORBIDDEN');
  }
}

export function validateCompanyLinks(users: User[], teams: Team[], organizationId: string, teamId: string | null, managerId: string | null, userId?: string) {
  if (teamId && !teams.some((t) => t.id === teamId && t.organizationId === organizationId)) {
    throw new DomainError('Choose a team in this company.');
  }
  if (managerId && !users.some((u) => u.id === managerId && u.organizationId === organizationId)) {
    throw new DomainError('Choose a manager in this company.');
  }
  const seen = new Set<string>();
  let cursor = managerId;
  while (cursor) {
    if (cursor === userId || seen.has(cursor)) throw new DomainError('Reporting lines cannot form a cycle.');
    seen.add(cursor);
    cursor = users.find((u) => u.id === cursor)?.managerId || null;
  }
}

export function validateMemberInput(payload: MemberInput, users: User[], teams: Team[], organizationId: string) {
  if (!payload || !['admin', 'manager', 'lead', 'member'].includes(payload.role)) throw new DomainError('Choose a valid role.');
  if (typeof payload.name !== 'string' || !payload.name.trim()) throw new DomainError('Full name is required.');
  if (!payload.userId) {
    if (typeof payload.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email.trim())) throw new DomainError('A valid work email is required.');
    if (typeof payload.password !== 'string' || payload.password.length < 8) throw new DomainError('Set an initial password of at least 8 characters.');
  }
  if (typeof payload.jobTitle !== 'string' || typeof payload.department !== 'string') throw new DomainError('Job title and department must be text.');
  validateCompanyLinks(users, teams, organizationId, payload.teamId, payload.managerId, payload.userId);
  const target = payload.userId ? users.find((u) => u.id === payload.userId && u.organizationId === organizationId) : undefined;
  if (payload.userId && !target) throw new DomainError('User not found in this company.', 404);
  if (target?.role === 'admin' && payload.role !== 'admin' && users.filter((u) => u.organizationId === organizationId && u.role === 'admin').length <= 1) {
    throw new DomainError('Keep at least one company admin.');
  }
  const permissions = {
    ...DEFAULT_PERMISSIONS_BY_ROLE[payload.role],
    ...(target?.role === payload.role ? target.permissions : {}),
    ...payload.permissions,
  };
  if (!['all', 'team_and_reports', 'hierarchy_and_peers', 'reports_only', 'self_only'].includes(permissions.canAssignScope)) throw new DomainError('Invalid assignment scope.');
  for (const [key, value] of Object.entries(permissions)) {
    if (!(key in DEFAULT_PERMISSIONS_BY_ROLE.member) || (key !== 'canAssignScope' && typeof value !== 'boolean')) throw new DomainError('Invalid permissions.');
  }
  // Admin role always retains access to administration.
  if (payload.role === 'admin') permissions.canManageOrg = true;
  return permissions;
}
