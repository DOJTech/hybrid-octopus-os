const { api, json, ApiError, getSupabaseAdmin } = require('./_common');
const crypto = require('crypto');

// Deployment self-check for the operator. Tells you, in plain terms, which
// settings and database updates are missing, so a launch does not depend on
// guessing. Disabled (404) unless HOS_ADMIN_TOKEN is set in Netlify. Call it:
//   https://YOUR-SITE/.netlify/functions/diagnose   with header  x-admin-token: <your token>
// Returns only yes/no and short names. Never values, keys or user data.

function same(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }

exports.handler = api(async function (ctx) {
  const token = process.env.HOS_ADMIN_TOKEN;
  if (!token || token.length < 16) throw new ApiError(404, 'not_found', 'Not found.');
  const given = (ctx.event.headers || {})['x-admin-token'] || '';
  if (!same(given, token)) throw new ApiError(404, 'not_found', 'Not found.');
  const sb = ctx.supabase;
  const env = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'GROQ_API_KEY', 'RESEND_API_KEY'].map(function (k) { return { name: k, set: !!process.env[k], required: true }; })
    .concat(['RESEND_FROM', 'HOS_IP_SALT', 'HOS_COMPAT_BASE_URL', 'HOS_ADMIN_TOKEN'].map(function (k) { return { name: k, set: !!process.env[k], required: false }; }));
  const tables = ['intentions', 'permission_ledger', 'memory_items', 'api_usage', 'email_dispatches', 'ip_usage', 'goals', 'model_stats', 'case_shares', 'teams', 'team_members'];
  const tableChecks = [];
  for (const t of tables) { const r = await sb.from(t).select('*', { head: true, count: 'exact' }).limit(1); tableChecks.push({ name: t, ok: !r.error }); }
  const rpcs = [['hos_bump_usage', { p_day: new Date().toISOString().slice(0, 10), p_limit: 1000000 }], ['hos_model_health', { p_minutes: 1 }], ['hos_public_metrics', {}]];
  const rpcChecks = [];
  for (const [n, a] of rpcs) { const r = await sb.rpc(n, a); rpcChecks.push({ name: n, ok: !(r.error && (r.error.code === 'PGRST202' || r.error.code === '42883')) }); }
  const missingEnv = env.filter(function (e) { return e.required && !e.set; }).map(function (e) { return e.name; });
  const missingDb = tableChecks.filter(function (t) { return !t.ok; }).map(function (t) { return t.name; }).concat(rpcChecks.filter(function (t) { return !t.ok; }).map(function (t) { return t.name; }));
  const todo = [];
  if (missingEnv.length) todo.push('In Netlify, add these environment variables: ' + missingEnv.join(', ') + '.');
  if (missingDb.length) todo.push('In Supabase SQL Editor, run supabase/hardening.sql (missing: ' + missingDb.join(', ') + ').');
  return json(200, { ready: !todo.length, todo: todo, env: env, tables: tableChecks, functions: rpcChecks, time: new Date().toISOString() });
}, { method: 'GET', auth: false, rateLimit: false });
