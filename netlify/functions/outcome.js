const { adminClient, getUser, json, safe, callModel } = require('./_lib');

// Reality-Based Learning Loop: this compares what was actually predicted
// against what the person reports really happened, not just against
// another AI output, and proposes one concrete change to future
// recommendations because of it.
const LEARN_SYSTEM = `You are the learning stage inside Hybrid Octopus OS. Given what was predicted, what was recommended, and what a real person reports actually happened, identify a real, specific pattern, not a generic platitude, and propose one concrete way this should shape future recommendations for similar intentions. Also state plainly whether the original prediction was well calibrated, overconfident, or underconfident given what actually happened.
Reply with JSON only, no prose, no markdown, matching exactly this shape:
{"pattern":"one or two sentences on what the outcome actually reveals","proposal":"one concrete, specific sentence on how future recommendations should change because of this","calibration":"well_calibrated, overconfident, underconfident, or unclear"}`;

exports.handler = safe(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const user = await getUser(event);
  if (!user) return json(401, { error: 'Enter your email above first.' });

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (e) {
    return json(400, { error: 'Invalid request body' });
  }
  const { runId, userNote, executionLog } = body;
  if (!runId) return json(400, { error: 'runId is required' });

  let supabase;
  try {
    supabase = adminClient();
  } catch (e) {
    return json(500, { error: e.message });
  }

  const { data: existing, error: fetchErr } = await supabase.from('intention_runs').select('*').eq('id', runId).maybeSingle();
  if (fetchErr) return json(500, { error: fetchErr.message });
  if (!existing) return json(404, { error: 'Run not found' });

  const outcome = {
    expected: existing.consequence ? existing.consequence.expected : null,
    predicted_confidence: existing.recommendation ? existing.recommendation.confidence : null,
    actual: userNote ? String(userNote).slice(0, 600) : `Executed: ${(executionLog || []).join(' ')}`,
  };

  let learning;
  try {
    const prompt = `Intention: ${existing.intention}\nRecommendation given: ${existing.recommendation ? existing.recommendation.headline : ''}\nPredicted confidence: ${outcome.predicted_confidence}%\nExpected outcome: ${outcome.expected}\nWhat actually happened, reported by the person: ${outcome.actual}`;
    const result = await callModel(LEARN_SYSTEM, prompt, { maxTokens: 500, timeoutMs: 6500 });
    learning = result.parsed;
  } catch (e) {
    // A failed learning call should never block recording the real outcome,
    // the outcome is the more important write, learning is best effort on top.
    learning = { pattern: 'Learning could not be generated: ' + e.message, proposal: 'Try capturing learning again in a moment.', calibration: 'unclear' };
  }

  const patch = {
    outcome,
    learning,
    resolved_at: new Date().toISOString(),
  };
  if (Array.isArray(executionLog)) patch.execution_log = executionLog;

  const { data, error } = await supabase.from('intention_runs').update(patch).eq('id', runId).select().single();
  if (error) return json(500, { error: error.message });

  await supabase.from('audit_events').insert({
    kind: 'outcome',
    decision: 'RECORDED',
    goal: existing.intention,
    action_type: existing.domain,
    actor: user.email,
  });

  return json(200, { run: data });
});
