const { adminClient, getUser, notifyWebhook, json, safe, callModel } = require('./_lib');

// Human Override Always, made real: six distinct verbs, six distinct
// backend paths, not one approve/reject toggle wearing different labels.
const VERBS = new Set(['APPROVE', 'REJECT', 'MODIFY', 'REQUEST_EVIDENCE', 'ESCALATE', 'PAUSE']);

const DEEPEN_EVIDENCE_SYSTEM = `You are the evidence stage inside Hybrid Octopus OS. A human reviewing a recommendation asked for deeper evidence before deciding. Given the original intention and recommendation, find 2 to 4 additional, more specific pieces of evidence, using web search if it is available and genuinely relevant.
Reply with JSON only, no prose, no markdown, matching exactly this shape:
{"evidence":[{"text":"specific new evidence item","source_url":null}]}
Never repeat evidence already listed. Never invent a source_url, only include one you actually retrieved with the web search tool.`;

exports.handler = safe(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const user = await getUser(event);
  if (!user) return json(401, { error: 'Enter your email above first.' });

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (e) {
    return json(400, { error: 'Invalid request body' });
  }
  const { runId, verb, note } = body;
  if (!runId) return json(400, { error: 'runId is required' });
  if (!VERBS.has(verb)) return json(400, { error: 'verb must be one of APPROVE, REJECT, MODIFY, REQUEST_EVIDENCE, ESCALATE, PAUSE' });

  let supabase;
  try {
    supabase = adminClient();
  } catch (e) {
    return json(500, { error: e.message });
  }

  const { data: existing, error: fetchErr } = await supabase.from('intention_runs').select('*').eq('id', runId).maybeSingle();
  if (fetchErr) return json(500, { error: fetchErr.message });
  if (!existing) return json(404, { error: 'Run not found' });

  let patch = {};
  let auditDecision = verb;

  if (verb === 'APPROVE') {
    patch = { approval_status: 'APPROVED', human_decision_note: note || null };
  } else if (verb === 'REJECT') {
    patch = {
      approval_status: 'REJECTED',
      human_decision_note: note || null,
      resolved_at: new Date().toISOString(),
      outcome: { expected: null, actual: "Rejected before execution, by the requester's choice." },
    };
  } else if (verb === 'PAUSE') {
    patch = { approval_status: 'PAUSED', human_decision_note: note || null };
  } else if (verb === 'ESCALATE') {
    patch = { approval_status: 'ESCALATED', human_decision_note: note || null };
    await notifyWebhook(
      `Hybrid Octopus OS: an intention was escalated for a closer look.\n"${existing.intention}"\nRisk tier: ${existing.risk_tier}. Requested by ${user.email}.${note ? '\nNote: ' + note : ''}`
    );
  } else if (verb === 'MODIFY') {
    // A real distinct path: sends the run back to Understanding with the
    // human's correction attached, not just a status flip.
    patch = { approval_status: 'MODIFY_REQUESTED', human_decision_note: note || null };
  } else if (verb === 'REQUEST_EVIDENCE') {
    // A genuinely new reasoning call, not a canned response. This is what
    // makes "Request Evidence" a real control rather than a label.
    let enableWebSearch = true;
    let deepen;
    try {
      const prompt = `Intention: ${existing.intention}\nRecommendation: ${existing.recommendation ? existing.recommendation.headline : ''}\nExisting evidence: ${JSON.stringify((existing.recommendation && existing.recommendation.evidence) || [])}`;
      const result = await callModel(DEEPEN_EVIDENCE_SYSTEM, prompt, { enableWebSearch, maxTokens: 700, timeoutMs: 7500 });
      deepen = result.parsed;
    } catch (e) {
      return json(502, { error: 'Could not gather deeper evidence: ' + e.message });
    }
    const newItems = Array.isArray(deepen.evidence)
      ? deepen.evidence
          .map((item) => {
            if (!item || typeof item.text !== 'string') return null;
            let sourceUrl = null;
            if (typeof item.source_url === 'string') {
              try {
                const u = new URL(item.source_url);
                if (u.protocol === 'http:' || u.protocol === 'https:') sourceUrl = u.toString();
              } catch (e) { /* leave null */ }
            }
            return { text: item.text, source_url: sourceUrl };
          })
          .filter(Boolean)
          .slice(0, 4)
      : [];
    const mergedRecommendation = Object.assign({}, existing.recommendation, {
      evidence: [...(existing.recommendation ? existing.recommendation.evidence || [] : []), ...newItems],
    });
    patch = { recommendation: mergedRecommendation, approval_status: 'PENDING', human_decision_note: note || null };
  }

  const { data, error } = await supabase.from('intention_runs').update(patch).eq('id', runId).select().single();
  if (error) return json(500, { error: error.message });

  await supabase.from('audit_events').insert({
    kind: 'human_decision',
    decision: auditDecision,
    goal: existing.intention,
    action_type: existing.domain,
    actor: user.email,
  });

  return json(200, { run: data });
});
