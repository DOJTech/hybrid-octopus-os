const { assertStrongAuth, api, callModelJson, cleanText, fence, json, ApiError, log, languageInstruction } = require('./_common');
const { authorizeIntention, appendLedger, UUID_RE } = require('./_ledger');
const { verifyApproval } = require('./_permissions');
const { recordEvent } = require('./_events');
const { safeFetch, FetchRefused } = require('./_fetch');

// The research tool. It does NOT browse or search by itself. It reads at most
// three web pages that the person typed in, after a recorded human approval,
// and then asks a model to pull findings out of them. Code (not the model)
// then checks that every quoted line really appears in the page, and only
// verified findings are marked as evidence. Each page is fingerprinted with a
// SHA-256 hash so the person can prove later what was read.
//   {intentionId, approvalId, urls:[1..3], question}  ->  {sources, findings, unverified, summary, ...}
// One approval = one run (unique key on tool_runs).

const MAX_URLS = 3;

function norm(s) { return String(s || '').toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim(); }
function arr(a, n, m) { return Array.isArray(a) ? a.slice(0, n).map(function (x) { return cleanText(String(x), m); }).filter(Boolean) : []; }

exports.handler = api(async function (ctx) {
  assertStrongAuth(ctx);
  const sb = ctx.supabase, uid = ctx.user.id;
  const intentionId = ctx.body.intentionId, approvalId = ctx.body.approvalId;
  const question = cleanText(ctx.body.question, 400);
  const urls = (Array.isArray(ctx.body.urls) ? ctx.body.urls : []).map(function (u) { return cleanText(String(u), 800); }).filter(Boolean).slice(0, MAX_URLS);
  if (!urls.length) throw new ApiError(400, 'no_sources', 'Add at least one web address (https://…) for Octopus to read.');
  if (question.length < 8) throw new ApiError(400, 'no_question', 'Say what you want to learn from these pages.');
  if (!UUID_RE.test(String(intentionId || ''))) throw new ApiError(403, 'approval_required', 'A recorded human approval is required before anything is read.');

  const auth = await authorizeIntention(sb, uid, intentionId);
  if (auth.intention.user_id !== uid) throw new ApiError(403, 'not_authorized', 'Only the person who created a case can run research on it.');
  await verifyApproval(sb, uid, { scope: 'research', approvalId: approvalId, intentionId: intentionId });

  // Single use: claim the approval before touching the network.
  const claim = await sb.from('tool_runs').insert({ user_id: uid, intention_id: intentionId, approval_id: approvalId, tool: 'research', target: urls.join(' ').slice(0, 400), status: 'started' }).select('id').single();
  if (claim.error) {
    if (claim.error.code === '23505') throw new ApiError(409, 'approval_used', 'That approval was already used. Approve again to run another read.');
    log('error', 'tool_claim_failed', { code: claim.error.code });
    throw new ApiError(503, 'not_configured', 'Research is not installed yet. Run supabase/hardening.sql.');
  }
  const runId = claim.data.id;
  const release = function () { return sb.from('tool_runs').delete().eq('id', runId); };

  const settled = await Promise.all(urls.map(function (u) {
    return safeFetch(u, exports.__fetchDeps).then(function (r) { return { ok: true, url: u, r: r }; }, function (e) {
      return { ok: false, url: u, code: e instanceof FetchRefused ? e.code : 'unreachable', message: e instanceof FetchRefused ? e.message : 'The page could not be reached.' };
    });
  }));
  const good = settled.filter(function (x) { return x.ok && x.r.text.length > 80; });
  const retrievedAt = new Date().toISOString();
  for (let i = 0; i < settled.length; i++) {
    const x = settled[i];
    await recordEvent(sb, uid, intentionId, 'research', x.ok, x.ok ? { step: 'read', host: x.r.host, bytes: x.r.bytes, sha256: x.r.sha256.slice(0, 16) } : { step: 'read', url: x.url.slice(0, 120), refused: x.code });
  }
  if (!good.length) {
    await release();
    await recordEvent(sb, uid, intentionId, 'research', false, { step: 'no_readable_sources' });
    return json(422, { error: 'no_readable_sources', message: 'None of those pages could be read. Nothing was analysed and the approval stays usable.', sources: settled.map(function (x) { return x.ok ? { url: x.url, status: 'too_little_text' } : { url: x.url, status: 'refused', reason: x.message }; }) });
  }

  const sourcesText = good.map(function (x, i) { return 'SOURCE ' + (i + 1) + ' (' + x.r.host + '):\n' + fence('untrusted', x.r.text.slice(0, 7000)); }).join('\n\n');
  const prompt = languageInstruction(ctx.body.language) +
    'A person asked: ' + fence('user_input', question) + '\n\nHere are the only sources you may use:\n' + sourcesText + '\n\n' +
    'Respond with ONLY a JSON object: {"summary": two sentences answering the question using only the sources,' +
    ' "findings": array of up to 6 {"claim": short statement, "source": the SOURCE number, "quote": an EXACT contiguous sentence or phrase copied from that source (10 to 200 characters)},' +
    ' "recommendations": array of up to 4 short strings, "risks": array of up to 4 short strings,' +
    ' "unknowns": array of up to 4 short strings about what these sources do not establish,' +
    ' "assumptions": array of up to 4 short strings, each an assumption you had to make that the sources do not state,' +
    ' "contradictions": array of up to 4 short strings, each describing two places where the sources disagree with each other or with the question (empty array if none)}.' +
    ' Never invent a quote. If the sources do not answer something, say so under unknowns.';
  let routed;
  try { routed = await callModelJson(prompt, 1400, 'research'); }
  catch (e) { await release(); await recordEvent(sb, uid, intentionId, 'research', false, { step: 'model_failed' }); throw e; }
  const m = routed.data;

  const hay = good.map(function (x) { return norm(x.r.text); });
  const findings = [], unverified = [];
  (Array.isArray(m.findings) ? m.findings : []).slice(0, 6).forEach(function (f) {
    const si = Number(f && f.source) - 1, quote = cleanText(f && f.quote, 240), claim = cleanText(f && f.claim, 300);
    if (!claim) return;
    const found = si >= 0 && si < good.length && quote.length >= 10 && hay[si].indexOf(norm(quote)) !== -1;
    (found ? findings : unverified).push({ claim: claim, quote: quote, source: good[si] ? good[si].r.finalUrl : null, verified: found });
  });

  const result = {
    question: question, retrievedAt: retrievedAt, summary: cleanText(m.summary, 700),
    sources: settled.map(function (x) { return x.ok ? { url: x.r.finalUrl, host: x.r.host, bytes: x.r.bytes, sha256: x.r.sha256, status: 'read' } : { url: x.url, status: 'refused', reason: x.message }; }),
    findings: findings, unverified: unverified,
    recommendations: arr(m.recommendations, 4, 240), risks: arr(m.risks, 4, 240), unknowns: arr(m.unknowns, 4, 240),
    assumptions: arr(m.assumptions, 4, 240), contradictions: arr(m.contradictions, 4, 240),
    verification: { quotesChecked: findings.length + unverified.length, quotesFoundInSource: findings.length, method: 'exact text match performed by server code' },
    route: routed.route,
  };
  await sb.from('intentions').update({ research: result }).eq('id', intentionId).eq('user_id', uid);
  await sb.from('tool_runs').update({ status: 'succeeded', content_hash: good.map(function (x) { return x.r.sha256.slice(0, 12); }).join(',') }).eq('id', runId);
  await appendLedger(sb, uid, { intentionId: intentionId, teamId: auth.teamId, action: 'granted', stage: 'Action',
    permission: 'Executed under approval: read ' + good.length + ' supplied page(s) (' + good.map(function (x) { return x.r.host; }).join(', ').slice(0, 120) + '); ' + findings.length + ' of ' + (findings.length + unverified.length) + ' quotes verified' }).catch(function () { return null; });
  await recordEvent(sb, uid, intentionId, 'research', true, { step: 'analysed', sources: good.length, verified: findings.length, unverified: unverified.length, model: routed.route && routed.route.model && routed.route.model.id || '' });
  return json(200, result);
}, { rateLimit: true, maxBody: 4000 });
