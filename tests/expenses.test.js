'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { makeFake } = require('./fake-supabase');
process.env.SUPABASE_URL = 'http://x'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'; process.env.GROQ_API_KEY = 'gk';
let fake = makeFake({ intention_events: [] });
const sbPath = require.resolve('@supabase/supabase-js');
require.cache[sbPath] = { id: sbPath, filename: sbPath, loaded: true, exports: { createClient: function () { return { from: function (a) { return fake.client.from(a); }, rpc: function (a, b) { return fake.client.rpc(a, b); }, auth: { getUser: async function (t) { return t === 'good' ? { data: { user: { id: 'user-1', email: 'me@x.com' } }, error: null } : { data: { user: null }, error: { message: 'bad' } }; } } }; } } };
const F = path.join(__dirname, '..', 'netlify', 'functions');
const ex = require(F + '/_expenses');
const models = require(F + '/_models');
const handler = require(F + '/expenses').handler;
const post = function (body, token) { return handler({ httpMethod: 'POST', headers: { authorization: 'Bearer ' + (token || 'good') }, body: JSON.stringify(body) }).then(function (r) { return { status: r.statusCode, body: JSON.parse(r.body) }; }); };
function modelSays(obj) { global.fetch = async function () { return { ok: true, status: 200, json: async function () { return { choices: [{ message: { content: JSON.stringify(obj) } }] }; } }; }; models.resetHealthCache(); }
const P = ex.SAMPLE_PERIODS;

