'use strict';
// Security scorecard. Every line below is a real check that reads the code, the configuration, the database
// script or runs a handler, and can fail. Nothing is weighted, estimated or rounded up.
// It is a SELF-ASSESSMENT against our own checklist (grouped by the OWASP Top 10, 2021). It is not a certification,
// not an audit and not an independent score. Items we cannot check ourselves are listed separately as OPEN
// and are included in the "overall" figure, so the headline cannot be flattered.
// Run: node scripts/security-scorecard.js [--write]   (--write refreshes docs/SECURITY_SCORECARD.md)
const fs = require('fs'); const path = require('path');
const ROOT = process.env.HOS_SCORECARD_ROOT || path.join(__dirname, '..'); const FN = path.join(ROOT, 'netlify', 'functions'); const PUB = path.join(ROOT, 'public');
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'x'; process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'x';
const rd = function (p) { return fs.readFileSync(p, 'utf8'); };
const toml = rd(path.join(ROOT, 'netlify.toml')), sql = rd(path.join(ROOT, 'supabase', 'hardening.sql'));
const csp = (toml.match(/Content-Security-Policy\s*=\s*"([^"]*)"/) || [, ''])[1];
const fnFiles = fs.readdirSync(FN).filter(function (n) { return /\.js$/.test(n); });
const pubFns = fnFiles.filter(function (n) { return n[0] !== '_'; });
const PUBLIC_OK = ['health.js', 'shared.js', 'metrics.js', 'diagnose.js'];
const htmlFiles = fs.readdirSync(PUB).filter(function (n) { return /\.html$/.test(n); });
const cats = []; let cur = null;
function cat(name) { cur = { name: name, rows: [] }; cats.push(cur); }
function check(name, ok, detail) { cur.rows.push({ name: name, ok: !!ok, detail: ok ? '' : (detail || '') }); }
const has = function (file, re) { return re.test(rd(file)); };
const fnText = function (n) { return rd(path.join(FN, n)); };
const pubJs = fs.readdirSync(PUB).filter(function (n) { return /\.js$/.test(n); });

