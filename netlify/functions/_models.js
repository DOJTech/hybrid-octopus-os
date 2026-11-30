'use strict';
// Model adapter and router for Hybrid Octopus OS.
// Founder - Anurag Yadav. Partner and Builder - Dolapo Oyatomi.
//
// One place that decides WHICH model answers WHICH kind of task, why, and
// what happens when a model fails. Every answer carries a "route" record so
// the person (and an auditor) can see which model was used, the reason it was
// chosen, how long it took, and whether a fallback had to step in.
//
// Providers:
//   groq    any model listed below, needs GROQ_API_KEY
//   compat  ANY OpenAI compatible server: a self hosted or local model
//           (Ollama, vLLM, LM Studio behind a tunnel), or another vendor.
//           Needs HOS_COMPAT_BASE_URL and HOS_COMPAT_MODEL (+ HOS_COMPAT_API_KEY
//           if the server wants one). HOS_COMPAT_TIER=fast marks it as a small model.
//
// Optional settings (all environment variables):
//   HOS_PREFER_LOCAL=1       try the compat (self hosted) model first
//   HOS_MODEL_PRIORITY=a,b   force an order using the ids below
//   HOS_BUDGET_MS=9000       total time one request may spend across all models
//                            (raise to ~24000 if you raise the Netlify function timeout)

const REGISTRY = [
  { id: 'gpt-oss-120b', provider: 'groq', model: 'openai/gpt-oss-120b', tier: 'deep', label: 'GPT OSS 120B' },
  { id: 'llama-3.3-70b', provider: 'groq', model: 'llama-3.3-70b-versatile', tier: 'deep', label: 'Llama 3.3 70B' },
  { id: 'gpt-oss-20b', provider: 'groq', model: 'openai/gpt-oss-20b', tier: 'fast', label: 'GPT OSS 20B' },
  { id: 'llama-3.1-8b', provider: 'groq', model: 'llama-3.1-8b-instant', tier: 'fast', label: 'Llama 3.1 8B' },
  { id: 'self-hosted', provider: 'compat', model: '', tier: 'deep', label: 'Self hosted model' },
  // Specialist models. They are used ONLY for their own kind of task and exist only when the operator names a model:
  //   HOS_MODEL_VISION=<model id that accepts images>   HOS_MODEL_CODE=<model id for code>
  // They run on Groq with GROQ_API_KEY, or on any OpenAI compatible server if HOS_SPECIAL_BASE_URL (+ HOS_SPECIAL_API_KEY) is set.
  { id: 'specialist-vision', provider: 'special', model: '', tier: 'special', cap: 'vision', label: 'Vision model' },
  { id: 'specialist-code', provider: 'special', model: '', tier: 'special', cap: 'code', label: 'Code model' },
];

// What each stage needs, and the plain reason shown to the person.
const TASKS = {
  understand:  { need: 'fast', why: 'Sorting an intention into a domain and constraints is a short, structured job, so a fast model answers sooner.' },
  recommend:   { need: 'deep', why: 'Weighing options, risks and your own saved context needs the strongest reasoning model.' },
  compare:     { need: 'deep', why: 'Comparing options with assumptions and trade offs needs the strongest reasoning model.' },
  consequence: { need: 'deep', why: 'Spelling out what could go wrong before you approve is the highest stakes step, so it gets a deep model.' },
  execute:     { need: 'fast', why: 'Turning an approved recommendation into short ordered steps is a light job for a fast model.' },
  outcome:     { need: 'fast', why: 'Summarising what the run log actually shows is a short, factual job for a fast model.' },
  research:    { need: 'fast', why: 'Reading supplied pages and pulling out quoted evidence must finish inside the platform time limit, so a fast model is used and every quote is then checked by code.' },
  secops:      { need: 'fast', why: 'Triage of a security event has to answer quickly; the reply is limited to a fixed list of allowed actions that code validates.' },
  expenses:    { need: 'deep', why: 'Suggesting possible reasons for computed spending changes needs strong reasoning; the numbers themselves are computed by code and the model only interprets them.' },
  memory_check:{ need: 'fast', why: 'Spotting outdated or contradictory notes is a short comparison job for a fast model.' },
  learn:       { need: 'fast', why: 'Proposing one lesson from an outcome is a short job for a fast model.' },
  vision:      { need: 'special', cap: 'vision', why: 'Reading an image needs a model that accepts images. There is no stand-in: if no vision model is configured, the answer is "not switched on".' },
  code:        { need: 'special', cap: 'code', general: true, why: 'Reviewing code or formulas goes to the configured code model; if none is set, the strongest general model reviews it and the route says so.' },
  default:     { need: 'deep', why: 'No special routing rule, so the strongest available model is used.' },
};

