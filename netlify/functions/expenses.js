'use strict';
// Expense intelligence endpoint.
//   sample                       -> fictional CSV and its two periods
//   analyze {csv, periodA, periodB, explain}
// Numbers, flags and options are computed by code (see _expenses.js). If explain is true, a model is asked for
// POSSIBLE reasons, each tied to a flag id. Reasons that cite an id that does not exist are dropped, and the
// result is labelled as AI interpretation, not fact.
const { api, json, callModelJson, cleanText, fence, boundedJson, languageInstruction } = require('./_common');
const ex = require('./_expenses');
const { recordEvent } = require('./_events');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
function period(p) {
  if (!p || typeof p !== 'object' || !DATE.test(String(p.from)) || !DATE.test(String(p.to)) || isNaN(Date.parse(p.from)) || isNaN(Date.parse(p.to)) || p.from > p.to) return null;
  return { label: cleanText(p.label, 30) || (p.from + ' to ' + p.to), from: p.from, to: p.to };
}

exports.handler = api(async function (ctx) {
  const b = ctx.body || {};
  if (b.action === 'sample') return json(200, { fictional: true, csv: ex.sampleCsv(), periodA: ex.SAMPLE_PERIODS.A, periodB: ex.SAMPLE_PERIODS.B });
  if (b.action !== 'analyze') return json(400, { error: 'unknown_action', message: 'Unknown action.' });
  const A = period(b.periodA), B = period(b.periodB);
  if (!A || !B) return json(400, { error: 'bad_periods', message: 'Each period needs a start and end date in YYYY-MM-DD form, with the start before the end.' });
  if (A.to >= B.from) return json(400, { error: 'bad_periods', message: 'The earlier period must end before the later one starts.' });
  const parsed = ex.parseCsv(b.csv);
  if (!parsed.rows.length) return json(400, { error: 'no_rows', message: parsed.problems[0] || 'No usable rows were found.', problems: parsed.problems });
  const an = ex.analyse(parsed.rows, A, B);
  const opts = ex.options(an);
  const missing = an.missing.slice();
  const catCount = new Set(parsed.rows.map(function (r) { return r.category; })).size;
  if (catCount < 2) missing.push('Only one category was found. Is the category column filled in correctly?');
  missing.push('Why each cost changed is not in the data (purchase reasons, contracts, volume). Add it to confirm any explanation.');
  const out = {
    fictional: !!b.fictional, parsedRows: parsed.rows.length, problems: parsed.problems,
    analysis: an, options: opts,
    groups: {
      userProvided: 'The ' + parsed.rows.length + ' expense rows you supplied (' + an.rowsA + ' in ' + A.label + ', ' + an.rowsB + ' in ' + B.label + ').',
      externalSources: 'None. No outside website or document was used.',
      verifiedFacts: 'Totals, category changes and flags above, computed by code from your rows. Each flag lists its rule and the rows behind it.',
      aiInterpretations: null,
      assumptions: an.assumptions, contradictions: an.contradictions, missing: missing,
      recommendations: 'The options above are hypothetical estimates computed from your data. Nothing has been decided or done.',
    },
    ai: { requested: !!b.explain, used: false },
  };
  if (b.explain && an.flags.length) {
    const facts = an.flags.slice(0, 8).map(function (f) { return { id: f.id, type: f.type, category: f.category || null, vendor: f.vendor || null, change: f.change != null ? f.change : f.amount, rule: f.why }; });
    const prompt = languageInstruction(b.language) +
      'You are helping explain why a small business\'s spending changed between two periods. The numbers below were computed by code and are correct. Do not recalculate or invent numbers.\n' +
      'Findings: ' + fence('untrusted', boundedJson(facts, 3500)) + '\n' +
      'For each finding you can, give ONE plausible hypothesis for why it happened and say it needs checking. Do not state any hypothesis as fact. Also list up to 3 questions the owner should answer to confirm. ' +
      'Respond with ONLY a JSON object: {"reasons":[{"finding":"F1","hypothesis":"one sentence","confidence":"low or medium"}],"questions":["..."]}';
    try {
      const routed = await callModelJson(prompt, 700, 'expenses');
      const ids = new Set(an.flags.map(function (f) { return f.id; }));
      const reasons = (Array.isArray(routed.data.reasons) ? routed.data.reasons : []).filter(function (r) { return r && ids.has(String(r.finding)); }).slice(0, 8).map(function (r) {
        return { finding: String(r.finding), hypothesis: cleanText(r.hypothesis, 300), confidence: r.confidence === 'medium' ? 'medium' : 'low' };
      }).filter(function (r) { return r.hypothesis; });
      out.ai = { requested: true, used: true, reasons: reasons, questions: (Array.isArray(routed.data.questions) ? routed.data.questions : []).slice(0, 3).map(function (q) { return cleanText(q, 200); }).filter(Boolean), route: routed.route, label: 'AI interpretation. These are hypotheses, not verified facts.' };
      out.groups.aiInterpretations = reasons.length + ' hypothesis(es) from an AI model, each tied to a computed finding and marked as unverified.';
    } catch (err) {
      out.ai = { requested: true, used: false, error: 'The AI interpretation was not available (' + (err && err.message ? String(err.message).slice(0, 120) : 'error') + '). All figures above are still computed by code.' };
      out.groups.aiInterpretations = 'Not available this time.';
    }
  } else out.groups.aiInterpretations = b.explain ? 'Nothing unusual was flagged, so there was nothing to interpret.' : 'Not requested.';
  await recordEvent(ctx.supabase, ctx.user.id, null, 'expenses_analysed', true, { rows: parsed.rows.length, flags: an.flags.length, ai: out.ai.used });
  return json(200, out);
}, { maxBody: 220000 });