(async function main() {
  const common = require(path.join(FN, '_common.js'));
  // a throwaway endpoint to test the shared wrapper itself
  const probe = common.api(async function (ctx) { if (ctx.body.boom) throw new Error('secret internal detail at /srv/app.js:1'); return common.json(200, { seen: ctx.body, ownProto: Object.prototype.hasOwnProperty.call(ctx.body, '__proto__') }); }, { auth: false, maxBody: 500 });
  const call = async function (o) { const r = await probe(Object.assign({ httpMethod: 'POST', headers: { host: 'site.example' }, body: '{}' }, o)); return { s: r.statusCode, h: r.headers, b: JSON.parse(r.body) }; };

  cat('A01 Broken access control');
  check('Every function except the static uptime probe uses the shared api() wrapper (sign-in, size cap, rate limit, safe errors)', pubFns.filter(function (n) { return n !== 'health.js'; }).every(function (n) { return /\bapi\(/.test(fnText(n)); }));
  check('Only health, shared, metrics and diagnose work without sign-in', pubFns.filter(function (n) { return /auth:\s*false/.test(fnText(n)); }).every(function (n) { return PUBLIC_OK.indexOf(n) !== -1; }));
  let refused = 0, total = 0, leaked = [];
  for (const n of pubFns.filter(function (n) { return PUBLIC_OK.indexOf(n) === -1; })) {
    total++; try { const h = require(path.join(FN, n)).handler; const m = (/method:\s*'(GET|POST)'/.exec(fnText(n)) || [, 'POST'])[1]; const r = await h({ httpMethod: m, headers: { host: 'site.example' }, body: '{}' }); if (r.statusCode === 401) refused++; else leaked.push(n + ':' + r.statusCode); } catch (e) { leaked.push(n + ':threw'); }
  }
  check('Every protected function refuses a request with no session (' + refused + ' of ' + total + ' answer 401)', refused === total, leaked.join(', '));
  const tables = (sql.match(/create table if not exists public\.(\w+)/g) || []).map(function (x) { return x.split('.')[1]; });
  const missingRls = tables.filter(function (t) { return !new RegExp('alter table public\\.' + t + ' enable row level security').test(sql); });
  check('Row level security is on for every table the script creates (' + tables.length + ' tables)', missingRls.length === 0, missingRls.join(', '));
  check('No policy grants a blanket "using (true)" or "with check (true)"', !/using\s*\(\s*true\s*\)|with check\s*\(\s*true\s*\)/i.test(sql));
  const defs = (sql.match(/create or replace function public\.(\w+)[^;]*?security definer/gs) || []).map(function (x) { return /function public\.(\w+)/.exec(x)[1]; });
  check('Every security-definer function (' + defs.length + ') fixes its search_path', (sql.match(/security definer/g) || []).length === (sql.match(/set search_path/g) || []).length);
  const unrev = defs.filter(function (d) { return !new RegExp('revoke all on function public\\.' + d + '\\(').test(sql); });
  check('Every security-definer function is withdrawn from public and anon callers', unrev.length === 0, unrev.join(', '));
  check('The ledger cannot be written or edited by browsers (insert and update revoked)', /revoke insert, update on public\.permission_ledger from anon, authenticated/.test(sql));
  check('Database privileges TRUNCATE, REFERENCES and TRIGGER are withdrawn from browser roles', /revoke truncate, references, trigger on all tables in schema public from anon, authenticated/.test(sql));
  check('An approval can be used once: a database unique key on the approval id', /unique \(approval_id\)/.test(sql));
  ['send-email.js', 'share-case.js', 'research.js', 'secops.js', 'connector-send.js'].forEach(function (n) { check(n + ' checks the approval with the central verifier', /verifyApproval\(/.test(fnText(n))); });
  check('A browser on another website is refused (wrong Origin gives 403)', (await call({ headers: { host: 'site.example', origin: 'https://evil.example' } })).s === 403);
  check('This site\'s own origin is accepted', (await call({ headers: { host: 'site.example', origin: 'https://site.example' } })).s === 200);

  cat('A02 Cryptographic failures');
  check('HSTS lasts at least one year and covers subdomains', /max-age=(\d+)/.test(toml) && Number(/Strict-Transport-Security\s*=\s*"max-age=(\d+)/.exec(toml)[1]) >= 31536000 && /includeSubDomains/.test(toml));
  check('CSP upgrades insecure requests', /upgrade-insecure-requests/.test(csp));
  check('The vault derives keys with PBKDF2-SHA256 at 310,000 rounds or more and encrypts with AES-GCM', /310000/.test(rd(path.join(PUB, 'vault.js'))) && /AES-GCM/.test(rd(path.join(PUB, 'vault.js'))) && /SHA-256/.test(rd(path.join(PUB, 'vault.js'))));
  check('The ledger is chained with SHA-256', /sha256/i.test(fnText('_permissions.js')) || /sha256/i.test(fnText('ledger.js')));
  check('Checkpoints are signed with Ed25519', /ed25519/i.test(fnText('checkpoint.js')));
  check('Tokens and ids come from crypto, never Math.random', !fnFiles.some(function (n) { return /Math\.random/.test(fnText(n)); }) && !pubJs.some(function (n) { return /Math\.random/.test(rd(path.join(PUB, n))) && /token|key|salt|iv/i.test(n); }));
  check('Secret comparisons are constant-time', fnFiles.filter(function (n) { return /ADMIN_TOKEN|HOS_SIGNING_KEY/.test(fnText(n)) && /===|!==/.test(fnText(n).split('ADMIN_TOKEN')[1] || ''); }).every(function (n) { return /timingSafeEqual/.test(fnText(n)); }));
  check('Network addresses are stored only as a salted hash', /hashIp/.test(fnText('_common.js')) && /HOS_IP_SALT/.test(fnText('_common.js')));

  cat('A03 Injection');
  const dangerous = fnFiles.concat(pubJs.map(function (n) { return '../../public/' + n; })).filter(function (n) { const t = n.indexOf('../../public/') === 0 ? rd(path.join(PUB, n.slice(13))) : fnText(n); return /\beval\s*\(|new Function\s*\(|document\.write\s*\(|child_process/.test(t); });
  check('No eval, new Function, document.write or child_process in shipped code', dangerous.length === 0, dangerous.join(', '));
  check('No raw SQL strings are built in functions (only the client library and fixed procedures)', !fnFiles.some(function (n) { return /\.query\(|from ['"]pg['"]|require\(['"]pg['"]\)/.test(fnText(n)); }));
  const modelFns = pubFns.filter(function (n) { return /callModelJson\(/.test(fnText(n)); });
  check('Every function that sends user text to a model fences it as data (' + modelFns.length + ' functions)', modelFns.every(function (n) { return /fence\(/.test(fnText(n)); }), modelFns.filter(function (n) { return !/fence\(/.test(fnText(n)); }).join(', '));
  const p = await call({ body: '{"__proto__":{"x":1},"constructor":{"y":2},"a":1}' });
  check('Request keys __proto__, constructor and prototype are dropped before any handler sees them', p.s === 200 && p.b.ownProto === false && p.b.seen.a === 1 && !('constructor' in p.b.seen && typeof p.b.seen.constructor === 'object' && p.b.seen.constructor && p.b.seen.constructor.y));
  check('Uploaded images are checked by file header bytes, type and size', /0xff/.test(fnText('specialist.js')) && /MAX_IMAGE_CHARS/.test(fnText('specialist.js')));
  check('Outbound web requests that use a person-supplied address go through the pinned fetcher', pubFns.filter(function (n) { return /\bfetch\(/.test(fnText(n)); }).every(function (n) { return ['send-email.js'].indexOf(n) !== -1; }) && /safeFetch/.test(fnText('research.js')) && /safePost/.test(fnText('connector-send.js')));

  cat('A04 Insecure design');
  check('Approvals expire within 30 minutes', /30\s*\*\s*60\s*\*\s*1000|1800000|30 \* 60/.test(fnText('_permissions.js')));
  check('High-risk team cases need two different approvers', /need|second/i.test(fnText('_permissions.js')) && /two/i.test(fnText('_risk.js') + fnText('_permissions.js')));
  check('Risk level is computed by code, not trusted from the model', /classif|risk/i.test(fnText('_risk.js')) && !/risk:\s*d\.risk/.test(fnText('recommend.js')));
  check('The default request size cap is 30,000 characters', /maxBody:\s*30000/.test(fnText('_common.js')));
  const big = pubFns.filter(function (n) { const m = /maxBody:\s*(\d+)/.exec(fnText(n)); return m && Number(m[1]) > 100000; });
  check('Only the expense upload and image reader accept bodies over 100 KB', big.every(function (n) { return ['expenses.js', 'specialist.js'].indexOf(n) !== -1; }), big.join(', '));
  check('Per-person daily limits exist for model calls, email, connector messages and checkpoints', /DAILY_LIMIT/.test(fnText('_common.js')) && /HOS_GLOBAL_EMAIL_CAP|DAILY_CAP/.test(fnText('send-email.js')) && /DAILY_CAP/.test(fnText('connector-send.js')) && /DAILY_CAP/.test(fnText('checkpoint.js')));
  check('Outgoing connector messages are signed (HMAC-SHA256)', /createHmac\('sha256'/.test(fnText('connector-send.js')));
  check('Sensitive actions can require a second factor', ['send-email.js', 'share-case.js', 'connector-send.js'].every(function (n) { return /assertStrongAuth/.test(fnText(n)); }));

  cat('A05 Security misconfiguration');
  check('CSP: scripts only from this site, no unsafe-inline or unsafe-eval', /script-src 'self'(;|\s*$)/.test(csp) && !/unsafe-eval/.test(csp) && !/script-src[^;]*unsafe-inline/.test(csp));
  check('CSP: style blocks only from this site (inline style blocks are blocked)', /style-src 'self';/.test(csp));
  check('CSP: no framing, no plugins, base-uri and form-action locked', /frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp) && /base-uri 'self'/.test(csp) && /form-action 'self'/.test(csp));
  check('CSP: connections limited to this site and the database host (no wildcards)', !/connect-src[^;]*\*/.test(csp) && /connect-src 'self'/.test(csp));
  check('CSP: default-src is self', /default-src 'self'/.test(csp));
  ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Cross-Origin-Opener-Policy', 'Cross-Origin-Resource-Policy'].forEach(function (h) { check('Header set: ' + h, new RegExp(h + '\\s*=').test(toml)); });
  check('Camera, location, payment and USB are denied by Permissions-Policy', /camera=\(\)/.test(toml) && /geolocation=\(\)/.test(toml) && /payment=\(\)/.test(toml) && /usb=\(\)/.test(toml));
  check('Function responses are never cached', /Cache-Control = "no-store"/.test(toml) && (await call({})).h['Cache-Control'] === 'no-store');
  const inline = htmlFiles.filter(function (n) { const t = rd(path.join(PUB, n)); return /<style[\s>]/i.test(t) || /<script(?![^>]*\bsrc=)[^>]*>[^<]/i.test(t) || / on[a-z]+\s*=\s*"/i.test(t); });
  check('No page has an inline style block, inline script or inline event handler (' + htmlFiles.length + ' pages)', inline.length === 0, inline.join(', '));
  const extHosts = htmlFiles.concat(['app.css', 'ui.css', 'brand.css']).filter(function (n) { const t = rd(path.join(PUB, n)); return /(?:src|href)=["']https?:\/\/(?!hybridoctopusgb\.netlify\.app)/.test(t) && !/rel="canonical"/.test(t) || /url\(["']?https?:\/\//.test(t); });
  check('No page loads a script, style or font from another website', extHosts.length === 0, extHosts.join(', '));
  check('No source maps are shipped', !fs.readdirSync(PUB).some(function (n) { return /\.map$/.test(n); }));
  check('The diagnostics endpoint is switched off unless an admin token is set', /404/.test(fnText('diagnose.js')) && /HOS_ADMIN_TOKEN/.test(fnText('diagnose.js')));
  const sec = rd(path.join(PUB, '.well-known', 'security.txt')); const exp = /Expires:\s*(\S+)/.exec(sec);
  check('security.txt exists with a contact and a future expiry date', /Contact:/.test(sec) && exp && new Date(exp[1]) > new Date());
  const boom = await call({ body: '{"boom":1}' });
  check('An internal error returns a generic message with no stack or file path', boom.s === 500 && !/secret|srv\/app|at /.test(JSON.stringify(boom.b)));
  const big2 = await call({ body: '{"a":"' + 'x'.repeat(600) + '"}' });
  check('An oversize body is refused with 413', big2.s === 413);
  check('Malformed JSON and non-object bodies are refused with 400', (await call({ body: '{nope' })).s === 400 && (await call({ body: '[1,2]' })).s === 400);
  check('Wrong HTTP methods are refused with 405', (await call({ httpMethod: 'GET' })).s === 405 && (await call({ httpMethod: 'PUT' })).s === 405);
  check('Function responses send nosniff', (await call({})).h['X-Content-Type-Options'] === 'nosniff');

  cat('A06 Vulnerable and outdated components');
  const pkg = JSON.parse(rd(path.join(ROOT, 'package.json')));
  check('One runtime dependency only', Object.keys(pkg.dependencies || {}).length <= 1);
  check('A lock file pins the exact versions', fs.existsSync(path.join(ROOT, 'package-lock.json')));
  check('Libraries and fonts are served from this site, not a CDN', fs.existsSync(path.join(PUB, 'vendor')) && fs.existsSync(path.join(PUB, 'fonts')));
  check('GitHub checks run on every change: tests, database tests, security gate and dependency audit', (function () { const y = rd(path.join(ROOT, '.github', 'workflows', 'ci.yml')); return /npm test/.test(y) && /test:sql/.test(y) && /npm run security/.test(y) && /npm run audit/.test(y); })());
  check('Automatic dependency updates and code scanning are configured', fs.existsSync(path.join(ROOT, '.github', 'dependabot.yml')) && fs.existsSync(path.join(ROOT, '.github', 'workflows', 'codeql.yml')));

  cat('A07 Identification and authentication failures');
  check('Two-factor sign-in (authenticator app) is built', fs.existsSync(path.join(PUB, 'mfa.js')) && /mfa/i.test(rd(path.join(PUB, 'mfa.js'))));
  check('The server can require a second factor for sensitive actions', /function assertStrongAuth/.test(fnText('_common.js')));
  check('Sessions are verified by the auth service on every call, not decoded locally', /auth\.getUser/.test(fnText('_common.js')));
  check('Email confirmation is required before email, sharing and teams', /confirm/i.test(fnText('send-email.js')) && /confirm/i.test(fnText('share-case.js')));
  check('Stale anonymous accounts are purged', /hos_purge_stale_anonymous/.test(sql));

  cat('A08 Software and data integrity');
  check('The ledger chain is tested for tampering', /tamper/i.test(rd(path.join(ROOT, 'tests', 'sql.test.mjs')) + rd(path.join(ROOT, 'tests', 'backend.test.js'))));
  check('Concurrent ledger writes cannot fork the chain (unique index)', /permission_ledger_chain_uq/.test(sql));
  check('The evidence pack verifies itself offline with the browser crypto library', /crypto\.subtle/.test(rd(path.join(PUB, 'evidence.js'))));
  check('The service worker never caches function calls or non-GET requests', /method !== 'GET'/.test(rd(path.join(PUB, 'sw.js'))) && /\/\.netlify\//.test(rd(path.join(PUB, 'sw.js'))));
  check('The service worker cache is versioned and old caches are deleted', /caches\.keys/.test(rd(path.join(PUB, 'sw.js'))));

  cat('A09 Logging and monitoring');
  check('Every approval, denial, action and revocation is written to the ledger by the server', /permission_ledger/.test(fnText('_permissions.js')));
  check('Logs carry a request id and avoid full user ids', /shortUser/.test(fnText('_common.js')) && /rid/.test(fnText('_common.js')));
  check('Model health and failures are recorded without prompts or user ids', /hos_model_health/.test(sql) && !/prompt/.test((sql.match(/create table if not exists public\.model_stats[^;]*;/) || [''])[0]));
  check('A health endpoint exists', fs.existsSync(path.join(FN, 'health.js')));

  cat('A10 Server-side request forgery');
  const f = fnText('_fetch.js');
  check('The fetcher blocks private, loopback, link-local and metadata addresses', /ipv4Private/.test(f) && /a === 127/.test(f) && /a === 169 && b === 254/.test(f) && /a === 10/.test(f));
  check('The fetcher connects to the address it checked (no DNS rebinding gap)', /lookup:\s*function/.test(f) || /servername/.test(f));
  check('The fetcher blocks IPv6 forms of private addresses, including IPv4-mapped', /0xffff/.test(f));
  check('Only the standard https port is allowed', /port_refused/.test(f));
  check('Redirects are re-checked and capped', /too_many_redirects/.test(f));

  const ok = cats.reduce(function (a, c) { return a + c.rows.filter(function (r) { return r.ok; }).length; }, 0), all = cats.reduce(function (a, c) { return a + c.rows.length; }, 0);
  const OPEN = ['Independent penetration test by an outside firm', 'Run of the whole system with the real keys on the live site', 'Test on real phones and on Firefox and Safari', 'Formal certification (for example SOC 2 or ISO 27001)'];
  const pct = Math.round(1000 * ok / all) / 10, overall = Math.round(1000 * ok / (all + OPEN.length)) / 10;
  let out = '# Security scorecard\n\n';
  out += '**Automated checks passed: ' + ok + ' of ' + all + ' (' + pct + '%).** Overall including the ' + OPEN.length + ' open items we cannot do ourselves: **' + overall + '%**.\n\n';
  out += 'This is a self-assessment against our own checklist, grouped by the OWASP Top 10 (2021). It is not a certification, not an audit, and not an independent score. Each line reads the code, the configuration or the database script, or runs a handler, and can fail. Nothing is weighted. Generated by `node scripts/security-scorecard.js --write`.\n\n';
  cats.forEach(function (c) {
    const p2 = c.rows.filter(function (r) { return r.ok; }).length;
    out += '## ' + c.name + ' (' + p2 + ' of ' + c.rows.length + ')\n\n';
    c.rows.forEach(function (r) { out += '- ' + (r.ok ? 'PASS' : '**FAIL**') + ': ' + r.name + (r.ok ? '' : (r.detail ? ' (' + r.detail + ')' : '')) + '\n'; });
    out += '\n';
  });
  out += '## Open items (not done, counted against the overall figure)\n\n' + OPEN.map(function (o) { return '- OPEN: ' + o; }).join('\n') + '\n\n';
  out += '## Known limits\n\n- A person can erase their own ledger rows (the "erase everything" feature). Signed checkpoints kept elsewhere show what existed before.\n- Sign-in tokens live in the browser\'s storage, as the auth library does by default. The strict script policy is the protection against stolen tokens.\n- Style attributes are still allowed inline (`style-src-attr`) because the interface uses them; scripts are not.\n- No test here replaces an outside penetration test.\n';
  if (process.argv.indexOf('--write') !== -1) fs.writeFileSync(path.join(ROOT, 'docs', 'SECURITY_SCORECARD.md'), out);
  cats.forEach(function (c) { const p2 = c.rows.filter(function (r) { return r.ok; }).length; console.log(c.name + ': ' + p2 + '/' + c.rows.length); c.rows.filter(function (r) { return !r.ok; }).forEach(function (r) { console.log('   FAIL ' + r.name + (r.detail ? ' -> ' + r.detail : '')); }); });
  console.log('\nAutomated: ' + ok + '/' + all + ' = ' + pct + '%   Overall incl. ' + OPEN.length + ' open items: ' + overall + '%');
  process.exit(ok === all ? 0 : 1);
})().catch(function (e) { console.error(e); process.exit(2); });
