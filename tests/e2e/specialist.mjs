import { serve, launch, newPage, reporter, ROUTE } from './harness.mjs';
import fs from 'fs';
const R = reporter();
const { srv, base } = await serve(); const browser = await launch();
const src = fs.readFileSync(new URL('./v7.mjs', import.meta.url), 'utf8');
const fix = src.slice(src.indexOf('const U ='), src.indexOf('// ---- A:'));
const mk = (extra) => { const f = new Function('ROUTE', fix + '; return fns;')(ROUTE); Object.assign(f, extra); return f; };
// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
fs.writeFileSync('/tmp/_t.png', PNG);
for (const [w, h, n] of [[390, 844, 'phone'], [1280, 800, 'desktop']]) {
  let seen = null;
  const fns = mk({ specialist: (b) => { seen = b; return b.kind === 'vision'
    ? { summary: 'A small receipt.', textFound: ['Total 4,500'], fields: [{ label: 'Total', value: '4,500' }], cautions: ['Date is blurry'], verified: false, note: 'This is the model\'s reading of the image. It is not verified.', route: { model: { label: 'Vision model', where: 'cloud', specialist: 'vision' }, tokens: { input: 1000, output: 100 }, cost: { usd: 0.0012 }, evaluation: { passed: 2, total: 2 } } }
    : { summary: 'Sums a list.', issues: [{ severity: 'high', what: 'Off by one', fix: 'Use <=' }], questions: ['Is the list sorted?'], verified: false, note: 'This is an AI review. It is not a security audit or a guarantee.', route: { model: { label: 'GPT OSS 120B', where: 'cloud', specialist: null }, tokens: null, cost: null } }; } });
  const { page, errs } = await newPage(browser, base, fns, { width: w, height: h, verified: true });
  await page.goto(base + '/'); await page.waitForSelector('#bootGate', { state: 'hidden', timeout: 8000 }).catch(() => {});
  await page.click('summary.icon-btn, nav details summary', { timeout: 3000 }).catch(() => {});
  await page.click('#specialistMenuBtn', { force: true }); await page.waitForSelector('#specialistModal.open');
  await page.click('#spRun'); await page.waitForTimeout(200);
  R.ok(n + ' S1 running with no image asks for one and calls nothing', (await page.textContent('#spMsg')).includes('Choose an image') && seen === null);
  await page.setInputFiles('#spFile', '/tmp/_t.png'); await page.waitForSelector('#spPreview:not([hidden])');
  await page.fill('#spQuestion', 'What is the total?'); await page.click('#spRun'); await page.waitForSelector('#spOut .sp-table');
  const t = await page.textContent('#spOut');
  R.ok(n + ' S2 image is sent as a JPEG data URL with the question', seen && seen.kind === 'vision' && /^data:image\/jpeg;base64,/.test(seen.image) && seen.question === 'What is the total?');
  R.ok(n + ' S3 result is marked not verified and shows facts, cautions, model, tokens and cost', t.includes('Not verified') && t.includes('Total') && t.includes('4,500') && t.includes('Date is blurry') && t.includes('Vision model (specialist model)') && t.includes('2,000'.replace('2,000', '1,100')) && t.includes('$0.0012'));
  await page.click('.sp-tab[data-t="code"]');
  await page.fill('#spText', 'for (i=0;i<n;i++) total += a[i]'); await page.click('#spRun'); await page.waitForSelector('#spOut .sp-sev');
  const c = await page.textContent('#spOut');
  R.ok(n + ' S4 code review shows severity, fix and says when no specialist model answered', c.includes('Off by one') && c.includes('Use <=') && c.includes('no code specialist is set') && c.includes('Cost not estimated'));
  R.ok(n + ' S5 no horizontal overflow in the window', await page.evaluate(() => { const m = document.querySelector('#specialistModal .modal'); return m.scrollWidth <= m.clientWidth + 1; }));
  await page.close();
  const f2 = mk({ specialist: () => ({ __status: 503, error: 'not_switched_on', message: 'Image reading is not switched on for this deployment. The operator must name a vision model (HOS_MODEL_VISION).' }) });
  const p2 = await newPage(browser, base, f2, { width: w, height: h, verified: true });
  await p2.page.goto(base + '/'); await p2.page.waitForSelector('#bootGate', { state: 'hidden', timeout: 8000 }).catch(() => {});
  await p2.page.click('summary.icon-btn, nav details summary', { timeout: 3000 }).catch(() => {});
  await p2.page.click('#specialistMenuBtn', { force: true }); await p2.page.setInputFiles('#spFile', '/tmp/_t.png'); await p2.page.waitForSelector('#spPreview:not([hidden])'); await p2.page.click('#spRun');
  await p2.page.waitForFunction(() => document.getElementById('spMsg').textContent.includes('not switched on'));
  R.ok(n + ' S6 not-switched-on is shown plainly, with no invented result', (await p2.page.textContent('#spOut')).trim() === '');
  await p2.page.close();
}
await browser.close(); srv.close(); process.exit(R.done() ? 1 : 0);
