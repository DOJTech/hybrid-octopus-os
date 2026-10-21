const { api, cleanText, json, ApiError, log } = require('./_common');
const { authorizeIntention, appendLedger, UUID_RE } = require('./_ledger');

// The one real world action Hybrid Octopus OS performs: sending an email.
// It is protected by a SERVER SIDE approval gate, not just a button in the
// browser. A send only goes through when ALL of these are true:
//   1. the caller has a confirmed email on their workspace (anonymous
//      workspaces cannot send, so every message is attributable),
//   2. they pass the id of a ledger entry recording a human "granted" at
//      the Approval stage, on the same intention, within the last 30 minutes,
//   3. the intention was classified as an email action,
//   4. that approval has not already been used (single use, enforced by a
//      unique constraint in the database),
//   5. the user is under today's email cap.
// Every sent email is also written back into the tamper evident ledger.
//
// Real limit: on Resend's free tier without a verified sending domain, mail
// can only be delivered to the address on your own Resend account.

const APPROVAL_MAX_AGE_MS = 30 * 60 * 1000;
const DAILY_EMAIL_CAP = 5;
const GLOBAL_DAILY_CAP = Number(process.env.HOS_GLOBAL_EMAIL_CAP) || 200; // across all users, protects the sending domain
const EMAIL_RE = /^[^\s@<>"',;:()]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;

exports.handler = api(async function (ctx) {
  const to = cleanText(ctx.body.to, 254);
  const subject = cleanText(ctx.body.subject, 150).replace(/[\r\n]+/g, ' ');
  const text = cleanText(ctx.body.text, 4000);
  const approvalId = ctx.body.approvalId;
  const intentionId = ctx.body.intentionId;

  if (!to || !subject || !text) throw new ApiError(400, 'missing_fields', 'Recipient, subject and message are all required.');
  if (!EMAIL_RE.test(to)) throw new ApiError(400, 'bad_recipient', 'That recipient address does not look valid.');
  if (!UUID_RE.test(String(approvalId || '')) || !UUID_RE.test(String(intentionId || ''))) {
    throw new ApiError(403, 'approval_required', 'A recorded human approval is required before anything is sent.');
  }
  if (!process.env.RESEND_API_KEY) throw new ApiError(503, 'not_configured', 'Email sending is not configured on this deployment.');

  if (ctx.user.is_anonymous || !ctx.user.email) {
    throw new ApiError(403, 'verify_email_required', 'To send a real email, add and confirm your email under My data first, so the recipient knows who it is from.');
  }

  const sb = ctx.supabase;

  // (3) caller may act on this intention, and it is an email action
  const auth = await authorizeIntention(sb, ctx.user.id, intentionId);
  const u = auth.intention.understanding;
  if (!u || u.actionType !== 'email') throw new ApiError(403, 'not_an_email_action', 'This intention was not classified as an email action.');

  // (2) the approval entry is real, granted, at the Approval stage, for this intention, and fresh
  const { data: appr, error: apprErr } = await sb.from('permission_ledger')
    .select('id, user_id, intention_id, action, stage, created_at').eq('id', approvalId).maybeSingle();
  if (apprErr) { log('error', 'approval_lookup_failed', { code: apprErr.code }); throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.'); }
  if (!appr || appr.user_id !== ctx.user.id || appr.intention_id !== intentionId ||
      appr.action !== 'granted' || appr.stage !== 'Approval') {
    throw new ApiError(403, 'approval_required', 'A recorded human approval is required before anything is sent.');
  }
  if (Date.now() - new Date(appr.created_at).getTime() > APPROVAL_MAX_AGE_MS) {
    throw new ApiError(403, 'approval_expired', 'That approval has expired. Please approve again.');
  }

  // (5) daily cap
  const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
  const { count, error: cntErr } = await sb.from('email_dispatches')
    .select('id', { count: 'exact', head: true }).eq('user_id', ctx.user.id).gte('created_at', dayStart.toISOString());
  if (cntErr) {
    log('error', 'dispatch_table_missing_or_unreadable', { code: cntErr.code });
    throw new ApiError(503, 'not_configured', 'Email safety tables are not installed yet. Run supabase/hardening.sql.');
  }
  const gl = await sb.from('email_dispatches').select('id', { count: 'exact', head: true }).gte('created_at', dayStart.toISOString());
  if (!gl.error && (gl.count || 0) >= GLOBAL_DAILY_CAP) throw new ApiError(429, 'email_busy', 'Email sending is at capacity for today. Please try again tomorrow.');
  if ((count || 0) >= DAILY_EMAIL_CAP) throw new ApiError(429, 'email_cap', 'Daily email limit reached (' + DAILY_EMAIL_CAP + '). Try again tomorrow.');

  // (4) single use: the unique constraint on approval_id makes a second send fail
  const { data: disp, error: dispErr } = await sb.from('email_dispatches')
    .insert({ approval_id: approvalId, user_id: ctx.user.id, intention_id: intentionId, recipient: to, subject: subject, status: 'pending' })
    .select('id').single();
  if (dispErr) {
    if (dispErr.code === '23505') throw new ApiError(409, 'approval_used', 'That approval was already used. Approve again to send another.');
    log('error', 'dispatch_insert_failed', { code: dispErr.code });
    throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.');
  }

  const sender = ctx.user.email;
  const footer = '\n\n—\nSent via Hybrid Octopus OS on behalf of ' + sender + ', who reviewed and approved this message. Reply to contact them directly.';
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, 8000);
    let resp;
    try {
      resp = await fetch('https://api.resend.com/emails', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + process.env.RESEND_API_KEY },
        body: JSON.stringify({
          from: process.env.RESEND_FROM || 'Hybrid Octopus OS <onboarding@resend.dev>',
          to: [to], reply_to: ctx.user.email || undefined,
          subject: subject, text: text + footer,
        }),
      });
    } finally { clearTimeout(timer); }
    const data = await resp.json().catch(function () { return {}; });
    if (!resp.ok) {
      log('error', 'resend_failed', { status: resp.status, detail: String(data && data.message || '').slice(0, 200) });
      await sb.from('email_dispatches').delete().eq('id', disp.id); // approval stays usable for a retry
      throw new ApiError(502, 'send_failed', resp.status === 403 || resp.status === 422
        ? 'The email provider refused this recipient. Until a sending domain is verified, mail can only go to the account owner address.'
        : 'The email provider could not send this message. Please try again.');
    }
    await sb.from('email_dispatches').update({ status: 'sent', provider_id: data && data.id || null }).eq('id', disp.id);
    const ledger = await appendLedger(sb, ctx.user.id, {
      intentionId: intentionId, teamId: auth.teamId, action: 'granted', stage: 'Action',
      permission: 'Executed under approval: real email sent to ' + to + ' (provider id ' + (data && data.id || 'n/a') + ')',
    }).catch(function () { return null; });
    return json(200, { sent: true, id: data && data.id, ledgerHash: ledger && ledger.hash });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    log('error', 'send_exception', { detail: String(err && err.message || err).slice(0, 200) });
    await sb.from('email_dispatches').delete().eq('id', disp.id);
    throw new ApiError(502, 'send_failed', 'The email provider could not be reached. Please try again.');
  }
}, { rateLimit: false, maxBody: 12000 });
