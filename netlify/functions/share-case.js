const crypto = require('crypto');
const { api, json, ApiError, log, cleanText } = require('./_common');
const { authorizeIntention, appendLedger, UUID_RE } = require('./_ledger');

// Second guarded real-world action: publish a read-only link to a frozen
// summary of one case.
//   create {intentionId, approvalId}  -> {url, shareId, expiresAt}
//   revoke {shareId}                  -> {revoked:true}
//
// Rules, all enforced here and not in the browser:
//   1. the caller needs a confirmed email (so published content is attributable),
//   2. the approval must be a ledger entry granted at the Approval stage, by the
//      caller, for this very case, under 30 minutes old, whose wording is the
//      sharing approval (an email approval cannot be reused to publish),
//   3. one approval creates one link (unique approval_id),
//   4. at most 5 active links per person,
//   5. the link shows a frozen copy, expires after 7 days and can be revoked,
//   6. the secret is only in the link's #fragment and only its hash is stored.
// Creation and revocation are written to the same tamper evident ledger.

const APPROVAL_MAX_AGE_MS = 30 * 60 * 1000;
const EXPIRY_MS = 7 * 24 * 3600 * 1000;
const MAX_ACTIVE = 5;
const APPROVAL_WORDING = /^Approved sharing a read-only link/;

function clip(v, n) { return typeof v === 'string' ? v.slice(0, n) : ''; }
function list(a, n, m) { return Array.isArray(a) ? a.slice(0, n).map(function (x) { return clip(String(x), m); }) : []; }

// A deliberately small, frozen summary. Nothing from the person's profile,
// goals, lessons, ledger or account is included.
function buildSnapshot(row) {
  const r = row.recommendation || {}, c = row.consequence || {}, cmp = row.comparison || null;
  const snap = {
    question: clip(row.intention, 300),
    domain: clip(row.domain || '', 40),
    createdAt: row.created_at || null,
    recommendation: row.recommendation ? {
      headline: clip(r.headline, 300),
      confidence: Math.min(95, Math.max(0, Number(r.confidence) || 0)),
      reasoning: list(r.reasoning, 6, 400), evidence: list(r.evidence, 6, 400),
      risks: list(r.risks, 6, 300), alternatives: list(r.alternatives, 6, 300),
    } : null,
    consequence: row.consequence ? {
      expected: clip(c.expected, 600), risks: clip(c.risks, 600), riskLevel: ['low', 'medium', 'high'].indexOf(c.riskLevel) === -1 ? '' : c.riskLevel,
    } : null,
    comparison: cmp && Array.isArray(cmp.options) ? {
      certainty: clip(cmp.certainty, 20), tradeoff: clip(cmp.tradeoff, 400), leading: clip(cmp.leading, 120),
      options: cmp.options.slice(0, 4).map(function (o) {
        return { name: clip(o.name, 120), summary: clip(o.summary, 300), assumptions: list(o.assumptions, 4, 200), pros: list(o.pros, 4, 200), cons: list(o.cons, 4, 200),
          consequence: clip(o.consequence, 300), reversibility: clip(o.reversibility, 20), effort: clip(o.effort, 20), confidence: Math.min(95, Math.max(0, Number(o.confidence) || 0)) };
      }),
    } : null,
  };
  return snap;
}

