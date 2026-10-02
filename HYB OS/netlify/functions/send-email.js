const { requireUser, checkRateLimit, json } = require('./_common');

// This is the first genuinely real external action: once a user has been
// through the full approval gate and supplies a recipient themselves, this
// sends an actual email via Resend. Be upfront about a real limit: on
// Resend's free tier without a verified sending domain, you can only send
// to the email address on your own Resend account, not to arbitrary
// recipients. Verify a domain at resend.com/domains to lift that.

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  const auth = await requireUser(event);
  if (auth.error) return json(401, { error: auth.error });

  const limit = await checkRateLimit(auth.user);
  if (limit.limited) return json(429, { error: 'rate_limited', message: 'Daily limit reached (' + limit.limit + ' calls/day). Try again tomorrow.' });

  let body;
  try { body = JSON.parse(event.body); } catch (e) { return json(400, { error: 'bad_json' }); }
  const { to, subject, text } = body;
  if (!to || !subject || !text) return json(400, { error: 'missing_fields' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return json(400, { error: 'bad_recipient' });

  if (!process.env.RESEND_API_KEY) {
    return json(500, { error: 'not_configured', message: 'RESEND_API_KEY is not set in Netlify environment variables.' });
  }

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + process.env.RESEND_API_KEY,
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM || 'Hybrid Octopus OS <onboarding@resend.dev>',
        to: [to],
        subject: subject,
        text: text,
      }),
    });
    const data = await resp.json().catch(function () { return {}; });
    if (!resp.ok) {
      return json(502, { error: 'send_failed', message: (data && data.message) || ('Resend error ' + resp.status) });
    }
    return json(200, { sent: true, id: data && data.id });
  } catch (err) {
    return json(502, { error: 'send_failed', message: String(err && err.message || err) });
  }
};
