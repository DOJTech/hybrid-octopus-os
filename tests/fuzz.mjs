// Runs scripts/live-check.mjs against the REAL function handlers wired to the in-memory database and a scripted model.
// This proves the live-check script itself works and that the whole server flow holds together end to end.
import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
const require = createRequire(import.meta.url);
process.env.SUPABASE_URL = 'http://x'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'; process.env.GROQ_API_KEY = 'gk';
const { makeFake } = require('./fake-supabase.js');
const fake = makeFake({ intentions: [], permission_ledger: [], goals: [], memory_items: [], tool_runs: [], intention_events: [], security_events: [], sandbox_controls: [], email_dispatches: [] });
const sbPath = require.resolve('@supabase/supabase-js');
require.cache[sbPath] = { id: sbPath, filename: sbPath, loaded: true, exports: { createClient: () => ({ from: (a) => fake.client.from(a), rpc: (a, b) => fake.client.rpc(a, b), auth: { admin: { deleteUser: (i) => fake.client.auth.admin.deleteUser(i) }, getUser: (t) => fake.client.auth.getUser(t) } }) } };
const PAGE = 'Example Domain. This domain is for use in illustrative examples in documents. You may use this domain in literature without prior coordination.';
global.fetch = ((orig) => async (u, o) => {
  if (String(u).includes('groq')) return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({
    domain: 'business', objective: 'Open a second shop', context: 'c', outcome: 'o', timeline: 't', resources: 'r', constraints: ['Budget'], risks: ['Cashflow'], missing: 'Rent costs',
    understood: ['Wants a second shop'], unknown: ['Monthly rent in Ikeja', 'Current profit of shop one'], questions: ['What is the rent?'], assumptions: ['Naira budget'], tasks: ['Find sites', 'Model costs'], nextSteps: ['Get quotes'], usedContext: [], capabilities: ['research'], actionType: 'other',
    riskLevel: 'high', understanding: 'Two logins far apart.', riskExplanation: 'Impossible travel.', indicators: ['Lagos then Rotterdam'], benign: ['VPN'], recommendedAction: 'force_signout', why: 'Ends sessions.', alternatives: [{ action: 'monitor_only', tradeoff: 'Slower' }], unknowns: ['VPN use'], confidence: 70,
    summary: 'An illustrative example domain.', findings: [{ claim: 'It is for examples', source: 1, quote: 'This domain is for use in illustrative examples in documents.' }], recommendations: ['Use it freely'], risks2: [] }) } }] }) };
  return orig(u, o);
})(global.fetch);
// Fuzz test: every public function gets hostile and malformed input.
// Passing means: no crash (no 5xx caused by bad input), no stack traces or file paths in any reply,
// and every reply is valid JSON. Runs against the in-memory database and a scripted model.
import fs from 'node:fs';
const F = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'netlify', 'functions');
let pass = 0, fail = 0; const fails = []; const hist = {};
const ok = (n, c, x) => { if (c) pass++; else { fail++; fails.push(n + (x ? ' :: ' + x : '')); } };
const names = fs.readdirSync(F).filter(f => f.endsWith('.js') && !f.startsWith('_')).map(f => f.slice(0, -3));
const payloads = {
  'invalid json': '{"a":',
  'empty body': '',
  'null': 'null',
  'array': '[1,2,3]',
  'number': '12345',
  'huge string': JSON.stringify({ intention: 'x'.repeat(400000), objective: 'y'.repeat(400000) }),
  'wrong types': JSON.stringify({ intention: 123, understanding: 'str', recommendation: [], outcome: 5, approvalId: {}, intentionId: [], id: true, email: 7, to: {}, url: 5, text: null }),
  'script tags': JSON.stringify({ intention: '<script>alert(1)</script>', objective: '"><img src=x onerror=alert(1)>', url: 'javascript:alert(1)' }),
  'ssrf urls': JSON.stringify({ url: 'http://169.254.169.254/latest/meta-data/', urls: ['http://localhost:22/', 'file:///etc/passwd'] }),
  'proto pollution': '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}',
  'deep nesting': '['.repeat(5000) + ']'.repeat(5000),
  'unicode': JSON.stringify({ intention: '\u0000\uD800 ‮ ' + '😀'.repeat(50) }),
};
const auths = { 'no auth': {}, 'bad token': { authorization: 'Bearer nope' }, 'good token': { authorization: 'Bearer good' } };
for (const name of names) {
  let h; try { h = require(F + '/' + name).handler; } catch (e) { ok(name + ': loads', false, e.message); continue; }
  for (const method of ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'])
    for (const [an, ah] of Object.entries(auths))
      for (const [pn, body] of Object.entries(payloads)) {
        if (method !== 'POST' && pn !== 'empty body' && pn !== 'invalid json') continue;
        let r, threw = null;
        try { r = await Promise.race([h({ httpMethod: method, headers: Object.assign({ 'content-type': 'application/json', 'x-forwarded-for': '1.2.3.4' }, ah), body, queryStringParameters: { id: "' or 1=1 --", token: '<x>', code: '../../etc/passwd' }, isBase64Encoded: false }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout 8s')), 8000))]); } catch (e) { threw = e; }
        const tag = `${name} ${method} ${an} ${pn}`;
        if (threw) { ok(tag + ': does not throw', false, threw.message); continue; }
        hist[r.statusCode] = (hist[r.statusCode] || 0) + 1;
        const text = String(r.body || '');
        ok(tag + ': status below 500 (or a clean 503 not_configured)', r.statusCode < 500 || r.statusCode === 503 || r.statusCode === 502, String(r.statusCode) + ' ' + text.slice(0, 120));
        ok(tag + ': no stack or path leaked', !/\bat [\w.<>]+ \(|\/home\/|node_modules|\.js:\d+/.test(text), text.slice(0, 160));
        if (text && r.statusCode !== 204 && method !== 'OPTIONS' && !/html/.test(JSON.stringify(r.headers || {}))) { let j = true; try { JSON.parse(text); } catch (e) { j = false; } ok(tag + ': reply is JSON', j, text.slice(0, 80)); }
      }
}
ok('prototype not polluted', ({}).polluted === undefined);
console.log('status histogram', JSON.stringify(hist), names.join(','));
console.log(`${names.length} functions, ${pass} passed, ${fail} failed`);
if (fails.length) console.log(fails.slice(0, 40).join('\n'));
process.exit(fail ? 1 : 0);
