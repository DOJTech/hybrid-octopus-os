const { requireUser, callClaude, checkRateLimit, languageInstruction, parseJsonLoose, json } = require('./_common');

const KNOWN_DOMAINS = ['business', 'research', 'product', 'career', 'data', 'general'];
const KNOWN_CAPS = ['reasoning', 'research', 'webIntelligence', 'analysis', 'creation', 'automation', 'planning', 'verification'];
const KNOWN_ACTION_TYPES = ['email', 'other'];

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  const auth = await requireUser(event);
  if (auth.error) return json(401, { error: auth.error });

  const limit = await checkRateLimit(auth.user);
  if (limit.limited) return json(429, { error: 'rate_limited', message: 'Daily limit reached (' + limit.limit + ' calls/day). Try again tomorrow.' });

  let body;
  try { body = JSON.parse(event.body); } catch (e) { return json(400, { error: 'bad_json' }); }
  const intention = body && body.intention;
  if (!intention || typeof intention !== 'string' || intention.trim().length < 8) {
    return json(400, { error: 'missing_intention' });
  }
  const language = body && body.language;

  const prompt =
    languageInstruction(language) +
    'A user typed this intention into a planning tool: "' + intention.replace(/"/g, '\\"') + '"\n\n' +
    'Analyze it and respond with ONLY a JSON object (no markdown fences, no preamble) with exactly these keys:\n' +
    '{"domain": one of "business", "research", "product", "career", "data", "general",\n' +
    '"objective": a one sentence restatement of what they are actually trying to achieve,\n' +
    '"context": one sentence on the situation implied by the intention,\n' +
    '"outcome": one sentence describing what success concretely looks like, quoting any number or deadline they gave,\n' +
    '"timeline": the deadline or timeframe if stated, else a short note that none was given,\n' +
    '"resources": one sentence guessing what resources this likely needs,\n' +
    '"constraints": array of 2 to 4 short constraint strings actually implied by the intention,\n' +
    '"risks": array of 2 to 3 short risk strings specific to this intention, not generic,\n' +
    '"missing": one sentence on the single most important thing this tool still does not know,\n' +
    '"capabilities": array of 3 to 5 tags chosen ONLY from: "reasoning","research","webIntelligence","analysis","creation","automation","planning","verification",\n' +
    '"actionType": "email" only if the intention is specifically and literally about sending an email to someone, otherwise "other"}\n\n' +
    'Ground everything in the specific wording of the intention. Do not pad with generic filler.';

  try {
    const clean = await callClaude(prompt, 1050);
    const parsed = parseJsonLoose(clean);
    if (!KNOWN_DOMAINS.includes(parsed.domain)) parsed.domain = 'general';
    parsed.capabilities = (Array.isArray(parsed.capabilities) ? parsed.capabilities : []).filter(function (c) { return KNOWN_CAPS.includes(c); });
    if (!parsed.capabilities.length) parsed.capabilities = ['reasoning', 'analysis'];
    if (KNOWN_ACTION_TYPES.indexOf(parsed.actionType) === -1) parsed.actionType = 'other';
    ['constraints', 'risks'].forEach(function (k) { if (!Array.isArray(parsed[k])) parsed[k] = []; });
    return json(200, parsed);
  } catch (err) {
    return json(502, { error: 'reasoning_failed', message: String(err && err.message || err) });
  }
};
