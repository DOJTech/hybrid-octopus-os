const { adminClient, verifyDiditSignature, json, safe } = require('./_lib');

// Statuses Didit sends: "Not Started", "In Progress", "In Review",
// "Approved", "Declined", "Abandoned". Only Approved ever writes a row.
exports.handler = safe(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const check = verifyDiditSignature(event);
  if (!check.ok) {
    // Logged, not detailed in the response, an attacker probing this
    // endpoint should not learn why their forged signature failed.
    console.error('Rejected webhook: ' + check.reason);
    return json(401, { error: 'Invalid signature' });
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (e) {
    return json(400, { error: 'Invalid webhook body' });
  }

  const status = body.status;
  const email = body.vendor_data;
  const sessionId = body.session_id;

  if (status === 'Approved' && email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    let supabase;
    try {
      supabase = adminClient();
    } catch (e) {
      return json(500, { error: e.message });
    }
    const { error } = await supabase
      .from('verified_emails')
      .upsert({ email: email.toLowerCase(), session_id: sessionId, verified_at: new Date().toISOString() });
    if (error) return json(500, { error: error.message });
  }

  // Didit retries on anything but a 2xx, always acknowledge receipt even
  // for statuses this project doesn't act on (In Review, Declined, etc.),
  // there's nothing wrong with those webhooks, they just aren't approvals.
  return json(200, { received: true });
});
