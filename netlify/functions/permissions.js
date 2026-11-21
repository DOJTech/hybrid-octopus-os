const { api, json, ApiError } = require('./_common');
const { authorizeIntention, appendLedger, UUID_RE } = require('./_ledger');
const { activeApprovals, revokedTag, isRevoked, SCOPES } = require('./_permissions');
const { recordEvent } = require('./_events');

// Trust Kernel controls.
//   {action:"list", intentionId}              -> every approval on a case with its live status
//   {action:"revoke", intentionId, approvalId} -> writes a "revoked" entry into the tamper-evident ledger
// A revoked approval is refused by the central verifier from that moment on.
exports.handler = api(async function (ctx) {
  const sb = ctx.supabase, uid = ctx.user.id, b = ctx.body;
  if (!UUID_RE.test(String(b.intentionId || ''))) throw new ApiError(400, 'bad_intention', 'That item could not be found.');
  const auth = await authorizeIntention(sb, uid, b.intentionId);
  if (auth.intention.user_id !== uid) throw new ApiError(403, 'not_authorized', 'Only the person who created a case can manage its permissions.');
  if (b.action === 'list') {
    return json(200, { approvals: await activeApprovals(sb, uid, b.intentionId), scopes: Object.keys(SCOPES).map(function (k) { return { id: k, label: SCOPES[k].label, risk: SCOPES[k].risk }; }) });
  }
  if (b.action === 'revoke') {
    if (!UUID_RE.test(String(b.approvalId || ''))) throw new ApiError(400, 'bad_approval', 'That approval could not be found.');
    const all = await activeApprovals(sb, uid, b.intentionId);
    const target = all.filter(function (a) { return a.id === b.approvalId; })[0];
    if (!target) throw new ApiError(404, 'not_found', 'That approval could not be found on this case.');
    if (await isRevoked(sb, uid, b.intentionId, b.approvalId)) return json(200, { revoked: true, already: true });
    const e = await appendLedger(sb, uid, { intentionId: b.intentionId, teamId: auth.teamId, action: 'revoked', stage: 'Approval',
      permission: 'Revoked: ' + target.label + ' ' + revokedTag(b.approvalId) });
    await recordEvent(sb, uid, b.intentionId, 'permission', true, { step: 'revoked', scope: target.scope });
    return json(200, { revoked: true, ledgerHash: e.hash });
  }
  throw new ApiError(400, 'bad_action', 'Unknown action.');
}, { rateLimit: false, maxBody: 600 });
