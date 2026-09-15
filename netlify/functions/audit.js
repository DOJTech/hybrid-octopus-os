const { adminClient, json, safe } = require('./_lib');

exports.handler = safe(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });

  let supabase;
  try {
    supabase = adminClient();
  } catch (e) {
    return json(500, { error: e.message });
  }

  const params = event.queryStringParameters || {};
  const limit = Math.max(1, Math.min(parseInt(params.limit || '30', 10) || 30, 100));

  const { data, error } = await supabase
    .from('audit_events')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) return json(500, { error: error.message });

  return json(200, { events: data });
});
