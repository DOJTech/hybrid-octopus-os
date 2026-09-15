const { adminClient, json, safe } = require('./_lib');

exports.handler = safe(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });

  const params = event.queryStringParameters || {};
  const email = (params.email || '').trim().toLowerCase();
  if (!email) return json(400, { error: 'email is required' });

  let supabase;
  try {
    supabase = adminClient();
  } catch (e) {
    return json(500, { error: e.message });
  }

  const { data, error } = await supabase
    .from('intention_runs')
    .select('*')
    .eq('user_email', email)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) return json(500, { error: error.message });

  return json(200, { runs: data });
});
