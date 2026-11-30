'use strict';
// Persistent context and retrieval for Hybrid Octopus OS.
// Founder - Anurag Yadav. Partner and Builder - Dolapo Oyatomi.
//
// What a person chose to keep (goals and projects, approved lessons) is
// searched for each new request and ranked by relevance, so the model sees the
// few items that matter instead of "the last six things". Every item returned
// carries a plain reason ("matched: budget, launch") so the person can see why
// it was used.
//
// This is deliberately simple, explainable keyword retrieval (term weighting
// by rarity, length normalisation, recency, and a small boost for active goals
// and the same domain). It needs no vector database and no extra service. If
// the corpus ever outgrows it, swap rank() for embeddings behind the same
// retrieveContext() contract.

const STOP = new Set((
  'the and for are but not you your with that this have has had was were will would could should can may might from into about over under than then them they their there here what when where which who whom why how all any each few more most other some such only own same too very just also its our out off per via ' +
  'une des les pour dans avec sur par est sont pas que qui plus mais comme tout cette ces aux ' +
  'los las del por con para una que son pero como mas este esta esos esas ' +
  'uma dos das com para por que sao mas como mais este esta isso ' +
  'और का के की है हैं में से को'
).split(/\s+/));

function stem(t) {
  if (t.length > 6) return t.replace(/(ing|ed|es|ly|s)$/, '');
  if (t.length > 4) return t.replace(/(s)$/, '');
  return t;
}

function tokens(text) {
  const s = String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const m = s.match(/[\p{L}\p{M}\p{N}]{3,}/gu) || [];
  return m.filter(function (t) { return !STOP.has(t); }).map(stem);
}

function ageDays(iso) {
  const t = Date.parse(iso || '');
  return isFinite(t) ? Math.max(0, (Date.now() - t) / 86400000) : 365;
}

// Where a memory may be used. A memory with a scope applies only when EVERY word of the scope
// appears in the request (so "investor reports" applies to "write an investor report" but not to
// "summarise this report"). A memory marked not_for is skipped when the request is in that context,
// which is how a corrected preference stops an outdated one from being used where it no longer applies.
// Superseded memories are never used. Plain word matching, so every decision can be explained.
function inContext(phrase, queryToks) {
  const p = tokens(phrase);
  if (!p.length) return false;
  const q = new Set(queryToks);
  return p.every(function (t) { return q.has(t); });
}
function applies(item, query) {
  if (item.status === 'superseded') return { ok: false, why: 'replaced by a newer version' };
  const q = tokens(query);
  const nf = Array.isArray(item.not_for) ? item.not_for : [];
  for (let i = 0; i < nf.length; i++) if (inContext(nf[i], q)) return { ok: false, why: 'corrected for: ' + nf[i] };
  if (item.scope && !inContext(item.scope, q)) return { ok: false, why: 'only applies to: ' + item.scope };
  return { ok: true, why: item.scope ? 'applies to: ' + item.scope : 'applies everywhere' };
}

// items: [{ id, kind: 'goal'|'lesson', text, domain, created_at, boost }]
// returns the same items with score, matched[] and reason, best first.
function rank(items, query, opts) {
  const o = opts || {};
  const q = tokens(query);
  if (!q.length || !items.length) return [];
  const docs = items.map(function (it) { return { it: it, toks: tokens(it.text) }; });
  const N = docs.length;
  const df = {};
  docs.forEach(function (d) { new Set(d.toks).forEach(function (t) { df[t] = (df[t] || 0) + 1; }); });
  const qset = Array.from(new Set(q));
  const out = [];
  docs.forEach(function (d) {
    const counts = {};
    d.toks.forEach(function (t) { counts[t] = (counts[t] || 0) + 1; });
    let score = 0; const matched = [];
    qset.forEach(function (t) {
      if (!counts[t]) return;
      const idf = Math.log(1 + N / (1 + (df[t] || 0)));
      score += idf * (1 + 0.15 * Math.min(counts[t], 4));
      matched.push(t);
    });
    if (!matched.length) return;
    score = score / Math.sqrt(Math.max(8, d.toks.length));
    score *= 0.85 + 0.15 * Math.exp(-ageDays(d.it.created_at) / 90);
    if (d.it.boost) score *= d.it.boost;
    if (o.domain && d.it.domain && d.it.domain === o.domain) score *= 1.2;
    out.push(Object.assign({}, d.it, { score: Math.round(score * 1000) / 1000, matched: matched.slice(0, 4), reason: 'matched: ' + matched.slice(0, 4).join(', ') }));
  });
  out.sort(function (a, b) { return b.score - a.score; });
  return out;
}

