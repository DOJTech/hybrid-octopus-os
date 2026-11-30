'use strict';
// The scorecard is only worth showing if it can fail. These tests copy the project, break one safeguard at a time,
// and require the scorecard to notice. The unbroken project must pass every check.
const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.join(__dirname, '..');
function run(root) {
  const r = cp.spawnSync('node', [path.join(ROOT, 'scripts', 'security-scorecard.js')], { env: Object.assign({}, process.env, { HOS_SCORECARD_ROOT: root }), encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') };
}
function copy() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-'));
  fs.cpSync(ROOT, d, { recursive: true, filter: function (s) { return !/node_modules|\.git(\/|$)/.test(s.slice(ROOT.length)); } });
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(d, 'node_modules'));
  return d;
}
function mutate(d, file, fn) { const p = path.join(d, file); fs.writeFileSync(p, fn(fs.readFileSync(p, 'utf8'))); }
function expectFail(name, file, fn, needle) {
  test('scorecard notices: ' + name, function () {
    const d = copy(); try { mutate(d, file, fn); const r = run(d); assert.equal(r.code, 1, 'should fail'); assert.ok(r.out.includes(needle), 'expected a FAIL mentioning: ' + needle + '\n' + r.out.split('\n').filter(function (l) { return /FAIL/.test(l); }).join('\n')); } finally { fs.rmSync(d, { recursive: true, force: true }); }
  });
}
test('the real project passes every check', function () { const r = run(ROOT); assert.equal(r.code, 0, r.out); assert.match(r.out, /Automated: (\d+)\/\1 = 100%/); });
expectFail('script-src gains unsafe-inline', 'netlify.toml', function (t) { return t.replace("script-src 'self';", "script-src 'self' 'unsafe-inline';"); }, 'CSP: scripts only');
expectFail('inline style blocks are allowed again', 'netlify.toml', function (t) { return t.replace("style-src 'self';", "style-src 'self' 'unsafe-inline';"); }, 'CSP: style blocks');
expectFail('the cross-site origin check is removed', 'netlify/functions/_common.js', function (t) { return t.replace("if (!sameOrigin(event)) return", "if (false) return"); }, 'A browser on another website is refused');
expectFail('prototype keys are no longer stripped', 'netlify/functions/_common.js', function (t) { return t.replace("JSON.parse(event.body, safeReviver)", "JSON.parse(event.body)"); }, '__proto__');
expectFail('a definer function is left callable by anyone', 'supabase/hardening.sql', function (t) { return t.replace("revoke all on function public.hos_bump_ip(text, date, int) from public, anon, authenticated;", ""); }, 'withdrawn from public and anon');
expectFail('a table loses row level security', 'supabase/hardening.sql', function (t) { return t.replace("alter table public.vault_items enable row level security;", ""); }, 'Row level security');
expectFail('an inline style block appears on a page', 'public/terms.html', function (t) { return t.replace('</head>', '<style>body{color:red}</style></head>'); }, 'inline style block');
expectFail('a function stops requiring sign-in', 'netlify/functions/report.js', function (t) { return t.replace("}, { rateLimit: false, maxBody: 300 });", "}, { rateLimit: false, maxBody: 300, auth: false });"); }, 'Only health, shared');
expectFail('Math.random is used for a token', 'netlify/functions/share-case.js', function (t) { return t + '\nconst _t = Math.random();\n'; }, 'Math.random');
expectFail('model input stops being fenced', 'netlify/functions/specialist.js', function (t) { return t.split('fence(').join('String('); }, 'fences it as data');
expectFail('the fetcher allows any port', 'netlify/functions/_fetch.js', function (t) { return t.split('port_refused').join('port_ok'); }, 'standard https port');
expectFail('security.txt expires', 'public/.well-known/security.txt', function (t) { return t.replace(/Expires:.*/, 'Expires: 2020-01-01T00:00:00.000Z'); }, 'security.txt');
