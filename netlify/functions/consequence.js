const { api, callModelJson, languageInstruction, cleanText, boundedJson, fence, json } = require('./_common');
const { recordEvent } = require('./_events');
const { UUID_RE } = require('./_ledger');

exports.handler = api(async function (ctx) {
  const intention = cleanText(ctx.body.intention, 400);
  if (!intention || !ctx.body.recommendation || typeof ctx.body.recommendation !== 'object') {
    return json(400, { error: 'missing_fields', message: 'Missing information for this step.' });
  }

  const prompt =
    languageInstruction(ctx.body.language) +
    'A user\'s intention:\n' + fence('user_input', intention) + '\n' +
    'The recommendation about to be authorized: ' + fence('untrusted', boundedJson(ctx.body.recommendation, 3500)) + '\n\n' +
    'Before this is authorized, spell out the real consequences honestly. Everything you write is a forecast: use words like "likely" and "could", never promise an outcome, and label any money or time figure as an estimate. ' +
    'Respond with ONLY a JSON object, no markdown fences:\n' +
    '{"expected": one sentence, what will concretely happen if this is approved,\n' +
    '"risks": one sentence naming the sharpest real risk of proceeding,\n' +
    '"alternatives": one sentence naming the strongest alternative to approving this,\n' +
    '"unknowns": one sentence on the single most important thing still not known,\n' +
    '"permission": one sentence, phrased as permission to do something, describing exactly and only what authority is being requested, do not ask for more than the recommendation actually needs,\n' +
    '"riskLevel": one of "low", "medium", "high" — high only if this is genuinely hard to reverse, touches money, external communication sent on the user\'s behalf, or someone else\'s data,\n' +
    '"requiresExtraConfirm": true or false, true only when riskLevel is "high"}';

  const routed = await callModelJson(prompt, 550, 'consequence');
  const parsed = routed.data;
  if (['low', 'medium', 'high'].indexOf(parsed.riskLevel) === -1) parsed.riskLevel = 'medium';
  parsed.requiresExtraConfirm = parsed.riskLevel === 'high';
  parsed.route = routed.route;
  await recordEvent(ctx.supabase, ctx.user.id, UUID_RE.test(String(ctx.body.intentionId || '')) ? ctx.body.intentionId : null, 'recommend', true, { model: (parsed.route && parsed.route.model && parsed.route.model.id) || '' });
  return json(200, parsed);
});
