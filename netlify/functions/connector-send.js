'use strict';
const crypto = require('crypto');
const { api, cleanText, json, ApiError, log, assertStrongAuth } = require('./_common');
const { authorizeIntention, appendLedger, UUID_RE } = require('./_ledger');
const { verifyApproval } = require('./_permissions');
const { recordEvent } = require('./_events');
const { safePost, FetchRefused } = require('./_fetch');

// Send one approved message to a company system.
//
// Safety rules, all enforced here on the server:
//  - People can only choose from destinations the OPERATOR configured in HOS_CONNECTORS. There is no
//    way to type an address, so this cannot be pointed at an internal or arbitrary host.
//  - A confirmed email, a recorded human approval with the right wording (30 minutes, single use,
//    not revoked) and a second-factor session (if the person turned that on) are all required.
//  - The message is signed (HMAC-SHA256 with that destination's secret) so the receiving system can
//    verify it came from here, was not changed, and is not an old message replayed.
//  - Every send is written into the same tamper-evident ledger as the approval that allowed it.
// What this does not do: it cannot know what the receiving system does with the message, and
// "delivered" means the system answered with a success code.

const DAILY_CAP = 20;

function connectors() {
  let c; try { c = JSON.parse(process.env.HOS_CONNECTORS || '{}'); } catch (e) { return {}; }
  const out = {};
  Object.keys(c || {}).slice(0, 5).forEach(function (id) {
    const x = c[id];
    if (/^[a-z0-9_-]{1,30}$/.test(id) && x && typeof x.url === 'string' && typeof x.secret === 'string' && x.secret.length >= 16) out[id] = { label: String(x.label || id).slice(0, 60), url: x.url, secret: x.secret };
  });
  return out;
}
function sign(secret, ts, body) { return 'sha256=' + crypto.createHmac('sha256', secret).update(ts + '.' + body).digest('hex'); }

exports.handler = api(async function (ctx) {
  const all = connectors();
  const action = ctx.body.action || 'send';
  if (action === 'list') return json(200, { connectors: Object.keys(all).map(function (id) { return { id: id, label: all[id].label }; }) });
  if (action !== 'send') throw new ApiError(400, 'bad_action', 'Unknown action.');
  assertStrongAuth(ctx);

  const id = String(ctx.body.connector || '');
  const dest = all[id];
  if (!dest) throw new ApiError(400, 'unknown_connector', 'That company system is not connected on this deployment.');
  const message = cleanText(ctx.body.message, 2000);
  const approvalId = ctx.body.approvalId, intentionId = ctx.body.intentionId;
  if (!message) throw new ApiError(400, 'missing_fields', 'Write the message to send first.');
  if (!UUID_RE.test(String(approvalId || '')) || !UUID_RE.test(String(intentionId || ''))) throw new ApiError(403, 'approval_required', 'A recorded human approval is required before anything is sent.');
  if (ctx.user.is_anonymous || !ctx.user.email) throw new ApiError(403, 'verify_email_required', 'Add and confirm your email under My data first, so the receiving system knows who approved this.');

  const sb = ctx.supabase;
  const auth = await authorizeIntention(sb, ctx.user.id, intentionId);
  const appr = await verifyApproval(sb, ctx.user.id, { scope: 'connector', approvalId: approvalId, intentionId: intentionId });

  const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
  const cnt = await sb.from('connector_dispatches').select('id', { count: 'exact', head: true }).eq('user_id', ctx.user.id).gte('created_at', dayStart.toISOString());
  if (cnt.error) { log('error', 'connector_table_unreadable', { code: cnt.error.code }); throw new ApiError(503, 'not_configured', 'Connector tables are not installed yet. Run supabase/hardening.sql.'); }
  if ((cnt.count || 0) >= DAILY_CAP) throw new ApiError(429, 'connector_cap', 'Daily limit for company-system messages reached (' + DAILY_CAP + ').');

  let host; try { host = new URL(dest.url).hostname; } catch (e) { throw new ApiError(503, 'not_configured', 'That connection is set up incorrectly.'); }
  const ins = await sb.from('connector_dispatches').insert({ approval_id: approvalId, user_id: ctx.user.id, intention_id: intentionId, destination_host: host, status: 'pending' }).select('id').single();
  if (ins.error) {
    if (ins.error.code === '23505') throw new ApiError(409, 'approval_used', 'That approval was already used. Approve again to send another.');
    throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.');
  }
  const ts = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ event: 'approved_action', connector: id, intention_id: intentionId, approval_id: approvalId, approved_by: ctx.user.email, approved_wording: String(appr && appr.permission || '').slice(0, 300), message: message, sent_at: new Date().toISOString() });
  let res;
  try {
    res = await safePost(dest.url, { 'Content-Type': 'application/json', 'User-Agent': 'HybridOctopusOS-Connector/1.0', 'X-HOS-Timestamp': ts, 'X-HOS-Approval-Id': approvalId, 'X-HOS-Signature': sign(dest.secret, ts, body) }, body, module.exports.__deps);
  } catch (e) {
    await sb.from('connector_dispatches').delete().eq('id', ins.data.id);   // approval stays usable for a retry
    log('error', 'connector_failed', { code: e instanceof FetchRefused ? e.code : 'error' });
    throw new ApiError(502, 'send_failed', e instanceof FetchRefused ? 'The company system could not be reached safely: ' + e.message : 'The company system could not be reached. Please try again.');
  }
  const okStatus = res.status >= 200 && res.status < 300;
  if (!okStatus) {
    await sb.from('connector_dispatches').delete().eq('id', ins.data.id);
    throw new ApiError(502, 'send_failed', 'The company system answered with an error (HTTP ' + res.status + '). Nothing was recorded as sent, so you can retry with the same approval.');
  }
  const respHash = crypto.createHash('sha256').update(res.body || '').digest('hex');
  await sb.from('connector_dispatches').update({ status: 'sent', http_status: res.status, response_hash: respHash }).eq('id', ins.data.id);
  const ledger = await appendLedger(sb, ctx.user.id, { intentionId: intentionId, teamId: auth.teamId, action: 'granted', stage: 'Action',
    permission: 'Executed under approval: message sent to company system "' + dest.label + '" (HTTP ' + res.status + ')' }).catch(function () { return null; });
  await recordEvent(sb, ctx.user.id, intentionId, 'connector', true, { connector: id, host: host, status: res.status });
  return json(200, { sent: true, connector: dest.label, httpStatus: res.status, ledgerHash: ledger && ledger.hash });
}, { rateLimit: false, maxBody: 6000 });

exports.connectors = connectors;
exports.sign = sign;
