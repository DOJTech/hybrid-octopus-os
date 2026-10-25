const { api, callModelJson, languageInstruction, cleanText, fence, json } = require('./_common');

const KNOWN_DOMAINS = ['business', 'research', 'product', 'career', 'data', 'general'];
const KNOWN_CAPS = ['reasoning', 'research', 'webIntelligence', 'analysis', 'creation', 'automation', 'planning', 'verification'];

exports.handler = api(async function (ctx) {
  const intention = cleanText(ctx.body.intention, 400);
  if (intention.length < 8) return json(400, { error: 'missing_intention', message: 'Please describe your intention in a little more detail.' });

  const prompt =
    languageInstruction(ctx.body.language) +
    'A user typed this intention into a planning tool:\n' + fence('user_input', intention) + '\n\n' +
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

  const routed = await callModelJson(prompt, 1050, 'understand');
  const parsed = routed.data;
  if (KNOWN_DOMAINS.indexOf(parsed.domain) === -1) parsed.domain = 'general';
  parsed.capabilities = (Array.isArray(parsed.capabilities) ? parsed.capabilities : []).filter(function (c) { return KNOWN_CAPS.indexOf(c) !== -1; });
  if (!parsed.capabilities.length) parsed.capabilities = ['reasoning', 'analysis'];
  if (parsed.actionType !== 'email') parsed.actionType = 'other';
  ['constraints', 'risks'].forEach(function (k) { if (!Array.isArray(parsed[k])) parsed[k] = []; });
  parsed.route = routed.route;
  return json(200, parsed);
});
