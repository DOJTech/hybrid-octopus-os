const { adminClient, json, safe } = require('./_lib');

// Calls the real database function that walks the entire audit log and
// recomputes every hash from scratch. This is a genuine check, not a
// claim, if any row's stored content was altered after the fact, this
// returns valid: false and the exact row where the chain breaks.
exports.handler = safe(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });

  let supabase;
  try {
    supabase = adminClient();
  } catch (e) {
    return json(500, { error: e.message });
  }

  const { data, error } = await supabase.rpc('verify_audit_chain');
  if (error) return json(500, { error: 'Could not run the chain verification: ' + error.message });

  const result = Array.isArray(data) ? data[0] : data;
  return json(200, {
    valid: !!(result && result.valid),
    broken_at_id: result ? result.broken_at_id : null,
    checked_count: result ? result.checked_count : 0,
  });
});
