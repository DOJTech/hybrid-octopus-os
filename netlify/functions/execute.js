const { requireUser, callClaude, checkRateLimit, languageInstruction, parseJsonLoose, json } = require('./_common');

// This function generates a genuinely live, non-templated plan of concrete
// steps for the approved recommendation. It does NOT itself send emails,
// move money, or touch any external system — doing that for real requires
// wiring this step to an actual integration (e.g. an email API, a banking
// sandbox, a CRM). Be upfront with anyone testing this: the plan is real,
// generated fresh each time; the execution shown in the UI is a walkthrough
// of that real plan, not a live external action, unless you connect one.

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
    'The approved recommendation: ' + JSON.stringify(recommendation) + '\n\n' +
    'Break this into 3-6 concrete, ordered, actionable steps to actually carry it out. ' +
    'Each step should be specific to this intention, not generic. ' +
    'Respond with ONLY a JSON object, no markdown fences:\n' +
    '{"steps": array of 3-6 short strings, each an imperative action}';

  try {
    const clean = await callClaude(prompt, 500);
    const parsed = parseJsonLoose(clean);
    if (!Array.isArray(parsed.steps) || !parsed.steps.length) throw new Error('no steps returned');
    return json(200, { steps: parsed.steps });
  } catch (err) {
    return json(502, { error: 'reasoning_failed', message: String(err && err.message || err) });
  }
};