function env(name) { return process.env[name] || ''; }

function registry() {
  return REGISTRY.map(function (e) {
    if (e.provider === 'special') {
      const m = env(e.cap === 'vision' ? 'HOS_MODEL_VISION' : 'HOS_MODEL_CODE');
      return Object.assign({}, e, { model: m, label: env(e.cap === 'vision' ? 'HOS_MODEL_VISION_LABEL' : 'HOS_MODEL_CODE_LABEL') || m || e.label });
    }
    if (e.provider !== 'compat') return Object.assign({}, e);
    return Object.assign({}, e, {
      model: env('HOS_COMPAT_MODEL'),
      tier: env('HOS_COMPAT_TIER') === 'fast' ? 'fast' : 'deep',
      label: env('HOS_COMPAT_LABEL') || 'Self hosted model',
    });
  });
}

function isAvailable(e) {
  if (e.provider === 'groq') return !!env('GROQ_API_KEY');
  if (e.provider === 'compat') return !!(env('HOS_COMPAT_BASE_URL') && env('HOS_COMPAT_MODEL'));
  if (e.provider === 'special') return !!e.model && (env('HOS_SPECIAL_BASE_URL') ? true : !!env('GROQ_API_KEY'));
  return false;
}

// ---- Live model health --------------------------------------------------
// Every attempt is recorded (model, task, ok, failure kind, ms; no personal
// data). Before planning, recent results are read (cached for a minute). A
// model with at least 4 attempts in the last 30 minutes and a failure rate of
// 50% or more is moved behind the healthy ones, so a struggling model stops
// being everyone's first try. It is never removed: if it is the only model it
// still runs, and it returns to its place as soon as it recovers.
const HEALTH_MIN_ATTEMPTS = 4, HEALTH_BAD_RATE = 0.5, HEALTH_WINDOW_MIN = 30, HEALTH_TTL_MS = 60000;
let healthCache = { at: 0, map: {} };

async function loadHealth(sb, minutes) {
  const win = minutes || HEALTH_WINDOW_MIN;
  if (!sb) return {};
  if (win === HEALTH_WINDOW_MIN && Date.now() - healthCache.at < HEALTH_TTL_MS) return healthCache.map;
  try {
    const r = await Promise.race([
      Promise.resolve(sb.rpc('hos_model_health', { p_minutes: win })),
      new Promise(function (res) { setTimeout(function () { res({ error: { message: 'timeout' } }); }, 600); }),
    ]);
    if (r.error || !Array.isArray(r.data)) return win === HEALTH_WINDOW_MIN ? healthCache.map : {};
    const map = {};
    r.data.forEach(function (x) { map[x.model_id] = { attempts: x.attempts, failures: x.failures, avgMs: x.avg_ms }; });
    if (win === HEALTH_WINDOW_MIN) healthCache = { at: Date.now(), map: map };
    return map;
  } catch (e) { return win === HEALTH_WINDOW_MIN ? healthCache.map : {}; }
}
function resetHealthCache() { healthCache = { at: 0, map: {} }; }
function isStruggling(h) {
  return !!h && h.attempts >= HEALTH_MIN_ATTEMPTS && h.failures / h.attempts >= HEALTH_BAD_RATE;
}
async function recordAttempts(sb, task, attempts) {
  if (!sb || !attempts.length) return;
  try {
    await Promise.race([
      Promise.resolve(sb.from('model_stats').insert(attempts.map(function (a) {
        return { model_id: a.id, task: task, ok: !!a.ok, failure: a.failure || null, ms: Math.max(0, Math.round(a.ms || 0)) };
      }))),
      new Promise(function (res) { setTimeout(res, 500); }),
    ]);
  } catch (e) { /* telemetry must never break an answer */ }
}