exports.handler = api(async function (ctx) {
  const sb = ctx.supabase, uid = ctx.user.id, action = ctx.body.action;
  if (ctx.user.is_anonymous || !ctx.user.email) {
    throw new ApiError(403, 'verify_email_required', 'To publish a link, add and confirm your email under My data first, so what is shared is attributable to you.');
  }

  if (action === 'revoke') {
    const shareId = String(ctx.body.shareId || '');
    if (!UUID_RE.test(shareId)) throw new ApiError(400, 'bad_share', 'That link could not be found.');
    const { data: row, error } = await sb.from('case_shares').select('id, user_id, intention_id, revoked_at').eq('id', shareId).maybeSingle();
    if (error) throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.');
    if (!row || row.user_id !== uid) throw new ApiError(404, 'not_found', 'That link could not be found.');
    if (!row.revoked_at) {
      const up = await sb.from('case_shares').update({ revoked_at: new Date().toISOString() }).eq('id', shareId);
      if (up.error) throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.');
      await appendLedger(sb, uid, { intentionId: row.intention_id, action: 'revoked', stage: 'Action', permission: 'Revoked a shared case link' }).catch(function () { return null; });
    }
    return json(200, { revoked: true });
  }

  if (action !== 'create') throw new ApiError(400, 'bad_action', 'Unknown action.');
  const approvalId = ctx.body.approvalId, intentionId = ctx.body.intentionId;
  if (!UUID_RE.test(String(approvalId || '')) || !UUID_RE.test(String(intentionId || ''))) {
    throw new ApiError(403, 'approval_required', 'A recorded human approval is required before anything is published.');
  }
  const auth = await authorizeIntention(sb, uid, intentionId);
  if (auth.intention.user_id !== uid) throw new ApiError(403, 'not_authorized', 'Only the person who created a case can publish it.');

  const { data: appr, error: apprErr } = await sb.from('permission_ledger')
    .select('id, user_id, intention_id, action, stage, permission, created_at').eq('id', approvalId).maybeSingle();
  if (apprErr) { log('error', 'approval_lookup_failed', { code: apprErr.code }); throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.'); }
  if (!appr || appr.user_id !== uid || appr.intention_id !== intentionId || appr.action !== 'granted' || appr.stage !== 'Approval' || !APPROVAL_WORDING.test(String(appr.permission || ''))) {
    throw new ApiError(403, 'approval_required', 'A recorded human approval for sharing is required before anything is published.');
  }
  if (Date.now() - new Date(appr.created_at).getTime() > APPROVAL_MAX_AGE_MS) throw new ApiError(403, 'approval_expired', 'That approval has expired. Please approve again.');

  const act = await sb.from('case_shares').select('id', { count: 'exact', head: true }).eq('user_id', uid).is('revoked_at', null).gt('expires_at', new Date().toISOString());
  if (act.error) { log('error', 'shares_table_missing', { code: act.error.code }); throw new ApiError(503, 'not_configured', 'Sharing is not installed yet. Run supabase/hardening.sql.'); }
  if ((act.count || 0) >= MAX_ACTIVE) throw new ApiError(429, 'share_cap', 'You already have ' + MAX_ACTIVE + ' active links. Revoke one first.');

  const full = await sb.from('intentions').select('intention, domain, recommendation, consequence, comparison, created_at').eq('id', intentionId).maybeSingle();
  if (full.error || !full.data) throw new ApiError(404, 'not_found', 'That item could not be found.');
  if (!full.data.recommendation) throw new ApiError(400, 'nothing_to_share', 'There is no recommendation on this case yet.');
  const snapshot = buildSnapshot(full.data);
  const title = cleanText(snapshot.recommendation.headline || snapshot.question, 140) || 'Shared case';

  const token = crypto.randomBytes(24).toString('base64url');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + EXPIRY_MS).toISOString();
  const ins = await sb.from('case_shares').insert({ user_id: uid, intention_id: intentionId, approval_id: approvalId, token_hash: hash, title: title, snapshot: snapshot, expires_at: expiresAt }).select('id').single();
  if (ins.error) {
    if (ins.error.code === '23505') throw new ApiError(409, 'approval_used', 'That approval was already used. Approve again to create another link.');
    log('error', 'share_insert_failed', { code: ins.error.code });
    throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.');
  }
  await appendLedger(sb, uid, { intentionId: intentionId, teamId: auth.teamId, action: 'granted', stage: 'Action', permission: 'Executed under approval: published a read-only case link, expires ' + expiresAt.slice(0, 10) }).catch(function () { return null; });

  const h = (ctx.event && ctx.event.headers) || {};
  const origin = /^https?:\/\/[A-Za-z0-9.:-]{1,200}$/.test(String(h.origin || '')) ? h.origin : (h.host ? 'https://' + String(h.host).slice(0, 200) : '');
  return json(200, { shareId: ins.data.id, url: origin + '/share.html#t=' + token, expiresAt: expiresAt });
}, { rateLimit: false, maxBody: 2000 });