test('expenses: the sample parses cleanly into 41 rows', function () {
  const r = ex.parseCsv(ex.sampleCsv()); assert.equal(r.rows.length, 41); assert.deepEqual(r.problems, []);
});
test('expenses: totals match figures worked out by hand (9,480,000 then 11,028,000, change 1,548,000, 16.33%)', function () {
  const an = ex.analyse(ex.parseCsv(ex.sampleCsv()).rows, P.A, P.B);
  assert.equal(an.totalA, 9480000); assert.equal(an.totalB, 11028000); assert.equal(an.change, 1548000); assert.equal(an.changePct, 16.33);
  const get = function (c) { return an.byCategory.find(function (x) { return x.category === c; }); };
  assert.equal(get('Software').before, 540000); assert.equal(get('Software').after, 1320000); assert.equal(get('Delivery').change, 550000); assert.equal(get('Maintenance').before, 0);
});
test('expenses: category totals always add up to the period totals', function () {
  const an = ex.analyse(ex.parseCsv(ex.sampleCsv()).rows, P.A, P.B);
  const a = an.byCategory.reduce(function (s, c) { return s + c.before; }, 0), b = an.byCategory.reduce(function (s, c) { return s + c.after; }, 0);
  assert.equal(Math.round(a), an.totalA); assert.equal(Math.round(b), an.totalB);
});
test('expenses: the planted changes are flagged and unchanged costs are not', function () {
  const an = ex.analyse(ex.parseCsv(ex.sampleCsv()).rows, P.A, P.B);
  const has = function (t, k, v) { return an.flags.some(function (f) { return f.type === t && f[k] === v; }); };
  assert.ok(has('category_increase', 'category', 'Software')); assert.ok(has('category_increase', 'category', 'Delivery'));
  assert.ok(has('new_vendor', 'vendor', 'DataSuite Pro')); assert.ok(has('vendor_increase', 'vendor', 'FastFuel Logistics'));
  const dup = an.flags.find(function (f) { return f.type === 'possible_duplicate'; }); assert.deepEqual(dup.evidenceLines, [41, 42]);
  assert.ok(!an.flags.some(function (f) { return f.category === 'Rent' || f.category === 'Salaries' || f.vendor === 'Lagos Office Rentals'; }));
});
test('expenses: every flag carries its rule and rows that really belong to it', function () {
  const rows = ex.parseCsv(ex.sampleCsv()).rows; const an = ex.analyse(rows, P.A, P.B);
  an.flags.forEach(function (f) { assert.ok(/Rule:|duplicate/.test(f.why)); assert.ok(f.evidence.length > 0); f.evidence.forEach(function (r) { if (f.category) assert.equal(r.category, f.category); if (f.vendor) assert.equal(r.vendor, f.vendor); }); });
});
test('expenses: bad rows are skipped with a plain reason and good rows still count', function () {
  const r = ex.parseCsv('date,vendor,category,amount\n2026-04-01,A,Rent,100\n04/02/2026,B,Rent,50\n2026-04-03,C,Rent,-5\n2026-04-04,,Rent,9\n2026-04-05,"D, Ltd",Fuel,"1,200"');
  assert.equal(r.rows.length, 2); assert.equal(r.rows[1].vendor, 'D, Ltd'); assert.equal(r.rows[1].amount, 1200); assert.equal(r.problems.length, 3); assert.match(r.problems[0], /Line 3/);
});
test('expenses: missing columns and empty or oversize data are refused', function () {
  assert.match(ex.parseCsv('a,b\n1,2').problems[0], /must name the columns/); assert.match(ex.parseCsv('').problems[0], /No data/); assert.match(ex.parseCsv('x'.repeat(200001)).problems[0], /too large/);
});
test('expenses: an empty period is reported as missing information, not hidden', function () {
  const an = ex.analyse(ex.parseCsv(ex.sampleCsv()).rows, P.A, { label: 'Q4', from: '2026-10-01', to: '2026-12-31' });
  assert.match(an.missing[0], /No rows fall in the later period/);
});
test('expenses: options are labelled hypothetical and their figures come from the computed change', function () {
  const an = ex.analyse(ex.parseCsv(ex.sampleCsv()).rows, P.A, P.B); const o = ex.options(an);
  assert.ok(o.length >= 2 && o.every(function (x) { return x.hypothetical === true; })); assert.match(o[0].estimate, /390000/); assert.match(o[1].estimate, /780000/);
});
test('expenses endpoint: sample is labelled fictional', async function () {
  const r = await post({ action: 'sample' }); assert.equal(r.body.fictional, true); assert.match(r.body.csv, /^date,vendor,category,amount/);
});
test('expenses endpoint: analysis without AI returns computed groups and says AI was not used', async function () {
  const s = (await post({ action: 'sample' })).body;
  const r = await post({ action: 'analyze', csv: s.csv, periodA: s.periodA, periodB: s.periodB, fictional: true });
  assert.equal(r.status, 200); assert.equal(r.body.analysis.totalB, 11028000); assert.equal(r.body.ai.used, false); assert.equal(r.body.groups.externalSources, 'None. No outside website or document was used.'); assert.ok(r.body.groups.missing.length >= 1);
});
test('expenses endpoint: AI reasons citing a finding that does not exist are dropped and the result is labelled unverified', async function () {
  const s = (await post({ action: 'sample' })).body;
  modelSays({ reasons: [{ finding: 'F1', hypothesis: 'A new analytics licence was added.', confidence: 'high' }, { finding: 'F99', hypothesis: 'Invented finding.', confidence: 'low' }], questions: ['Was the licence approved?'] });
  const r = await post({ action: 'analyze', csv: s.csv, periodA: s.periodA, periodB: s.periodB, explain: true });
  assert.equal(r.body.ai.used, true); assert.equal(r.body.ai.reasons.length, 1); assert.equal(r.body.ai.reasons[0].finding, 'F1'); assert.equal(r.body.ai.reasons[0].confidence, 'low');
  assert.match(r.body.ai.label, /not verified facts/); assert.equal(r.body.analysis.totalB, 11028000);
});
test('expenses endpoint: if the AI fails, the computed analysis is still returned and says so', async function () {
  const s = (await post({ action: 'sample' })).body;
  global.fetch = async function () { throw new Error('network down'); }; models.resetHealthCache();
  const r = await post({ action: 'analyze', csv: s.csv, periodA: s.periodA, periodB: s.periodB, explain: true });
  assert.equal(r.status, 200); assert.equal(r.body.ai.used, false); assert.match(r.body.ai.error, /not available/); assert.equal(r.body.analysis.totalA, 9480000);
});
test('expenses endpoint: bad periods and empty data are refused with plain messages', async function () {
  const s = (await post({ action: 'sample' })).body;
  assert.equal((await post({ action: 'analyze', csv: s.csv, periodA: { from: 'x', to: 'y' }, periodB: s.periodB })).status, 400);
  assert.equal((await post({ action: 'analyze', csv: s.csv, periodA: s.periodB, periodB: s.periodA })).status, 400);
  const e = await post({ action: 'analyze', csv: 'date,vendor,category,amount\n', periodA: s.periodA, periodB: s.periodB }); assert.equal(e.status, 400); assert.ok(e.body.message);
  assert.equal((await post({ action: 'analyze', csv: s.csv, periodA: s.periodA, periodB: s.periodB }, 'bad')).status, 401);
});
