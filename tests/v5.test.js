'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const crypto = require('crypto');
const { makeFake } = require('./fake-supabase');

process.env.SUPABASE_URL = 'http://x'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'; process.env.GROQ_API_KEY = 'gk';
let fake = makeFake();
const sbPath = require.resolve('@supabase/supabase-js');
require.cache[sbPath] = { id: sbPath, filename: sbPath, loaded: true, exports: { createClient: function () { return { from: function (a) { return fake.client.from(a); }, rpc: function (a, b) { return fake.client.rpc(a, b); }, auth: { admin: { deleteUser: function (i) { return fake.client.auth.admin.deleteUser(i); } }, getUser: function (t) { return fake.client.auth.getUser(t); } } }; } } };
const F = path.join(__dirname, '..', 'netlify', 'functions');
const models = require(F + '/_models');
const shareCase = require(F + '/share-case').handler;
const shared = require(F + '/shared').handler;
const account = require(F + '/account').handler;
const caps = require(F + '/capabilities').handler;

const INT = '11111111-1111-4111-8111-111111111111';
const APPR = '22222222-2222-4222-8222-222222222222';
const SHARE_WORDS = 'Approved sharing a read-only link to this case for 7 days';
const post = function (h, body, token) { return h({ httpMethod: 'POST', headers: { authorization: 'Bearer ' + (token || 'good'), origin: 'https://site.test', host: 'site.test' }, body: JSON.stringify(body) }).then(function (r) { return { status: r.statusCode, body: JSON.parse(r.body), headers: r.headers }; }); };
const get = function (h, qs, token) { return h({ httpMethod: 'GET', headers: token ? { authorization: 'Bearer ' + token } : {}, queryStringParameters: qs || {} }).then(function (r) { return { status: r.statusCode, body: JSON.parse(r.body), headers: r.headers }; }); };
function seed(over) {
  fake = makeFake({
    intentions: [{ id: INT, user_id: 'user-1', team_id: null, intention: 'Which bank first?', domain: 'business', created_at: '2026-10-01T00:00:00Z',
      understanding: { context: 'PRIVATE CONTEXT', objective: 'x' },
      recommendation: { headline: 'Start with one bank', confidence: 100, reasoning: ['r'], evidence: ['e'], risks: ['k'], alternatives: ['a'], secretField: 'LEAK' },
      consequence: { expected: 'ok', risks: 'low', riskLevel: 'low', alternatives: 'ALT', unknowns: 'U', permission: 'P' },
      comparison: { certainty: 'medium', tradeoff: 't', leading: 'A', options: [{ name: 'A', summary: 's', assumptions: ['x'], pros: ['p'], cons: ['c'], consequence: 'q', reversibility: 'easy', effort: 'low', confidence: 99 }] } }],
    permission_ledger: [{ id: APPR, user_id: 'user-1', intention_id: INT, action: 'granted', stage: 'Approval', permission: SHARE_WORDS, created_at: new Date().toISOString(), hash: 'h0', prev_hash: 'genesis' }],
    goals: [{ id: 'g1', user_id: 'user-1', title: 'PRIVATE GOAL' }],
    case_shares: [],
  });
  if (over) over(fake.tables);
}

// ---------- model health and adaptive routing ----------
function stat(id, ok, n) { const a = []; for (let i = 0; i < n; i++) a.push({ model_id: id, task: 't', ok: ok, ms: 100, created_at: new Date().toISOString() }); return a; }

test('router: a model failing at least half the time (4+ attempts) is tried after healthy ones; never removed', function () {
  const p0 = models.plan('recommend');
  const first = p0.candidates[0].id;
  const health = {}; health[first] = { attempts: 6, failures: 5, avgMs: 0 };
  const p1 = models.plan('recommend', health);
  assert.notEqual(p1.candidates[0].id, first);
  assert.ok(p1.candidates.some(function (c) { return c.id === first; }));
  assert.deepEqual(p1.demoted, [first]);
  const few = {}; few[first] = { attempts: 3, failures: 3, avgMs: 0 };
  assert.equal(models.plan('recommend', few).candidates[0].id, first, 'too little evidence to demote');
  const fine = {}; fine[first] = { attempts: 10, failures: 2, avgMs: 0 };
  assert.equal(models.plan('recommend', fine).candidates[0].id, first);
});

