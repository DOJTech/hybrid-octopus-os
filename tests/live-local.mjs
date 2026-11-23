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
const F = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'netlify', 'functions');
require(F + '/research').__fetchDeps = { lookup: async () => [{ address: '93.184.216.34', family: 4 }], request: async (u) => ({ status: 200, headers: { 'content-type': 'text/html' }, body: Buffer.from('<p>' + PAGE + '</p>') }) };
const srv = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) { body += c; if (body.length > 2e6) break; }
  const m = req.url.match(/^\/\.netlify\/functions\/([\w-]+)(\?.*)?$/);
  if (!m) { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html>ok</html>'); return; }
  let h; try { h = require(F + '/' + m[1]).handler; } catch (e) { res.writeHead(404); res.end('{}'); return; }
  const qs = Object.fromEntries(new URLSearchParams(m[2] || '')); 
  const r = await h({ httpMethod: req.method, headers: Object.assign({}, req.headers), body, queryStringParameters: qs, isBase64Encoded: false });
  res.writeHead(r.statusCode, r.headers || {}); res.end(r.body);
});
await new Promise((r) => srv.listen(0, r));
const port = srv.address().port;
const child = spawn('node', ['scripts/live-check.mjs', 'http://127.0.0.1:' + port, '--skip-headers', '--token=good', '--page=https://example.com/'], { cwd: path.join(F, '..', '..') });
let buf = ''; child.stdout.on('data', d => buf += d); child.stderr.on('data', d => buf += d);
const code = await new Promise(r => child.on('close', r));
console.log(buf.split('\n').filter(l => /FAIL|passed|PASS|Failed|^ - /.test(l)).join('\n'));
srv.close(); process.exit(code || 0);
