const { adminClient, json, safe } = require('./_lib');

// Checks whether a session is verified. First checks our own table, fast,
// and already populated if the webhook has arrived. If not there yet,
// falls back to asking Didit directly for the live decision, server to
// server, so verification doesn't silently stall just because a webhook
// is running a few seconds behind. If Didit confirms Approved here, this
// writes the row itself rather than waiting for the webhook to catch up.
exports.handler = safe(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });

  const sessionId = (event.queryStringParameters || {}).sessionId;
  if (!sessionId) return json(400, { error: 'sessionId is required' });

  let supabase;
  try {
    supabase = adminClient();
  } catch (e) {
    return json(500, { error: e.message });
  }

  const { data: existing } = await supabase.from('verified_emails').select('email').eq('session_id', sessionId).maybeSingle();
  if (existing) {
    return json(200, { verified: true, email: existing.email });
  }

  const apiKey = process.env.DIDIT_API_KEY;
  if (!apiKey) return json(500, { error: 'DIDIT_API_KEY is not set in this deploy' });

  let res;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    res = await fetch('https://verification.didit.me/v3/session/' + encodeURIComponent(sessionId) + '/decision/', {
      headers: { 'x-api-key': apiKey },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
  } catch (e) {
    return json(502, { error: 'Could not reach Didit: ' + e.message });
  }
  if (!res.ok) {
    return json(200, { verified: false, status: 'unknown' });
  }
  const decision = await res.json();
  const email = decision.vendor_data;

  if (decision.status === 'Approved' && email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    await supabase.from('verified_emails').upsert({ email: email.toLowerCase(), session_id: sessionId, verified_at: new Date().toISOString() });
    return json(200, { verified: true, email: email.toLowerCase() });
  }

  return json(200, { verified: false, status: decision.status || 'unknown' });
});