test('router: records every attempt, and demotes after real failures through callRouted', async function () {
  seed(); models.resetHealthCache();
  const first = models.plan('recommend').candidates[0];
  const calls = [];
  global.fetch = async function (url, opts) {
    const body = JSON.parse(opts.body); calls.push(body.model);
    if (body.model === first.model) return { ok: false, status: 503, text: async function () { return 'down'; } };
    return { ok: true, status: 200, json: async function () { return { choices: [{ message: { content: '{"a":1}' } }] }; } };
  };
  const sb = require(F + '/_common').getSupabaseAdmin();
  const r = await models.callRouted('p', 50, 'recommend', { systemPrompt: 's', sb: sb, validate: JSON.parse });
  assert.equal(r.route.fallbackUsed, true);
  const rows = fake.tables.model_stats;
  assert.equal(rows.length, 2);
  assert.equal(rows.filter(function (x) { return !x.ok; })[0].failure, 'provider_error');
  assert.ok(!JSON.stringify(rows).includes('"p"'), 'no prompt text stored');
  // push the first model over the line, then it is demoted in the next route
  fake.tables.model_stats = fake.tables.model_stats.concat(stat(first.id, false, 5)); models.resetHealthCache();
  calls.length = 0;
  const r2 = await models.callRouted('p', 50, 'recommend', { systemPrompt: 's', sb: sb, validate: JSON.parse });
  assert.notEqual(calls[0], first.model, 'struggling model is no longer first');
  assert.deepEqual(r2.route.demoted, [first.id]);
});

test('router: telemetry failure never breaks an answer', async function () {
  models.resetHealthCache();
  global.fetch = async function () { return { ok: true, status: 200, json: async function () { return { choices: [{ message: { content: '{"a":1}' } }] }; } }; };
  const broken = { rpc: function () { throw new Error('db down'); }, from: function () { throw new Error('db down'); } };
  const r = await models.callRouted('p', 50, 'learn', { systemPrompt: 's', sb: broken, validate: JSON.parse });
  assert.equal(r.value.a, 1);
});

test('capabilities: shows model health and the share action', async function () {
  seed(function (t) { t.model_stats = stat('gpt-oss-120b', false, 6).concat(stat('gpt-oss-120b', true, 1)); }); models.resetHealthCache();
  const r = await get(caps, {}, 'good');
  assert.equal(r.status, 200);
  const m = r.body.models.find(function (x) { return x.id === 'gpt-oss-120b'; });
  assert.equal(m.health.attempts, 7); assert.equal(m.health.struggling, true);
  assert.ok(r.body.actions.some(function (a) { return a.id === 'share_case'; }));
});

// ---------- share links ----------
test('share: needs a confirmed email', async function () {
  seed();
  const r = await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR }, 'anon');
  assert.equal(r.status, 403); assert.equal(r.body.error, 'verify_email_required');
});

test('share: refuses missing, wrong, stale, foreign and email-worded approvals', async function () {
  seed();
  assert.equal((await post(shareCase, { action: 'create', intentionId: INT })).body.error, 'approval_required');
  seed(function (t) { t.permission_ledger[0].permission = 'Approved the recommended action'; });
  assert.equal((await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR })).body.error, 'approval_required');
  seed(function (t) { t.permission_ledger[0].stage = 'Action'; });
  assert.equal((await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR })).body.error, 'approval_required');
  seed(function (t) { t.permission_ledger[0].action = 'denied'; });
  assert.equal((await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR })).body.error, 'approval_required');
  seed(function (t) { t.permission_ledger[0].user_id = 'someone'; });
  assert.equal((await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR })).body.error, 'approval_required');
  seed(function (t) { t.permission_ledger[0].created_at = new Date(Date.now() - 31 * 60000).toISOString(); });
  assert.equal((await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR })).body.error, 'approval_expired');
  assert.equal(fake.tables.case_shares.length, 0);
});

test('share: success freezes only the allowed fields, stores only a hash, writes the ledger, single use', async function () {
  seed();
  const r = await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR });
  assert.equal(r.status, 200);
  const m = /^https:\/\/site\.test\/share\.html#t=([A-Za-z0-9_-]{20,64})$/.exec(r.body.url);
  assert.ok(m, 'secret travels in the fragment');
  const row = fake.tables.case_shares[0];
  assert.equal(row.token_hash, crypto.createHash('sha256').update(m[1]).digest('hex'));
  assert.ok(!JSON.stringify(row).includes(m[1]), 'token itself is never stored');
  const dump = JSON.stringify(row.snapshot);
  ['PRIVATE CONTEXT', 'LEAK', 'PRIVATE GOAL', 'ALT', 'user-1'].forEach(function (x) { assert.ok(!dump.includes(x), 'leaked ' + x); });
  assert.equal(row.snapshot.recommendation.confidence, 95, 'confidence capped');
  assert.equal(row.snapshot.comparison.options[0].confidence, 95);
  assert.ok(new Date(row.expires_at) - Date.now() > 6.9 * 86400000 && new Date(row.expires_at) - Date.now() < 7.1 * 86400000);
  assert.ok(fake.tables.permission_ledger.some(function (l) { return l.stage === 'Action' && /published a read-only case link/.test(l.permission); }));
  const again = await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR });
  assert.equal(again.status, 409); assert.equal(again.body.error, 'approval_used');
});

