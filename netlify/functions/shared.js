const crypto = require('crypto');
const { api, json, ApiError, log, clientIp, hashIp } = require('./_common');

// Public, read-only. Anyone holding the link can read the frozen summary until
// it expires or is revoked. The token is hashed before lookup; every miss looks
// the same (not found) so nobody can tell expired from revoked from invented.
// Per network limit stops token guessing; tokens are 192 bits so guessing is
// not realistic anyway.
const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
const PER_IP_PER_DAY = Number(process.env.HOS_SHARE_VIEWS_PER_IP) || 600;

exports.handler = api(async function (ctx) {
  const t = String((ctx.event.queryStringParameters || {}).t || '');
  const miss = new ApiError(404, 'not_found', 'This link is not available. It may have expired or been withdrawn.');
  if (!TOKEN_RE.test(t)) throw miss;
  const ip = clientIp(ctx.event);
  if (ip) {
    const rpc = await ctx.supabase.rpc('hos_bump_ip', { p_ip: hashIp('share|' + ip), p_day: new Date().toISOString().slice(0, 10), p_limit: PER_IP_PER_DAY });
    if (!rpc.error && Array.isArray(rpc.data) && rpc.data.length && !rpc.data[0].allowed) throw new ApiError(429, 'slow_down', 'Too many requests. Please try again later.');
  }
  const r = await ctx.supabase.rpc('hos_share_view', { p_hash: crypto.createHash('sha256').update(t).digest('hex') });
  if (r.error) { log('error', 'share_view_failed', { code: r.error.code || null }); throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.'); }
  if (!Array.isArray(r.data) || !r.data.length) throw miss;
  const row = r.data[0];
  const res = json(200, { title: row.title, snapshot: row.snapshot, expiresAt: row.expires_at });
  res.headers['X-Robots-Tag'] = 'noindex, nofollow';
  res.headers['Referrer-Policy'] = 'no-referrer';
  return res;
}, { method: 'GET', auth: false, rateLimit: false });
