// Case files (search, rename, guarded delete) and team member removal, in a real browser against the in-page fake database.
import { serve, launch, newPage, reporter } from './harness.mjs';
const R = reporter(); const { srv, base } = await serve(); const browser = await launch();
async function open(page) { await page.evaluate(() => document.getElementById('casesBtn').click()); await page.waitForSelector('#cfRows .cf-item', { timeout: 5000 }); }
{
  const { page, errs } = await newPage(browser, base, {}, { width: 1280, height: 900, verified: true });
  await page.goto(base + '/'); await page.waitForTimeout(800);
  await page.evaluate(iso => { window.__db.intentions = [
    { id: 'c1', intention: 'Decide whether to open a second shop in Ikeja', domain: 'business', status: 'completed', created_at: new Date().toISOString(), understanding: { objective: 'x' } },
    { id: 'c2', intention: 'Plan my career for two years', domain: 'career', status: 'in_progress', created_at: new Date().toISOString() },
    { id: 'c3', intention: 'Analyze Q3 expenses', domain: 'business', status: 'completed', created_at: new Date().toISOString() }]; window.__db.permission_ledger = []; });
  await page.evaluate(() => { window.__db.intentions.forEach((r, i) => r.created_at = new Date(Date.now() - (i + 1) * 60000).toISOString()); });
  await open(page);
  R.ok('lists all cases', (await page.$$('#cfRows .cf-item')).length === 3);
  await page.fill('#cfSearch', 'career');
  R.ok('search narrows the list by goal text', (await page.$$('#cfRows .cf-item')).length === 1 && (await page.textContent('#cfRows')).includes('career'));
  await page.fill('#cfSearch', 'business');
  R.ok('search also matches domain', (await page.$$('#cfRows .cf-item')).length === 2);
  await page.fill('#cfSearch', 'zzzz');
  R.ok('no match gives a plain empty state', /No case matches/.test(await page.textContent('#cfRows')));
  await page.fill('#cfSearch', ''); await page.click('#cfRows .cf-item:has-text("career")');
  await page.waitForSelector('#cfRenameBtn');
  await page.fill('#cfName', 'Career plan 2027'); await page.click('#cfRenameBtn'); await page.waitForTimeout(300);
  R.ok('rename is saved to the database', (await page.evaluate(() => window.__db.intentions.find(r => r.id === 'c2').title)) === 'Career plan 2027' && /Name saved/.test(await page.textContent('#cfManageMsg')));
  await page.click('#cfBackBtn'); await page.waitForSelector('#cfRows .cf-item');
  R.ok('renamed case shows its new name in the list', (await page.textContent('#cfRows')).includes('Career plan 2027'));
  await page.fill('#cfSearch', 'Career plan'); R.ok('search finds the case by its new name', (await page.$$('#cfRows .cf-item')).length === 1);
  await page.fill('#cfSearch', ''); await page.click('#cfRows .cf-item:has-text("Ikeja")'); await page.waitForSelector('#cfDeleteBtn');
  await page.click('#cfDeleteBtn');
  R.ok('delete asks for a second confirmation first', (await page.textContent('#cfDeleteConfirmBtn')).includes('Yes, delete') && (await page.evaluate(() => window.__db.intentions.length)) === 3);
  await page.click('#cfDeleteConfirmBtn'); await page.waitForTimeout(500);
  R.ok('confirmed delete removes the case and returns to the list', (await page.evaluate(() => window.__db.intentions.length)) === 2 && (await page.$$('#cfRows .cf-item')).length === 2);
  R.ok('no script errors', errs.filter(e => !/Failed to load resource/.test(e)).length === 0);
  await page.context().close();
}
{
  const { page } = await newPage(browser, base, {}, { width: 390, height: 844, verified: true });
  await page.goto(base + '/'); await page.waitForTimeout(800);
  await page.evaluate(() => { window.__db.intentions = [{ id: 'c9', intention: 'Approved plan', domain: 'business', status: 'completed', created_at: new Date().toISOString() }];
    window.__db.permission_ledger = [{ id: 'l1', intention_id: 'c9', action: 'granted', stage: 'Approval', permission: 'Approved x', hash: 'a'.repeat(64), prev_hash: 'genesis', created_at: new Date().toISOString() }]; });
  await open(page); await page.click('#cfRows .cf-item'); await page.waitForSelector('#cfDeleteBtn'); await page.click('#cfDeleteBtn'); await page.waitForTimeout(300);
  R.ok('a case with approval records cannot be deleted, and the reason is given', /tamper-evident ledger/.test(await page.textContent('#cfManageMsg')) && (await page.evaluate(() => window.__db.intentions.length)) === 1);
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); R.ok('no sideways scroll on a phone', ov <= 1);
  await page.context().close();
}
process.exit(R.done() ? 1 : 0);
