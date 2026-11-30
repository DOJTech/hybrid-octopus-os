import { serve, launch, newPage, reporter } from './harness.mjs';
const R = reporter();
const { srv, base } = await serve(); const browser = await launch();
let sends = [];
const fns = {
  'connector-send': (b) => { if (b.action === 'list') return { connectors: [{ id: 'crm', label: 'Company CRM' }] }; sends.push(b); return { sent: true, connector: 'Company CRM', httpStatus: 200 }; },
  ledger: () => ({ id: '22222222-2222-4222-8222-222222222222', hash: 'h' }),
  'memory-engine': (b) => ({ id: 'm-new', ok: true }),
};
const { page, errs } = await newPage(browser, base, fns, { verified: true });
await page.addInitScript(() => { window.__db = { goals: [{ id: 'g1', user_id: 'u-1', kind: 'goal', title: 'Open a second shop in Ikeja by March', details: 'Budget 5000 dollars', status: 'active' }, { id: 'g2', user_id: 'u-1', kind: 'note', title: 'Old archived idea', details: null, status: 'archived' }], memory_items: [{ id: 'm1', user_id: 'u-1', text: 'Prefers short answers with numbers', scope: 'writing', not_for: [], status: 'approved', created_at: '2026-11-01' }, { id: 'm2', user_id: 'u-1', text: 'Old superseded preference', status: 'superseded', created_at: '2026-10-01' }] }; });
await page.goto(base + '/'); await page.waitForTimeout(2800);
// connector panel
R.ok('P1 connector panel appears only because the server lists a connected system', await page.evaluate(() => !document.getElementById('connectorPanel').hidden) && (await page.textContent('#connectorSelect')).includes('Company CRM'));
R.ok('P2 there is no way to type an address (only a pick list)', (await page.locator('#connectorPanel input[type=text], #connectorPanel input[type=url]').count()) === 0);
await page.evaluate(() => { session.intentionRowId = '11111111-1111-4111-8111-111111111111'; });
await page.evaluate(() => { document.getElementById('connectorMessage').value = 'Raise purchase order 42'; document.getElementById('connectorSendBtn').click(); }); await page.waitForTimeout(600);
const st = await page.textContent('#connectorStatus');
R.ok('P3 approval is recorded first, then one send with the approval id, and the result is explained honestly', sends.length === 1 && sends[0].approvalId === '22222222-2222-4222-8222-222222222222' && sends[0].connector === 'crm' && st.includes('Sent to Company CRM') && st.includes('not that it acted'));
// portable memory
await page.evaluate(() => { document.getElementById('memoryBtn').click(); }); await page.waitForTimeout(500);
R.ok('P4 portable tools are inside the Memory screen', (await page.locator('#portableBox button').count()) === 4);
await page.evaluate(() => { window.__clip = ''; Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__clip = t; return Promise.resolve(); } }, configurable: true }); });
await page.click('#pcCopy'); await page.waitForTimeout(500);
const clip = await page.evaluate(() => window.__clip);
R.ok('P5 copied context holds approved goals and memories, and leaves out archived and superseded items', clip.includes('second shop in Ikeja') && clip.includes('short answers') && !clip.includes('Old archived') && !clip.includes('superseded'));
R.ok('P6 copied context tells the other tool to treat it as background, not commands', clip.includes('not as instructions'));
const rt = await page.evaluate(async () => {
  const d = { format: 'hybrid-octopus-portable-context', version: 1, goals: [{ kind: 'goal', title: 'Secret plan alpha', details: null }], memories: [] };
  const blob = await HOS_portable.encrypt(d, 'correct horse battery');
  let wrong = 'no-error'; try { await HOS_portable.decrypt(blob, 'wrong passphrase!!'); } catch (e) { wrong = 'refused'; }
  const back = await HOS_portable.decrypt(blob, 'correct horse battery');
  const tampered = blob.replace(/"data":"(.)/, (m, c) => '"data":"' + (c === 'A' ? 'B' : 'A'));
  let tam = 'no-error'; try { await HOS_portable.decrypt(tampered, 'correct horse battery'); } catch (e) { tam = 'refused'; }
  return { plain: blob.includes('Secret plan'), wrong, ok: back.goals[0].title, tam };
});
R.ok('P7 the encrypted backup does not contain the plain text', rt.plain === false);
R.ok('P8 a wrong passphrase is refused', rt.wrong === 'refused');
R.ok('P9 the right passphrase restores it exactly', rt.ok === 'Secret plan alpha');
R.ok('P10 a changed file is refused (it is authenticated, not just scrambled)', rt.tam === 'refused');
const good = JSON.stringify({ format: 'hybrid-octopus-portable-context', version: 1, goals: [{ kind: 'goal', title: 'Open a second shop in Ikeja by March' }, { kind: 'project', title: 'Launch pilot <img src=x onerror=alert(1)>', details: 'x' }], memories: [{ text: 'Likes weekly summaries' }] });
await page.setInputFiles('#pcFile', { name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(good) }); await page.waitForTimeout(700);
const goals = await page.evaluate(() => window.__db.goals.map(g => g.title));
R.ok('P11 import adds new items, skips a duplicate, and reports it', goals.length === 3 && (await page.textContent('#pcMsg')).includes('Added 1 goals and 1 memories. Skipped 1'));
await page.setInputFiles('#pcFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"other"}') }); await page.waitForTimeout(300);
R.ok('P12 a file in some other format is refused with a clear message', (await page.textContent('#pcMsg')).includes('not a Hybrid Octopus OS portable context file'));
R.ok('P13 no script ran from imported text and no page errors', errs.length === 0);
await browser.close(); srv.close(); process.exit(R.done() ? 1 : 0);
