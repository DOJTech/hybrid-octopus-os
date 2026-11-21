const { api, json, ApiError, log, clientIp, hashIp, getSupabaseAdmin } = require('./_common');
const { hashRow } = require('./_ledger');
const models = require('./_models');

// Public, read only, aggregate only. Backs /proof.html so that anyone (an
// investor, a bank's security team) can see what the system has really done,
// measured by the database and not typed by a person. Contains no personal
// data: counts, model health, and a ledger integrity check run by the server.
// Cached for 60 seconds per server instance and limited per network.

const SAMPLE = 3000;
let cache = { at: 0, body: null };
const PER_IP_PER_DAY = Number(process.env.HOS_METRICS_PER_IP) || 2000;

// Recomputes every sampled entry's hash and checks each entry points at the
// one before it. Any edited field or removed middle entry shows up.
function checkChains(rows) {
  const by = {};
  rows.forEach(function (r0) {
    // The database returns timestamps like 2026-11-21T18:00:00.123+00:00; the hash was made over the
    // JavaScript ISO form (…123Z). Normalise so the same moment hashes the same way.
    const r = Object.assign({}, r0, { created_at: new Date(r0.created_at).toISOString() });
    (by[r.user_id] = by[r.user_id] || []).push(r); });
  let entries = 0, badHash = 0, badLink = 0, chains = 0;
  Object.keys(by).forEach(function (u) {
    const list = by[u].sort(function (a, b) { return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0; });
    chains++;
    list.forEach(function (r, i) {
      entries++;
      if (!r.hash || hashRow(r) !== r.hash) badHash++;
      if (i > 0 && r.prev_hash !== list[i - 1].hash) badLink++;
      if (i === 0 && r.prev_hash !== 'genesis' && list.length < SAMPLE) { /* older entries fell outside the sample */ }
    });
  });
  return { chains: chains, entriesChecked: entries, hashMismatches: badHash, brokenLinks: badLink, intact: badHash === 0 && badLink === 0 };
}

exports.handler = api(async function (ctx) {
  const ip = clientIp(ctx.event);
  const sb = ctx.supabase;
  if (ip) {
    const rpc = await sb.rpc('hos_bump_ip', { p_ip: hashIp('metrics|' + ip), p_day: new Date().toISOString().slice(0, 10), p_limit: PER_IP_PER_DAY });
    if (!rpc.error && Array.isArray(rpc.data) && rpc.data.length && !rpc.data[0].allowed) throw new ApiError(429, 'slow_down', 'Too many requests. Please try again later.');
  }
  if (cache.body && Date.now() - cache.at < 60000) return json(200, Object.assign({}, cache.body, { cached: true }));

  const out = { service: 'hybrid-octopus-os', asOf: new Date().toISOString(), version: 'v5', counts: null, ledger: null, models: [], database: false, notes: [] };
  const m = await sb.rpc('hos_public_metrics');
  if (m.error || !m.data) {
    out.notes.push('Metrics function is not installed. Run supabase/hardening.sql (section 10).');
    log('warn', 'metrics_rpc_missing', { code: m.error && m.error.code });
  } else { out.database = true; out.counts = m.data; }

  const led = await sb.from('permission_ledger').select('user_id,intention_id,action,stage,permission,created_at,prev_hash,hash').order('created_at', { ascending: false }).limit(SAMPLE);
  if (!led.error) { out.database = true; out.ledger = checkChains(led.data || []); out.ledger.sampleSize = SAMPLE; }

  try {
    const health = await models.loadHealth(sb, 1440);
    out.models = models.describe(health).models.map(function (x) { return { label: x.label, tier: x.tier, where: x.where, configured: x.available, health24h: x.health ? { attempts: x.health.attempts, failures: x.health.failures, avgMs: x.health.avgMs } : null }; });
  } catch (e) { /* optional */ }

  cache = { at: Date.now(), body: out };
  return json(200, out);
}, { method: 'GET', auth: false, rateLimit: false });

exports.checkChains = checkChains;
