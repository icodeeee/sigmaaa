const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const resolve = Module._resolveFilename;
Module._resolveFilename = function(request, ...args) {
  return resolve.call(this, request.startsWith('@/') ? path.join(root, 'src', request.slice(2)) : request, ...args);
};
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText, filename);
const originalFetch = global.fetch;
after(() => { global.fetch = originalFetch; });
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-public-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = '  sb_secret_test-key  ';
const store = require('../src/server/supabaseStore.ts');
const health = require('../src/app/api/health/route.ts');

test('secret API keys are trimmed and never used as JWT bearer tokens', async () => {
  global.fetch = async (url, init) => {
    assert.equal(init.headers.apikey, 'sb_secret_test-key');
    assert.equal(init.headers.Authorization, undefined);
    assert.equal(init.cache, 'no-store');
    assert.ok(init.signal);
    return Response.json([]);
  };
  await store.supabaseRest('users?select=id&limit=0');
});

test('health fails when configured database credentials are rejected', async () => {
  global.fetch = async () => Response.json({ message: 'Invalid API key', privateDetail: 'must not leak' }, { status: 401 });
  const response = await health.GET();
  assert.equal(response.status, 503);
  const data = await response.json();
  assert.equal(data.ok, false);
  assert.equal(data.supabaseConfigured, true);
  assert.equal(data.databaseConnected, false);
  assert.equal(data.backgroundPush, false);
  await assert.rejects(store.supabaseRest('users'), (error) => error.status === 503 && error.code === 'DATABASE_UNAVAILABLE' && !error.message.includes('must not leak'));
});

test('health checks database connectivity without retrieving employee records', async () => {
  global.fetch = async (url) => {
    assert.equal(url, 'https://example.supabase.co/rest/v1/users?select=id&limit=0');
    return Response.json([]);
  };
  const response = await health.GET();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).databaseConnected, true);
});

test('wrong employee passwords return a useful 401 instead of a server error', async () => {
  global.fetch = async () => Response.json({ error_code: 'invalid_credentials', error_description: 'Invalid login credentials' }, { status: 400 });
  await assert.rejects(store.supabaseAuthSignIn('employee@example.com', 'wrong'), (error) => error.status === 401 && error.code === 'INVALID_CREDENTIALS');
});
