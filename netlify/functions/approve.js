const { adminClient, getUser, json, safe } = require('./_lib');

exports.handler = safe(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const user = await getUser(event);
  if (!user) return json(401, { error: 'Sign in required to approve or deny a decision.' });

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (e) {
    return json(400, { error: 'Invalid request body' });
  }
  const { decisionId, approve } = body;
  if (!decisionId) return json(400, { error: 'decisionId is required' });
  if (typeof approve !== 'boolean') return json(400, { error: 'approve must be true or false' });

  let supabase;
  try {
    supabase = adminClient();
  } catch (e) {
    return json(500, { error: e.message });
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('decisions')
    .select('*')
    .eq('id', decisionId)
    .single();
  if (fetchErr || !existing) return json(404, { error: 'Decision not found' });

  const newStatus = approve ? 'COMPLETED' : 'DENIED';

  // The update itself is the real check, not the read above. Chaining
  // .eq('status', 'PENDING_APPROVAL') onto the update makes this atomic:
  // if two people click Approve/Deny on the same decision at the same
  // moment, only the first write actually matches a row. The second
  // gets zero rows back and is told, correctly, that it was already
  // resolved, instead of silently overwriting the first decision.
  const { data, error } = await supabase
    .from('decisions')
    .update({
      status: newStatus,
      approved_by: user.email,
      resolved_at: new Date().toISOString(),
    })
    .eq('id', decisionId)
    .eq('status', 'PENDING_APPROVAL')
    .select();
  if (error) return json(500, { error: error.message });
  if (!data || data.length === 0) {
    return json(409, { error: 'This decision was already resolved by someone else.' });
  }
  const updated = data[0];

  const { error: auditErr } = await supabase.from('audit_events').insert({
    kind: 'decision',
    decision: newStatus,
    goal: existing.goal,
    action_type: existing.action_type,
    actor: user.email,
  });
  if (auditErr) {
    return json(200, { decision: updated, warning: 'Resolved, but the audit log entry failed to write: ' + auditErr.message });
  }

  return json(200, { decision: updated });
});
