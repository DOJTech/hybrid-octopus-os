'use strict';
// Memory Engine: structured memory with sources, dates, scope, corrections, history and conflict checks.
// Founder - Anurag Yadav. Partner and Builder - Dolapo Oyatomi.
//
// Rules:
//  - Nothing is changed silently. A correction keeps the old wording in history.
//  - A correction can be scoped ("for investor reports"). The old preference is then marked not_for that
//    context, so it is not used there, and it keeps applying everywhere else.
//  - Conflicts are found with plain word comparison and shown with their sources and dates. The person decides.
//  - The demo action runs the same real code on fictional data. It does NOT call an AI model, so it proves what
//    memory is retrieved, not whether a live model then follows it.
const { api, json, cleanText } = require('./_common');
const mem = require('./_memory');
const { recordEvent } = require('./_events');
const crypto = require('crypto');

const MAX_HISTORY = 20;
function now() { return new Date().toISOString(); }
function hist(item, entry) { return (Array.isArray(item.history) ? item.history : []).concat([Object.assign({ at: now() }, entry)]).slice(-MAX_HISTORY); }

// Same-topic detection: two approved memories that share at least two meaningful words and read differently,
// where one could apply in the other's context (same scope, or one has no scope).
function findConflicts(text, scope, items, ignoreId) {
  const t = mem.tokens(text);
  const out = [];
  items.forEach(function (it) {
    if (it.id === ignoreId || it.status === 'superseded') return;
    if (String(it.text).trim().toLowerCase() === String(text).trim().toLowerCase() && (it.scope || '') === (scope || '')) { out.push({ id: it.id, text: it.text, scope: it.scope || null, source: it.source, created_at: it.created_at, updated_at: it.updated_at || it.created_at, why: 'Exactly the same memory already exists.', kind: 'duplicate' }); return; }
    const o = mem.tokens(it.text); const B = new Set(o); let shared = 0;
    new Set(t).forEach(function (x) { if (B.has(x)) shared++; });
    if (shared < 2) return;
    const sameScope = (it.scope || '') === (scope || '');
    const oneGeneral = !it.scope || !scope;
    if (!sameScope && !oneGeneral) return;
    out.push({ id: it.id, text: it.text, scope: it.scope || null, source: it.source || 'approved learning', created_at: it.created_at, updated_at: it.updated_at || it.created_at, kind: 'conflict',
      why: 'Same topic (' + Array.from(new Set(t)).filter(function (x) { return B.has(x); }).slice(0, 3).join(', ') + '). ' + (sameScope ? 'Both would apply in the same situations.' : 'One applies everywhere, the other only to "' + (it.scope || scope) + '".') });
  });
  return out.slice(0, 5);
}

// Pure: returns { old, created } patches. Used by the real endpoint and by the demo.
function applyCorrection(old, newText, scope, newId) {
  const sc = scope ? String(scope).trim() : '';
  const created = { id: newId, user_id: old.user_id, text: newText, why: 'corrected by you', domain: old.domain || null, source: 'correction by you',
    scope: sc || null, not_for: [], status: 'approved', created_at: now(), updated_at: now(),
    history: [{ at: now(), change: 'created as a correction', replaces: old.id, previous_text: old.text }] };
  let oldPatch;
  if (sc) {
    const nf = Array.from(new Set((old.not_for || []).concat([sc])));
    oldPatch = { not_for: nf, updated_at: now(), history: hist(old, { change: 'corrected for "' + sc + '"; no longer used there', replaced_by: newId, corrected_text: newText }) };
  } else {
    oldPatch = { status: 'superseded', updated_at: now(), history: hist(old, { change: 'replaced everywhere', replaced_by: newId, corrected_text: newText }) };
  }
  return { oldPatch: oldPatch, created: created };
}

function publicItem(m) {
  return { id: m.id, text: m.text, why: m.why || '', source: m.source || 'approved learning', scope: m.scope || null, not_for: m.not_for || [], status: m.status || 'approved',
    created_at: m.created_at, updated_at: m.updated_at || m.created_at, history: Array.isArray(m.history) ? m.history : [], uses: m.uses || 0 };
}

