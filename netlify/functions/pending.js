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

  const { data, error } = await supabase
    .from('decisions')
    .select('*')
    .eq('status', 'PENDING_APPROVAL')
    .order('created_at', { ascending: true });
  if (error) return json(500, { error: error.message });

  return json(200, { decisions: data });
});