// The ordered list of models that would be tried for a task, and why.
function plan(task, health) {
  const t = TASKS[task] || TASKS.default;
  const every = registry().filter(isAvailable);
  const all = every.filter(function (e) { return !e.cap; });
  let ordered = all.filter(function (e) { return e.tier === t.need; }).concat(all.filter(function (e) { return e.tier !== t.need; }));
  if (t.cap) {
    const own = every.filter(function (e) { return e.cap === t.cap; });
    ordered = own.concat(t.general ? all.filter(function (e) { return e.tier === 'deep'; }) : []);
    return { task: task, need: t.need, why: t.why, candidates: ordered, demoted: [] };
  }
  if (env('HOS_PREFER_LOCAL') === '1') {
    ordered = ordered.filter(function (e) { return e.provider === 'compat'; }).concat(ordered.filter(function (e) { return e.provider !== 'compat'; }));
  }
  const pri = env('HOS_MODEL_PRIORITY').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  if (pri.length) {
    ordered = ordered.slice().sort(function (a, b) {
      const ia = pri.indexOf(a.id), ib = pri.indexOf(b.id);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  }
  const demoted = [];
  if (health && ordered.length > 1) {
    const ok = [], bad = [];
    ordered.forEach(function (e) { (isStruggling(health[e.id]) ? bad : ok).push(e); });
    if (ok.length && bad.length) { ordered = ok.concat(bad); bad.forEach(function (e) { demoted.push(e.id); }); }
  }
  return { task: TASKS[task] ? task : 'default', need: t.need, why: t.why, candidates: ordered, demoted: demoted };
}

function failureKind(err) {
  if (err && err.name === 'AbortError') return 'timeout';
  const s = err && err.upstreamStatus;
  if (s === 429) return 'busy';
  if (s >= 500) return 'provider_error';
  if (s >= 400) return 'rejected';
  if (err && err.badAnswer) return 'bad_answer';
  return 'network';
}

async function callOnce(entry, prompt, maxTokens, timeoutMs, systemPrompt, sink, images) {
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, timeoutMs);
  try {
    const special = entry.provider === 'special' && !!env('HOS_SPECIAL_BASE_URL');
    const useGroq = entry.provider === 'groq' || (entry.provider === 'special' && !special);
    const base = useGroq ? 'https://api.groq.com/openai/v1' : (special ? env('HOS_SPECIAL_BASE_URL') : env('HOS_COMPAT_BASE_URL')).replace(/\/+$/, '');
    const key = useGroq ? env('GROQ_API_KEY') : (special ? env('HOS_SPECIAL_API_KEY') : env('HOS_COMPAT_API_KEY'));
    const userContent = images && images.length
      ? [{ type: 'text', text: prompt }].concat(images.map(function (u) { return { type: 'image_url', image_url: { url: u } }; }))
      : prompt;
    const headers = { 'Content-Type': 'application/json' };
    if (key) headers.Authorization = 'Bearer ' + key;
    const resp = await fetch(base + '/chat/completions', {
      method: 'POST', signal: ctrl.signal, headers: headers,
      body: JSON.stringify({
        model: entry.model,
        max_tokens: maxTokens || 900,
        messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userContent }],
      }),
    });
    if (!resp.ok) {
      const text = await resp.text().catch(function () { return ''; });
      const err = new Error('upstream ' + resp.status + ' ' + String(text).slice(0, 200));
      err.upstreamStatus = resp.status;
      throw err;
    }
    const data = await resp.json();
    if (sink && data && data.usage) sink.usage = { input: Number(data.usage.prompt_tokens) || 0, output: Number(data.usage.completion_tokens) || 0 };
    const raw = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
    return String(raw).replace(/```json|```/g, '').trim();
  } finally { clearTimeout(timer); }
}

