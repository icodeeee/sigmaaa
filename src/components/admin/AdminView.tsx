'use client';

import { useState } from 'react';
import { useSigma } from '@/hooks/useSigma';
import type { Team, User } from '@/lib/types';
import { getAncestorIds, userDisplayName } from '@/lib/hierarchy';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icons';
import { MemberEditorSheet, TeamCreatorSheet } from './OrgEditors';

export function AdminView() {
  const { currentUser, organization, users, teams, upsertMember, createTeam } = useSigma();
  const [tab, setTab] = useState<'people' | 'teams' | 'structure'>('people');
  const [query, setQuery] = useState('');
  const [memberOpen, setMemberOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<User | null>(null);
  const [teamOpen, setTeamOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  if (!currentUser || !organization || (currentUser.role !== 'admin' && !currentUser.permissions.canManageOrg)) return null;
  const matching = users.filter((u) => [u.name, u.id, u.department, u.email].some((s) => s.toLowerCase().includes(query.toLowerCase())));
  const arranged = [...matching].sort((a, b) => {
    const path = (u: User) => [...getAncestorIds(u.id, users)].reverse().concat(u.id).join('/');
    return path(a).localeCompare(path(b));
  });
  return (
    <div className="animate-fade-in">
      <header className="mb-5">
        <p className="label-xs mb-2 flex items-center gap-1.5 text-muted"><Icon name="shield" size={13} />Company admin</p>
        <h1 className="text-[31px] font-semibold leading-[1.08] tracking-[-0.038em]">{organization.name}</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">Build your teams, set reporting lines, and give each employee their own login.</p>
      </header>
      <section aria-label="Company setup" className="mb-5 rounded-[22px] border border-line bg-surface p-4">
        <p className="label-xs mb-3 text-muted">Your company workspace</p>
        <div className="grid grid-cols-3 gap-2 text-center">
          <button type="button" onClick={() => setTab('teams')} className="tap rounded-2xl bg-canvas p-3"><span className="num block text-[22px] font-semibold">{teams.length}</span><span className="text-[11px] text-muted">Teams</span></button>
          <button type="button" onClick={() => setTab('people')} className="tap rounded-2xl bg-canvas p-3"><span className="num block text-[22px] font-semibold">{users.length}</span><span className="text-[11px] text-muted">People</span></button>
          <button type="button" onClick={() => setTab('structure')} className="tap rounded-2xl bg-canvas p-3"><span className="num block text-[22px] font-semibold">{users.filter((u) => u.managerId).length}</span><span className="text-[11px] text-muted">Reporting lines</span></button>
        </div>
        {users.length === 1 && <p className="mt-3 text-[12px] leading-relaxed text-muted">Start by naming your teams. Then create employee logins and choose who each person reports to.</p>}
      </section>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => { setEditingMember(null); setMemberOpen(true); }}><Icon name="plus" size={14} />Create employee</Button>
        <Button size="sm" variant="secondary" onClick={() => { setEditingTeam(null); setTeamOpen(true); }}>Create team</Button>
      </div>
      <div className="mb-4 flex gap-2">
        <Chip selected={tab === 'people'} onClick={() => setTab('people')}>People & logins</Chip>
        <Chip selected={tab === 'teams'} onClick={() => setTab('teams')}>Teams</Chip>
        <Chip selected={tab === 'structure'} onClick={() => setTab('structure')}>Structure</Chip>
      </div>
      {tab !== 'teams' && <input aria-label="Search employees" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, login ID or department…" className="mb-4 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-[13px]" />}
      {tab === 'teams' ? <div className="space-y-3">
        {teams.map((team) => <div key={team.id} className="flex items-center justify-between gap-3 rounded-[22px] border border-line bg-surface p-4">
          <div className="min-w-0"><p className="text-[15px] font-semibold">{team.name}</p><p className="mt-1 text-[12px] text-muted">{team.department} · {users.filter((u) => u.teamId === team.id).length} people</p><p className="mt-1 text-[11px] text-muted">Lead: {team.managerId ? userDisplayName(team.managerId, users) : 'Not set'}</p></div>
          <Button size="sm" variant="secondary" onClick={() => { setEditingTeam(team); setTeamOpen(true); }}>Edit</Button>
        </div>)}
      </div> : <div className="space-y-2">
        {(tab === 'structure' ? arranged : matching).map((u) => <div key={u.id} style={tab === 'structure' ? { marginLeft: Math.min(getAncestorIds(u.id, users).size, 3) * 12 } : undefined} className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold">{u.name}<span className="ml-2 text-[10px] font-normal uppercase text-muted">{u.role}</span></p>
            <p className="num mt-1 text-[12px] font-semibold">{u.id}</p>
            <p className="mt-1 truncate text-[11px] text-muted">{u.jobTitle} · {teams.find((t) => t.id === u.teamId)?.name || u.department}</p>
            <p className="mt-1 text-[11px] text-muted">Reports to {u.managerId ? userDisplayName(u.managerId, users) : 'top level'}</p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => { setEditingMember(u); setMemberOpen(true); }}>Edit</Button>
        </div>)}
        {!matching.length && <p className="py-6 text-center text-[13px] text-muted">No matching employees.</p>}
      </div>}
      <MemberEditorSheet open={memberOpen} member={editingMember} teams={teams} users={users} onClose={() => setMemberOpen(false)} onSave={upsertMember} />
      <TeamCreatorSheet open={teamOpen} team={editingTeam} users={users} onClose={() => setTeamOpen(false)} onSave={createTeam} />
    </div>
  );
}
