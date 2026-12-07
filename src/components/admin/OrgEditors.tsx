'use client';
import { useEffect, useState } from 'react';
import type { AssignmentScope, Team, User, UserRole } from '@/lib/types';
import { DEFAULT_PERMISSIONS_BY_ROLE } from '@/lib/types';
import { getSubordinateIds } from '@/lib/hierarchy';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { Toggle } from '@/components/ui/Chip';
export function MemberEditorSheet({
  open,
  member,
  teams,
  users,
  onClose,
  onSave,
}: {
  open: boolean;
  member: User | null;
  teams: { id: string; name: string }[];
  users: User[];
  onClose: () => void;
  onSave: (payload: {
    userId?: string;
    name: string;
    email: string;
    password?: string;
    role: UserRole;
    jobTitle: string;
    department: string;
    teamId: string | null;
    managerId: string | null;
    permissions?: Partial<User['permissions']>;
  }) => Promise<User | null>;
}) {
  const [name, setName] = useState(member?.name || '');
  const [email, setEmail] = useState(member?.email || '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(member?.role || 'member');
  const [jobTitle, setJobTitle] = useState(member?.jobTitle || 'Executive');
  const [department, setDepartment] = useState(member?.department || 'Sales');
  const [teamId, setTeamId] = useState(member?.teamId || '');
  const [managerId, setManagerId] = useState(member?.managerId || '');
  const [scope, setScope] = useState<AssignmentScope>(
    member?.permissions.canAssignScope || 'hierarchy_and_peers',
  );
  const [canDelegate, setCanDelegate] = useState(
    member?.permissions.canDelegate ?? true,
  );
  const [canViewTeam, setCanViewTeam] = useState(
    member?.permissions.canViewTeamDashboard ?? false,
  );
  const [createdUser, setCreatedUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);

  // Sync form when member prop opens/changes
  useEffect(() => {
    if (!open) return;
    setCreatedUser(null);
    setName(member?.name || '');
    setEmail(member?.email || '');
    setPassword('');
    setRole(member?.role || 'member');
    setJobTitle(member?.jobTitle || 'Executive');
    setDepartment(member?.department || 'Sales');
    setTeamId(member?.teamId || '');
    setManagerId(member?.managerId || '');
    setScope(member?.permissions.canAssignScope || 'hierarchy_and_peers');
    setCanDelegate(member?.permissions.canDelegate ?? true);
    setCanViewTeam(member?.permissions.canViewTeamDashboard ?? false);
  // Reset only when opening or switching the member being edited.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.id, open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const ok = await onSave({
      userId: member?.id,
      name,
      email,
      password: password || undefined,
      role,
      jobTitle,
      department,
      teamId: teamId || null,
      managerId: managerId || null,
      permissions: {
        canAssignScope: scope,
        canDelegate,
        canViewTeamDashboard: canViewTeam,
      },
    });
    setBusy(false);
    if (ok) { setPassword(''); if (member) onClose(); else setCreatedUser(ok); }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={member ? `Edit ${member.name}` : 'Create employee'}
      description={member ? `Login ID: ${member.id}` : 'Create an employee login and place them in your company structure.'}
    >
      {createdUser ? <div className="space-y-4">
        <div className="rounded-[22px] border border-line bg-canvas p-5">
          <p className="label-xs text-muted">Employee account created</p>
          <p className="mt-2 text-[20px] font-semibold">{createdUser.name}</p>
          <p className="mt-3 text-[13px] text-muted">Login ID</p>
          <p className="num text-[26px] font-semibold tracking-tight">{createdUser.id}</p>
          <p className="mt-2 text-[12px] leading-relaxed text-muted">Give this ID and the password you set to the employee through your company’s usual private channel. They can sign in immediately.</p>
        </div>
        <Button full onClick={() => navigator.clipboard?.writeText(createdUser.id)}>Copy login ID</Button>
        <Button full variant="secondary" onClick={onClose}>Done</Button>
      </div> : <form onSubmit={submit} className="space-y-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Full name" aria-label="Employee full name"
          required
          className="w-full rounded-2xl border border-line bg-canvas px-4 py-2.5 text-[14px]"
        />
        {!member && (
          <>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Work email" aria-label="Employee work email"
              required
              className="w-full rounded-2xl border border-line bg-canvas px-4 py-2.5 text-[14px]"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Initial password (8+ characters)"
              required minLength={8} autoComplete="new-password" aria-label="Initial employee password"
              className="w-full rounded-2xl border border-line bg-canvas px-4 py-2.5 text-[14px]"
            />
          </>
        )}
        <div className="grid grid-cols-2 gap-2">
          <input
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            placeholder="Job title"
            className="min-w-0 w-full rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-[13.5px]"
          />
          <input
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            placeholder="Department"
            className="min-w-0 w-full rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-[13.5px]"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            value={role}
            aria-label="Employee role"
            onChange={(e) => {
              const next = e.target.value as UserRole;
              setRole(next);
              setScope(DEFAULT_PERMISSIONS_BY_ROLE[next].canAssignScope);
              setCanDelegate(DEFAULT_PERMISSIONS_BY_ROLE[next].canDelegate);
              setCanViewTeam(DEFAULT_PERMISSIONS_BY_ROLE[next].canViewTeamDashboard);
            }}
            className="min-w-0 w-full rounded-2xl border border-line bg-canvas px-3 py-2.5 text-[13.5px]"
          >
            <option value="admin">Admin</option>
            <option value="manager">Manager</option>
            <option value="lead">Team Lead</option>
            <option value="member">Member</option>
          </select>
          <select
            aria-label="Employee team"
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            className="min-w-0 w-full rounded-2xl border border-line bg-canvas px-3 py-2.5 text-[13.5px]"
          >
            <option value="">No team</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <label className="block">
          <span className="mb-1 block text-[11px] text-muted">Reports to (Manager)</span>
          <select
            aria-label="Reports to"
            value={managerId}
            onChange={(e) => setManagerId(e.target.value)}
            className="w-full rounded-2xl border border-line bg-canvas px-3 py-2.5 text-[13.5px]"
          >
            <option value="">None (Top level)</option>
            {users
              .filter((u) => u.id !== member?.id && (!member || !getSubordinateIds(member.id, users).has(u.id)))
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.id})
                </option>
              ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] text-muted">
            Task assignment permission scope
          </span>
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value as AssignmentScope)}
            className="w-full rounded-2xl border border-line bg-canvas px-3 py-2.5 text-[13.5px]"
          >
            <option value="all">Anyone in organization</option>
            <option value="hierarchy_and_peers">Hierarchy & peers</option>
            <option value="team_and_reports">Team & direct reports</option>
            <option value="reports_only">Direct reports only</option>
            <option value="self_only">Self only</option>
          </select>
        </label>

        <div className="flex items-center justify-between rounded-2xl border border-line bg-canvas px-4 py-2.5">
          <span className="text-[13px] font-medium">Allow delegation</span>
          <Toggle
            checked={canDelegate}
            onChange={setCanDelegate}
            label="Allow delegation"
          />
        </div>
        <div className="flex items-center justify-between rounded-2xl border border-line bg-canvas px-4 py-2.5">
          <span className="text-[13px] font-medium">View team dashboard</span>
          <Toggle
            checked={canViewTeam}
            onChange={setCanViewTeam}
            label="View team dashboard"
          />
        </div>

        <Button type="submit" full size="lg" disabled={busy}>
          {busy ? 'Saving…' : member ? 'Save member' : 'Create employee login'}
        </Button>
      </form>}
    </Sheet>
  );
}

