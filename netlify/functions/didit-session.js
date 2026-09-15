const { adminClient, json, safe } = require('./_lib');

exports.handler = safe(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (e) {
    return json(400, { error: 'Invalid request body' });
  }
  const email = (body.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json(400, { error: 'A valid email is required' });
  }

  const apiKey = process.env.DIDIT_API_KEY;
  const workflowId = process.env.DIDIT_WORKFLOW_ID;
  const siteUrl = process.env.SITE_URL;
  if (!apiKey || !workflowId) {
    return json(500, { error: 'DIDIT_API_KEY or DIDIT_WORKFLOW_ID is not set in this deploy' });
  }
  if (!siteUrl) {
    return json(500, { error: 'SITE_URL is not set in this deploy, Didit needs a real URL to send the browser back to' });
  }

  // Already verified before, no need to send them through Didit again.
  let supabase;
  try {
    supabase = adminClient();
  } catch (e) {
    return json(500, { error: e.message });
  }
  const { data: existing } = await supabase.from('verified_emails').select('email').eq('email', email).maybeSingle();
  if (existing) {
    return json(200, { alreadyVerified: true });
  }

  const callback = siteUrl.replace(/\/$/, '') + '/?diditVerify=1';

  let res;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    res = await fetch('https://verification.didit.me/v3/session/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
      body: JSON.stringify({
        workflow_id: workflowId,
        vendor_data: email,
        callback,
        contact_details: { email, send_notification_emails: true },
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
  } catch (e) {
    return json(502, { error: 'Could not reach Didit: ' + e.message });
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return json(502, { error: ('Didit rejected the session request: ' + res.status + ' ' + errText).slice(0, 300) });
  }
  const session = await res.json();
  if (!session.url || !session.session_id) {
    return json(502, { error: 'Didit did not return a usable session' });
  }

  return json(200, { url: session.url, sessionId: session.session_id });
});
