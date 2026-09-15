const { adminClient, getUser, json, safe } = require('./_lib');

const ACTION_TYPES = [
  'refund_or_payment',
  'send_communication',
  'delete_data',
  'book_or_schedule',
  'general_action',
];

exports.handler = safe(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});

  let supabase;
  try {
    supabase = adminClient();
  } catch (e) {
    return json(500, { error: e.message });
  }

  if (event.httpMethod === 'GET') {
    const { data, error } = await supabase.from('permissions').select('*');
    if (error) return json(500, { error: error.message });
    const byType = {};
    for (const t of ACTION_TYPES) byType[t] = null;
    for (const row of data) byType[row.action_type] = row;
    return json(200, { permissions: byType });
  }

  if (event.httpMethod === 'POST') {
    const user = await getUser(event);
    if (!user) return json(401, { error: 'Sign in required to grant or revoke a permission.' });

    let body;
    try {
      body = JSON.parse(event.body || '{}');
    } catch (e) {
      return json(400, { error: 'Invalid request body' });
    }
    const { actionType, granted } = body;
    if (!ACTION_TYPES.includes(actionType)) return json(400, { error: 'Unknown action type' });
    if (typeof granted !== 'boolean') return json(400, { error: 'granted must be true or false' });

    const { data, error } = await supabase
      .from('permissions')
      .upsert({
        action_type: actionType,
        granted,
        granted_by: user.email,
        granted_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (error) return json(500, { error: error.message });

    await supabase.from('audit_events').insert({
      kind: 'permission_change',
      decision: granted ? 'GRANTED' : 'REVOKED',
      action_type: actionType,
      actor: user.email,
    });

    return json(200, { permission: data });
  }

  return json(405, { error: 'Method not allowed' });
});
