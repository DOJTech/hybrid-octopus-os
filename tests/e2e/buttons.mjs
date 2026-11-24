import { serve, launch, newPage } from './harness.mjs'; import fs from 'fs';
const src = fs.readFileSync(new URL('./v7.mjs', import.meta.url),'utf8');
const { srv, base } = await serve(); const browser = await launch();
const fix = src.slice(src.indexOf('const U ='), src.indexOf('// ---- A:'));
const ROUTE = { model: { id: 'm', label: 'GPT OSS 120B', where: 'cloud', tier: 'fast' }, ms: 1200, why: 'Fast triage', fallbackUsed: false, demoted: [] };
const fns = new Function('ROUTE', fix + '; return fns;')(ROUTE);
const SKIP = /delete|erase|forget|revoke|reset|signout|sign-out|close|exit/i;
let clicked = 0, errs = [];
for (const [w,h,n] of [[390,844,'m'],[1280,800,'d']]) {
  const { page } = await newPage(browser, base, fns, { width: w, height: h, verified: true });
  page.on('pageerror', e => errs.push(n + ': ' + e.message)); page.on('dialog', d => d.dismiss().catch(()=>{}));
  await page.goto(base + '/'); await page.waitForTimeout(900);
  await page.fill('#intentionInput', 'Decide whether to open a second shop in Ikeja by March'); await page.waitForTimeout(100);
  const contexts = [null, 'ccBtn', 'casesBtn', 'memoryBtn', 'trustBtn'];
  for (const c of contexts) {
    if (c) { await page.click('#' + c).catch(()=>{}); await page.waitForTimeout(500); }
    const ids = await page.evaluate((skip) => [...document.querySelectorAll('button,summary,[role=button]')].filter(b => b.offsetParent !== null && !b.disabled && !new RegExp(skip,'i').test((b.id||'') + ' ' + (b.textContent||''))).map((b,i) => { b.setAttribute('data-sweep', i); return i; }), SKIP.source);
    for (const i of ids) { const el = page.locator(`[data-sweep="${i}"]`); try { if (await el.isVisible()) { await el.click({ timeout: 600, force: true }); clicked++; await page.waitForTimeout(60); } } catch (e) { /* element moved or covered */ } }
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    await page.evaluate(() => document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open')));
  }
  await page.close();
}
console.log('clicked ' + clicked + ' buttons; page errors: ' + errs.length); errs.slice(0,10).forEach(e => console.log(e));
await browser.close(); srv.close(); process.exit(errs.length ? 1 : 0);
