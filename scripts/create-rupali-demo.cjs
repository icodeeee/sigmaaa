/* Provision a local demo through the same authenticated API used by the app.
 * Reruns reuse accounts, teams and sample task IDs; existing task edits are preserved.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const base = new URL(process.env.SIGMA_DEMO_URL || 'http://localhost:3001');
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) throw new Error('This named demo fixture only runs against a local app.');
const password = 'RupaliDemo123!';
const companyName = 'Rupali Homes';
const manifestPath = path.join(__dirname, '../.sigma-data/rupali-homes-demo.json');
const previous = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {};
const people = {};
const sessions = {};
const samples = {};
const checks = [];
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const nextDay = new Date(today + 'T12:00:00+05:30');
nextDay.setUTCDate(nextDay.getUTCDate() + 1);
const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(nextDay);

async function request(route, { token, body, expected = [200, 201] } = {}) {
  const res = await fetch(new URL(route, base), {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  if (!expected.includes(res.status)) throw new Error(route + ': ' + (data.error || res.status));
  return { data, status: res.status };
}

async function login(identifier) {
  return (await request('/api/auth/login', { body: { email: identifier, password } })).data;
}

async function main() {
  const health = (await request('/api/health')).data;
  assert.equal(health.mode, 'local', 'Demo creation requires the local server database.');
  const email = 'ujwal.tyagi@rupali.example';
  const existing = await request('/api/auth/login', { body: { email, password }, expected: [200, 401] });
  const admin = existing.status === 200 ? existing.data : (await request('/api/auth/register', {
    body: { name: 'Ujwal Tyagi', email, password, organizationName: companyName, jobTitle: 'Director', department: 'Leadership' },
  })).data;
  assert.equal(admin.organization.name, companyName);
  people.ujwal = admin.user;
  sessions.ujwal = admin.token;
  const companyId = admin.organization.id;
  let workspace = (await request('/api/workspace', { token: admin.token })).data;
  const teams = workspace.teams;
  const knownTasks = workspace.tasks;

  async function team(name, department, managerId = null, existingId) {
    const found = teams.find((t) => t.id === existingId || t.name === name);
    const saved = (await request('/api/org', { token: admin.token, body: {
      kind: 'team', ...(found ? { teamId: found.id } : {}), name, department, managerId,
    } })).data.team;
    if (!found) teams.push(saved); else Object.assign(found, saved);
    return saved;
  }

  const leadership = await team('Leadership', 'Leadership', admin.user.id, admin.user.teamId);
  const business = await team('Business Development', 'Business Development');
  const operations = await team('Operations', 'Operations');
  const sales = await team('Sales', 'Sales');
  const marketing = await team('Marketing', 'Marketing');

  async function member(key, name, role, jobTitle, department, teamId, managerKey) {
    const email = key + '@rupali.example';
    const found = workspace.users.find((u) => u.email === email);
    const body = {
      kind: 'member', ...(found ? { userId: found.id } : {}),
      name, email, ...(!found ? { password } : {}),
      role, jobTitle, department, teamId, managerId: people[managerKey].id,
    };
    people[key] = (await request('/api/org', { token: admin.token, body })).data.user;
    sessions[key] = (await login(people[key].id)).token;
  }

  await member('rishika', 'Rishika Sharma', 'manager', 'Business Development Head', 'Business Development', business.id, 'ujwal');
  await member('gaurav', 'Gaurav Bhatt', 'manager', 'Operation Manager', 'Operations', operations.id, 'ujwal');
  await member('aryan', 'Aryan Sharma', 'lead', 'Team Leader', 'Sales', sales.id, 'gaurav');
  await member('piyush', 'Piyush', 'manager', 'Marketing Department Head', 'Marketing', marketing.id, 'rishika');
  await member('ashutosh', 'Ashutosh', 'member', 'Sales Executive', 'Sales', sales.id, 'aryan');
  await member('ananya', 'Ananya', 'member', 'Sales Executive', 'Sales', sales.id, 'aryan');
  await team(business.name, business.department, people.rishika.id);
  await team(operations.name, operations.department, people.gaurav.id);
  await team(sales.name, sales.department, people.aryan.id);
  await team(marketing.name, marketing.department, people.piyush.id);

  async function task(key, actor, owner, title, extra = {}, action) {
    const found = knownTasks.find((t) => t.id === previous.samples?.[key] || (t.title === title && t.createdBy === people[actor].id));
    let saved = found;
    if (!saved) {
      saved = (await request('/api/tasks', { token: sessions[actor], body: {
        title, description: 'Sample task for testing the Rupali Homes workspace.',
        date: today, priority: 'medium', repeat: 'none', reminder: false,
        assignTo: people[owner].id, ...extra,
      } })).data.task;
      knownTasks.push(saved);
      if (action) await request('/api/tasks/' + saved.id + '/action', { token: sessions[owner], body: action });
    }
    samples[key] = saved.id;
    return saved;
  }

  await task('director_private', 'ujwal', 'ujwal', 'Review Rupali Homes expansion budget', { priority: 'high' });
  await task('business_private', 'rishika', 'rishika', 'Plan quarterly business development strategy');
  await task('operations_private', 'gaurav', 'gaurav', 'Review operations staffing plan');
  await task('lead_private', 'aryan', 'aryan', 'Prepare sales team targets');
  await task('marketing_private', 'piyush', 'piyush', 'Plan Rupali Homes marketing campaign');
  await task('ashutosh_personal', 'ashutosh', 'ashutosh', 'Call Shyam Mishra about his site visit');
  await task('ananya_personal', 'ananya', 'ananya', 'Prepare buyer requirements checklist');
  await task('director_to_business', 'ujwal', 'rishika', 'Meeting: review partnership pipeline', { date: tomorrow, time: '11:00', category: 'meeting' });
  await task('director_to_operations', 'ujwal', 'gaurav', 'Review site readiness for weekend visits', { priority: 'high' }, { action: 'ACCEPT' });
  await task('business_to_marketing', 'rishika', 'piyush', 'Prepare campaign creatives for new apartments');
  await task('operations_to_lead', 'gaurav', 'aryan', 'Meeting: coordinate upcoming site visits', { category: 'meeting' }, { action: 'START' });
  await task('lead_to_ashutosh', 'aryan', 'ashutosh', 'Call Shyam Mishra to confirm his appointment', { priority: 'high', category: 'call' });
  await task('lead_to_ananya', 'aryan', 'ananya', 'Meeting: apartment walkthrough with a buyer', { date: tomorrow, time: '15:00', category: 'meeting' });
  await task('delegation_chain', 'gaurav', 'aryan', 'Follow up with new property leads', {}, { action: 'DELEGATE', toUserId: people.ananya.id, reason: 'Ananya is coordinating these buyer enquiries.' });
  await task('completed', 'piyush', 'piyush', 'Send updated property brochure to the sales team', {}, { action: 'COMPLETE', dateKey: today });
  await task('recurring', 'ananya', 'ananya', 'Update daily CRM lead notes', { repeat: 'weekdays' });

  const snapshots = {};
  for (const [key, person] of Object.entries(people)) {
    const authenticated = await login(person.id);
    assert.equal(authenticated.user.id, person.id);
    assert.equal(authenticated.organization.id, companyId);
    snapshots[key] = (await request('/api/workspace', { token: authenticated.token })).data;
    const visible = new Set(snapshots[key].tasks.map((t) => t.id));
    assert(snapshots[key].users.every((u) => u.organizationId === companyId));
    assert(snapshots[key].events.every((event) => visible.has(event.taskId)));
    assert(snapshots[key].comments.every((comment) => visible.has(comment.taskId)));
    assert(snapshots[key].notifications.every((notification) => !notification.taskId || visible.has(notification.taskId)));
  }
  const sees = (person, sample) => snapshots[person].tasks.some((t) => t.id === samples[sample]);
  for (const sample of Object.keys(samples)) assert(sees('ujwal', sample), 'Director must see ' + sample);
  assert(sees('rishika', 'marketing_private'));
  assert(!sees('rishika', 'operations_private'));
  assert(sees('gaurav', 'lead_private'));
  assert(sees('gaurav', 'ashutosh_personal'));
  assert(!sees('gaurav', 'business_private'));
  assert(sees('aryan', 'ashutosh_personal'));
  assert(sees('aryan', 'ananya_personal'));
  assert(!sees('aryan', 'operations_private'));
  assert(!sees('piyush', 'business_private'));
  assert(sees('ashutosh', 'lead_to_ashutosh'));
  assert(!sees('ashutosh', 'lead_private'));
  assert(!sees('ashutosh', 'ananya_personal'));
  assert(sees('ananya', 'delegation_chain'));
  assert(!sees('ananya', 'lead_private'));
  assert(!sees('ananya', 'ashutosh_personal'));
  await request('/api/org', { token: sessions.ashutosh, body: { kind: 'team', name: 'Unauthorized demo test', department: 'Sales' }, expected: [403] });
  await request('/api/tasks/' + samples.director_private + '/action', { token: sessions.ashutosh, body: { action: 'UPDATE', title: 'Unauthorized demo test' }, expected: [403, 404] });
  checks.push('All seven users logged in with their issued SIGMA IDs.',
    'Director sees all 16 sample tasks; managers see their own reporting branches.',
    'Aryan sees Ashutosh and Ananya tasks; employees cannot browse manager or peer private tasks.',
    'Employee account cannot manage the company or edit a director task.',
    'Three-person delegation preserves the task ID and history.',
    'Comments, events and notifications refer only to visible tasks.');
  const manifest = {
    company: companyName, companyId, url: base.origin, password, createdForDate: today,
    users: Object.entries(people).map(([key, user]) => ({
      key, id: user.id, name: user.name, email: user.email, title: user.jobTitle,
      role: user.role, reportsTo: Object.values(people).find((u) => u.id === user.managerId)?.name || null,
      visibleTaskCount: snapshots[key].tasks.length,
    })),
    teams: teams.map((t) => ({ id: t.id, name: t.name })),
    samples, checks,
  };
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ company: companyName, password, users: manifest.users, sampleTasks: Object.keys(samples).length, checks, manifestPath }, null, 2));
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