export function TeamCreatorSheet({
  open,
  team,
  users,
  onClose,
  onSave,
}: {
  open: boolean;
  team?: Team | null;
  users: User[];
  onClose: () => void;
  onSave: (payload: {
    teamId?: string;
    name: string;
    department?: string;
    managerId?: string | null;
  }) => Promise<boolean>;
}) {
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('Operations');
  const [managerId, setManagerId] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(team?.name || '');
    setDepartment(team?.department || 'Operations');
    setManagerId(team?.managerId || '');
  }, [open, team?.id]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const ok = await onSave({
      teamId: team?.id,
      name,
      department,
      managerId: managerId || null,
    });
    setBusy(false);
    if (ok) {
      setName('');
      onClose();
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={team ? 'Edit team' : 'Create team'}>
      <form onSubmit={submit} className="space-y-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Team name (e.g. Enterprise Sales)" aria-label="Team name"
          required
          className="w-full rounded-2xl border border-line bg-canvas px-4 py-2.5 text-[14px]"
        />
        <input
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          placeholder="Department" aria-label="Team department"
          className="w-full rounded-2xl border border-line bg-canvas px-4 py-2.5 text-[14px]"
        />
        <select
          aria-label="Team manager"
          value={managerId}
          onChange={(e) => setManagerId(e.target.value)}
          className="w-full rounded-2xl border border-line bg-canvas px-3 py-2.5 text-[13.5px]"
        >
          <option value="">Select team manager…</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({u.id})
            </option>
          ))}
        </select>
        <Button type="submit" full size="lg" disabled={busy}>
          {busy ? 'Saving…' : team ? 'Save team' : 'Create team'}
        </Button>
      </form>
    </Sheet>
  );
}
