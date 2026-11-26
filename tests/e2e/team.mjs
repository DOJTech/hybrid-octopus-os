// Team: owner removes a member and cancels an invite, a member can leave. Browser, in-page fake database.
import { serve, launch, newPage, reporter } from './harness.mjs';
const R = reporter(); const { srv, base } = await serve(); const browser = await launch();
async function setup(owner) {
  const h = await newPage(browser, base, {}, { width: 1100, height: 900, verified: true });
  await h.page.addInitScript(owner => { window.__db = { goals: [], memory_items: [], permission_ledger: [], intentions: [], case_shares: [],
    teams: [{ id: 't1', name: 'Alpha', owner_id: owner ? 'u-1' : 'u-9' }],
    team_members: [{ id: 'm1', team_id: 't1', user_id: owner ? 'u-1' : 'u-9', email: owner ? 'me@x.com' : 'boss@x.com', role: 'owner' },
                   { id: 'm2', team_id: 't1', user_id: owner ? 'u-2' : 'u-1', email: owner ? 'ann@x.com' : 'me@x.com', role: 'approver' },
                   { id: 'm3', team_id: 't1', user_id: null, email: 'pending@x.com', role: 'approver' }] }; }, owner);
  await h.page.goto(base + '/'); await h.page.waitForTimeout(1200);
  await h.page.evaluate(() => document.getElementById('teamBtn').click()); await h.page.waitForSelector('#teamMemberList .tm-row');
  return h;
}
{
  const { page, errs } = await setup(true);
  const rows = await page.$$('#teamMemberList .tm-row');
  R.ok('owner sees every member and the pending invite', rows.length === 3 && (await page.textContent('#teamMemberList')).includes('invited, not yet joined'));
  R.ok('owner has no Remove button on their own row', !(await page.$eval('#teamMemberList .tm-row:has-text("me@x.com")', e => !!e.querySelector('button'))));
  await page.click('#teamMemberList .tm-row:has-text("ann@x.com") button');
  R.ok('removal needs a second tap to confirm', (await page.textContent('#teamMemberList .tm-row:has-text("ann@x.com") button')) === 'Confirm' && (await page.evaluate(() => window.__db.team_members.length)) === 3);
  await page.click('#teamMemberList .tm-row:has-text("ann@x.com") button'); await page.waitForTimeout(600);
  R.ok('confirmed removal deletes the member', (await page.evaluate(() => window.__db.team_members.map(m => m.id).join(','))) === 'm1,m3');
  await page.click('#teamMemberList .tm-row:has-text("pending@x.com") button'); await page.click('#teamMemberList .tm-row:has-text("pending@x.com") button'); await page.waitForTimeout(600);
  R.ok('owner can cancel a pending invite', (await page.evaluate(() => window.__db.team_members.length)) === 1);
  R.ok('no script errors', errs.filter(e => !/Failed to load resource/.test(e)).length === 0);
  await page.context().close();
}
{
  const { page } = await setup(false);
  const buttons = await page.$$eval('#teamMemberList button', b => b.map(x => x.textContent));
  R.ok('a member sees only a Leave team button, none for other people', buttons.length === 1 && buttons[0] === 'Leave team');
  await page.click('#teamMemberList button'); await page.click('#teamMemberList button'); await page.waitForTimeout(700);
  R.ok('leaving removes only their own membership', (await page.evaluate(() => window.__db.team_members.some(m => m.user_id === 'u-1'))) === false && (await page.evaluate(() => window.__db.team_members.length)) === 2);
  await page.context().close();
}
await browser.close(); srv.close(); process.exit(R.done() ? 1 : 0);
