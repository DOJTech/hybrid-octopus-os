'use strict';
// The Trust Kernel's single decision point. Every real-world action calls
// verifyApproval() and nothing else decides. An approval is a ledger entry the
// human created; it only counts when ALL of this is true:
//   - it exists, belongs to the caller and to this exact case
//   - it is a human "granted" at the Approval stage
//   - its wording matches the scope being exercised (an email approval cannot
//     be spent on research or on publishing, and so on)
//   - it is under 30 minutes old
//   - it has not been revoked (a later "revoked" ledger entry names it)
// Single use is enforced separately, by a unique key in each tool's own table.
const { ApiError, log } = require('./_common');
const { UUID_RE } = require('./_ledger');

const { classifyRisk } = require('./_risk');

const MAX_AGE_MS = 30 * 60 * 1000;

const SCOPES = {
  email:    { label: 'Send one email',                      wording: null, not: /^Approved (sharing a read-only link|research on supplied sources|security action|sending to a company system)/,                                 risk: 'external message' },
  secops:   { label: 'Apply one security action',           wording: /^Approved security action/,            risk: 'changes a (sandbox) system' },
  share:    { label: 'Publish a read-only case link',       wording: /^Approved sharing a read-only link/,   risk: 'public link' },
  connector:{ label: 'Send one message to a company system', wording: /^Approved sending to a company system/, risk: 'outbound message to a connected system' },
  research: { label: 'Read sources you supplied',           wording: /^Approved research on supplied sources/, risk: 'outbound web read' },
};

function revokedTag(id) { return '[approval:' + id + ']'; }

async function isRevoked(sb, userId, intentionId, approvalId) {
  const r = await sb.from('permission_ledger').select('permission, action, intention_id')
    .eq('user_id', userId).eq('action', 'revoked');
  if (r.error) { log('error', 'revocation_lookup_failed', { code: r.error.code }); throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.'); }
  const tag = revokedTag(approvalId);
  return (r.data || []).some(function (x) { return x.intention_id === intentionId && String(x.permission || '').indexOf(tag) !== -1; });
}

async function verifyApproval(sb, userId, opts) {
  const scope = SCOPES[opts.scope];
  if (!scope) throw new ApiError(500, 'bad_scope', 'Unknown permission scope.');
  const deny = function (code, msg) { return new ApiError(403, code, msg || 'A recorded human approval is required before this action.'); };
  if (!UUID_RE.test(String(opts.approvalId || '')) || !UUID_RE.test(String(opts.intentionId || ''))) throw deny('approval_required');
  const q = await sb.from('permission_ledger')
    .select('id, user_id, intention_id, action, stage, permission, created_at').eq('id', opts.approvalId).maybeSingle();
  if (q.error) { log('error', 'approval_lookup_failed', { code: q.error.code }); throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.'); }
  const a = q.data;
  if (!a || a.user_id !== userId || a.intention_id !== opts.intentionId || a.action !== 'granted' || a.stage !== 'Approval') throw deny('approval_required');
  if (scope.wording && !scope.wording.test(String(a.permission || ''))) throw deny('approval_required', 'A recorded human approval for this specific action is required.');
  if (scope.not && scope.not.test(String(a.permission || ''))) throw deny('approval_required', 'A recorded human approval for this specific action is required.');
  if (Date.now() - new Date(a.created_at).getTime() > (opts.maxAgeMs || MAX_AGE_MS)) throw deny('approval_expired', 'That approval has expired. Please approve again.');
  if (await isRevoked(sb, userId, opts.intentionId, opts.approvalId)) throw deny('approval_revoked', 'That approval was revoked.');
  await requireSecondApprover(sb, scope, a, opts, deny);
  return a;
}

// Two-person rule. A high-risk case that belongs to a team with two or more owners/approvers needs a
// second, different owner or approver to have approved the same kind of action, within the same 30
// minutes, and not revoked. Risk is recomputed from the case text here, so it cannot be edited away.
async function requireSecondApprover(sb, scope, a, opts, deny) {
  const it = await sb.from('intentions').select('intention, team_id').eq('id', opts.intentionId).maybeSingle();
  if (it.error) throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.');
  if (!it.data || !it.data.team_id || classifyRisk(it.data.intention) !== 'high') return;
  const tm = await sb.from('team_members').select('user_id, role').eq('team_id', it.data.team_id);
  if (tm.error) throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.');
  const approvers = (tm.data || []).filter(function (m) { return m.user_id && (m.role === 'owner' || m.role === 'approver'); });
  if (approvers.length < 2) return;
  const rows = await sb.from('permission_ledger').select('id, user_id, permission, created_at')
    .eq('intention_id', opts.intentionId).eq('action', 'granted').eq('stage', 'Approval');
  if (rows.error) throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.');
  for (const r of (rows.data || [])) {
    if (r.user_id === a.user_id || !approvers.some(function (m) { return m.user_id === r.user_id; })) continue;
    if (Date.now() - new Date(r.created_at).getTime() > (opts.maxAgeMs || MAX_AGE_MS)) continue;
    if (scope.wording && !scope.wording.test(String(r.permission || ''))) continue;
    if (scope.not && scope.not.test(String(r.permission || ''))) continue;
    if (await isRevoked(sb, r.user_id, opts.intentionId, r.id)) continue;
    return;
  }
  throw deny('second_approver_required', 'This is a high-risk action on a team. A second owner or approver must also approve it before it can run.');
}

// What the person can currently see and revoke: live approvals for one case.
async function activeApprovals(sb, userId, intentionId) {
  const r = await sb.from('permission_ledger').select('id, action, stage, permission, created_at, intention_id')
    .eq('user_id', userId).order('created_at', { ascending: false }).limit(200);
  if (r.error) throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.');
  const rows = (r.data || []).filter(function (x) { return x.intention_id === intentionId; });
  const revoked = rows.filter(function (x) { return x.action === 'revoked'; }).map(function (x) { return String(x.permission || ''); }).join('\n');
  const now = Date.now();
  return rows.filter(function (x) { return x.action === 'granted' && x.stage === 'Approval'; }).map(function (x) {
    const age = now - new Date(x.created_at).getTime();
    const scope = Object.keys(SCOPES).filter(function (k) { return SCOPES[k].wording && SCOPES[k].wording.test(String(x.permission || '')); })[0] || 'email';
    const isRev = revoked.indexOf(revokedTag(x.id)) !== -1;
    return { id: x.id, scope: scope, label: SCOPES[scope].label, text: String(x.permission || '').slice(0, 200), createdAt: x.created_at,
      status: isRev ? 'revoked' : age > MAX_AGE_MS ? 'expired' : 'active', expiresAt: new Date(new Date(x.created_at).getTime() + MAX_AGE_MS).toISOString() };
  });
}

module.exports = { requireSecondApprover, SCOPES, MAX_AGE_MS, verifyApproval, activeApprovals, revokedTag, isRevoked };
