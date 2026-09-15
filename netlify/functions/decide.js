const { adminClient, getUser, notifyWebhook, json, safe } = require('./_lib');

const ACTION_PATTERNS = [
  ['refund_or_payment', /refund|charge|payment|invoice|\bpay\b/i],
  ['send_communication', /email|\bsend\b|message|notify/i],
  ['delete_data', /delete|remove|erase|wipe/i],
  ['book_or_schedule', /book|schedule|reserve|venue/i],
];

// Action types where a real web source can plausibly back up a piece of
// evidence, a venue, a business, a public fact. Refunds, deletions, and
// internal messages look at internal records that have no public URL, so
// web search is left off for those.
const WEB_SEARCHABLE_TYPES = new Set(['book_or_schedule', 'general_action']);

function inferActionType(goal) {
  for (const [type, pattern] of ACTION_PATTERNS) {
    if (pattern.test(goal)) return type;
  }
  return 'general_action';
}

// One combined pass instead of two sequential calls. Netlify's synchronous
// function timeout is 10 seconds on the free and starter plans, and two
// calls back to back can occasionally add up to that under real network
// conditions. One call keeps this safely inside the limit, even with web
// search turned on, since Anthropic executes the search server side within
// the same request.
const TRUST_KERNEL_SYSTEM = `You are the reasoning stage inside an AI orchestration trust pipeline called Hybrid Octopus OS.
Given a user goal, evaluate it like a careful operations reviewer, in one pass.
Reply with JSON only, no prose, no markdown, as your final message, matching this exact shape:
{"intent":"short phrase describing the classified intent","ambiguous":false,"clarifying_question":null,"risk_level":"Low or Medium or High","risk_reason":"one sentence","requires_human_approval":true,"evidence":[{"text":"short concrete evidence item","source_url":null}],"action_summary":"one sentence describing the action taken","outcome":"one sentence describing the result"}
Set ambiguous true and fill clarifying_question only if the goal could reasonably mean two different actions. When ambiguous is true, evidence can be an empty list.
Set requires_human_approval true whenever the action is irreversible, financial, deletes data, or affects a third party.
Evidence must be specific to the goal, between 2 and 5 items, never a generic filler list.
For each evidence item, source_url must be either null, or a real URL you actually retrieved with the web search tool, never a URL you are guessing at or constructing from memory. Most evidence in this system comes from internal records with no public URL, source_url should be null far more often than not, only set it when a real search result genuinely backs that specific item.`;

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

async function callModel(system, userText, { enableWebSearch } = {}) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set in this deploy');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), enableWebSearch ? 7500 : 6500);

  const payload = {
    model: 'claude-sonnet-4-6',
    max_tokens: 900,
    system,
    messages: [{ role: 'user', content: userText }],
  };
  if (enableWebSearch) {
    payload.tools = [{ type: 'web_search_20250305', name: 'web_search' }];
  }

  let res;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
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
    throw new Error(`model call failed: ${res.status} ${errText}`.slice(0, 300));
  }
  const data = await res.json();
  const text = (data.content || []).map((b) => b.text || '').join('');
  const parsed = extractJson(text);
  if (!parsed) throw new Error('model did not return a parseable response, please try again');
  return parsed;
}

// Keeps only well formed evidence items, and never trusts a source_url
// that isn't a real, well formed http or https link.
function sanitizeEvidence(rawEvidence) {
  if (!Array.isArray(rawEvidence)) return [];
  return rawEvidence
    .map((item) => {
      if (typeof item === 'string') return { text: item, source_url: null };
      if (item && typeof item === 'object') {
        const text = typeof item.text === 'string' ? item.text : null;
        let sourceUrl = null;
        if (typeof item.source_url === 'string') {
          try {
            const u = new URL(item.source_url);
            if (u.protocol === 'http:' || u.protocol === 'https:') sourceUrl = u.toString();
          } catch (e) {
            sourceUrl = null;
          }
        }
        return text ? { text, source_url: sourceUrl } : null;
      }
      return null;
    })
    .filter(Boolean)
    .slice(0, 5);
}

exports.handler = safe(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const user = await getUser(event);
  if (!user) return json(401, { error: 'Enter your email above to run a goal through the Octopus.' });

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (e) {
    return json(400, { error: 'Invalid request body' });
  }
  const goal = (body.goal || '').trim();
  if (!goal) return json(400, { error: 'A goal is required' });
  if (goal.length > 300) return json(400, { error: 'Goal is too long' });

  let supabase;
  try {
    supabase = adminClient();
  } catch (e) {
    return json(500, { error: e.message });
  }

  const actionType = inferActionType(goal);
  const enableWebSearch = WEB_SEARCHABLE_TYPES.has(actionType);

  let result;
  try {
    result = await callModel(TRUST_KERNEL_SYSTEM, goal, { enableWebSearch });
  } catch (e) {
    return json(502, { error: 'Reasoning model unavailable: ' + e.message });
  }

  if (result.ambiguous) {
    await supabase.from('audit_events').insert({
      kind: 'decision',
      decision: 'PAUSED',
      goal,
      action_type: actionType,
      actor: user.email,
    });
    return json(200, {
      status: 'PAUSED',
      reason: 'Ambiguous intent',
      clarifying_question: result.clarifying_question,
    });
  }

  const { data: permRow, error: permErr } = await supabase
    .from('permissions')
    .select('*')
    .eq('action_type', actionType)
    .maybeSingle();
  if (permErr) return json(500, { error: 'Could not check the permission ledger: ' + permErr.message });

  if (!permRow || permRow.granted !== true) {
    await supabase.from('audit_events').insert({
      kind: 'decision',
      decision: 'ASKED',
      goal,
      action_type: actionType,
      actor: user.email,
    });
    return json(200, {
      status: 'ASKED',
      actionType,
      message: 'No standing permission on file for this action type. Grant it in the Permission Ledger, then run this again.',
    });
  }

  const evidenceList = sanitizeEvidence(result.evidence);
  const needsApproval = !!result.requires_human_approval;
  const status = needsApproval ? 'PENDING_APPROVAL' : 'COMPLETED';

  const { data: decisionRow, error } = await supabase
    .from('decisions')
    .insert({
      goal,
      action_type: actionType,
      risk_level: result.risk_level,
      risk_reason: result.risk_reason,
      evidence: evidenceList,
      action_summary: result.action_summary,
      outcome: result.outcome,
      status,
      requested_by: user.email,
      approved_by: needsApproval ? null : 'policy, no human needed',
      resolved_at: needsApproval ? null : new Date().toISOString(),
    })
    .select()
    .single();
  if (error) return json(500, { error: 'Could not write the decision record: ' + error.message });

  await supabase.from('audit_events').insert({
    kind: 'decision',
    decision: status,
    goal,
    action_type: actionType,
    actor: user.email,
  });

  if (needsApproval) {
    const siteUrl = process.env.SITE_URL || '';
    const link = siteUrl ? ` ${siteUrl.replace(/\/$/, '')}/?receipt=${decisionRow.id}` : '';
    await notifyWebhook(
      `Hybrid Octopus OS: a ${result.risk_level || ''} risk goal needs your approval.\n"${goal}"\nRequested by ${user.email}.${link}`
    );
  }

  const intent = {
    intent: result.intent,
    risk_level: result.risk_level,
    risk_reason: result.risk_reason,
    requires_human_approval: result.requires_human_approval,
  };
  const evidence = {
    evidence: evidenceList,
    action_summary: result.action_summary,
    outcome: result.outcome,
  };

  return json(200, { status, decision: decisionRow, intent, evidence });
});
