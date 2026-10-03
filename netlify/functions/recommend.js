const { requireUser, callClaude, checkRateLimit, getRecentMemory, languageInstruction, parseJsonLoose, json } = require('./_common');

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  const auth = await requireUser(event);
  if (auth.error) return json(401, { error: auth.error });

  const limit = await checkRateLimit(auth.user);
  if (limit.limited) return json(429, { error: 'rate_limited', message: 'Daily limit reached (' + limit.limit + ' calls/day). Try again tomorrow.' });

  let body;
  try { body = JSON.parse(event.body); } catch (e) { return json(400, { error: 'bad_json' }); }
  const { intention, understanding, language } = body;
  if (!intention || !understanding) return json(400, { error: 'missing_fields' });

  const memory = await getRecentMemory(auth.user.id, 6);
  const memoryBlock = memory.length
    ? 'Lessons this user has taught the system from past decisions, most recent first:\n' +
      memory.map(function (m, i) { return (i + 1) + '. ' + m.text + (m.why ? ' (' + m.why + ')' : ''); }).join('\n') +
      '\nWeigh these where genuinely relevant. Do not force a connection that is not really there.\n\n'
    : '';

  const prompt =
    languageInstruction(language) +
    memoryBlock +
    'A user\'s intention: "' + String(intention).replace(/"/g, '\\"') + '"\n' +
    'What was understood about it: ' + JSON.stringify(understanding) + '\n\n' +
    'Produce ONE concrete recommendation for their single best next move. ' +
    'Respond with ONLY a JSON object, no markdown fences, no preamble:\n' +
    '{"headline": one sentence, the recommendation itself,\n' +
    '"confidence": integer 0 to 100, your honest confidence given how little is actually known,\n' +
    '"reasoning": array of 3 to 5 short strings explaining why,\n' +
    '"evidence": array of 2 to 4 short strings, be honest if evidence is thin or nonexistent at this stage,\n' +
    '"risks": array of 2 to 3 short strings, what could go wrong,\n' +
    '"alternatives": array of 2 to 3 short strings, other options considered and why this one is favored,\n' +
    '"memoryApplied": array of 0 to 2 short strings naming, in your own words, which listed lesson (if any) actually shaped this recommendation, empty array if none genuinely did}';

  try {
    const clean = await callClaude(prompt, 950);
    const parsed = parseJsonLoose(clean);
    ['reasoning', 'evidence', 'risks', 'alternatives', 'memoryApplied'].forEach(function (k) {
      if (!Array.isArray(parsed[k])) parsed[k] = [];
    });
    if (typeof parsed.confidence !== 'number') parsed.confidence = 50;
    parsed.memoryConsidered = memory.length;
    return json(200, parsed);
  } catch (err) {
    return json(502, { error: 'reasoning_failed', message: String(err && err.message || err) });
  }
};
