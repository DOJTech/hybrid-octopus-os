const { assertStrongAuth, api, cleanText, json, ApiError } = require('./_common');
const { authorizeIntention, appendLedger, ACTIONS } = require('./_ledger');

// Every permission event is chained to the one before it for this user:
// hash = sha256(this row's fields + the previous row's hash). Change or
// delete one old row and every hash after it stops matching, which is what
// "Verify integrity" in the app checks. Writes happen here, server side,
// never directly from the browser (see supabase/hardening.sql).

exports.handler = api(async function (ctx) {
  const action = ctx.body.action;
  if (ACTIONS.indexOf(action) === -1) throw new ApiError(400, 'bad_action', 'Unknown action.');
  const stage = cleanText(ctx.body.stage, 60);
  const permission = cleanText(ctx.body.permission, 500);
  if (!stage) throw new ApiError(400, 'bad_stage', 'Missing stage.');
  if (action === 'granted') assertStrongAuth(ctx);

  // Light flood guard: at most 40 ledger writes per user per minute.
  const since = new Date(Date.now() - 60000).toISOString();
  const { count } = await ctx.supabase.from('permission_ledger')
    .select('id', { count: 'exact', head: true }).eq('user_id', ctx.user.id).gte('created_at', since);
  if ((count || 0) >= 40) throw new ApiError(429, 'slow_down', 'Too many events too quickly. Wait a moment.');

  // Authorization is ALWAYS enforced when an intention is referenced.
  let teamId = null;
  const intentionId = ctx.body.intentionId || null;
  if (intentionId) teamId = (await authorizeIntention(ctx.supabase, ctx.user.id, intentionId)).teamId;

  const res = await appendLedger(ctx.supabase, ctx.user.id, {
    intentionId: intentionId, action: action, stage: stage, permission: permission, teamId: teamId,
  });
  return json(200, res);
}, { rateLimit: false, maxBody: 4000 });
