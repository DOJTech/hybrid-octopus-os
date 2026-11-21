const { api, callModelJson, languageInstruction, cleanText, boundedJson, fence, json } = require('./_common');
const { recordEvent } = require('./_events');
const { UUID_RE } = require('./_ledger');

exports.handler = api(async function (ctx) {
  const b = ctx.body;
  const intention = cleanText(b.intention, 400);
  if (!intention) return json(400, { error: 'missing_fields', message: 'Missing information for this step.' });
  const execLog = (Array.isArray(b.execLog) ? b.execLog : []).slice(0, 20).map(function (x) { return cleanText(x, 300); });

  const prompt =
    languageInstruction(b.language) +
    'A user\'s intention:\n' + fence('user_input', intention) + '\n' +
    'What was recommended: ' + fence('untrusted', boundedJson(b.recommendation || null, 3000)) + '\n' +
    'The run log: ' + fence('untrusted', boundedJson(execLog, 3000)) + '\n' +
    'IMPORTANT FACT ABOUT THE LOG: the plan steps in it are a guided walkthrough that the user clicked through. They are NOT verified actions in the outside world. ' +
    'The only entries that record a real external action are ones that start with "Real email sent". Everything else must be described as planned or walked through, never as confirmed to have happened.\n' +
    'Was it rejected before execution: ' + JSON.stringify(!!b.rejected) + '\n' +
    'Was it stopped mid-execution: ' + JSON.stringify(!!b.stoppedEarly) + '\n' +
    'What the user said afterward, if anything: ' + fence('untrusted', JSON.stringify(cleanText(b.userNote, 500) || null)) + '\n\n' +
    'Write an honest outcome summary grounded only in the log above. Do not invent results that were not in the log. ' +
    'Respond with ONLY a JSON object, no markdown fences:\n' +
    '{"actual": one or two sentences on what genuinely happened,\n' +
    '"succeeded": one sentence on what can honestly be called successful,\n' +
    '"failed": one sentence on what did not happen or is still unverified}';

  const routed = await callModelJson(prompt, 500, 'outcome');
  const parsed = routed.data;
  await recordEvent(ctx.supabase, ctx.user.id, UUID_RE.test(String(ctx.body.intentionId || '')) ? ctx.body.intentionId : null, 'outcome', true, { model: (routed.route && routed.route.model && routed.route.model.id) || '' });
  return json(200, {
    actual: cleanText(parsed.actual, 600),
    succeeded: cleanText(parsed.succeeded, 400),
    failed: cleanText(parsed.failed, 400),
    route: routed.route,
  });
});
