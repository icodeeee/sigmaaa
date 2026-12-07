const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

// Exercise the actual server services against a disposable database, never the developer's workspace.
const root = path.resolve(__dirname, '..');
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-company-test-'));
const originalCwd = process.cwd();
process.chdir(sandbox);
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return resolve.call(this, request.startsWith('@/') ? path.join(root, 'src', request.slice(2)) : request, ...args);
};
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } });
  module._compile(outputText, filename);
};
const service = require('../src/server/service.ts');
const { verifySessionToken } = require('../src/server/auth.ts');
const { readLocalDb } = require('../src/server/localStore.ts');
const { todayKey } = require('../src/lib/date.ts');
const { parseNaturalTaskInput } = require('../src/lib/nlp.ts');
const { needsDecisionByUser } = require('../src/lib/hierarchy.ts');
after(() => { process.chdir(originalCwd); fs.rmSync(sandbox, { recursive: true, force: true }); });

test('company onboarding, issued-ID login, assignment, and company boundaries', async (t) => {
  const a = await service.registerAccount({name:'Company A Admin', email:'admin@a.example', password:'test-company-A-123', organizationName:'Company A'});
  const b = await service.registerAccount({name:'Company B Admin', email:'admin@b.example', password:'test-company-B-123', organizationName:'Company B'});
  const sa = verifySessionToken(a.token);
  const sb = verifySessionToken(b.token);
  assert.equal(a.user.role, 'admin');
  assert.notEqual(a.organization.id, b.organization.id);
  const team = await service.adminCreateTeam(sa, {name:'Sales', department:'Revenue', managerId:a.user.id});
  const teamB = await service.adminCreateTeam(sb, {name:'B Sales', department:'Revenue', managerId:b.user.id});
  const draft = {name:'Employee A', email:'employee@a.example', password:'test-employee-123', role:'member', jobTitle:'Executive', department:'Sales', teamId:team.id, managerId:a.user.id, permissions:{canAssignScope:'all'}};
  const employee = await service.adminUpsertOrgMember(sa, draft);
  const login = await service.loginWithEmail(employee.id.toLowerCase(), draft.password);
  const se = verifySessionToken(login.token);
  assert.equal(login.user.id, employee.id);
  assert.equal(login.user.organizationId, a.organization.id);
  assert.equal('passwordHash' in employee, false);
  await t.test('employees cannot create accounts or teams', async () => {
    await assert.rejects(service.adminUpsertOrgMember(se, {...draft,email:'another@a.example'}), (e) => e.status === 403);
    await assert.rejects(service.adminCreateTeam(se, {name:'Unauthorized', department:'Sales', managerId:null}), (e) => e.status === 403);
    await assert.rejects(service.registerAccount({name:'Intruder', email:'intruder@a.example', password:'password123', organizationName:'A', inviteCode:a.organization.inviteCode}), (e) => e.code === 'ADMIN_PROVISIONING_REQUIRED');
  });
  await t.test('company links and edits cannot cross organizations', async () => {
    await assert.rejects(service.adminUpsertOrgMember(sa, {...draft, email:'other@a.example', teamId:teamB.id}));
    await assert.rejects(service.adminUpsertOrgMember(sa, {...draft, email:'other@a.example', managerId:b.user.id}));
    await assert.rejects(service.adminUpsertOrgMember(sa, {...draft, userId:b.user.id}));
    await assert.rejects(service.adminCreateTeam(sa, {teamId:teamB.id,name:'Hacked',department:'Sales',managerId:null}));
    await assert.rejects(service.adminCreateTeam(sa, {name:'Hacked',department:'Sales',managerId:b.user.id}));
  });
  await t.test('reporting cycles and removing the last admin are rejected', async () => {
    await assert.rejects(service.adminUpsertOrgMember(sa, {...draft,userId:a.user.id, role:'admin', managerId:employee.id}), /cycle/);
    await assert.rejects(service.adminUpsertOrgMember(sa, {...draft,userId:a.user.id, role:'member', managerId:null}), /at least one/);
    await assert.rejects(service.adminUpsertOrgMember(sa, {...draft,userId:employee.id,managerId:employee.id}), /cycle/);
    await assert.rejects(service.adminUpsertOrgMember(sa, {...draft,email:'weak@a.example',password:''}), /at least 8/);
  });
  const taskDraft = {title:'Prepare proposal',date:todayKey(),priority:'medium',repeat:'none',reminder:false};
  const personal = await service.createTaskForSession(se,taskDraft);
  const assigned = await service.createTaskForSession(sa,{...taskDraft,title:'Review contract',assignTo:employee.id});
  await t.test('quick tasks need no time and combined snapshot contains personal and assigned work', async () => {
    assert.equal(personal.task.time, undefined);
    assert.equal(personal.task.reminder, false);
    assert.equal(personal.task.currentOwner,employee.id);
    const workspace = await service.getWorkspaceSnapshot(se);
    assert(workspace.tasks.some((task) => task.id === personal.task.id));
    assert(workspace.tasks.some((task) => task.id === assigned.task.id));
    assert(workspace.users.every((user) => user.organizationId === a.organization.id));
    assert.equal(needsDecisionByUser({...personal.task,status:'OVERDUE'},employee.id),false);
    assert.equal(needsDecisionByUser(assigned.task,employee.id),true);
    assert.equal(parseNaturalTaskInput('Send report tomorrow').time,undefined);
  });
  await t.test('assignment preserves the task ID and audit trail', async () => {
    const transferred = await service.performTaskActionForSession(se,personal.task.id,{action:'DELEGATE',toUserId:a.user.id});
    assert.equal(transferred.task.id,personal.task.id);
    assert.equal(transferred.task.currentOwner,a.user.id);
    assert(transferred.events.some((e) => e.eventType === 'DELEGATED'));
  });
  await t.test('upward handoffs hide superior-owned tasks, comments, events and notifications', async () => {
    await service.addTaskCommentForSession(sa,personal.task.id,'Private management note after handoff');
    const workspace=await service.getWorkspaceSnapshot(se);
    assert(!workspace.tasks.some((task)=>task.id===personal.task.id));
    assert(!workspace.comments.some((comment)=>comment.taskId===personal.task.id));
    assert(!workspace.events.some((event)=>event.taskId===personal.task.id));
    assert(!workspace.notifications.some((notification)=>notification.taskId===personal.task.id));
    await assert.rejects(service.performTaskActionForSession(se,personal.task.id,{action:'UPDATE',title:'Attempted edit after upward handoff'}), (e)=>e.status===403);
  });
  await t.test('cross-company tasks cannot be read or changed', async () => {
    await assert.rejects(service.createTaskForSession(sa,{...taskDraft,assignTo:b.user.id}));
    await assert.rejects(service.performTaskActionForSession(sb,assigned.task.id,{action:'COMPLETE'}));
    const workspaceB = await service.getWorkspaceSnapshot(sb);
    assert.equal(workspaceB.tasks.length,0);
    assert(workspaceB.users.every((u) => u.organizationId === b.organization.id));
  });
  await t.test('team dashboard permissions do not expose peer workloads', async () => {
    const viewer = await service.adminUpsertOrgMember(sa, {...draft,name:'Viewer',email:'viewer@a.example',permissions:{canViewTeamDashboard:true}});
    const viewerLogin = await service.loginWithEmail(viewer.id,draft.password);
    const sv = verifySessionToken(viewerLogin.token);
    const workspace = await service.getWorkspaceSnapshot(sv);
    assert(!workspace.tasks.some((task) => task.id === assigned.task.id));
    await assert.rejects(service.performTaskActionForSession(sv,assigned.task.id,{action:'COMPLETE'}), (e) => e.status === 403);
    await assert.rejects(service.performTaskActionForSession(sv,assigned.task.id,{action:'DELEGATE',toUserId:viewer.id}), (e) => e.status === 403);
  });
  await t.test('scheduling and delegation succeed or fail together', async () => {
    const { addDays } = require('../src/lib/date.ts');
    const tomorrow = addDays(todayKey(),1);
    await service.createTaskForSession(sa,{...taskDraft,title:'Existing appointment',date:tomorrow,time:'10:00'});
    const original = await service.createTaskForSession(se,{...taskDraft,title:'Move with assignment',date:tomorrow,time:'09:00'});
    await assert.rejects(service.performTaskActionForSession(se,original.task.id,{action:'DELEGATE',toUserId:a.user.id,date:tomorrow,time:'10:00'}), (e) => e.code === 'SCHEDULE_CONFLICT');
    const unchanged = (await service.getWorkspaceSnapshot(se)).tasks.find((task) => task.id === original.task.id);
    assert.equal(unchanged.time,'09:00');
    assert.equal(unchanged.currentOwner,employee.id);
    const moved = await service.performTaskActionForSession(se,original.task.id,{action:'DELEGATE',toUserId:a.user.id,date:tomorrow,time:'11:00'});
    assert.equal(moved.task.currentOwner,a.user.id);
    assert.equal(moved.task.time,'11:00');
    assert.equal(moved.task.originalTime,'09:00');
    assert.deepEqual(moved.events.map((e) => e.eventType),['RESCHEDULED','DELEGATED']);
  });
  await t.test('category overrides survive editing, snapshots and clearing back to automatic', async () => {
    const created=await service.createTaskForSession(se,{...taskDraft,title:'Call Shyam Mishra',category:'meeting'});
    assert.equal(created.task.category,'meeting');
    const saved=(await service.getWorkspaceSnapshot(se)).tasks.find((task)=>task.id===created.task.id);
    assert.equal(saved.category,'meeting');
    const reset=await service.performTaskActionForSession(se,created.task.id,{action:'UPDATE',category:'auto'});
    assert.equal(reset.task.category,undefined);
    await assert.rejects(service.createTaskForSession(se,{...taskDraft,category:'unsupported'}), /category/);
  });
  await t.test('demoting an admin removes old administration permissions', async () => {
    const extraAdmin = await service.adminUpsertOrgMember(sa,{...draft,name:'Second Admin',email:'second@a.example',role:'admin'});
    const demoted = await service.adminUpsertOrgMember(sa,{...draft,userId:extraAdmin.id,role:'member',permissions:{}});
    assert.equal(demoted.permissions.canManageOrg,false);
    assert.equal(demoted.permissions.canAssignScope,'hierarchy_and_peers');
  });
  await t.test('team edits preserve membership', async () => {
    const edited = await service.adminCreateTeam(sa,{teamId:team.id,name:'Enterprise Sales',department:'Revenue',managerId:employee.id});
    assert.equal(edited.id,team.id);
    const db = await readLocalDb();
    assert.equal(db.users.find((u) => u.id === employee.id).teamId,team.id);
  });
});


