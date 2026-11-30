// Proves the real production Content-Security-Policy (read from netlify.toml) does not break the app:
// every page and every window must load and work with ZERO policy violations.
import { serve, launch, newPage, reporter, ROUTE } from './harness.mjs';
import fs from 'fs';
const R = reporter();
const toml = fs.readFileSync(new URL('../../netlify.toml', import.meta.url), 'utf8');
const block = toml.split('[[headers]]')[1];
const headers = {}; for (const m of block.matchAll(/^\s{4}([A-Za-z-]+) = "([^"]*)"/gm)) headers[m[1]] = m[2];
R.ok('C0 the production policy was read from netlify.toml and is strict', /script-src 'self'(;|$)/.test(headers['Content-Security-Policy']) && /style-src 'self';/.test(headers['Content-Security-Policy']));
const { srv, base } = await serve(headers); const browser = await launch();
const src = fs.readFileSync(new URL('./v7.mjs', import.meta.url), 'utf8');
const fix = src.slice(src.indexOf('const U ='), src.indexOf('// ---- A:'));
const fns = new Function('ROUTE', fix + '; return fns;')(ROUTE);
const pages = fs.readdirSync(new URL('../../public/', import.meta.url)).filter(f => f.endsWith('.html'));
for (const [w, h, n] of [[390, 844, 'phone'], [1280, 800, 'desktop']]) {
  const { page, errs } = await newPage(browser, base, fns, { width: w, height: h, verified: true });
  const viol = [];
  page.on('console', m => { if (/Content Security Policy|Refused to/i.test(m.text())) viol.push(m.text().slice(0, 160)); });
  await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  for (const f of pages) { await page.goto(base + '/' + f); await page.waitForTimeout(400); const v = await page.evaluate(() => window.__csp || []); viol.push(...v.map(x => f + ': ' + x)); }
  await page.goto(base + '/'); await page.waitForSelector('#bootGate', { state: 'hidden', timeout: 8000 }).catch(() => {});
  await page.evaluate(() => { window.currentUser = { id: 'u-1', email: 'a@b.c', is_anonymous: false }; });
  for (const id of ['proofModeMenuBtn', 'privacyMenuBtn', 'specialistMenuBtn', 'vaultMenuBtn']) { await page.evaluate((i) => { document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('open')); document.getElementById(i).click(); }, id); await page.waitForTimeout(500); }
  await page.evaluate(() => document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('open')));
  await page.fill('#intentionInput', 'Decide whether to enter the Lagos fintech market'); await page.click('#beginBtn');
  await page.waitForSelector('#confirmUnderstandingBtn', { state: 'visible', timeout: 10000 }); await page.waitForTimeout(500);
  viol.push(...(await page.evaluate(() => window.__csp || [])));
  R.ok(n + ' C1 ' + pages.length + ' pages, four windows and the first two stages load with no policy violation' + (viol.length ? ' -> ' + [...new Set(viol)].slice(0, 4).join(' | ') : ''), viol.length === 0);
  R.ok(n + ' C2 the page still looks styled under the policy (hub drawn, brand background image applied, hub arm stroke from the stylesheet)', await page.evaluate(() => document.querySelectorAll('#octoHub .hub-arm').length === 8 && getComputedStyle(document.body, '::before').backgroundImage.includes('octopus') && getComputedStyle(document.querySelector('.hub-arm')).strokeWidth !== '1px'));
  R.ok(n + ' C3 no page errors', errs.length === 0);
  await page.close();
}
await browser.close(); srv.close(); process.exit(R.done() ? 1 : 0);
