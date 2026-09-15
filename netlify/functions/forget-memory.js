const { adminClient, getUser, json, safe } = require('./_lib');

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
  const { runId, approved } = body;
  if (!runId) return json(400, { error: 'runId is required' });
  if (typeof approved !== 'boolean') return json(400, { error: 'approved must be true or false' });

  let supabase;
  try {
    supabase = adminClient();
  } catch (e) {
    return json(500, { error: e.message });
  }

  // Only the person who ran this intention can approve or forget its
  // memory, enforced by matching the declared identity, the same
  // attribution model used everywhere else in this project.
  const { data, error } = await supabase
    .from('intention_runs')
    .update({ memory_approved: approved })
    .eq('id', runId)
    .eq('user_email', user.email)
    .select()
    .maybeSingle();
  if (error) return json(500, { error: error.message });
  if (!data) return json(404, { error: 'Run not found for this account' });

  await supabase.from('audit_events').insert({
    kind: 'memory',
    decision: approved ? 'APPROVED' : 'FORGOTTEN',
    goal: data.intention,
    action_type: data.domain,
    actor: user.email,
  });

  return json(200, { run: data });
});