test('reporting hierarchy controls visibility even after upward delegation', () => {
  const { canViewTask, canManageTask, canViewUserWork } = require('../src/lib/hierarchy.ts');
  const { DEFAULT_PERMISSIONS_BY_ROLE } = require('../src/lib/types.ts');
  const user = (id, managerId, role='member') => ({
    id, managerId, role, organizationId:'hierarchy-org', teamId:'same-team',
    name:id, email:id+'@example.test', jobTitle:'Employee',department:'Ops',
    permissions:{...DEFAULT_PERMISSIONS_BY_ROLE[role],canViewTeamDashboard:true},createdAt:new Date().toISOString(),
  });
  const admin=user('admin',null,'admin');
  const manager=user('manager','admin','manager');
  const lead=user('lead','manager','lead');
  const junior=user('junior','lead');
  const peer=user('peer','manager');
  const users=[admin,manager,lead,junior,peer];
  const work=(owner)=>({id:'test-task',organizationId:'hierarchy-org',title:'Private work',createdBy:owner,
    currentOwner:owner,assignedBy:owner,originalAssignee:owner,chain:[owner]});
  assert.equal(canViewTask(manager,work('junior'),[],users),true);
  assert.equal(canViewTask(lead,work('junior'),[],users),true);
  assert.equal(canViewTask(junior,work('lead'),[],users),false);
  assert.equal(canViewTask(junior,work('manager'),[],users),false);
  assert.equal(canViewTask(peer,work('lead'),[],users),false);
  assert.equal(canViewUserWork(junior,lead,users),false);
  const handedUp={...work('manager'),createdBy:'junior',originalAssignee:'junior',assignedBy:'junior',chain:['junior','manager']};
  assert.equal(canViewTask(junior,handedUp,[{taskId:'test-task',actorId:'junior'}],users),false);
  assert.equal(canManageTask(junior,handedUp,users),false);
  const assignedDown={...work('junior'),createdBy:'manager',assignedBy:'manager',chain:['manager','junior']};
  assert.equal(canViewTask(junior,assignedDown,[],users),true);
  assert.equal(canViewTask(admin,work('manager'),[],users),true);
});

test('task categories detect calls and meetings and respect saved overrides', () => {
  const { inferTaskCategory, taskCategory } = require('../src/lib/taskCategories.ts');
  assert.equal(inferTaskCategory('Calling Shyam Mishra'),'call');
  assert.equal(inferTaskCategory('Call Shyam tomorrow'),'call');
  assert.equal(inferTaskCategory('Conference call with sales'),'meeting');
  assert.equal(inferTaskCategory('Weekly team meeting'),'meeting');
  assert.equal(inferTaskCategory('Prepare a report'),'general');
  assert.equal(inferTaskCategory('Recall the proposal'),'general');
  assert.equal(taskCategory({title:'Call Shyam',category:'meeting'}).value,'meeting');
});
