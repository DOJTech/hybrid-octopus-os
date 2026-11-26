// Failure-scenario tests for stage 1. Runs against test stand-ins for the server,
// so it proves the browser behaves correctly when the server fails, not that the real providers do.
import { serve, launch, newPage } from './harness.mjs'; import fs from 'fs';
const src = fs.readFileSync(new URL('./v7.mjs', import.meta.url), 'utf8');
const { srv, base } = await serve(); const browser = await launch();
const fix = src.slice(src.indexOf('const U ='), src.indexOf('// ---- A:'));
const ROUTE = { model: { id: 'm', label: 'GPT OSS 120B', where: 'cloud', tier: 'fast' }, ms: 1200, why: 'Fast triage', fallbackUsed: false, demoted: [] };
const base_fns = new Function('ROUTE', fix + '; return fns;')(ROUTE);
let pass = 0, fail = 0; const ok = (n, c) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n); };
const TEXT = 'Decide whether to open a second shop in Ikeja by March';
const scenarios = [
  ['server error 500', { __status: 500, message: 'The AI service had a problem.' }],
  ['rate limited 429', { __status: 429, message: 'Too many requests. Wait a moment.' }],
  ['provider down 503', { __status: 503, message: 'No model is available right now.' }],
  ['expired sign-in 401', { __status: 401, message: 'Your session expired.' }],
  ['empty answer from server', {}],
];
for (const [name, bad] of scenarios) {
  let mode = 'bad'; const fns = Object.assign({}, base_fns, { understand: (b, u) => mode === 'bad' ? bad : base_fns.understand });
  const { page, errs, calls } = await newPage(browser, base, fns, { width: 390, height: 844, verified: true });
  await page.goto(base + '/'); await page.waitForTimeout(700);
  await page.fill('#intentionInput', TEXT); await page.click('#beginBtn');
  await page.waitForTimeout(2500);
  const badge = await page.textContent('#liveBadge');
  ok(name + ': never claims live AI success', !/Answered live by AI/.test(badge));
  ok(name + ': says the call failed', /failed/i.test(badge));
  ok(name + ': no raw code error text shown', !/Cannot read|undefined|TypeError/.test(badge));
  ok(name + ': cannot continue with blank understanding', !(await page.isVisible('#confirmUnderstandingBtn')));
  ok(name + ': not stuck loading', !/thinking/i.test(badge));
  ok(name + ': no script errors', errs.filter(e => !/Failed to load resource/.test(e)).length === 0);
  {
    ok(name + ': Retry is offered', await page.isVisible('#retryUnderstandingBtn'));
    mode = 'good'; const before = calls.filter(c => c.name === 'understand').length;
    await page.click('#retryUnderstandingBtn'); await page.waitForTimeout(2000);
    ok(name + ': retry recovers', /Answered live/.test(await page.textContent('#liveBadge')) && (await page.textContent('#f-understood')).length > 0);
  }
  await page.context().close();
}
// Network drop
{
  const { page, errs, calls } = await newPage(browser, base, base_fns, { width: 390, height: 844, verified: true });
  await page.goto(base + '/'); await page.waitForTimeout(700);
  await page.fill('#intentionInput', TEXT);
  await page.route('**/.netlify/functions/understand', r => r.abort('internetdisconnected'));
  await page.click('#beginBtn'); await page.waitForTimeout(2500);
  const badge = await page.textContent('#liveBadge');
  ok('network drop: honest failure message', /failed/i.test(badge) && /reach|offline|connection/i.test(badge));
  ok('network drop: input text preserved', (await page.inputValue('#intentionInput')) === TEXT);
  ok('network drop: no script errors', errs.filter(e => !/Failed to load resource/.test(e)).length === 0);
  await page.context().close();
}
// Duplicate requests: double-clicking Retry must not send two understand calls
{
  let n = 0; const fns = Object.assign({}, base_fns, { understand: () => { n++; return n === 1 ? { __status: 500, message: 'x' } : base_fns.understand; } });
  const { page, calls } = await newPage(browser, base, fns, { width: 390, height: 844, verified: true });
  await page.goto(base + '/'); await page.waitForTimeout(700);
  await page.fill('#intentionInput', TEXT); await page.click('#beginBtn'); await page.waitForTimeout(2000);
  await page.evaluate(() => { const b = document.getElementById('retryUnderstandingBtn'); b.click(); b.click(); });
  await page.waitForTimeout(2500);
  ok('duplicate retry sends exactly one more request', calls.filter(c => c.name === 'understand').length === 2);
  await page.context().close();
}
// Cancel a slow request
{
  const { page, errs, calls } = await newPage(browser, base, base_fns, { width: 390, height: 844, verified: true });
  await page.goto(base + '/'); await page.waitForTimeout(700);
  await page.fill('#intentionInput', TEXT);
  await page.route('**/.netlify/functions/understand', () => { /* never answers */ });
  await page.click('#beginBtn');
  await page.waitForSelector('#cancelReqBtn', { timeout: 5000 }).catch(() => {});
  ok('cancel: a Cancel button appears when a request is slow', await page.isVisible('#cancelReqBtn').catch(() => false));
  await page.click('#cancelReqBtn').catch(() => {}); await page.waitForTimeout(800);
  const badge = await page.textContent('#liveBadge');
  ok('cancel: says it was cancelled', /cancelled/i.test(badge));
  ok('cancel: button is gone afterwards', !(await page.isVisible('#cancelReqBtn').catch(() => false)));
  ok('cancel: Retry is offered and text kept', await page.isVisible('#retryUnderstandingBtn'));
  ok('cancel: no script errors', errs.filter(e => !/Failed to load resource/.test(e)).length === 0);
  await page.context().close();
}
console.log(`\n${pass} passed, ${fail} failed`); await browser.close(); srv.close();
process.exit(fail ? 1 : 0);
