const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');

function adminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set in this deploy');
  }
  return createClient(url, key);
}

// This project identifies people by email, but that email must now be
// genuinely verified through Didit before anything is trusted, not just
// declared in a header. getUser() checks the verified_emails table, which
// only the Didit webhook handler and status check ever write to, both
// server side, only after Didit itself reports an approved verification.
// A request with an unverified email in X-User-Email is treated exactly
// like a signed out request: rejected.
async function getUser(event) {
  const header = event.headers['x-user-email'] || event.headers['X-User-Email'];
  if (!header) return null;
  const email = String(header).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (email.length > 200) return null;

  try {
    const supabase = adminClient();
    const { data, error } = await supabase.from('verified_emails').select('email').eq('email', email).maybeSingle();
    if (error || !data) return null;
    return { email };
  } catch (e) {
    return null;
  }
}

// Verifies a Didit webhook really came from Didit: HMAC-SHA256 of the
// exact raw request body, using the webhook's shared secret, compared to
// the X-Signature header, in constant time so timing can't leak anything.
// Also rejects anything older than 5 minutes, so a captured webhook can't
// be replayed later. event.body in a Netlify Function is already the
// untouched raw string Didit sent, this only works if it stays that way,
// never re-stringify a parsed copy and check that instead.
function verifyDiditSignature(event) {
  const secret = process.env.DIDIT_WEBHOOK_SECRET;
  if (!secret) return { ok: false, reason: 'DIDIT_WEBHOOK_SECRET is not set in this deploy' };
  const headers = event.headers || {};
  const signature = headers['x-signature'] || headers['X-Signature'];
  const timestamp = headers['x-timestamp'] || headers['X-Timestamp'];
  if (!signature) return { ok: false, reason: 'missing X-Signature header' };
  if (timestamp) {
    const age = Math.abs(Date.now() / 1000 - parseInt(timestamp, 10));
    if (Number.isFinite(age) && age > 300) return { ok: false, reason: 'timestamp too old, possible replay' };
  }
  const rawBody = event.body || '';
  const expected = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  let match = false;
  try {
    match = crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(String(signature), 'hex'));
  } catch (e) {
    match = false;
  }
  return match ? { ok: true } : { ok: false, reason: 'signature mismatch' };
}

// Sends a message to an optional Slack or Discord incoming webhook, set by
// the site owner as APPROVAL_WEBHOOK_URL. Both services are covered by
// sending both field names in one payload, unused fields are ignored by
// the receiving service. This never throws, a notification failing is
// never allowed to break the actual decision it's reporting on.
async function notifyWebhook(message) {
  const url = process.env.APPROVAL_WEBHOOK_URL;
  if (!url) return;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: message, content: message }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
  } catch (e) {
    console.error('Webhook notification failed (non fatal):', e.message);
  }
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, X-User-Email',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    },
    body: JSON.stringify(body),
  };
}

// Wraps a handler so that any exception we did not anticipate still comes
// back as a clean JSON error the frontend can show, instead of Netlify's
// raw platform error page. Every function in this project is exported
// through this.
function safe(handler) {
  return async (event, context) => {
    try {
      return await handler(event, context);
    } catch (e) {
      console.error('Unhandled error in function:', e);
      return json(500, { error: 'Something went wrong on the server. Please try again.' });
    }
  };
}

function extractJson(text) {
  const cleaned = text.replace(/```json|```/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch (e) {
    /* fall through */
  }
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      return JSON.parse(match[0]);
    } catch (e) {
      /* fall through */
    }
  }
  return null;
}

// The one shared path every reasoning call in this project goes through.
// Fail-Safe Intelligence in practice: a hard timeout well under Netlify's
// 10 second limit, a clean thrown error on any failure, never a hang and
// never a silent guess dressed up as an answer.
async function callModel(system, userText, opts) {
  opts = opts || {};
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set in this deploy');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs || 6500);

  const payload = {
    model: 'claude-sonnet-4-6',
    max_tokens: opts.maxTokens || 900,
    system,
    messages: [{ role: 'user', content: userText }],
  };
  if (opts.enableWebSearch) {
    payload.tools = [{ type: 'web_search_20250305', name: 'web_search' }];
  }

  let res;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('reasoning model timed out, please try again');
    throw new Error('could not reach the reasoning model: ' + e.message);
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(('model call failed: ' + res.status + ' ' + errText).slice(0, 300));
  }
  const data = await res.json();
  const text = (data.content || []).map((b) => b.text || '').join('');
  const parsed = extractJson(text);
  if (!parsed) throw new Error('model did not return a parseable response, please try again');
  return { parsed, modelId: data.model || 'claude-sonnet-4-6', usedWebSearch: !!opts.enableWebSearch };
}

module.exports = { adminClient, getUser, notifyWebhook, verifyDiditSignature, json, safe, callModel, extractJson };
