const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
const ts = require('typescript');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'sigma-push-test-'));
const cwd = process.cwd();
process.chdir(sandbox);
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
const resolve = Module._resolveFilename;
Module._resolveFilename = function(request, ...args) { return resolve.call(this, request.startsWith('@/') ? path.join(root, 'src', request.slice(2)) : request, ...args); };
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename);
const policy = require('../src/server/pushPolicy.ts');
const reminders = require('../src/lib/reminders.ts');
const { DEFAULT_META, DEFAULT_SETTINGS, DEFAULT_PERMISSIONS_BY_ROLE } = require('../src/lib/types.ts');
const { mutateLocalDb, readLocalDb } = require('../src/server/localStore.ts');
const store = require('../src/server/pushStore.ts');
const push = require('../src/server/push.ts');
const service = require('../src/server/service.ts');
const { verifySessionToken } = require('../src/server/auth.ts');
after(() => { process.chdir(cwd); fs.rmSync(sandbox, { recursive: true, force: true }); });

function keys() {
  const curve = crypto.createECDH('prime256v1'); curve.generateKeys();
  return { p256dh: curve.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
}
const user = (id, managerId = null) => ({ id, managerId, organizationId:'org', role:'member', teamId:'team', name:id, permissions:DEFAULT_PERMISSIONS_BY_ROLE.member });
const task = (owner, extra = {}) => ({
  id:'task',organizationId:'org',title:'Call buyer',createdBy:owner,originalAssignee:owner,assignedBy:owner,currentOwner:owner,chain:[owner],
  status:'CREATED',date:'2026-12-03',time:'10:00',reminder:true,repeat:'none',completions:{},...extra,
});
const context = (extra = {}) => ({
  users:[user('employee','manager'),user('manager')], tasks:[task('employee')], events:[], notifications:[],
  devices:[{id:'device',userId:'employee',endpoint:'https://web.push.apple.com/test',keys:keys(),createdAt:'2026-12-03T00:00:00Z'}],
  preferences:{employee:{...DEFAULT_SETTINGS,quietStart:'22:00',quietEnd:'07:00'}},...extra,
});

test('timezone-aware reminders, 10-min pre-due alarm, anytime 1/2 & 5 alerts, completion and capped follow-ups', () => {
  assert.equal(policy.zonedDeadline('2026-12-03','10:00','Asia/Kolkata'),Date.parse('2026-12-03T04:30:00Z'));
  const now=new Date('2026-12-03T04:31:00Z');
  assert.equal(policy.planPushJobs(context(),now).length,1);
  // 11 minutes prior -> no alarm yet; 10 minutes prior (09:50 IST = 04:20Z) -> pre10 alarm fires.
  assert.equal(policy.planPushJobs(context(),new Date('2026-12-03T04:19:00Z')).length,0);
  const preJobs=policy.planPushJobs(context(),new Date('2026-12-03T04:20:00Z'));
  assert.equal(preJobs.length,1);
  assert(preJobs[0].key.startsWith('pre10:'));
  assert.equal(preJobs[0].channelId,'sigma_alarms');
  assert.equal(policy.planPushJobs(context({tasks:[task('employee',{status:'COMPLETED'})]}),new Date('2026-12-03T04:20:00Z')).length,0);
  assert.equal(policy.planPushJobs(context({tasks:[task('employee',{status:'COMPLETED'})]}),now).length,0);
  assert.equal(policy.planPushJobs(context({tasks:[task('employee',{status:'CANCELLED'})]}),now).length,0);
  assert.equal(policy.planPushJobs(context({preferences:{employee:{...DEFAULT_SETTINGS,taskReminders:false}}}),now).length,0);
  const quiet=context({tasks:[task('employee',{time:'23:00'})]});
  assert.equal(policy.planPushJobs(quiet,new Date('2026-12-03T17:31:00Z')).length,0);
  const first=policy.planPushJobs(context(),now)[0];
  const follow=policy.planPushJobs(context(),new Date('2026-12-03T05:01:00Z'))[0];
  const last=policy.planPushJobs(context(),new Date('2026-12-03T05:31:00Z'))[0];
  assert.notEqual(first.key,follow.key);
  assert.notEqual(follow.key,last.key);
  assert.equal(policy.planPushJobs(context(),new Date('2026-12-03T06:31:00Z'))[0].key,last.key);
  assert.equal(policy.planPushJobs(context(),new Date('2026-12-03T08:31:00Z')).length,0);
  const recurring=context({tasks:[task('employee',{repeat:'daily'})],events:[{taskId:'task',eventType:'COMPLETED',metadata:{dateKey:'2026-12-03'},createdAt:now.toISOString()}]});
  assert.equal(policy.planPushJobs(recurring,now).length,0);
  recurring.events.push({taskId:'task',eventType:'IN_PROGRESS',metadata:{dateKey:'2026-12-03'},createdAt:'2026-12-03T04:31:01Z'});
  assert.equal(policy.planPushJobs(recurring,new Date('2026-12-03T04:32:00Z')).length,1);

  // Anytime-of-day tasks (no time) ring around 1/2 (13:30 IST = 08:00Z) and later at 5 (17:00 IST = 11:30Z), never if completed.
  const anytime=task('employee',{time:undefined,reminder:false});
  assert.equal(policy.planPushJobs(context({tasks:[anytime]}),new Date('2026-12-03T07:59:00Z')).length,0);
  const pm1=policy.planPushJobs(context({tasks:[anytime]}),new Date('2026-12-03T08:05:00Z'));
  assert.equal(pm1.length,1);
  assert(pm1[0].key.startsWith('anytime:pm1:'));
  const pm5=policy.planPushJobs(context({tasks:[anytime]}),new Date('2026-12-03T11:35:00Z'));
  assert.equal(pm5.length,1);
  assert(pm5[0].key.startsWith('anytime:pm5:'));
  assert.equal(policy.planPushJobs(context({tasks:[task('employee',{time:undefined,reminder:false,status:'COMPLETED'})]}),new Date('2026-12-03T08:05:00Z')).length,0);
  assert.equal(policy.planPushJobs(context({tasks:[task('employee',{time:undefined,reminder:false,status:'COMPLETED'})]}),new Date('2026-12-03T11:35:00Z')).length,0);
});

test('client alarm planner triggers 10 min before timed tasks, at 1/2 & 5 for anytime tasks, and stops when completed', () => {
  const mkTask=(extra)=>({
    ...task('employee',{date:'2026-12-03',time:'10:00',reminder:true,reminded:{},snoozed:{},followUps:{},...extra}),
  });
  const baseInput=(list,when)=>({
    tasks:list, settings:{...DEFAULT_SETTINGS,quietStart:'22:00',quietEnd:'07:00'},
    meta:{...DEFAULT_META,onboardingComplete:true}, currentUserId:'employee', now:when, permission:'granted',
  });
  const t1=mkTask({});
  // Local 09:49 -> no alarm; 09:50 -> 10-min pre-due alarm fires once.
  assert.equal(reminders.planNotifications(baseInput([t1],new Date('2026-12-03T09:49:00'))).jobs.length,0);
  const preRes=reminders.planNotifications(baseInput([t1],new Date('2026-12-03T09:50:00')));
  assert.equal(preRes.jobs.length,1);
  assert.equal(preRes.jobs[0].slot,'pre10');
  assert.equal(reminders.planNotifications(baseInput(preRes.tasks,new Date('2026-12-03T09:55:00'))).jobs.length,0);
  // Completed timed task does not ring at 09:50.
  assert.equal(reminders.planNotifications(baseInput([mkTask({status:'COMPLETED'})],new Date('2026-12-03T09:50:00'))).jobs.length,0);

  // Anytime task rings once around 1:30 PM and once at 5:00 PM, never when completed.
  const any=mkTask({time:undefined,reminder:false});
  assert.equal(reminders.planNotifications(baseInput([any],new Date('2026-12-03T13:29:00'))).jobs.length,0);
  const r1=reminders.planNotifications(baseInput([any],new Date('2026-12-03T13:35:00')));
  assert.equal(r1.jobs.length,1);
  assert.equal(r1.jobs[0].slot,'pm1');
  assert.equal(reminders.planNotifications(baseInput(r1.tasks,new Date('2026-12-03T14:00:00'))).jobs.length,0);
  const r5=reminders.planNotifications(baseInput(r1.tasks,new Date('2026-12-03T17:05:00')));
  assert.equal(r5.jobs.length,1);
  assert.equal(r5.jobs[0].slot,'pm5');
  assert.equal(reminders.planNotifications(baseInput(r5.tasks,new Date('2026-12-03T17:30:00'))).jobs.length,0);
  assert.equal(reminders.planNotifications(baseInput([mkTask({time:undefined,reminder:false,status:'COMPLETED'})],new Date('2026-12-03T17:05:00'))).jobs.length,0);
});

test('notifications preserve hierarchy privacy and discard stale assignment alerts', () => {
  const now=new Date('2026-12-03T04:31:00Z');
  const notification={id:'notice',organizationId:'org',userId:'employee',taskId:'task',kind:'comment',title:'Private manager title',body:'private',read:false,createdAt:now.toISOString()};
  const hidden=task('manager',{createdBy:'employee',originalAssignee:'employee',assignedBy:'employee',chain:['employee','manager']});
  assert.equal(policy.planPushJobs(context({tasks:[hidden],notifications:[notification]}),now).length,0);
  assert.equal(policy.planPushJobs(context({tasks:[task('manager')],notifications:[{...notification,kind:'assigned'}]}),now).length,0);
  const visible=policy.planPushJobs(context({notifications:[{...notification,title:'New task',kind:'assigned'}]}),now);
  assert(visible.some((job)=>job.key==='inbox:notice'));
  assert.equal(policy.planPushJobs(context({tasks:[task('employee',{status:'COMPLETED'})],notifications:[{...notification,kind:'assigned'}]}),now).length,0);
  assert(!policy.planPushJobs(context({notifications:[{...notification,read:true}]}),now).some((job)=>job.key==='inbox:notice'));
  assert(!policy.planPushJobs(context({notifications:[{...notification,createdAt:'2026-12-01T00:00:00Z'}]}),now).some((job)=>job.key==='inbox:notice'));
});

test('subscription validation rejects internal hosts, lookalike hosts and invalid keys', () => {
  for (const endpoint of ['http://web.push.apple.com/test','https://127.0.0.1/test','https://web.push.apple.com.evil.test/test','https://user:pass@web.push.apple.com/test','https://web.push.apple.com:8443/test']) {
    assert.throws(()=>policy.validatePushDevice(endpoint,keys()));
  }
  assert.throws(()=>policy.validatePushDevice('https://fcm.googleapis.com/test',{auth:'bad',p256dh:'bad'}));
  assert.equal(policy.validatePushDevice('https://web.push.apple.com/test',keys()).endpoint,'https://web.push.apple.com/test');
});

test('device binding, atomic deduplication, failure retry and expired device cleanup', async () => {
  const vapid=await import('web-push');
  const pair=vapid.generateVAPIDKeys();
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY=pair.publicKey; process.env.VAPID_PRIVATE_KEY=pair.privateKey; process.env.VAPID_SUBJECT='mailto:notifications@example.test';
  assert(push.pushConfiguration());
  const account=await service.registerAccount({name:'Push Admin',email:'admin@push.example',password:'password-test-123',organizationName:'Push Test'});
  const session=verifySessionToken(account.token);
  const deviceKeys=keys();
  const endpoint='https://web.push.apple.com/test-device';
  await service.savePushSubscription(session,{endpoint,keys:deviceKeys});
  const now=new Date();
  await mutateLocalDb((db)=>{
    db.preferences[session.userId]={...DEFAULT_SETTINGS,quietStart:'00:00',quietEnd:'00:00'};
    db.notifications.push({id:'push-notice',organizationId:session.organizationId,userId:session.userId,kind:'assigned',title:'New task',body:'Test payload',read:false,createdAt:now.toISOString()});
  });
  let sent=0;
  const sender=async(device,payload,options)=>{
    const data=JSON.parse(payload); assert.equal(data.userId,session.userId); assert.equal(options.TTL,3600);
    // Verify real Web Push encryption/VAPID request generation without network delivery.
    const request=vapid.generateRequestDetails({endpoint:device.endpoint,keys:device.keys},payload,options);
    assert(request.body.length>0); assert(request.headers.Authorization || request.headers.authorization);
    sent++;
  };
  const result=await push.dispatchPush(session.organizationId,sender);
  assert.equal(result.sent,1);
  await Promise.all([push.dispatchPush(session.organizationId,sender),push.dispatchPush(session.organizationId,sender)]);
  assert.equal(sent,1);
  const device=(await store.loadPushContext(session.organizationId)).devices[0];
  const claims=await Promise.all([store.claimPush(device,'concurrent'),store.claimPush(device,'concurrent')]);
  assert.equal(claims.filter(Boolean).length,1);
  await mutateLocalDb((db)=>{
    db.notifications.push({id:'retry-notice',organizationId:session.organizationId,userId:session.userId,kind:'comment',title:'Retry',body:'Retry payload',read:false,createdAt:new Date().toISOString()});
  });
  const failed=await push.dispatchPush(session.organizationId,async()=>{throw Object.assign(new Error('temporary'),{statusCode:503});});
  assert.equal(failed.failed,1);
  await mutateLocalDb((db)=>{ for(const delivery of Object.values(db.pushDeliveries||{})) if(delivery.status==='failed') delivery.leaseUntil=0; });
  const retried=await push.dispatchPush(session.organizationId,sender);
  assert.equal(retried.sent,1);
  // Completed notification reaches the assigner cleanly when another teammate completes the task.
  await mutateLocalDb((db) => {
    db.preferences[session.userId] = { ...DEFAULT_SETTINGS, quietStart: '00:00', quietEnd: '00:00' };
  });
  const assignee = await service.adminUpsertOrgMember(session, {
    name: 'Worker Bee', email: 'worker@push.example', password: 'password-test-123',
    role: 'member', jobTitle: 'Associate', department: 'Ops', teamId: account.user.teamId || null, managerId: account.user.id,
  });
  const assignedTask = await service.createTaskForSession(session, {
    title: 'Close vendor invoice', date: new Date().toISOString().slice(0, 10),
    priority: 'high', repeat: 'none', reminder: false, assignTo: assignee.id,
  });
  const assigneeSession = verifySessionToken((await service.loginWithEmail(assignee.id, 'password-test-123')).token);
  await service.performTaskActionForSession(assigneeSession, assignedTask.task.id, { action: 'COMPLETE' });
  const adminSnap = await service.getWorkspaceSnapshot(session);
  assert(adminSnap.notifications.some((n) => n.taskId === assignedTask.task.id && n.kind === 'completed' && n.userId === account.user.id));
  const completedPush = await push.dispatchPush(session.organizationId, sender);
  assert.equal(completedPush.sent, 1);

  const stranger=await service.registerAccount({name:'Other Admin',email:'other@push.example',password:'password-test-123',organizationName:'Other Push'});
  await store.removePushDevice(endpoint,stranger.user.id);
  assert.equal((await store.loadPushContext(session.organizationId)).devices.length,1);
  await mutateLocalDb((db)=>{db.notifications.push({id:'gone-notice',organizationId:session.organizationId,userId:session.userId,kind:'comment',title:'Expired',body:'Expired',read:false,createdAt:new Date().toISOString()});});
  const expired=await push.dispatchPush(session.organizationId,async()=>{throw Object.assign(new Error('gone'),{statusCode:410});});
  assert.equal(expired.expired,1);
  assert.equal((await store.loadPushContext(session.organizationId)).devices.length,0);
  // Subscribing as a new account rebinds, rather than duplicates, a browser endpoint.
  await service.savePushSubscription(session,{endpoint,keys:deviceKeys});
  await service.savePushSubscription(verifySessionToken(stranger.token),{endpoint,keys:deviceKeys});
  assert.equal((await readLocalDb()).pushSubscriptions.filter((item)=>item.endpoint===endpoint).length,1);
  assert.equal((await store.loadPushContext(session.organizationId)).devices.length,0);
});

test('service worker hides stale-account text and disallows off-site notification links', async () => {
  const listeners={}; const shown=[];
  const self={location:{origin:'https://sigma.example.test'},addEventListener:(name,handler)=>{listeners[name]=handler;},registration:{showNotification:async(title,options)=>{shown.push({title,...options});}}};
  const scope=vm.createContext({self,URL,console,Set,Map,Promise});
  vm.runInContext(fs.readFileSync(path.join(root,'public/sw.js'),'utf8'),scope);
  vm.runInContext("pushBinding = async () => 'current-user';",scope);
  async function deliver(payload) { let completion; listeners.push({data:{json:()=>payload},waitUntil:(promise)=>{completion=promise;}}); await completion; return shown.at(-1); }
  const stale=await deliver({userId:'old-user',title:'Secret buyer',body:'Private note',url:'/?task=secret'});
  assert.equal(stale.title,'SIGMA'); assert(!stale.body.includes('Private')); assert.equal(stale.data.url,'/');
  const current=await deliver({userId:'current-user',title:'Your task',body:'Due now',url:'/?task=visible'});
  assert.equal(current.title,'Your task'); assert.equal(current.data.url,'/?task=visible');
  const malicious=await deliver({userId:'current-user',title:'Your task',url:'https://evil.example/'});
  assert.equal(malicious.data.url,'/');
});


test('scheduler endpoints fail closed without a secret or with the wrong bearer', () => {
  const { requireCron }=require('../src/server/cronAuth.ts');
  const saved=process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  assert.throws(()=>requireCron({headers:new Headers()}),(error)=>error.status===503);
  process.env.CRON_SECRET='scheduler-test-secret';
  assert.throws(()=>requireCron({headers:new Headers({authorization:'Bearer wrong'})}),(error)=>error.status===401);
  assert.doesNotThrow(()=>requireCron({headers:new Headers({authorization:'Bearer scheduler-test-secret'})}));
  if(saved===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=saved;
});

test('native Android FCM token validation, configuration, dispatch, and expiry cleanup', async () => {
  assert.throws(() => policy.validateFcmDevice('short'));
  assert.throws(() => policy.validateFcmDevice('https://bad.token/with/slashes'));
  const fcmToken = 'fcmTestTokenValue_1234567890:APA91bExampleDeviceRegistration';
  assert.deepEqual(policy.validateFcmDevice(fcmToken), {
    endpoint: `fcm:${fcmToken}`,
    deviceToken: fcmToken,
  });

  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  const savedJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: 'sigma-test-project',
    client_email: 'firebase-adminsdk@sigma-test-project.iam.gserviceaccount.com',
    private_key: privateKey,
  });
  const parsed = push.fcmConfiguration();
  assert.equal(parsed?.projectId, 'sigma-test-project');

  const account = await service.registerAccount({
    name: 'Android Admin',
    email: 'android-fcm@push.example',
    password: 'password-test-123',
    organizationName: 'Android FCM Push Org',
  });
  const session = verifySessionToken(account.token);
  await service.savePushSubscription(session, { platform: 'android', deviceToken: fcmToken });

  const now = new Date();
  await mutateLocalDb((db) => {
    db.preferences[session.userId] = { ...DEFAULT_SETTINGS, quietStart: '00:00', quietEnd: '00:00' };
    db.notifications.push({
      id: 'fcm-notice-1',
      organizationId: session.organizationId,
      userId: session.userId,
      kind: 'assigned',
      title: 'Android Task Alert',
      body: 'Delivered over FCM',
      read: false,
      createdAt: now.toISOString(),
    });
  });

  const savedFetch = global.fetch;
  let oauthCalls = 0;
  let fcmPayload = null;
  try {
    global.fetch = async (url, init) => {
      if (String(url).includes('oauth2.googleapis.com/token')) {
        oauthCalls++;
        return Response.json({ access_token: 'mock-fcm-access-token', expires_in: 3600 });
      }
      if (String(url).includes('fcm.googleapis.com/v1/projects/sigma-test-project/messages:send')) {
        fcmPayload = JSON.parse(init.body);
        return Response.json({ name: 'projects/sigma-test-project/messages/0:1' });
      }
      throw new Error('Unexpected fetch URL: ' + url);
    };

    const delivered = await push.dispatchPush(session.organizationId);
    assert.equal(delivered.sent, 1);
    assert.equal(oauthCalls, 1);
    assert.equal(fcmPayload.message.token, fcmToken);
    assert.equal(fcmPayload.message.notification.title, 'Android Task Alert');
    assert.equal(fcmPayload.message.android.notification.channel_id, 'sigma_alarms');
    assert.equal(fcmPayload.message.android.notification.sound, 'sigma_alarm');

    await mutateLocalDb((db) => {
      db.notifications.push({
        id: 'fcm-notice-unreg',
        organizationId: session.organizationId,
        userId: session.userId,
        kind: 'comment',
        title: 'Expired Device',
        body: 'Should prune token',
        read: false,
        createdAt: new Date().toISOString(),
      });
    });

    global.fetch = async () => Response.json({
      error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] },
    }, { status: 404 });

    const expired = await push.dispatchPush(session.organizationId);
    assert.equal(expired.expired, 1);
    assert.equal((await store.loadPushContext(session.organizationId)).devices.length, 0);
  } finally {
    global.fetch = savedFetch;
    if (savedJson === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = savedJson;
  }
});
