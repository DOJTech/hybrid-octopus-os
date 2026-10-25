#!/usr/bin/env node
'use strict';
// Model evaluation for Hybrid Octopus OS.
//
//   GROQ_API_KEY=... node scripts/eval-models.js            # every configured model
//   node scripts/eval-models.js --file my-prompts.json      # your own prompts
//   node scripts/eval-models.js --min-valid 0.9 --json out.json
//
// For each configured model it sends each prompt through the same adapter the
// app uses and measures: did it return a JSON object the app can parse, and
// how long did it take. It does NOT judge answer quality; read a few answers
// yourself (they are saved in the --json report with --keep-text).
// Exit code 1 if any model is below --min-valid (default 0.9), so this can run
// in CI before a model is allowed into a tier.

const fs = require('fs');
const models = require('../netlify/functions/_models');

const SYSTEM = 'You are the reasoning engine of a human-gated decision assistant. Answer ONLY with one JSON object, no prose, no code fences.';
const BUILTIN = [
  ['understand', 'Intention: "Open a second shop in Ikeja by March". Return JSON {"objective":"","constraints":[""],"risks":[""],"domain":""}.'],
  ['understand', 'Intention: "Email my landlord about the broken gate". Return JSON {"objective":"","actionType":"email","missing":""}.'],
  ['understand', 'Intention: "Prepare a bank pitch for next week". Return JSON {"objective":"","constraints":[""],"risks":[""],"domain":""}.'],
  ['recommend', 'Goal: reduce customer churn at a small SaaS with 200 customers. Return JSON {"headline":"","confidence":0,"reasoning":[""],"evidence":[""],"risks":[""],"alternatives":[""]}. confidence is an integer 0 to 95.'],
  ['recommend', 'Goal: choose between hiring one senior engineer or two juniors. Return JSON {"headline":"","confidence":0,"reasoning":[""],"evidence":[""],"risks":[""],"alternatives":[""]}.'],
  ['recommend', 'Goal: decide whether to pilot with one bank or four at once. Return JSON {"headline":"","confidence":0,"reasoning":[""],"evidence":[""],"risks":[""],"alternatives":[""]}.'],
  ['compare', 'Compare two options for launching a product: soft launch vs big launch. Return JSON {"options":[{"name":"","summary":"","assumptions":[""],"pros":[""],"cons":[""],"consequence":"","reversibility":"easy","effort":"low","confidence":0}],"leading":"","tradeoff":"","certainty":"medium"}.'],
  ['compare', 'Compare three options for a Lagos retail shop: raise prices, cut costs, add a product line. Return the same JSON shape as an options comparison with name, summary, assumptions, pros, cons, consequence, reversibility, effort, confidence for each option.'],
  ['consequence', 'Action: send a pricing proposal email to a client. Return JSON {"expected":"","risks":"","alternatives":"","unknowns":"","riskLevel":"low"}.'],
  ['consequence', 'Action: share a business plan summary by public link. Return JSON {"expected":"","risks":"","alternatives":"","unknowns":"","riskLevel":"medium"}.'],
  ['execute', 'Turn this approved plan into 4 short ordered steps. Return JSON {"steps":["","","",""]}. Plan: call three suppliers, compare quotes, pick one, confirm by email.'],
  ['learn', 'Outcome: the pilot with one bank went smoothly, the four-bank pilot overran. Propose one lesson. Return JSON {"pattern":"","proposal":""}.'],
];

function parseObject(text) {
  let v;
  try { v = JSON.parse(text); } catch (e) { const m = String(text).match(/\{[\s\S]*\}/); if (!m) throw e; v = JSON.parse(m[0]); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
  return v;
}

async function runEval(opts) {
  const o = Object.assign({ prompts: BUILTIN, maxTokens: 700, timeoutMs: 20000, keepText: false }, opts || {});
  const entries = models.registry().filter(models.isAvailable);
  if (!entries.length) throw new Error('No model is configured. Set GROQ_API_KEY and/or HOS_COMPAT_BASE_URL + HOS_COMPAT_MODEL.');
  const report = [];
  for (const e of entries) {
    const rows = [];
    for (const [task, prompt] of o.prompts) {
      const t0 = Date.now(); let valid = false, failure = null, text = '';
      try { text = await models.callOnce(e, prompt, o.maxTokens, o.timeoutMs, SYSTEM); parseObject(text); valid = true; }
      catch (err) { failure = err && err.upstreamStatus ? 'http_' + err.upstreamStatus : (err && err.name === 'AbortError' ? 'timeout' : (text ? 'bad_json' : 'network')); }
      rows.push({ task: task, valid: valid, failure: failure, ms: Date.now() - t0, text: o.keepText ? text : undefined });
    }
    const ok = rows.filter(function (r) { return r.valid; });
    const ms = ok.map(function (r) { return r.ms; }).sort(function (a, b) { return a - b; });
    report.push({
      id: e.id, label: e.label, tier: e.tier, prompts: rows.length, valid: ok.length, validRate: rows.length ? ok.length / rows.length : 0,
      medianMs: ms.length ? ms[Math.floor(ms.length / 2)] : null, p90Ms: ms.length ? ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.9))] : null,
      byTask: Object.keys(rows.reduce(function (a, r) { a[r.task] = 1; return a; }, {})).map(function (t) { const rs = rows.filter(function (r) { return r.task === t; }); return { task: t, valid: rs.filter(function (r) { return r.valid; }).length, of: rs.length }; }),
      failures: rows.filter(function (r) { return !r.valid; }).map(function (r) { return r.task + ':' + r.failure; }),
      rows: o.keepText ? rows : undefined,
    });
  }
  return report;
}

function table(report) {
  const pct = function (x) { return Math.round(x * 100) + '%'; };
  const lines = ['model'.padEnd(20) + 'tier'.padEnd(7) + 'valid JSON'.padEnd(14) + 'median ms'.padEnd(11) + 'p90 ms'.padEnd(9) + 'failures'];
  report.forEach(function (r) { lines.push(r.label.padEnd(20) + r.tier.padEnd(7) + (r.valid + '/' + r.prompts + ' ' + pct(r.validRate)).padEnd(14) + String(r.medianMs == null ? '-' : r.medianMs).padEnd(11) + String(r.p90Ms == null ? '-' : r.p90Ms).padEnd(9) + (r.failures.join(', ') || '-')); });
  return lines.join('\n');
}

module.exports = { runEval, table, BUILTIN, parseObject };

if (require.main === module) {
  const a = process.argv.slice(2); const arg = function (n, d) { const i = a.indexOf(n); return i === -1 ? d : a[i + 1]; };
  const prompts = arg('--file') ? JSON.parse(fs.readFileSync(arg('--file'), 'utf8')) : BUILTIN;
  const minValid = Number(arg('--min-valid', 0.9));
  runEval({ prompts: prompts, keepText: a.indexOf('--keep-text') !== -1 }).then(function (report) {
    console.log(table(report));
    if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify({ at: new Date().toISOString(), minValid: minValid, report: report }, null, 2));
    const bad = report.filter(function (r) { return r.validRate < minValid; });
    if (bad.length) { console.log('\nBelow ' + Math.round(minValid * 100) + '% valid JSON: ' + bad.map(function (r) { return r.label; }).join(', ') + '. Do not use these for structured stages without a fallback.'); process.exit(1); }
    console.log('\nAll models meet ' + Math.round(minValid * 100) + '% valid JSON on ' + (prompts.length) + ' prompts.');
  }).catch(function (e) { console.error(e.message); process.exit(2); });
}
