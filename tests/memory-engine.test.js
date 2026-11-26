'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { makeFake } = require('./fake-supabase');
process.env.SUPABASE_URL = 'http://x'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'; process.env.GROQ_API_KEY = 'gk';
let fake = makeFake();
const sbPath = require.resolve('@supabase/supabase-js');
require.cache[sbPath] = { id: sbPath, filename: sbPath, loaded: true, exports: { createClient: function () { return { from: function (a) { return fake.client.from(a); }, rpc: function (a, b) { return fake.client.rpc(a, b); }, auth: { getUser: async function (t) { return t === 'good' ? { data: { user: { id: 'user-1', email: 'me@x.com' } }, error: null } : t === 'other' ? { data: { user: { id: 'user-2', email: 'o@x.com' } }, error: null } : { data: { user: null }, error: { message: 'bad' } }; } } }; } } };
const F = path.join(__dirname, '..', 'netlify', 'functions');
const engine = require(F + '/memory-engine');
const mem = require(F + '/_memory');
const h = engine.handler;
const post = function (body, token) { return h({ httpMethod: 'POST', headers: { authorization: 'Bearer ' + (token || 'good') }, body: JSON.stringify(body) }).then(function (r) { return { status: r.statusCode, body: JSON.parse(r.body) }; }); };
function seed(items) { fake = makeFake({ memory_items: items || [], intention_events: [] }); }
const base = function (o) { return Object.assign({ id: 'm1', user_id: 'user-1', text: 'I prefer concise reports.', why: 'told directly', source: 'added by you', scope: null, not_for: [], status: 'approved', created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', history: [] }, o || {}); };

test('memory: adding a new memory saves it with source, dates, scope and history', async function () {
  seed();
  const r = await post({ action: 'add', text: 'I like the weekly review on Fridays.' });
  assert.equal(r.status, 200); assert.equal(r.body.saved.source, 'added by you'); assert.equal(r.body.saved.status, 'approved');
  assert.ok(r.body.saved.created_at && r.body.saved.updated_at); assert.equal(r.body.saved.history[0].change, 'created');
  assert.equal(fake.tables.memory_items.length, 1);
});
test('memory: a conflicting memory is shown with its source and date and is NOT saved until the person decides', async function () {
  seed([base()]);
  const r = await post({ action: 'add', text: 'I prefer detailed reports.' });
  assert.equal(r.body.needsDecision, true); assert.equal(r.body.conflicts[0].text, 'I prefer concise reports.'); assert.equal(r.body.conflicts[0].source, 'added by you'); assert.ok(r.body.conflicts[0].created_at);
  assert.equal(fake.tables.memory_items.length, 1, 'nothing saved silently');
  const f = await post({ action: 'add', text: 'I prefer detailed reports.', force: true });
  assert.equal(f.body.saved.text, 'I prefer detailed reports.'); assert.equal(fake.tables.memory_items.length, 2);
});
test('memory: an exact duplicate is flagged', async function () {
  seed([base()]);
  const r = await post({ action: 'add', text: 'I prefer concise reports.' });
  assert.equal(r.body.conflicts[0].kind, 'duplicate');
});
test('memory: a scoped correction keeps the old text, marks it not-for that context and keeps history', async function () {
  seed([base()]);
  const r = await post({ action: 'correct', id: 'm1', text: 'For investor reports, I prefer detailed explanations.', scope: 'investor reports' });
  assert.equal(r.status, 200);
  const old = fake.tables.memory_items.find(function (m) { return m.id === 'm1'; });
  assert.equal(old.text, 'I prefer concise reports.'); assert.deepEqual(old.not_for, ['investor reports']); assert.equal(old.status, 'approved');
  assert.match(old.history[0].change, /corrected for "investor reports"/); assert.equal(old.history[0].corrected_text, 'For investor reports, I prefer detailed explanations.');
  assert.equal(r.body.corrected.scope, 'investor reports'); assert.equal(r.body.corrected.history[0].previous_text, 'I prefer concise reports.');
  assert.equal(r.body.corrected.source, 'correction by you');
});
test('memory: retrieval uses the corrected preference for investor reports and not the outdated one, and the reverse for a short summary', async function () {
  seed([base()]);
  await post({ action: 'correct', id: 'm1', text: 'For investor reports, I prefer detailed explanations.', scope: 'investor reports' });
  const fresh = JSON.parse(JSON.stringify(fake.tables.memory_items));
  seed(fresh);
  const a = await mem.retrieveContext(fake.client, 'user-1', 'Write an investor report for the third quarter', {});
  assert.deepEqual(a.lessons.map(function (l) { return l.body; }), ['For investor reports, I prefer detailed explanations.']);
  assert.doesNotMatch(mem.promptBlock(a), /concise/);
  const b = await mem.retrieveContext(fake.client, 'user-1', 'Give me a short summary of this report', {});
  assert.deepEqual(b.lessons.map(function (l) { return l.body; }), ['I prefer concise reports.']);
  assert.doesNotMatch(mem.promptBlock(b), /investor/);
});
test('memory: a correction with no scope replaces the old memory everywhere and it is never used again', async function () {
  seed([base()]);
  await post({ action: 'correct', id: 'm1', text: 'I prefer one page reports.' });
  assert.equal(fake.tables.memory_items.find(function (m) { return m.id === 'm1'; }).status, 'superseded');
  const r = await mem.retrieveContext(fake.client, 'user-1', 'write the weekly reports', {});
  assert.deepEqual(r.lessons.map(function (l) { return l.body; }), ['I prefer one page reports.']);
});
test('memory: editing keeps the previous wording in history and updates the date', async function () {
  seed([base()]);
  const r = await post({ action: 'edit', id: 'm1', text: 'I prefer short reports.' });
  const m = fake.tables.memory_items[0];
  assert.equal(m.text, 'I prefer short reports.'); assert.equal(m.history[0].previous_text, 'I prefer concise reports.'); assert.notEqual(m.updated_at, '2026-11-01T00:00:00Z'); assert.equal(r.status, 200);
});
test('memory: one person cannot correct or edit another person\'s memory', async function () {
  seed([base()]);
  const a = await post({ action: 'correct', id: 'm1', text: 'x y z', scope: '' }, 'other');
  const b = await post({ action: 'edit', id: 'm1', text: 'hacked' }, 'other');
  assert.equal(a.status, 404); assert.equal(b.status, 404);
  assert.equal(fake.tables.memory_items[0].text, 'I prefer concise reports.');
  const l = await post({ action: 'list' }, 'other'); assert.equal(l.body.items.length, 0);
});
test('memory: if saving the correction fails nothing is changed', async function () {
  seed([base()]);
  fake.failures['memory_items.insert'] = { message: 'db down' };
  const r = await post({ action: 'correct', id: 'm1', text: 'For investor reports, I prefer detailed explanations.', scope: 'investor reports' });
  assert.equal(r.status, 500); assert.match(r.body.message, /Nothing was changed/);
  assert.deepEqual(fake.tables.memory_items[0].not_for, []);
});
test('memory: preview explains for each memory whether it is allowed for a request', async function () {
  seed([base({ not_for: ['investor reports'] }), base({ id: 'm2', text: 'For investor reports, I prefer detailed explanations.', scope: 'investor reports' })]);
  const r = await post({ action: 'preview', query: 'Write an investor report' });
  const byId = {}; r.body.items.forEach(function (i) { byId[i.id] = i; });
  assert.equal(byId.m1.used, false); assert.match(byId.m1.reason, /corrected for/); assert.equal(byId.m2.used, true);
});
test('memory: the dedicated demonstration passes both acceptance checks and states its limits', async function () {
  const r = await post({ action: 'demo' });
  assert.equal(r.body.verdict.investorReportUsesUpdatedPreference, true); assert.equal(r.body.verdict.summaryAvoidsInvestorPreference, true);
  assert.equal(r.body.calledAModel, false); assert.equal(r.body.fictional, true); assert.ok(r.body.limits.length >= 3);
});
test('memory: bad input is refused with a plain message', async function () {
  seed([base()]);
  assert.equal((await post({ action: 'add', text: '' })).status, 400);
  assert.equal((await post({ action: 'nope' })).status, 400);
  assert.equal((await post({ action: 'correct', id: 'm1', text: '' })).status, 400);
});