// Tries the planned models in order inside one time budget.
// opts: { systemPrompt, validate(text) -> any (throw to reject the answer), log }
// Returns { text, value, route }. Throws an Error with code 'no_model' or
// 'all_failed' (and .attempts) so the caller can show a safe message.
async function callRouted(prompt, maxTokens, task, opts) {
  const o = opts || {};
  const health = await loadHealth(o.sb);
  const p = plan(task, health);
  if (!p.candidates.length) { const e = new Error('no model configured'); e.code = 'no_model'; throw e; }
  const budget = Number(env('HOS_BUDGET_MS')) || 9000;
  const started = Date.now();
  const attempts = [];
  for (let i = 0; i < p.candidates.length; i++) {
    const entry = p.candidates[i];
    const remaining = budget - (Date.now() - started);
    if (remaining < 1200) break;
    const timeout = Math.max(1000, Math.min(remaining - 150, i === 0 && p.candidates.length > 1 ? remaining * 0.7 : remaining));
    const t0 = Date.now();
    try {
      const sink = {};
      const text = await callOnce(entry, prompt, maxTokens, timeout, o.systemPrompt || '', sink, o.images);
      let value;
      if (o.validate) {
        try { value = o.validate(text); } catch (ve) { const be = new Error('bad answer'); be.badAnswer = true; throw be; }
      }
      attempts.push({ id: entry.id, ok: true, ms: Date.now() - t0 });
      const usage = sink.usage || null;
      await recordAttempts(o.sb, p.task, attempts);
      return {
        text: text, value: value,
        route: {
          task: p.task, need: p.need, why: p.why,
          model: { id: entry.id, label: entry.label, tier: entry.tier, where: entry.provider === 'compat' || (entry.provider === 'special' && process.env.HOS_SPECIAL_BASE_URL) ? 'self hosted' : 'cloud', specialist: entry.cap || null },
          fallbackUsed: i > 0, demoted: p.demoted, attempts: attempts, ms: Date.now() - started, tokens: usage, cost: estimateCost(entry.id, usage),
        },
      };
    } catch (err) {
      const kind = failureKind(err);
      attempts.push({ id: entry.id, ok: false, ms: Date.now() - t0, failure: kind });
      if (o.log) o.log('warn', 'model_attempt_failed', { model: entry.id, kind: kind, status: err.upstreamStatus || null });
      if (kind === 'busy' && (Date.now() - started) < 2500) await new Promise(function (r) { setTimeout(r, 250); });
    }
  }
  await recordAttempts(o.sb, p.task, attempts);
  const e = new Error('all models failed'); e.code = 'all_failed'; e.attempts = attempts; throw e;
}

// A public, secret free description for the capabilities screen.
function describe(health) {
  const reg = registry().map(function (e) {
    const h = (health || {})[e.id];
    return { id: e.id, label: e.label, tier: e.tier, where: e.provider === 'compat' ? 'self hosted' : 'cloud', available: isAvailable(e), health: h ? { attempts: h.attempts, failures: h.failures, avgMs: h.avgMs, struggling: isStruggling(h) } : null };
  });
  const tasks = Object.keys(TASKS).filter(function (k) { return k !== 'default'; }).map(function (k) {
    const pl = plan(k, health);
    return { task: k, need: pl.need, why: pl.why, order: pl.candidates.map(function (c) { return c.id; }) };
  });
  return { models: reg, tasks: tasks };
}

// Money cost is only reported when the operator supplies their own prices, as JSON in HOS_PRICES:
//   {"gpt-oss-120b":{"in":0.15,"out":0.60}}  (US dollars per million tokens, input and output).
// Without prices, or without token counts from the provider, no cost is shown.
function estimateCost(modelId, usage) {
  let table; try { table = process.env.HOS_PRICES ? JSON.parse(process.env.HOS_PRICES) : null; } catch (e) { table = null; }
  const pr = table && table[modelId];
  if (!pr || !usage || !(Number(pr.in) >= 0) || !(Number(pr.out) >= 0)) return null;
  const usd = (usage.input * Number(pr.in) + usage.output * Number(pr.out)) / 1e6;
  return { usd: Math.round(usd * 1e6) / 1e6, basis: 'your configured prices' };
}

module.exports = { estimateCost, callOnce, REGISTRY, TASKS, registry, isAvailable, plan, callRouted, describe, failureKind, loadHealth, resetHealthCache, isStruggling };
