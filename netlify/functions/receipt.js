const { adminClient, json, safe } = require('./_lib');

exports.handler = safe(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });

  const id = (event.queryStringParameters || {}).id;
  if (!id) return json(400, { error: 'id is required' });

  let supabase;
  try {
    supabase = adminClient();
  } catch (e) {
    return json(500, { error: e.message });
  }

  const { data, error } = await supabase.from('decisions').select('*').eq('id', id).maybeSingle();
  if (error) return json(500, { error: error.message });
  if (!data) return json(404, { error: 'No decision found with that id' });

  return json(200, { decision: data });
});
