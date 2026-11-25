import { serve, launch, newPage } from './harness.mjs'; import fs from 'fs';
import os from 'os'; import pathMod from 'path'; const SHOTS = fs.mkdtempSync(pathMod.join(os.tmpdir(), 'hos-shots-'));
const src = fs.readFileSync(new URL('./v7.mjs', import.meta.url),'utf8');
const { srv, base } = await serve(); const browser = await launch();
const fix = src.slice(src.indexOf('const U ='), src.indexOf('// ---- A:'));
const ROUTE = { model: { id: 'm', label: 'GPT OSS 120B', where: 'cloud', tier: 'fast' }, ms: 1200, why: 'Fast triage', fallbackUsed: false, demoted: [] };
const fns = new Function('ROUTE', fix + '; return fns;')(ROUTE);
let pass=0, fail=0; const ok=(n,c)=>{ c?pass++:fail++; console.log((c?'PASS ':'FAIL ')+n); };
for (const [w,h,n] of [[390,844,'m'],[1280,800,'d']]) {
  const { page } = await newPage(browser, base, fns, { width: w, height: h, verified: true });
  const errs=[]; page.on('pageerror', e=>errs.push(e.message));
  await page.goto(base + '/'); await page.waitForTimeout(800);
  await page.click('#moreMenu summary'); await page.click('#presentMenuBtn'); await page.waitForSelector('#secScn button'); 
  ok(n+': presentation bar visible with step caption', await page.isVisible('#presentBar') && /Step 1 of 7/.test(await page.textContent('#pbStep')));
  ok(n+': modal is in presenting state', await page.evaluate(()=>document.getElementById('secModal').classList.contains('presenting')));
  await page.screenshot({ path: `${SHOTS}/pres_1_${n}.png` });
  await page.click('#secScn button'); await page.waitForSelector('#secApprove'); await page.waitForTimeout(300);
  ok(n+': caption advances with the real flow', /Step [23] of 7/.test(await page.textContent('#pbStep')));
  await page.screenshot({ path: `${SHOTS}/pres_2_${n}.png` });
  await page.click('#secApprove'); await page.waitForSelector('#secAudit', { timeout: 8000 }).catch(()=>{});
  await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/pres_3_${n}.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok(n+': Escape leaves presentation mode', !(await page.isVisible('#presentBar')));
  ok(n+': no script errors', errs.length===0);
  await page.close();
}
console.log(pass+' passed, '+fail+' failed'); await browser.close(); srv.close();
