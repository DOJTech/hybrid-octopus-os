const { createClient } = require('@supabase/supabase-js');

function getSupabaseAdmin() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

// Verifies the bearer token the frontend sends really belongs to a logged-in
// Supabase user. This is what makes multi-user separation real: a request
// with no token, or someone else's token, is rejected here before it ever
// touches the database or the model.
async function requireUser(event) {
  const header = event.headers.authorization || event.headers.Authorization;
  if (!header) return { error: 'missing_auth' };
  const token = header.replace(/^Bearer\s+/i, '');
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data || !data.user) return { error: 'invalid_auth' };
  return { user: data.user, supabase };
}

async function callClaude(prompt, maxTokens) {
  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + process.env.GROQ_API_KEY,
    },
    body: JSON.stringify({
      model: 'openai/gpt-oss-120b',
      max_tokens: maxTokens || 900,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error('Groq API error ' + resp.status + ': ' + text.slice(0, 300));
  }
  const data = await resp.json();
  const raw = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
  return raw.replace(/```json|```/g, '').trim();
}
// The model occasionally wraps its JSON in stray text or markdown despite
// being told not to, especially when asked to respond in a less common
// language. Rather than fail the whole request, pull out the first
// balanced {...} block and parse that instead of the raw string.
function parseJsonLoose(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw e;
  }
}

function json(statusCode, body) {
  return { statusCode: statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

const DAILY_LIMIT = 40; // max reasoning calls per user per day — raise/lower as your budget allows

// Checks and increments today's usage count for this user. Uses the admin
// (service-role) client so it works regardless of RLS. Returns
// { limited: true } if the user has hit DAILY_LIMIT for today already —
// callers should stop and return 429 in that case.
async function checkRateLimit(user) {
  const supabase = getSupabaseAdmin();
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from('api_usage')
    .select('count')
    .eq('user_id', user.id)
    .eq('day', today)
    .maybeSingle();
  if (error) throw error;
  const current = data ? data.count : 0;
  if (current >= DAILY_LIMIT) return { limited: true, current: current, limit: DAILY_LIMIT };

  if (data) {
    await supabase.from('api_usage').update({ count: current + 1 }).eq('user_id', user.id).eq('day', today);
  } else {
    await supabase.from('api_usage').insert({ user_id: user.id, day: today, count: 1 });
  }
  return { limited: false, current: current + 1, limit: DAILY_LIMIT };
}

// Pulls this user's most recent stored lessons so a stage's prompt can
// actually be shaped by what was learned from their own past decisions,
// not just the current intention in isolation.
async function getRecentMemory(userId, limit) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('memory_items')
    .select('text, why, domain, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit || 6);
  if (error) return [];
  return data || [];
}

const SUPPORTED_LANGUAGES = {
  en: 'English', fr: 'French', es: 'Spanish', pt: 'Portuguese',
  yo: 'Yoruba', ig: 'Igbo', ha: 'Hausa', ar: 'Arabic', sw: 'Swahili',
};

// Turns a language code into an instruction line for a prompt. Only the
// model's actual output language changes; JSON keys must stay in English
// so the code that parses the response keeps working.
function languageInstruction(langCode) {
  const name = SUPPORTED_LANGUAGES[langCode] || 'English';
  if (name === 'English') return '';
  return 'Write every JSON string value in ' + name + '. Keep the JSON keys themselves in English exactly as specified below. ' +
    'Output ONLY the JSON object, nothing before or after it, no markdown fences, no commentary in any language. ' +
    'This is critical: invalid JSON breaks the application entirely.\n\n';
}

module.exports = { getSupabaseAdmin, requireUser, callClaude, checkRateLimit, getRecentMemory, languageInstruction, SUPPORTED_LANGUAGES, parseJsonLoose, json };