// ---- the dedicated demonstration (fictional data, real retrieval code, no model call)
function runDemo() {
  const steps = [];
  let store = [];
  const U = 'demo-user';
  const id = function () { return crypto.randomUUID(); };
  // 1
  const first = { id: id(), user_id: U, text: 'I prefer concise reports.', why: 'told directly', source: 'added by you', scope: null, not_for: [], status: 'approved', created_at: now(), updated_at: now(), history: [{ at: now(), change: 'created' }] };
  store.push(first);
  steps.push({ n: 1, title: 'Save "I prefer concise reports."', result: 'Saved. Source: added by you. Applies everywhere.', memory: publicItem(first) });
  // 2 and 3
  const wording = 'For investor reports, I prefer detailed explanations.';
  const conflicts = findConflicts(wording, 'investor reports', store);
  steps.push({ n: 2, title: 'Correct it: "' + wording + '"', result: conflicts.length ? 'Octopus found the earlier preference and showed both before saving: "' + conflicts[0].text + '" (' + conflicts[0].source + ', ' + conflicts[0].created_at.slice(0, 10) + '). It did not choose silently.' : 'No earlier preference found.', previous: first.text, corrected: wording });
  const c = applyCorrection(first, wording, 'investor reports', id());
  Object.assign(first, c.oldPatch); store.push(c.created);
  steps.push({ n: 3, title: 'Choose where the correction applies: "investor reports"', result: 'Old preference kept, but marked not to be used for investor reports. New preference applies only to investor reports. History kept.', old: publicItem(first), created: publicItem(c.created) });
  // 4 fresh session: only the stored data crosses over
  const fresh = JSON.parse(JSON.stringify(store));
  steps.push({ n: 4, title: 'Start a fresh session', result: 'Nothing from the earlier steps is kept in memory. Only the ' + fresh.length + ' stored items are read back.' });
  function retrieve(query) {
    const lessons = fresh.filter(function (m) { return mem.applies(m, query).ok; }).map(function (m) { return { id: m.id, kind: 'lesson', text: m.text, body: m.text, why: m.why, scope: m.scope, not_for: m.not_for, created_at: m.created_at, boost: 1, domain: '' }; });
    const ranked = mem.rank(lessons, query, {}).map(function (m, i) { m.ref = 'M' + (i + 1); return m; });
    const considered = fresh.map(function (m) { const a = mem.applies(m, query); return { text: m.text, used: a.ok && ranked.some(function (r) { return r.id === m.id; }), reason: a.ok ? (ranked.some(function (r) { return r.id === m.id; }) ? a.why : 'allowed here but did not match the request words') : 'not used: ' + a.why }; });
    return { sent: mem.promptBlock({ goals: [], lessons: ranked }), considered: considered };
  }
  const q1 = 'Write an investor report for the third quarter';
  const r1 = retrieve(q1);
  steps.push({ n: 5, title: 'Request an investor report', request: q1, result: r1.considered, sentToModel: r1.sent || '(nothing)', pass: /detailed/.test(r1.sent) && !/concise/.test(r1.sent) });
  const q2 = 'Give me a short summary of this report';
  const r2 = retrieve(q2);
  steps.push({ n: 6, title: 'Request an unrelated short summary', request: q2, result: r2.considered, sentToModel: r2.sent || '(nothing)', pass: /concise/.test(r2.sent) && !/investor/.test(r2.sent) });
  return { fictional: true, calledAModel: false, steps: steps,
    verdict: { investorReportUsesUpdatedPreference: steps[4].pass, summaryAvoidsInvestorPreference: steps[5].pass },
    limits: ['Fictional data. The retrieval and scoping code is the real code used for your memory.', 'No AI model is called here. This shows which memory is sent to the model, not whether a live model then follows it.', 'Matching is by words in the request, not meaning. "Investor presentation" would not match a scope of "investor reports".', 'Memory is kept per account. Sharing it across other tools or other AI products is not built.'] };
}

