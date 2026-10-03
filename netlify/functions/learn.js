const { requireUser, callClaude, checkRateLimit, languageInstruction, parseJsonLoose, json } = require('./_common');

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  const auth = await requireUser(event);
  if (auth.error) return json(401, { error: auth.error });

  const limit = await checkRateLimit(auth.user);
  if (limit.limited) return json(429, { error: 'rate_limited', message: 'Daily limit reached (' + limit.limit + ' calls/day). Try again tomorrow.' });

  let body;
  try { body = JSON.parse(event.body); } catch (e) { return json(400, { error: 'bad_json' }); }
  const { intention, outcome, language } = body;
  if (!intention || !outcome) return json(400, { error: 'missing_fields' });

  const prompt =
    languageInstruction(language) +
    'A user\'s intention: "' + String(intention).replace(/"/g, '\\"') + '"\n' +
    'The real outcome: ' + JSON.stringify(outcome) + '\n\n' +
    'Propose ONE specific, useful thing worth remembering from this for next time — something that would ' +
    'actually change how a future, similar intention gets handled. Do not propose something generic. ' +
    'Respond with ONLY a JSON object, no markdown fences:\n' +
    '{"pattern": one sentence naming what happened that is worth noting,\n' +
    '"proposal": one sentence, specific and actionable, on what should change in future recommendations because of this}';

  try {
    const clean = await callClaude(prompt, 400);
    const parsed = parseJsonLoose(clean);
    return json(200, parsed);
  } catch (err) {
    return json(502, { error: 'reasoning_failed', message: String(err && err.message || err) });
  }
};
