'use strict';
// Static security gate. Fails (exit 1) when it finds a pattern that should never ship.
// It is a guard rail, not a substitute for an independent review.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const problems = [];
const checks = [];
function check(name, ok, detail) { checks.push(name); if (!ok) problems.push(name + (detail ? ' -> ' + detail : '')); }

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (e) {
    if (['node_modules', '.git', 'vendor', 'fonts'].indexOf(e.name) !== -1) return;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  });
  return out;
}
const files = walk(ROOT, []).filter(function (f) { return /\.(js|mjs|html|css|json|sql|toml|md|txt|yml)$/.test(f) && !/package-lock/.test(f); });
const read = function (f) { return fs.readFileSync(f, 'utf8'); };
const rel = function (f) { return path.relative(ROOT, f); };

// 1. secrets
const SECRET = [/gsk_[A-Za-z0-9]{20,}/, /\bre_[A-Za-z0-9]{20,}/, /sk-[A-Za-z0-9]{32,}/, /-----BEGIN (RSA |EC )?PRIVATE KEY-----/, /eyJ[A-Za-z0-9_-]{30,}\.[A-Za-z0-9_-]{30,}\.[A-Za-z0-9_-]{20,}/, /AKIA[0-9A-Z]{16}/];
const leaks = [];
files.forEach(function (f) { const t = read(f); SECRET.forEach(function (re) { if (re.test(t)) leaks.push(rel(f)); }); });
check('no API keys, tokens or private keys in the repository', !leaks.length, leaks.join(', '));

// 2. browser code must never reference server-only secrets
const clientLeaks = files.filter(function (f) { return /public[\\/].*\.(js|html)$/.test(f); }).filter(function (f) { return /SERVICE_ROLE|GROQ_API_KEY|RESEND_API_KEY|HOS_ADMIN_TOKEN/.test(read(f)); }).map(rel);
check('browser files never mention server secrets', !clientLeaks.length, clientLeaks.join(', '));

// 3. dangerous constructs
const bad = [];
files.filter(function (f) { return /\.(js|mjs)$/.test(f) && !/scripts[\\/](security-check|security-scorecard|audit-function)|tests[\\/]/.test(f); }).forEach(function (f) {
  const t = read(f);
  if (/\beval\s*\(/.test(t) || /new Function\s*\(/.test(t)) bad.push(rel(f) + ': eval/new Function');
  if (/child_process/.test(t)) bad.push(rel(f) + ': child_process');
  if (/document\.write\s*\(/.test(t)) bad.push(rel(f) + ': document.write');
});
check('no eval, new Function, child_process or document.write', !bad.length, bad.join('; '));

// 4. every function is wrapped by api() (auth, size and error handling) unless explicitly public
const FUNC_DIR = path.join(ROOT, 'netlify', 'functions');
const PUBLIC_OK = ['health.js', 'shared.js', 'metrics.js', 'diagnose.js'];
const unwrapped = fs.readdirSync(FUNC_DIR).filter(function (n) { return /\.js$/.test(n) && n[0] !== '_'; }).filter(function (n) { return !/\bapi\(/.test(read(path.join(FUNC_DIR, n))) && PUBLIC_OK.indexOf(n) === -1; });
check('every function uses the shared api() wrapper', !unwrapped.length, unwrapped.join(', '));
const openFns = fs.readdirSync(FUNC_DIR).filter(function (n) { return /\.js$/.test(n) && n[0] !== '_'; }).filter(function (n) { return /auth:\s*false/.test(read(path.join(FUNC_DIR, n))); });
check('functions without sign-in are only the known public ones', openFns.every(function (n) { return PUBLIC_OK.indexOf(n) !== -1; }), openFns.join(', '));

// 5. real-world actions go through the central verifier
['send-email.js', 'share-case.js', 'research.js', 'secops.js'].forEach(function (n) { check(n + ' calls verifyApproval', /verifyApproval\(/.test(read(path.join(FUNC_DIR, n)))); });

// 6. headers
const toml = read(path.join(ROOT, 'netlify.toml'));
check('CSP present without unsafe-eval or script unsafe-inline', /Content-Security-Policy/.test(toml) && !/unsafe-eval/.test(toml) && !/script-src[^;]*unsafe-inline/.test(toml));
check('CSP forbids framing and plugins', /frame-ancestors 'none'/.test(toml) && /object-src 'none'/.test(toml));
check('HSTS, nosniff, frame deny, referrer policy set', /Strict-Transport-Security/.test(toml) && /X-Content-Type-Options/.test(toml) && /X-Frame-Options/.test(toml) && /Referrer-Policy/.test(toml));

// 7. database: every table has row level security
const sql = read(path.join(ROOT, 'supabase', 'hardening.sql'));
const tables = (sql.match(/create table if not exists public\.(\w+)/g) || []).map(function (m) { return m.split('.')[1]; });
const noRls = tables.filter(function (t) { return !new RegExp('alter table public\\.' + t + ' enable row level security').test(sql); });
check('every table created in hardening.sql enables row level security (' + tables.length + ' tables)', !noRls.length, noRls.join(', '));
check('server-written tables deny client writes', ['intention_events', 'tool_runs', 'security_events', 'sandbox_controls'].every(function (t) { return new RegExp('revoke insert, update, delete on public\\.' + t).test(sql); }));

// 8. honesty in public copy
const claims = files.filter(function (f) { return /public[\\/].*\.(html|js)$/.test(f); }).filter(function (f) { return /100% secure|unhackable|unbreakable|military[- ]grade|guaranteed secure/i.test(read(f)); }).map(rel);
check('no absolute security claims in public pages', !claims.length, claims.join(', '));

// 9. the research reader keeps its guards
const fetchSrc = read(path.join(FUNC_DIR, '_fetch.js'));
check('web reader enforces https, private-address refusal and pinned connection', /https_only/.test(fetchSrc) && /private_address/.test(fetchSrc) && /lookup: function/.test(fetchSrc));

checks.forEach(function (c) { console.log((problems.some(function (p) { return p.indexOf(c) === 0; }) ? 'FAIL ' : 'PASS ') + c); });
console.log('\n' + (checks.length - problems.length) + ' passed, ' + problems.length + ' failed');
if (problems.length) { console.log('\n' + problems.join('\n')); process.exit(1); }