exports.handler = api(async function (ctx) {
  const sb = ctx.supabase, uid = ctx.user.id, b = ctx.body || {};
  const action = String(b.action || '');
  if (action === 'demo') return json(200, runDemo());

  const load = async function () { const r = await sb.from('memory_items').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(200); if (r.error) throw new Error('memory_unavailable'); return r.data || []; };
  const own = async function (id) { if (typeof id !== 'string' || id.length > 60) return null; const r = await sb.from('memory_items').select('*').eq('user_id', uid).eq('id', id).maybeSingle(); return r.error ? null : r.data; };
  const text = cleanText(b.text, 400);
  const scope = cleanText(b.scope, 120) || '';

  if (action === 'list') { const items = await load(); return json(200, { items: items.map(publicItem) }); }

  if (action === 'preview') {
    const q = cleanText(b.query, 400);
    if (!q) return json(400, { error: 'missing_fields', message: 'Type a request to preview.' });
    const items = await load();
    const rows = items.map(function (m) { const a = mem.applies(m, q); return { id: m.id, text: m.text, scope: m.scope || null, used: a.ok, reason: a.why }; });
    return json(200, { query: q, items: rows, note: 'This shows which of your memories are allowed for this request. Whether one is then sent also depends on matching words.' });
  }

  if (action === 'add') {
    if (!text) return json(400, { error: 'missing_fields', message: 'Write the memory first.' });
    const items = await load();
    const conflicts = findConflicts(text, scope, items);
    if (conflicts.length && !b.force) return json(200, { needsDecision: true, conflicts: conflicts, message: 'This may conflict with something already remembered. Choose what to do.' });
    const row = { user_id: uid, text: text, why: 'added by you', source: 'added by you', scope: scope || null, not_for: [], status: 'approved', created_at: now(), updated_at: now(), history: [{ at: now(), change: 'created' }] };
    const ins = await sb.from('memory_items').insert(row).select('*').single();
    if (ins.error) return json(500, { error: 'memory_save_failed', message: 'Could not save this memory. Nothing was changed.' });
    await recordEvent(sb, uid, null, 'memory_added', true, { scope: scope || null });
    return json(200, { saved: publicItem(ins.data) });
  }

  if (action === 'correct') {
    if (!text) return json(400, { error: 'missing_fields', message: 'Write the corrected memory first.' });
    const old = await own(b.id);
    if (!old) return json(404, { error: 'not_found', message: 'That memory was not found.' });
    const c = applyCorrection(old, text, scope, undefined);
    delete c.created.id;
    const ins = await sb.from('memory_items').insert(c.created).select('*').single();
    if (ins.error) return json(500, { error: 'memory_save_failed', message: 'Could not save the correction. Nothing was changed.' });
    c.oldPatch.history = hist(old, { change: scope ? 'corrected for "' + scope + '"; no longer used there' : 'replaced everywhere', replaced_by: ins.data.id, corrected_text: text });
    const upd = await sb.from('memory_items').update(c.oldPatch).eq('id', old.id).eq('user_id', uid);
    if (upd.error) { await sb.from('memory_items').delete().eq('id', ins.data.id).eq('user_id', uid); return json(500, { error: 'memory_save_failed', message: 'Could not update the old memory, so the correction was undone. Nothing was changed.' }); }
    await recordEvent(sb, uid, null, 'memory_corrected', true, { scope: scope || null });
    return json(200, { previous: publicItem(Object.assign({}, old, c.oldPatch)), corrected: publicItem(ins.data) });
  }

  if (action === 'edit') {
    if (!text) return json(400, { error: 'missing_fields', message: 'Write the new wording first.' });
    const old = await own(b.id);
    if (!old) return json(404, { error: 'not_found', message: 'That memory was not found.' });
    const patch = { text: text, updated_at: now(), history: hist(old, { change: 'edited', previous_text: old.text }) };
    const upd = await sb.from('memory_items').update(patch).eq('id', old.id).eq('user_id', uid);
    if (upd.error) return json(500, { error: 'memory_save_failed', message: 'Could not save the edit. Nothing was changed.' });
    await recordEvent(sb, uid, null, 'memory_edited', true, {});
    return json(200, { item: publicItem(Object.assign({}, old, patch)) });
  }
  return json(400, { error: 'unknown_action', message: 'Unknown memory action.' });
}, { rateLimit: false, maxBody: 2000 });
exports.findConflicts = findConflicts; exports.applyCorrection = applyCorrection; exports.runDemo = runDemo;
