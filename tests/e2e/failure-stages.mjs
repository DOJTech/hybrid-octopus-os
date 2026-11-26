// Failure scenarios for stages 2 to 8 in a real browser, against server stand-ins.
// Proves the page behaves honestly when each server step fails. It does not test the real providers.
import { serve, launch, newPage } from './harness.mjs'; import fs from 'fs';
const src = fs.readFileSync(process.env.V7_PATH || new URL('./v7.mjs', import.meta.url), 'utf8');
const { srv, base } = await serve(); const browser = await launch();
const fix = src.slice(src.indexOf('const U ='), src.indexOf('// ---- A:'));
const ROUTE = { model: { id: 'm', label: 'GPT OSS 120B', where: 'cloud', tier: 'fast' }, ms: 1200, why: 'Fast triage', fallbackUsed: false, demoted: [] };
const good = new Function('ROUTE', fix + '; return fns;')(ROUTE);
let pass = 0, fail = 0; const ok = (n, c) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n); };
const noise = e => !/Failed to load resource/.test(e);
async function drive(target, until) {
  let broken = true; const hits = {};
  const fns = Object.assign({}, good, { [target]: (b, u) => { hits[target] = (hits[target] || 0) + 1; return broken ? { __status: 503, message: 'Provider down' } : good[target]; } });
  const h = await newPage(browser, base, fns, { width: 1280, height: 900, verified: true });
  const { page } = h;
  await page.goto(base + '/'); await page.waitForTimeout(600);
  await page.fill('#intentionInput', 'Decide whether to enter the Lagos fintech market'); await page.click('#beginBtn');
  for (const id of ['confirmUnderstandingBtn', 'toRecommendationBtn', 'toConsequenceBtn', 'toApprovalBtn', 'approveBtn', 'toLearningBtn']) {
    if (id === until) break;
    try { await page.waitForSelector('#' + id, { state: 'visible', timeout: 4000 }); await page.click('#' + id); await page.waitForTimeout(1000); } catch (e) { break; }
  }
  return { ...h, fix: () => { broken = false; }, hits };
}
const vis = (page, id) => page.evaluate(i => { const e = document.getElementById(i); return !!(e && e.offsetParent); }, id);

for (const t of ['recommend', 'consequence']) {
  const h = await drive(t, 'toRecommendationBtn'); const { page } = h;
  const log = await page.textContent('#orchLog');
  ok(t + ': failure is shown plainly', /Live call failed: Provider down/.test(log));
  ok(t + ': no "ready" or done claim for the failed step', !/Live recommendation ready/.test(log) && (t === 'recommend' ? !/Recommendation received/.test(log) : !/Consequence preview received/.test(log)));
  ok(t + ': cannot continue past a failure', !(await vis(page, 'orchContinueRow')));
  ok(t + ': Retry offered', await vis(page, 'retryOrchestrationBtn'));
  const recBefore = (h.hits.recommend || 0);
  h.fix();
  await page.evaluate(() => { const b = document.getElementById('retryOrchestrationBtn'); b.click(); b.click(); });
  await page.waitForTimeout(2500);
  ok(t + ': double Retry sends one request, not two', (h.hits[t] || 0) === 2);
  ok(t + ': retry recovers and Continue appears', await vis(page, 'orchContinueRow'));
  if (t === 'consequence') ok('consequence: finished recommendation is not asked for again', h.calls.filter(c => c.name === 'recommend').length === 1);
  ok(t + ': no script errors', h.errs.filter(noise).length === 0);
  await page.context().close();
}
{
  const h = await drive('execute', 'toLearningBtn'); const { page } = h;
  ok('execute: failure shown with Retry', await vis(page, 'retryExecBtn') && /failed/i.test(await page.textContent('#execSteps')));
  ok('execute: no step is marked done', (await page.$$('#execSteps .exec-step.done')).length === 0);
  h.fix(); await page.click('#retryExecBtn'); await page.waitForTimeout(3500);
  ok('execute: retry produces the steps', (await page.$$('#execSteps .exec-step')).length >= 1);
  ok('execute: no script errors', h.errs.filter(noise).length === 0);
  await page.context().close();
}
for (const t of ['outcome', 'learn']) {
  const h = await drive(t, 'toLearningBtn'); const { page } = h;
  // Let the walkthrough finish, then move to learning
  await page.waitForSelector('#toLearningBtn', { state: 'visible', timeout: 15000 }).catch(() => {});
  await page.click('#toLearningBtn').catch(() => {}); await page.waitForTimeout(800);
  ok(t + ': a failed lesson can never be approved', !(await vis(page, 'approveLearningBtn')));
  ok(t + ': Retry is offered', await vis(page, 'retryLearningBtn'));
  if (t === 'outcome') ok('outcome: no lesson is requested from an outcome that failed', !h.calls.some(c => c.name === 'learn'));
  ok(t + ': failure text is plain', /failed|nothing/i.test(await page.textContent('#learnChain')));
  h.fix(); await page.evaluate(() => { const b = document.getElementById('retryLearningBtn'); b.click(); b.click(); }); await page.waitForTimeout(2000);
  ok(t + ': retry recovers and approval appears', await vis(page, 'approveLearningBtn'));
  ok(t + ': double Retry did not duplicate the requests', h.calls.filter(c => c.name === t).length === 2);
  ok(t + ': no script errors', h.errs.filter(noise).length === 0);
  await page.context().close();
}
// Verification status is computed by code
{
  const h = await drive('__none__', 'toLearningBtn'); const { page } = h;
  await page.waitForSelector('#toLearningBtn', { state: 'visible', timeout: 15000 }).catch(() => {});
  const t = await page.textContent('#oc-status');
  ok('verification status: a walkthrough with no real action is UNVERIFIED, not success', /UNVERIFIED/.test(t) && !/SUCCESSFUL/.test(t));
  await page.context().close();
}
{
  const h = await drive('outcome', 'toLearningBtn'); const { page } = h;
  await page.waitForSelector('#toLearningBtn', { state: 'visible', timeout: 15000 }).catch(() => {});
  ok('verification status: failed outcome step is UNVERIFIED', /UNVERIFIED/.test(await page.textContent('#oc-status')));
  await page.context().close();
}
console.log(`\n${pass} passed, ${fail} failed`); await browser.close(); srv.close(); process.exit(fail ? 1 : 0);
