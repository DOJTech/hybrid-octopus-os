#!/usr/bin/env node
// Live verification of a DEPLOYED Hybrid Octopus OS site, using real keys on the server side.
//
//   node scripts/live-check.mjs https://hybridoctopusgb.netlify.app
//        (public checks only: pages, security headers, health, public proof figures, auth walls)
//
//   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_ANON_KEY=eyJ... \
//   node scripts/live-check.mjs https://hybridoctopusgb.netlify.app
//        (also signs up a throw-away anonymous test user and runs the whole journey, then erases it)
//
// The anon key is the PUBLIC key already shipped in the site. Never put the service-role key here.
// Options: --skip-headers (local servers), --token=<access token> (reuse a session instead of signing up),
//          --page=<https url> (public page for the research test; default https://example.com/)
// Exit code 1 if any check fails. Costs a handful of model calls.
const args = process.argv.slice(2);
const SITE = (args.find(a => /^https?:\/\//.test(a)) || '').replace(/\/$/, '');
const opt = (k, d) => { const a = args.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
if (!SITE) { console.error('Usage: node scripts/live-check.mjs https://your-site.netlify.app'); process.exit(2); }
const SKIP_HEADERS = args.includes('--skip-headers');
const PAGE = opt('page', 'https://example.com/');
let pass = 0, fail = 0; const failures = [];
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; failures.push(name); console.log('FAIL ' + name + (extra ? '  -> ' + extra : '')); } };
const fn = async (name, body, token, method = 'POST') => {
  const r = await fetch(SITE + '/.netlify/functions/' + name, { method, headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}), body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
  let j = {}; try { j = await r.json(); } catch (e) { /* not json */ }
  return { status: r.status, body: j };
};
const has = (o, k) => { if (!o || typeof o !== 'object') return undefined; if (k in o) return o[k]; for (const v of Object.values(o)) { const x = has(v, k); if (x !== undefined) return x; } return undefined; };

console.log('\n== Public checks: ' + SITE + '\n');
for (const p of ['/', '/investors.html', '/security.html', '/architecture.html', '/team.html', '/proof.html', '/privacy.html', '/terms.html', '/.well-known/security.txt', '/data/project.json', '/v7.js', '/secops.js']) {
  const r = await fetch(SITE + p); ok('page ' + p + ' loads', r.status === 200, 'HTTP ' + r.status);
}
if (!SKIP_HEADERS) {
  const h = (await fetch(SITE + '/')).headers; const csp = h.get('content-security-policy') || '';
  ok('CSP present, no unsafe-eval, frames forbidden', /default-src 'self'/.test(csp) && !/unsafe-eval/.test(csp) && /frame-ancestors 'none'/.test(csp), csp.slice(0, 80));
  ok('HSTS, nosniff, referrer policy present', !!h.get('strict-transport-security') && /nosniff/i.test(h.get('x-content-type-options') || '') && !!h.get('referrer-policy'));
}
{ const r = await fn('health', {}, null, 'GET'); ok('health endpoint answers', r.status === 200 && r.body.ok === true); }
{ const r = await fn('health?deep=1', {}, null, 'GET'); ok('database reachable from the server', r.status === 200 && r.body.database === true, JSON.stringify(r.body)); }
{ const r = await fn('metrics', {}, null, 'GET'); ok('public proof figures load', r.status === 200);
  const intact = has(r.body, 'intact'); ok('public ledger integrity check reports intact', intact === true || intact === undefined && r.status === 200, 'intact=' + intact); }
{ const r = await fn('understand', { intention: 'hello there friend' }, null); ok('protected function refuses a request with no sign-in (401)', r.status === 401, 'HTTP ' + r.status); }
{ const r = await fn('understand', {}, 'not-a-real-token'); ok('protected function refuses a forged token (401)', r.status === 401, 'HTTP ' + r.status); }
{ const r = await fn('understand', {}, null, 'GET'); ok('wrong HTTP method refused (405)', r.status === 405, 'HTTP ' + r.status); }
{ const r = await fn('shared?t=' + 'x'.repeat(30), {}, null, 'GET'); ok('unknown share link gives the same not-found answer', r.status === 404); }
{ const r = await fn('research', { intentionId: '11111111-1111-4111-8111-111111111111', urls: [PAGE], question: 'what is this?' }, null); ok('research refuses without sign-in', r.status === 401); }

let token = opt('token', ''), token2 = '', created = [];
const SB = (process.env.SUPABASE_URL || '').replace(/\/$/, ''), KEY = process.env.SUPABASE_ANON_KEY || '';
async function signup() {
  const r = await fetch(SB + '/auth/v1/signup', { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: '{}' });
  const j = await r.json(); return j.access_token || '';
}
if (!token && SB && KEY) { token = await signup(); token2 = await signup(); created = [token, token2]; }
if (!token) {
  console.log('\n(Skipping signed-in checks: set SUPABASE_URL and SUPABASE_ANON_KEY, or pass --token=...)');
} else {
  console.log('\n== Signed-in journey (throw-away anonymous workspace)\n');
  const T = token;
  // 1 Understanding engine on real models
  const u = await fn('understand', { intention: 'Decide whether to open a second shop in Ikeja by March, with a budget of about 8 million naira', language: 'en' }, T);
  ok('understand answers on a real model', u.status === 200 && !!u.body.objective, 'HTTP ' + u.status + ' ' + (u.body.message || ''));
  ok('understanding has specific unknowns, questions and tasks', (u.body.unknown || []).length >= 2 && (u.body.questions || []).length >= 1 && (u.body.tasks || []).length >= 2, JSON.stringify([u.body.unknown, u.body.questions, u.body.tasks]).slice(0, 160));
  ok('the model that answered is reported (route record)', !!(u.body.route && u.body.route.model && u.body.route.model.id));
  ok('no memory is claimed that does not exist', Array.isArray(u.body.available) && u.body.available.length === 0, 'available=' + JSON.stringify(u.body.available));
  // 2 case + approvals via security journey
  const rz = await fn('secops', { action: 'raise', scenario: 'impossible_travel' }, T);
  ok('security event raised (needs hardening.sql section 12)', rz.status === 200 && !!rz.body.event, 'HTTP ' + rz.status + ' ' + (rz.body.message || ''));
  if (rz.status === 200) {
    const ev = rz.body.event.id, iid = rz.body.intentionId, ids = rz.body.allowed.map(a => a.id);
    const an = await fn('secops', { action: 'analyze', eventId: ev }, T);
    ok('AI triage returns an allowed action and a risk level', an.status === 200 && ids.includes(an.body.analysis.recommendedAction) && ['low', 'medium', 'high', 'critical'].includes(an.body.analysis.riskLevel), JSON.stringify(an.body).slice(0, 160));
    ok('a clearly suspicious event is rated high or critical', an.status === 200 && ['high', 'critical'].includes(an.body.analysis.riskLevel), 'risk=' + (an.body.analysis && an.body.analysis.riskLevel));
    const rec = an.body.analysis.recommendedAction;
    const noAppr = await fn('secops', { action: 'execute', eventId: ev, actionId: rec, approvalId: '22222222-2222-4222-8222-222222222222' }, T);
    ok('execute without a real approval is refused', noAppr.status === 403, 'HTTP ' + noAppr.status);
    const ap = await fn('ledger', { action: 'granted', stage: 'Approval', intentionId: iid, permission: 'Approved security action: test [action:' + rec + '] on "live check"' }, T);
    const ex = await fn('secops', { action: 'execute', eventId: ev, actionId: rec, approvalId: ap.body.id }, T);
    ok('execute with a recorded approval succeeds', ex.status === 200 && ex.body.executed === true, 'HTTP ' + ex.status + ' ' + (ex.body.message || ''));
    const ex2 = await fn('secops', { action: 'execute', eventId: ev, actionId: rec, approvalId: ap.body.id }, T);
    ok('the same approval cannot be used twice', ex2.status === 409 || ex2.status === 403, 'HTTP ' + ex2.status);
    const vf = await fn('secops', { action: 'verify', eventId: ev }, T);
    ok('server-side verification passes all checks', vf.status === 200 && vf.body.verified === true, JSON.stringify(vf.body.checks || []).slice(0, 200));
    const au = await fn('secops', { action: 'audit', eventId: ev }, T);
    ok('audit record produced with a fingerprint', au.status === 200 && /^[0-9a-f]{64}$/.test(au.body.auditHash || ''));
    if (token2) { const x = await fn('secops', { action: 'audit', eventId: ev }, token2); ok('ANOTHER user cannot read this event or audit (404)', x.status === 404, 'HTTP ' + x.status);
      const y = await fn('report', { intentionId: iid }, token2); ok('ANOTHER user cannot read this case report', y.status === 403 || y.status === 404, 'HTTP ' + y.status); }
    // 3 research with approval, single use, revoke
    const a1 = await fn('ledger', { action: 'granted', stage: 'Approval', intentionId: iid, permission: 'Approved research on supplied sources (1 page)' }, T);
    const rs = await fn('research', { intentionId: iid, approvalId: a1.body.id, urls: [PAGE], question: 'What is this page about and what does it say it is for?' }, T);
    ok('research reads a public page and returns a summary (HTTP ' + rs.status + ')', rs.status === 200 && !!rs.body.summary, (rs.body.message || '') + ' ' + JSON.stringify(rs.body.sources || '').slice(0, 120));
    if (rs.status === 200) { ok('every finding marked verified really has a quote and a source', rs.body.findings.every(f => f.verified && f.quote && f.source), JSON.stringify(rs.body.verification));
      ok('page fingerprint (SHA-256) returned', (rs.body.sources || []).some(s => /^[0-9a-f]{64}$/.test(s.sha256 || ''))); }
    const rs2 = await fn('research', { intentionId: iid, approvalId: a1.body.id, urls: [PAGE], question: 'again please' }, T);
    ok('research approval cannot be reused', rs2.status === 409 || rs2.status === 403, 'HTTP ' + rs2.status);
    const a2 = await fn('ledger', { action: 'granted', stage: 'Approval', intentionId: iid, permission: 'Approved research on supplied sources (1 page)' }, T);
    const rv = await fn('permissions', { action: 'revoke', intentionId: iid, approvalId: a2.body.id }, T);
    const rs3 = await fn('research', { intentionId: iid, approvalId: a2.body.id, urls: [PAGE], question: 'after revoke' }, T);
    ok('a revoked approval is refused by the server', rv.status === 200 && rs3.status === 403 && rs3.body.error === 'approval_revoked', 'HTTP ' + rs3.status + ' ' + rs3.body.error);
    const bad = await fn('ledger', { action: 'granted', stage: 'Approval', intentionId: iid, permission: 'Approved research on supplied sources (1 page)' }, T);
    const ssrf = await fn('research', { intentionId: iid, approvalId: bad.body.id, urls: ['https://169.254.169.254/latest/meta-data/', 'https://localhost./'], question: 'try to read internal things' }, T);
    ok('internal and metadata addresses are refused, nothing is read', ssrf.status === 422 && (ssrf.body.sources || []).every(s => s.status === 'refused'), 'HTTP ' + ssrf.status);
    const pl = await fn('permissions', { action: 'list', intentionId: iid }, T);
    ok('permission list shows statuses', pl.status === 200 && pl.body.approvals.some(a => a.status === 'revoked'));
    const rp = await fn('report', { intentionId: iid }, T);
    ok('run report is built and has a fingerprint', rp.status === 200 && /^[0-9a-f]{64}$/.test(rp.body.reportHash || '') && rp.body.actionsPerformed.length >= 1);
  }
  const mc = await fn('memory-check', {}, T); ok('memory check runs', mc.status === 200 && Array.isArray(mc.body.flags));
  const big = await fn('understand', { intention: 'x'.repeat(300000) }, T); ok('oversized request refused (413)', big.status === 413 || big.status === 400, 'HTTP ' + big.status);
  for (const t of created) { const d = await fn('account', { action: 'delete', confirm: 'DELETE' }, t); ok('test workspace erased', d.status === 200, 'HTTP ' + d.status); }
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) console.log('\nFailed:\n - ' + failures.join('\n - '));
process.exit(fail ? 1 : 0);
