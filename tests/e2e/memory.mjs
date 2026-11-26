// Memory screen in a real browser: add, conflict decision, scoped correction, history, edit, search, forget, demonstration.
// The server is a stand-in that runs the real memory-engine logic on an in-memory list.
import { serve, launch, newPage } from './harness.mjs'; import fs from 'fs'; import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const engine = require('../../netlify/functions/memory-engine.js');
const src = fs.readFileSync(new URL('./v7.mjs', import.meta.url), 'utf8');
const { srv, base } = await serve(); const browser = await launch();
const fix = src.slice(src.indexOf('const U ='), src.indexOf('// ---- A:'));
const good = new Function('ROUTE', fix + '; return fns;')({ model: { id: 'm', label: 'x', where: 'cloud', tier: 'fast' }, ms: 1, why: 'x', fallbackUsed: false, demoted: [] });
let pass = 0, fail = 0; const ok = (n, c) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n); };
const { page, errs } = await newPage(browser, base, good, { width: 1100, height: 900, verified: true });
let store = []; let n = 0;
const now = () => new Date().toISOString();
await page.route('**/.netlify/functions/memory-engine', async route => {
  const b = JSON.parse(route.request().postData() || '{}'); let out = {};
  if (b.action === 'add') {
    const cf = engine.findConflicts(b.text, b.scope || '', store);
    if (cf.length && !b.force) out = { needsDecision: true, conflicts: cf };
    else { const row = { id: 'x' + (++n), text: b.text, why: 'added by you', source: 'added by you', scope: b.scope || null, not_for: [], status: 'approved', created_at: now(), updated_at: now(), history: [{ at: now(), change: 'created' }] }; store.unshift(row); out = { saved: row }; }
  } else if (b.action === 'correct') {
    const old = store.find(m => m.id === b.id); const c = engine.applyCorrection(old, b.text, b.scope, 'x' + (++n)); Object.assign(old, c.oldPatch); store.unshift(c.created); out = { corrected: c.created };
  } else if (b.action === 'edit') {
    const m = store.find(x => x.id === b.id); m.history = (m.history || []).concat([{ at: now(), change: 'edited', previous_text: m.text }]); m.text = b.text; m.updated_at = now(); out = { item: m };
  } else if (b.action === 'demo') out = engine.runDemo();
  else if (b.action === 'preview') { const mem = require('../../netlify/functions/_memory.js'); out = { items: store.map(m => { const a = mem.applies(m, b.query); return { id: m.id, text: m.text, used: a.ok, reason: a.why }; }), note: 'n' }; }
  await page.evaluate(arr => { window.__db.memory_items = JSON.parse(JSON.stringify(arr)); }, store);
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
});
await page.goto(base + '/'); await page.waitForTimeout(800);
await page.click('#memoryBtn'); await page.waitForTimeout(300); await page.click('#memTabLessons'); await page.waitForTimeout(200);
await page.fill('#memAddText', 'I prefer concise reports.'); await page.click('#memAddBtn'); await page.waitForTimeout(600);
let t = await page.textContent('#memoryList');
ok('add: memory appears with source, date and scope shown', /I prefer concise reports/.test(t) && /Source: added by you/.test(t) && /Used for: everything/.test(t));
await page.fill('#memAddText', 'I prefer detailed reports.'); await page.click('#memAddBtn'); await page.waitForTimeout(600);
t = await page.textContent('#memAddConflict');
ok('conflict: shows the earlier memory with source and does not save silently', /Possible conflict/.test(t) && /concise/.test(t) && /Source: added by you/.test(t) && store.length === 1);
await page.click('#memConfCancel'); await page.waitForTimeout(200);
ok('conflict: cancel saves nothing', store.length === 1);
await page.fill('#memAddText', 'For investor reports, I prefer detailed explanations.'); await page.fill('#memAddScope', 'investor reports'); await page.click('#memAddBtn'); await page.waitForTimeout(500);
await page.click('#memConfCorrect'); await page.waitForTimeout(400);
ok('correct: panel shows previous and corrected wording and asks where it applies', /Previous/.test(await page.textContent('#memoryList')) && (await page.inputValue('.c-scope')) === 'investor reports');
await page.click('.c-save'); await page.waitForTimeout(700);
t = await page.textContent('#memoryList');
ok('correct: old memory kept and marked not used for investor reports', /I prefer concise reports/.test(t) && /not used for: investor reports/.test(t));
ok('correct: new memory is scoped and its source says correction', /For investor reports, I prefer detailed explanations/.test(t) && /Source: correction by you/.test(t) && /Used for: investor reports/.test(t));
await page.click('.mem-item .mem-hist >> nth=1'); await page.waitForTimeout(150);
ok('history: shows what changed', /corrected for "investor reports"/.test(await page.textContent('#memoryList')));
await page.click('.mem-item .mem-edit >> nth=0'); await page.fill('.mi-edit textarea >> visible=true', 'For investor reports, I prefer detailed explanations with sources.'); await page.click('.ed-save'); await page.waitForTimeout(600);
ok('edit: new wording shown, old wording kept in history', /with sources/.test(await page.textContent('#memoryList')) && store[0].history.some(h => h.previous_text));
await page.fill('#memSearch', 'concise'); await page.waitForTimeout(200);
ok('search: filters the list', (await page.$$('#memoryList .mem-item')).length === 1);
await page.fill('#memSearch', 'zzzz'); await page.waitForTimeout(200);
ok('search: says when nothing matches', /No memory matches/.test(await page.textContent('#memoryList')));
await page.fill('#memSearch', '');
await page.click('#memPreviewBtn'); await page.fill('#memPreviewQ', 'Write an investor report'); await page.click('#memPreviewGo'); await page.waitForTimeout(500);
t = await page.textContent('#memPreviewRes');
ok('preview: explains which memory is allowed and which is not', /Allowed/.test(t) && /Not used/.test(t) && /corrected for/.test(t));
await page.click('#memDemo summary'); await page.click('#memDemoBtn'); await page.waitForTimeout(800);
t = await page.textContent('#memDemoOut');
ok('demonstration: states it is fictional and calls no model', /Fictional data/.test(t) && /No AI model called/.test(t));
ok('demonstration: both acceptance checks pass', /investor report uses the updated preference: yes/.test(t) && /avoids the investor preference: yes/.test(t));
ok('demonstration: shows exactly what is sent to the model', /Sent to the model/.test(t) && /M1\. \[approved lesson\]/.test(t));
const before = (await page.$$('#memoryList .mem-item')).length;
await page.click('.del-mem >> nth=0'); await page.waitForTimeout(300);
ok('forget: removes an item from the list', (await page.$$('#memoryList .mem-item')).length === before - 1);
ok('no script errors', errs.filter(e => !/Failed to load resource/.test(e)).length === 0);
// phone layout
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
ok('phone: Memory screen has no sideways scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
console.log(`\n${pass} passed, ${fail} failed`); await browser.close(); srv.close(); process.exit(fail ? 1 : 0);