async function loadCorpus(sb, userId) {
  const goalsRes = await sb.from('goals').select('*').eq('user_id', userId).neq('status', 'archived').order('updated_at', { ascending: false }).limit(100);
  const memRes = await sb.from('memory_items').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(200);
  return {
    goals: goalsRes.error ? [] : (goalsRes.data || []),
    lessons: memRes.error ? [] : (memRes.data || []),
    goalsUnavailable: !!goalsRes.error,
  };
}

// The main entry point. Returns what to put in front of the model and what to
// show the person.
//   { goals:[...], lessons:[...], considered:{goals,lessons}, refs:{G1:item,...} }
async function retrieveContext(sb, userId, query, opts) {
  const o = Object.assign({ kGoals: 3, kLessons: 4, domain: '' }, opts || {});
  const corpus = await loadCorpus(sb, userId);
  const goalItems = corpus.goals.map(function (g) {
    return { id: g.id, kind: 'goal', title: g.title, text: g.title + ' ' + (g.details || ''), details: g.details || '', domain: '', created_at: g.updated_at || g.created_at, boost: g.status === 'active' ? 1.25 : 1, uses: g.uses || 0 };
  });
  const lessonItems = corpus.lessons.map(function (m) {
    return { id: m.id, kind: 'lesson', title: '', text: m.text + ' ' + (m.why || ''), body: m.text, why: m.why || '', domain: m.domain || '', scope: m.scope || '', not_for: m.not_for || [], status: m.status || 'approved', created_at: m.created_at, boost: 1, uses: m.uses || 0 };
  });
  let goals = rank(goalItems, query, o).slice(0, o.kGoals);
  const usable = lessonItems.filter(function (m) { return applies(m, query).ok; });
  const lessons = rank(usable, query, o).slice(0, o.kLessons).map(function (m) { return Object.assign({}, m, { reason: m.reason + ' · ' + applies(m, query).why }); });
  // A goal the person is clearly still working on is useful context even when
  // the wording does not overlap. Only the single most recent active one, and
  // it says so honestly.
  if (!goals.length) {
    const recent = goalItems.filter(function (g) { return g.boost > 1; }).slice(0, 1);
    goals = recent.map(function (g) { return Object.assign({}, g, { score: 0, matched: [], reason: 'your most recently updated active goal' }); });
  }
  const refs = {};
  goals.forEach(function (g, i) { g.ref = 'G' + (i + 1); refs[g.ref] = g; });
  lessons.forEach(function (m, i) { m.ref = 'M' + (i + 1); refs[m.ref] = m; });
  return { goals: goals, lessons: lessons, refs: refs, considered: { goals: goalItems.length, lessons: lessonItems.length }, goalsUnavailable: corpus.goalsUnavailable };
}

// Text block for the prompt. Wrapped by the caller in an untrusted fence.
function promptBlock(ctx) {
  const lines = [];
  ctx.goals.forEach(function (g) {
    lines.push(g.ref + '. [goal or project] ' + String(g.title).slice(0, 160) + (g.details ? ' | ' + String(g.details).slice(0, 300) : ''));
  });
  ctx.lessons.forEach(function (m) {
    lines.push(m.ref + '. [approved lesson] ' + String(m.body).slice(0, 300) + (m.why ? ' (' + String(m.why).slice(0, 120) + ')' : ''));
  });
  return lines.join('\n');
}

// Turns the model's list of used refs into the public, explainable form.
// Only refs that really were offered are accepted.
function usedFromRefs(ctx, usedRefs) {
  const seen = new Set();
  const out = [];
  (Array.isArray(usedRefs) ? usedRefs : []).forEach(function (r) {
    const ref = String(r || '').toUpperCase().trim();
    const it = ctx.refs[ref];
    if (!it || seen.has(ref)) return;
    seen.add(ref);
    out.push({ ref: ref, type: it.kind, id: it.id, text: it.kind === 'goal' ? it.title : it.body, reason: it.reason });
  });
  return out.slice(0, 5);
}

// Informational usage counter so the person can see what is actually used.
async function markUsed(sb, used, ctx) {
  const now = new Date().toISOString();
  const jobs = [];
  used.forEach(function (u) {
    const table = u.type === 'goal' ? 'goals' : 'memory_items';
    const it = ctx.refs[u.ref];
    jobs.push(Promise.resolve(sb.from(table).update({ uses: (it.uses || 0) + 1, last_used_at: now }).eq('id', u.id)).catch(function () { return null; }));
  });
  await Promise.all(jobs);
}

module.exports = { tokens, rank, applies, inContext, retrieveContext, promptBlock, usedFromRefs, markUsed };
