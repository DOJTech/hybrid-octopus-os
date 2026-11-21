const { api, json } = require('./_common');
const mem = require('./_memory');
const { recordEvent } = require('./_events');

// Living Memory hygiene. Looks at everything a person chose to keep and flags,
// WITHOUT changing anything:
//   outdated    - an active goal or note nobody touched for 90+ days
//   duplicate   - two items that say nearly the same thing
//   conflict    - two items on the same topic that look like they disagree
//                 (one negates the other, or they carry different numbers)
// This is plain, explainable text comparison, not a model guess, so every flag
// shows exactly why it was raised. The person decides what to do about each.
const NEG = /\b(not|never|no longer|stop|stopped|instead|avoid|cancel|cancelled|dropped|abandon|abandoned|without)\b/i;
const STALE_DAYS = 90;

function nums(t) { return (String(t).match(/\d[\d,.]*/g) || []).map(function (x) { return x.replace(/[,.]$/, ''); }); }
function overlap(a, b) {
  const A = new Set(a), B = new Set(b); let i = 0;
  A.forEach(function (x) { if (B.has(x)) i++; });
  return { shared: i, jac: i / Math.max(1, A.size + B.size - i) };
}

function analyse(items, now) {
  const flags = [];
  const t0 = now || Date.now();
  items.forEach(function (it) {
    const age = (t0 - Date.parse(it.updated || it.created || '')) / 86400000;
    if (it.active && isFinite(age) && age > STALE_DAYS) flags.push({ type: 'outdated', ids: [it.id], why: 'Still marked active but not touched for ' + Math.floor(age) + ' days. Is it still true?' });
  });
  const toks = items.map(function (it) { return mem.tokens(it.text); });
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const o = overlap(toks[i], toks[j]);
    if (o.shared < 3 || o.jac < 0.4) continue;
    const a = items[i], b = items[j];
    if (o.jac >= 0.8) { flags.push({ type: 'duplicate', ids: [a.id, b.id], why: 'These say almost the same thing. Keeping both may double count it.' }); continue; }
    const na = NEG.test(a.text), nb = NEG.test(b.text);
    const xa = nums(a.text), xb = nums(b.text);
    const numDiff = xa.length && xb.length && xa.join('|') !== xb.join('|');
    if (na !== nb) flags.push({ type: 'conflict', ids: [a.id, b.id], why: 'Same topic, but one reads as a reversal of the other. Octopus will not treat both as true until you choose.' });
    else if (numDiff) flags.push({ type: 'conflict', ids: [a.id, b.id], why: 'Same topic with different numbers (' + xa.slice(0, 2).join(', ') + ' vs ' + xb.slice(0, 2).join(', ') + '). One may be out of date.' });
  }
  return flags.slice(0, 40);
}

exports.handler = api(async function (ctx) {
  const sb = ctx.supabase, uid = ctx.user.id;
  const g = await sb.from('goals').select('*').eq('user_id', uid).neq('status', 'archived').limit(100);
  const m = await sb.from('memory_items').select('*').eq('user_id', uid).limit(200);
  const items = [];
  (g.data || []).forEach(function (x) { items.push({ id: x.id, kind: 'goal', label: x.title, text: x.title + ' ' + (x.details || ''), created: x.created_at, updated: x.updated_at || x.created_at, active: x.status === 'active' }); });
  (m.data || []).forEach(function (x) { items.push({ id: x.id, kind: 'lesson', label: String(x.text).slice(0, 120), text: x.text + ' ' + (x.why || ''), created: x.created_at, updated: x.created_at, active: false }); });
  const flags = analyse(items, Date.now());
  const byId = {}; items.forEach(function (i) { byId[i.id] = { id: i.id, kind: i.kind, label: i.label }; });
  await recordEvent(sb, uid, null, 'memory_check', true, { items: items.length, flags: flags.length });
  return json(200, { checked: items.length, flags: flags.map(function (f) { return Object.assign({}, f, { items: f.ids.map(function (id) { return byId[id]; }) }); }) });
}, { rateLimit: false, maxBody: 300 });
exports.analyse = analyse;
