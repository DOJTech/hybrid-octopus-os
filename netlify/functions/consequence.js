const { requireUser, callClaude, checkRateLimit, languageInstruction, parseJsonLoose, json } = require('./_common');

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  const auth = await requireUser(event);
  if (auth.error) return json(401, { error: auth.error });

  const limit = await checkRateLimit(auth.user);
  if (limit.limited) return json(429, { error: 'rate_limited', message: 'Daily limit reached (' + limit.limit + ' calls/day). Try again tomorrow.' });

  let body;
  try { body = JSON.parse(event.body); } catch (e) { return json(400, { error: 'bad_json' }); }
  const { intention, recommendation, language } = body;
  if (!intention || !recommendation) return json(400, { error: 'missing_fields' });

  const prompt =
    languageInstruction(language) +
    'A user\'s intention: "' + String(intention).replace(/"/g, '\\"') + '"\n' +
    'The recommendation about to be authorized: ' + JSON.stringify(recommendation) + '\n\n' +
    'Before this is authorized, spell out the real consequences honestly. ' +
    'Respond with ONLY a JSON object, no markdown fences:\n' +
    '{"expected": one sentence, what will concretely happen if this is approved,\n' +
    '"risks": one sentence naming the sharpest real risk of proceeding,\n' +
    '"alternatives": one sentence naming the strongest alternative to approving this,\n' +
    '"unknowns": one sentence on the single most important thing still not known,\n' +
    '"permission": one sentence, phrased as permission to do something, describing exactly and only what authority is being requested, do not ask for more than the recommendation actually needs,\n' +
    '"riskLevel": one of "low", "medium", "high" — high only if this is genuinely hard to reverse, touches money, external communication sent on the user\'s behalf, or someone else\'s data,\n' +
    '"requiresExtraConfirm": true or false, true only when riskLevel is "high"}';

  try {
    const clean = await callClaude(prompt, 550);
    const parsed = parseJsonLoose(clean);
    if (!['low', 'medium', 'high'].includes(parsed.riskLevel)) parsed.riskLevel = 'medium';
    parsed.requiresExtraConfirm = parsed.riskLevel === 'high';
    return json(200, parsed);
  } catch (err) {
    return json(502, { error: 'reasoning_failed', message: String(err && err.message || err) });
  }
};
