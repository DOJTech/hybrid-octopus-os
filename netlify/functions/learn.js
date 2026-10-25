const { api, callModelJson, languageInstruction, cleanText, boundedJson, fence, json } = require('./_common');

exports.handler = api(async function (ctx) {
  const intention = cleanText(ctx.body.intention, 400);
  if (!intention || !ctx.body.outcome || typeof ctx.body.outcome !== 'object') {
    return json(400, { error: 'missing_fields', message: 'Missing information for this step.' });
  }

  const prompt =
    languageInstruction(ctx.body.language) +
    'A user\'s intention:\n' + fence('user_input', intention) + '\n' +
    'The real outcome: ' + fence('untrusted', boundedJson(ctx.body.outcome, 3000)) + '\n\n' +
    'Propose ONE specific, useful thing worth remembering from this for next time — something that would ' +
    'actually change how a future, similar intention gets handled. Do not propose something generic. ' +
    'Respond with ONLY a JSON object, no markdown fences:\n' +
    '{"pattern": one sentence naming what happened that is worth noting,\n' +
    '"proposal": one sentence, specific and actionable, on what should change in future recommendations because of this}';

  const routed = await callModelJson(prompt, 400, 'learn');
  const parsed = routed.data;
  return json(200, { pattern: cleanText(parsed.pattern, 500), proposal: cleanText(parsed.proposal, 500), route: routed.route });
});
