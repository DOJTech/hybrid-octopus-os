#!/usr/bin/env node
// Static scanner for Netlify function files. Usage: node scripts/audit-function.js path/to/file.js [more files or folders]
// It finds common weaknesses by pattern. It is a first pass, NOT a replacement for a human reading the code.
const fs = require('fs'), path = require('path');
const RULES = [
  { id: 'no-auth', sev: 'HIGH', msg: 'No sign-in check found (no api() wrapper, getUser or Authorization handling). Anyone on the internet may call it.', test: s => !/\bapi\s*\(|getUser|authorization|auth\s*:\s*false/i.test(s) },
  { id: 'public-flag', sev: 'MEDIUM', msg: 'Marked auth:false. Confirm this function is meant to be public and returns nothing private.', test: s => /auth\s*:\s*false/.test(s) },
  { id: 'service-role-unscoped', sev: 'HIGH', msg: 'Uses the service-role key but no .eq("user_id", ...) filter or ownership check was found. The service role bypasses row security, so every query must be scoped to the caller.', test: s => /SERVICE_ROLE/.test(s) && !/\.eq\(\s*['"](user_id|owner_id)['"]/.test(s) && !/user_id\s*[:=]/.test(s) },
  { id: 'eval', sev: 'CRITICAL', msg: 'eval / new Function / vm: runs text as code.', test: s => /\beval\s*\(|new\s+Function\s*\(|require\(['"]vm['"]\)/.test(s) },
  { id: 'child-process', sev: 'CRITICAL', msg: 'child_process: can run shell commands.', test: s => /child_process|\bexecSync\b|\bspawnSync\b/.test(s) },
  { id: 'wildcard-cors', sev: 'MEDIUM', msg: 'Access-Control-Allow-Origin: * lets any website call this from a visitor\'s browser.', test: s => /Access-Control-Allow-Origin['"]?\s*[:,]\s*['"]\*/i.test(s) },
  { id: 'no-method-check', sev: 'LOW', msg: 'No HTTP method check (httpMethod). Unexpected methods are processed.', test: s => !/httpMethod|method\s*:\s*['"]|\bapi\s*\(/.test(s) },
  { id: 'unbounded-body', sev: 'MEDIUM', msg: 'Parses the request body with no size limit (no maxBody or length check).', test: s => /JSON\.parse\(\s*event\.body/.test(s) && !/maxBody|body\.length|\.length\s*[>]/.test(s) },
  { id: 'sql-concat', sev: 'HIGH', msg: 'SQL or filter built by string concatenation / template with request data. Use parameters or the query builder.', test: s => /(select|insert|update|delete)\s[^;\n]*(\+\s*\w|\$\{)/i.test(s) || /\.or\(\s*[`'"][^`'"]*\$\{/.test(s) },
  { id: 'fetch-user-url', sev: 'HIGH', msg: 'Fetches a URL that may come from the request (SSRF). Use netlify/functions/_fetch.js safeFetch.', test: s => /\bfetch\(\s*(\w+\.)?(url|href|link|endpoint|uri)\b/.test(s) || /\bfetch\(\s*(body|b|data|params|input|req|payload|args)\b/.test(s) || /\bfetch\(\s*`?\$\{(body|data|params|input|url)/.test(s) },
  { id: 'secret-log', sev: 'HIGH', msg: 'Logs a key, token or secret.', test: s => /console\.(log|error|info)\([^)]*(KEY|SECRET|TOKEN|PASSWORD|Authorization)/i.test(s) },
  { id: 'hardcoded-secret', sev: 'CRITICAL', msg: 'Looks like a hard-coded secret (long key literal).', test: s => /(sk_live_|gsk_[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]{20,}|re_[A-Za-z0-9]{20,})/.test(s) },
  { id: 'error-leak', sev: 'MEDIUM', msg: 'Returns raw error text or stack to the caller.', test: s => /body\s*:\s*JSON\.stringify\(\s*\{[^}]*(e|err|error)\.(message|stack)/.test(s) },
  { id: 'weak-compare', sev: 'MEDIUM', msg: 'Compares a secret or signature with === ; use crypto.timingSafeEqual.', test: s => /(signature|secret|token|hmac)\w*\s*===?\s*|===?\s*\w*(signature|secret|hmac)/i.test(s) && !/timingSafeEqual/.test(s) },
  { id: 'webhook-unsigned', sev: 'HIGH', msg: 'Looks like a webhook handler but no signature verification (hmac / signature / svix) was found.', test: s => /webhook|didit/i.test(s) && !/hmac|signature|svix|timingSafeEqual/i.test(s) },
  { id: 'random', sev: 'MEDIUM', msg: 'Math.random used; do not use it for tokens, ids or secrets (use crypto.randomBytes).', test: s => /Math\.random\(/.test(s) },
];
function files(p) { const st = fs.statSync(p); if (st.isDirectory()) return fs.readdirSync(p).filter(f => /\.(c|m)?js$/.test(f)).map(f => path.join(p, f)); return [p]; }
function scan(src, name) {
  const lib = path.basename(name).startsWith('_');
  return RULES.filter(r => !(lib && ['no-auth', 'no-method-check', 'public-flag'].includes(r.id))).filter(r => r.test(src)).map(r => ({ file: name, rule: r.id, severity: r.sev, message: r.msg }));
}
module.exports = { scan, RULES };
if (require.main === module) {
  const targets = process.argv.slice(2);
  if (!targets.length) { console.error('Usage: node scripts/audit-function.js <file-or-folder> ...'); process.exit(2); }
  let all = [];
  for (const t of targets) for (const f of files(t)) all = all.concat(scan(fs.readFileSync(f, 'utf8'), f));
  const order = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 }; all.sort((a, b) => order[a.severity] - order[b.severity]);
  for (const x of all) console.log(`[${x.severity}] ${x.file}: ${x.rule} - ${x.message}`);
  console.log(`\n${all.length} finding(s). This is a pattern scan, not a full audit: send the files for a line-by-line read.`);
  process.exit(all.some(x => x.severity === 'CRITICAL' || x.severity === 'HIGH') ? 1 : 0);
}