test('share: only the case owner can publish; cap of 5 active links', async function () {
  seed(function (t) { t.intentions[0].user_id = 'user-1'; });
  seed(function (t) { t.intentions[0].user_id = 'other'; t.intentions[0].team_id = null; });
  assert.equal((await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR })).status, 403);
  seed(function (t) { for (let i = 0; i < 5; i++) t.case_shares.push({ id: 's' + i, user_id: 'user-1', approval_id: 'a' + i, token_hash: 'h' + i, expires_at: new Date(Date.now() + 1e9).toISOString(), revoked_at: null }); });
  const r = await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR });
  assert.equal(r.status, 429); assert.equal(r.body.error, 'share_cap');
  seed(function (t) { for (let i = 0; i < 5; i++) t.case_shares.push({ id: 's' + i, user_id: 'user-1', approval_id: 'a' + i, token_hash: 'h' + i, expires_at: new Date(Date.now() + 1e9).toISOString(), revoked_at: i < 2 ? new Date().toISOString() : null }); });
  assert.equal((await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR })).status, 200, 'revoked links do not count');
});

test('shared: public read works, is no-store and noindex, and misses all look alike', async function () {
  seed();
  const c = await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR });
  const t = /#t=(.+)$/.exec(c.body.url)[1];
  const r = await get(shared, { t: t });
  assert.equal(r.status, 200); assert.equal(r.body.snapshot.recommendation.headline, 'Start with one bank');
  assert.match(r.headers['X-Robots-Tag'], /noindex/); assert.equal(r.headers['Cache-Control'], 'no-store');
  assert.equal(fake.tables.case_shares[0].views, 1);
  const bad = await get(shared, { t: 'A'.repeat(32) }); const short = await get(shared, { t: 'x' }); const none = await get(shared, {});
  [bad, short, none].forEach(function (x) { assert.equal(x.status, 404); assert.equal(x.body.error, 'not_found'); });
  assert.deepEqual(bad.body.message, short.body.message);
  fake.tables.case_shares[0].expires_at = new Date(Date.now() - 1000).toISOString();
  const exp = await get(shared, { t: t });
  assert.equal(exp.status, 404); assert.equal(exp.body.message, bad.body.message, 'expired looks like never existed');
});

test('share: revoke works for the owner only, takes effect at once, and is recorded', async function () {
  seed();
  const c = await post(shareCase, { action: 'create', intentionId: INT, approvalId: APPR });
  const t = /#t=(.+)$/.exec(c.body.url)[1];
  const foreign = await post(shareCase, { action: 'revoke', shareId: c.body.shareId }, 'anon');
  assert.equal(foreign.status, 403, 'anonymous cannot even call it');
  fake.tables.case_shares[0].user_id = 'someone-else';
  assert.equal((await post(shareCase, { action: 'revoke', shareId: c.body.shareId })).status, 404);
  fake.tables.case_shares[0].user_id = 'user-1';
  assert.equal((await post(shareCase, { action: 'revoke', shareId: c.body.shareId })).status, 200);
  assert.equal((await get(shared, { t: t })).status, 404);
  assert.ok(fake.tables.permission_ledger.some(function (l) { return l.action === 'revoked' && /Revoked a shared case link/.test(l.permission); }));
  assert.equal((await post(shareCase, { action: 'revoke', shareId: 'nope' })).status, 400);
});

test('shared: per-network limit stops hammering', async function () {
  seed();
  process.env.HOS_SHARE_VIEWS_PER_IP = '2';
  delete require.cache[require.resolve(F + '/shared')];
  const sh = require(F + '/shared').handler;
  const hit = function () { return sh({ httpMethod: 'GET', headers: { 'x-nf-client-connection-ip': '9.9.9.9' }, queryStringParameters: { t: 'B'.repeat(30) } }).then(function (r) { return r.statusCode; }); };
  assert.equal(await hit(), 404); assert.equal(await hit(), 404); assert.equal(await hit(), 429);
  delete process.env.HOS_SHARE_VIEWS_PER_IP;
});

test('account: export lists share links without secrets; erase removes them', async function () {
  seed(function (t) { t.case_shares.push({ id: 's1', user_id: 'user-1', intention_id: INT, title: 'T', token_hash: 'SECRETHASH', snapshot: { a: 1 }, created_at: 'x', expires_at: 'y', views: 3 }); });
  const e = await post(account, { action: 'export' });
  assert.equal(e.body.sharedLinks.length, 1);
  assert.ok(!JSON.stringify(e.body).includes('SECRETHASH'));
  const d = await post(account, { action: 'delete', confirm: 'DELETE' });
  assert.equal(d.status, 200);
  assert.equal(fake.tables.case_shares.length, 0);
});

