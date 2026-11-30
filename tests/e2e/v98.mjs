import { serve, launch, newPage, reporter, ROUTE } from './harness.mjs';
import fs from 'fs';
const R = reporter();
const { srv, base } = await serve(); const browser = await launch();
const src = fs.readFileSync(new URL('./v7.mjs', import.meta.url), 'utf8');
const fix = src.slice(src.indexOf('const U ='), src.indexOf('// ---- A:'));
const EV = { kind: 'completeness', score: 71, passed: 5, total: 7, checks: [{ name: 'verifyBefore', ok: false }, { name: 'missingInfo', ok: true }], note: 'Measured by code.' };
const R2 = Object.assign({}, ROUTE, { evaluation: EV, tokens: { input: 410, output: 220 } });
const fns = new Function('ROUTE', fix + '; return fns;')(R2);
fns.recommend = { headline: 'Run a small pilot first', confidence: 60, reasoning: ['r1', 'r2', 'r3'], evidence: ['e'], risks: ['k1', 'k2'], alternatives: ['a1', 'a2'], missingInfo: ['Current monthly revenue'], verifyBefore: ['Confirm the lease terms'], contextUsed: [], contextOffered: [], route: R2 };

for (const [w, h, n] of [[390, 844, 'phone'], [1280, 800, 'desktop']]) {
  const { page, errs } = await newPage(browser, base, fns, { width: w, height: h, verified: true });
  await page.goto(base + '/'); await page.waitForSelector('#bootGate', { state: 'hidden', timeout: 8000 }).catch(() => {});
  // hub
  R.ok(n + ' H1 octopus hub has eight arms and eight nodes', (await page.locator('#octoHub .hub-arm').count()) === 8 && (await page.locator('#octoHub .hub-node').count()) === 8);
  R.ok(n + ' H2 hub starts on stage 1, nothing finished', (await page.locator('#octoHub .hub-node.active').count()) === 1 && (await page.locator('#octoHub .hub-node.done').count()) === 0);
  R.ok(n + ' H3 hub has no horizontal overflow', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  // Proof mode
  await page.click('summary.icon-btn, nav details summary', { timeout: 3000 }).catch(() => {});
  await page.click('#proofModeMenuBtn', { force: true });
  await page.waitForSelector('#proofModal.open');
  const all = await page.locator('#pmBody .pm-item').count();
  const w1 = await page.locator('#pmBody .pm-work').count(), d1 = await page.locator('#pmBody .pm-demo').count(), f1 = await page.locator('#pmBody .pm-future').count();
  R.ok(n + ' P1 proof mode lists every item under exactly one of three labels', all > 0 && all === w1 + d1 + f1 && w1 > 0 && d1 > 0 && f1 > 0);
  R.ok(n + ' P2 proof mode states the test status honestly', (await page.textContent('#pmBody')).includes('stand-in'));
  R.ok(n + ' P3 the simulated security alert is under Demonstration, cross-tool memory under Future', (await page.locator('#pmBody .pm-demo', { hasText: 'Security alert' }).count()) === 1 && (await page.locator('#pmBody .pm-future', { hasText: 'Cross-tool memory' }).count()) === 1);
  await page.click('.pm-tab[data-f="future"]');
  R.ok(n + ' P4 filter shows only future items', (await page.locator('#pmBody .pm-item').count()) === f1 && (await page.locator('#pmBody .pm-work').count()) === 0);
  await page.click('.pm-tab[data-f="all"]');
  await page.click('.pm-act[data-act="memoryBtn"]'); await page.waitForTimeout(300);
  R.ok(n + ' P5 a Check-it button closes Proof Mode and opens the real feature', (await page.locator('#proofModal.open').count()) === 0 && (await page.locator('#memoryModal.open').count()) === 1);
  await page.keyboard.press('Escape');
  // Privacy center
  await page.click('summary.icon-btn, nav details summary', { timeout: 3000 }).catch(() => {});
  await page.click('#privacyMenuBtn', { force: true });
  await page.waitForSelector('#privacyModal.open'); await page.waitForSelector('#pcBody .pc-card');
  R.ok(n + ' C1 privacy center shows all seven controls', (await page.locator('#pcBody .pc-card').count()) === 7);
  const txt = await page.textContent('#pcBody');
  R.ok(n + ' C2 every control states its limit', (await page.locator('#pcBody .pc-limit').count()) === 7);
  R.ok(n + ' C3 makes no absolute-security claim and says what is NOT end-to-end encrypted', /No system is immune/.test(txt) && /readable by the service/.test(txt) && !/unhackable|100% secure|completely secure/i.test(txt));
  R.ok(n + ' C4 reads the real sign-in state of this account', /anonymous workspace|confirmed email/.test(txt));
  R.ok(n + ' C5 phone/desktop: no horizontal overflow in the modal', await page.evaluate(() => { const m = document.querySelector('#privacyModal .modal'); return m.scrollWidth <= m.clientWidth + 1; }));
  await page.click('#closePrivacyBtn');
  R.ok(n + ' no page errors', errs.length === 0);
  await page.close();
}
// Hub follows real progress and decision fields render
{
  const { page, errs } = await newPage(browser, base, fns, { verified: true });
  await page.goto(base + '/'); await page.waitForSelector('#bootGate', { state: 'hidden', timeout: 8000 }).catch(() => {});
  await page.fill('#intentionInput', 'Decide whether to enter the Lagos fintech market'); await page.click('#beginBtn');
  await page.waitForSelector('#confirmUnderstandingBtn', { state: 'visible', timeout: 8000 });
  R.ok('F1 hub moves to stage 2 when understanding appears', (await page.locator('#octoHub .hub-node.active .hub-num').textContent()) === '2' && (await page.locator('#octoHub .hub-node.done').count()) === 1);
  await page.click('#confirmUnderstandingBtn');
  await page.waitForSelector('#toRecommendationBtn', { state: 'visible', timeout: 20000 }); await page.click('#toRecommendationBtn');
  await page.waitForSelector('#toConsequenceBtn', { state: 'visible', timeout: 20000 });
  R.ok('F2 recommendation shows what is still missing', (await page.textContent('#recoMissing')).includes('monthly revenue'));
  R.ok('F3 recommendation shows what to check before deciding', (await page.textContent('#recoVerify')).includes('lease'));
  const rt = await page.textContent('#recoRoute');
  R.ok('F4 route line shows completeness check, naming the short part', rt.includes('5 of 7') && rt.includes('verifyBefore'));
  R.ok('F5 route line shows real token counts and says cost is not estimated', rt.includes('630 tokens') && rt.includes('Cost not estimated'));
  R.ok('F6 hub is on a later stage than 2', Number(await page.locator('#octoHub .hub-node.active .hub-num').textContent()) >= 3);
  R.ok('F7 no page errors', errs.length === 0);
  await page.close();
}
await browser.close(); srv.close(); process.exit(R.done() ? 1 : 0);
