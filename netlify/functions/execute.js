const { api, callModelJson, languageInstruction, cleanText, boundedJson, fence, json } = require('./_common');
const { recordEvent } = require('./_events');
const { UUID_RE } = require('./_ledger');

// Generates a live, non templated plan of concrete steps for the approved
// recommendation. This function does NOT itself touch any outside system.
// The only real world action the product performs is send-email.js, and that
// one is gated by a server side approval check.

exports.handler = api(async function (ctx) {
  const intention = cleanText(ctx.body.intention, 400);
  if (!intention || !ctx.body.recommendation || typeof ctx.body.recommendation !== 'object') {
    return json(400, { error: 'missing_fields', message: 'Missing information for this step.' });
  }

  const prompt =
    languageInstruction(ctx.body.language) +
    'A user\'s intention:\n' + fence('user_input', intention) + '\n' +
    'The approved recommendation: ' + fence('untrusted', boundedJson(ctx.body.recommendation, 3500)) + '\n\n' +
    'Break this into 3-6 concrete, ordered, actionable steps to actually carry it out. ' +
    'Each step should be specific to this intention, not generic. ' +
    'Respond with ONLY a JSON object, no markdown fences:\n' +
    '{"steps": array of 3-6 short strings, each an imperative action}';

  const routed = await callModelJson(prompt, 500, 'execute');
  const parsed = routed.data;
  const steps = (Array.isArray(parsed.steps) ? parsed.steps : [])
    .filter(function (s) { return typeof s === 'string' && s.trim(); })
    .map(function (s) { return cleanText(s, 300); })
    .slice(0, 6);
  if (!steps.length) return json(502, { error: 'reasoning_failed', message: 'The reasoning service returned no steps. Please retry.' });
  await recordEvent(ctx.supabase, ctx.user.id, UUID_RE.test(String(ctx.body.intentionId || '')) ? ctx.body.intentionId : null, 'execute', true, { model: (routed.route && routed.route.model && routed.route.model.id) || '' });
  return json(200, { steps: steps, route: routed.route });
});