// ---------- evaluation script ----------
test('eval script: scores valid JSON rate and latency per model, flags weak ones', async function () {
  const ev = require(path.join(__dirname, '..', 'scripts', 'eval-models.js'));
  assert.ok(ev.BUILTIN.length >= 12);
  let n = 0;
  global.fetch = async function (url, opts) {
    const model = JSON.parse(opts.body).model; n++;
    if (model === 'llama-3.1-8b-instant' && n % 2 === 0) return { ok: true, status: 200, json: async function () { return { choices: [{ message: { content: 'Sure! here you go, no json' } }] }; } };
    return { ok: true, status: 200, json: async function () { return { choices: [{ message: { content: '```json\n{"ok":true}\n```' } }] }; } };
  };
  const report = await ev.runEval({ prompts: ev.BUILTIN.slice(0, 4) });
  const strong = report.find(function (r) { return r.id === 'gpt-oss-120b'; }), weak = report.find(function (r) { return r.id === 'llama-3.1-8b'; });
  assert.equal(strong.validRate, 1);
  assert.ok(weak.validRate < 1 && weak.failures.every(function (f) { return /bad_json/.test(f); }));
  assert.match(ev.table(report), /GPT OSS 120B/);
  assert.throws(function () { ev.parseObject('[1,2]'); });
});
test('eval script: refuses to run with no model configured', async function () {
  const keep = process.env.GROQ_API_KEY; delete process.env.GROQ_API_KEY;
  const ev = require(path.join(__dirname, '..', 'scripts', 'eval-models.js'));
  await assert.rejects(ev.runEval({}), /No model is configured/);
  process.env.GROQ_API_KEY = keep;
});

// ---------- proof metrics and diagnose ----------
const { hashRow } = require(F + '/_ledger');
function chain(uid, n) {
  const rows = []; let prev = 'genesis';
  for (let i = 0; i < n; i++) {
    const r = { user_id: uid, intention_id: null, action: 'granted', stage: 'Approval', permission: 'p' + i, created_at: new Date(Date.UTC(2026, 9, 1, 10, i)).toISOString(), prev_hash: prev };
    r.hash = hashRow(r); prev = r.hash; rows.push(r);
  }
  return rows;
}
test('metrics: public, aggregate only, ledger intact', async function () {
  seed(function (t) { t.permission_ledger = chain('u1', 4).concat(chain('u2', 3)); });
  delete require.cache[require.resolve(F + '/metrics')];
  const h = require(F + '/metrics').handler;
  const r = await get(h, {});
  assert.equal(r.status, 200);
  assert.equal(r.body.database, true); assert.equal(r.body.counts.workspaces, 3);
  assert.equal(r.body.ledger.entriesChecked, 7); assert.equal(r.body.ledger.chains, 2); assert.equal(r.body.ledger.intact, true);
  const dump = JSON.stringify(r.body);
  ['u1', 'u2', 'permission', 'p0', 'gk', 'SUPABASE'].forEach(function (x) { assert.ok(!dump.includes(x), 'leaked ' + x); });
  assert.equal(r.headers['Cache-Control'], 'no-store');
});
test('metrics: detects an edited entry and a deleted middle entry', function () {
  const { checkChains } = require(F + '/metrics');
  const ok = chain('u1', 5); assert.equal(checkChains(ok).intact, true);
  const edited = chain('u1', 5); edited[2].permission = 'changed'; const e = checkChains(edited);
  assert.equal(e.intact, false); assert.ok(e.hashMismatches >= 1);
  const gone = chain('u1', 5); gone.splice(2, 1); const g = checkChains(gone);
  assert.equal(g.intact, false); assert.ok(g.brokenLinks >= 1);
});
test('diagnose: invisible without the admin token; tells the operator what is missing with it', async function () {
  seed();
  delete require.cache[require.resolve(F + '/diagnose')];
  const h = require(F + '/diagnose').handler;
  const call = function (tok) { return h({ httpMethod: 'GET', headers: tok ? { 'x-admin-token': tok } : {}, queryStringParameters: {} }).then(function (r) { return { status: r.statusCode, body: JSON.parse(r.body) }; }); };
  delete process.env.HOS_ADMIN_TOKEN;
  assert.equal((await call('anything')).status, 404);
  process.env.HOS_ADMIN_TOKEN = 'a-long-secret-token-1234';
  assert.equal((await call()).status, 404); assert.equal((await call('wrong-token-wrong-tok')).status, 404);
  const r = await call('a-long-secret-token-1234');
  assert.equal(r.status, 200); assert.ok(Array.isArray(r.body.tables) && Array.isArray(r.body.functions));
  assert.ok(!JSON.stringify(r.body).includes('a-long-secret-token-1234') && !JSON.stringify(r.body).includes('"gk"'));
  delete process.env.HOS_ADMIN_TOKEN;
});
