const { requireUser, callClaude, checkRateLimit, languageInstruction, parseJsonLoose, json } = require('./_common');

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  const auth = await requireUser(event);
  if (auth.error) return json(401, { error: auth.error });

  const limit = await checkRateLimit(auth.user);
  if (limit.limited) return json(429, { error: 'rate_limited', message: 'Daily limit reached (' + limit.limit + ' calls/day). Try again tomorrow.' });

  let body;
  try { body = JSON.parse(event.body); } catch (e) { return json(400, { error: 'bad_json' }); }
  const { intention, recommendation, execLog, userNote, stoppedEarly, rejected, language } = body;
  if (!intention) return json(400, { error: 'missing_fields' });

  const prompt =
    languageInstruction(language) +
    'A user\'s intention: "' + String(intention).replace(/"/g, '\\"') + '"\n' +
    'What was recommended: ' + JSON.stringify(recommendation || null) + '\n' +
    'What actually happened during execution (a real log, not invented): ' + JSON.stringify(execLog || []) + '\n' +
    'Was it rejected before execution: ' + JSON.stringify(!!rejected) + '\n' +
    'Was it stopped mid-execution: ' + JSON.stringify(!!stoppedEarly) + '\n' +
    'What the user said afterward, if anything: ' + JSON.stringify(userNote || null) + '\n\n' +
    'Write an honest outcome summary grounded only in the log above — do not invent results that were not in the log. ' +
    'Respond with ONLY a JSON object, no markdown fences:\n' +
    '{"actual": one or two sentences on what genuinely happened,\n' +
    '"succeeded": one sentence on what can honestly be called successful,\n' +
    '"failed": one sentence on what did not happen or is still unverified}';

  try {
    const clean = await callClaude(prompt, 500);
    const parsed = parseJsonLoose(clean);
    return json(200, parsed);
  } catch (err) {
    return json(502, { error: 'reasoning_failed', message: String(err && err.message || err) });
  }
};
