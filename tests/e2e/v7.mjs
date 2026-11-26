import { serve, launch, newPage, reporter, ROUTE } from './harness.mjs';
const R = reporter();
const { srv, base } = await serve(); const browser = await launch();

const U = { domain: 'business', objective: 'Decide whether to enter the Lagos fintech market', context: 'c', outcome: 'A go or no-go', timeline: 'Q1', resources: 'r', constraints: ['Licensing'], risks: ['Regulation'], missing: 'm',
  understood: ['You want a go/no-go on Lagos'], available: [{ ref: 'G1', type: 'goal', text: 'Launch pilot in Lagos', reason: 'matched: lagos' }], unknown: ['Which licence the pilot needs'], questions: ['Who are the first users?'], assumptions: ['Naira pricing'], tasks: ['Define users', 'Check licence'], nextSteps: ['Confirm licence'],
  capabilities: ['research', 'analysis'], actionType: 'other', route: ROUTE };
const RES = { question: 'What is the market like?', retrievedAt: '2026-11-26T05:00:00Z', assumptions: ['Page figures are current'], contradictions: ['Source 1 and the question disagree on speed'], summary: 'Market growing.', findings: [{ claim: 'Mobile money grew', quote: 'Mobile money adoption grew quickly.', source: 'https://ok.example.com/', verified: true }], unverified: [{ claim: 'Invented', quote: 'x', source: null, verified: false }],
  sources: [{ url: 'https://ok.example.com/', host: 'ok.example.com', bytes: 900, sha256: 'a'.repeat(64), status: 'read' }, { url: 'https://127.0.0.1/', status: 'refused', reason: 'Raw IP addresses are refused.' }],
  recommendations: ['Check licensing'], risks: ['Regulation'], unknowns: ['Pricing'], verification: { quotesChecked: 2, quotesFoundInSource: 1 }, route: ROUTE };
const EVT = { id: 'ev-1', intention_id: 'int-9', scenario: 'impossible_travel', title: 'Finance administrator signs in from two countries within 9 minutes', status: 'open', simulated: true, details: { account: 'finance.admin@acme-demo.test', logins: [{ city: 'Lagos' }, { city: 'Rotterdam' }] } };
const ALLOWED = [{ id: 'force_signout', label: 'Force sign-out of the account', effect: 'All sessions end.' }, { id: 'monitor_only', label: 'Keep watching, take no action', effect: 'Watchlist only.' }];
const ANALYSIS = { understanding: 'Two logins far apart in minutes.', riskLevel: 'high', riskExplanation: 'Impossible travel.', indicators: ['Lagos then Rotterdam'], benign: ['VPN'], recommendedAction: 'force_signout', why: 'Ends sessions.', alternatives: [{ action: 'monitor_only', tradeoff: 'Slower' }], unknowns: ['VPN use'], confidence: 80, corrected: false, route: ROUTE };
const secops = (b) => ({
  scenarios: { scenarios: [{ id: 'impossible_travel', title: EVT.title, severityHint: 'high' }, { id: 'large_payment', title: 'Large payment', severityHint: 'high' }] },
  raise: { event: EVT, intentionId: 'int-9', allowed: ALLOWED },
  analyze: { analysis: Object.assign({}, ANALYSIS, b.correction ? { corrected: true } : {}), allowed: ALLOWED },
  execute: { executed: true, sandbox: true, control: { action: b.actionId, target: 'identity-provider (sandbox)', appliedAt: new Date().toISOString(), effect: 'All sessions end.' } },
  verify: { verified: true, checks: [{ name: 'A control record exists for this event', ok: true }, { name: 'The ledger holds the matching execution entry', ok: true }], evidenceHash: 'e'.repeat(64), note: 'Checked by the server against its own records, not by the browser.' },
  audit: { simulated: true, event: { title: EVT.title, status: 'contained' }, aiAssessment: { riskLevel: 'high', recommendedAction: 'force_signout', model: 'GPT OSS 120B', corrected: true }, permissions: [{ at: new Date().toISOString(), kind: 'granted', stage: 'Approval', text: 'Approved security action' }, { at: new Date().toISOString(), kind: 'granted', stage: 'Action', text: 'Executed under approval' }], control: { action: 'force_signout', target: 'idp', state: 'applied', verifiedAt: 'x' }, serverEvents: [{}, {}], limits: 'Simulated event and sandbox systems. No real company system was changed.', auditHash: 'a'.repeat(64) },
}[b.action]);
const fns = {
  secops,
  understand: U, ledger: () => ({ id: 'ap-1', hash: 'h1' }),
  recommend: { headline: 'Run a small pilot first', confidence: 60, reasoning: ['r'], evidence: ['e'], risks: ['k'], alternatives: ['a'], contextUsed: [], contextOffered: [], route: ROUTE },
  consequence: { expected: 'ok', risks: 'low', alternatives: 'a', unknowns: 'u', permission: 'Read pages', riskLevel: 'low', route: ROUTE },
  execute: { steps: ['One', 'Two'], route: ROUTE },
  outcome: { actual: 'did', succeeded: 's', failed: 'f', route: ROUTE },
  research: RES,
  permissions: { approvals: [{ id: 'ap-1', scope: 'research', label: 'Read sources you supplied', text: 'Approved research on supplied sources (1 page)', createdAt: new Date().toISOString(), status: 'active', expiresAt: new Date().toISOString() }, { id: 'ap-0', scope: 'email', label: 'Send one email', text: 'old', createdAt: new Date().toISOString(), status: 'revoked', expiresAt: '' }], scopes: [] },
  'memory-check': { checked: 4, flags: [{ type: 'conflict', ids: ['a', 'b'], why: 'Same topic, but one reads as a reversal.', items: [{ id: 'a', kind: 'goal', label: 'Launch in Lagos' }, { id: 'b', kind: 'goal', label: 'Do not launch in Lagos' }] }] },
  report: { generatedAt: new Date().toISOString(), requested: { text: 'Decide Lagos', createdAt: new Date().toISOString() }, permissions: { granted: [{ text: 'Approved research', at: new Date().toISOString(), ledgerHash: 'abcdef123456' }], denied: 0, revoked: [] },
    toolsAndModels: { modelsUsed: { 'gpt-oss-120b': 2 }, toolRuns: [{ tool: 'research', status: 'succeeded', at: '' }], emailsSent: 0 }, actionsPerformed: [{ text: 'Executed under approval: read 1 page', at: new Date().toISOString() }], succeeded: 3, failed: [], incomplete: ['The case has no recorded outcome yet.'],
    evidence: { sources: [{ url: 'https://ok.example.com/', status: 'read', sha256: 'a'.repeat(64) }], verifiedQuotes: 1, quotesChecked: 2 }, timeline: [{ at: new Date().toISOString(), kind: 'understand', ok: true, detail: {} }], outcome: null, reportHash: 'f'.repeat(64) },
  capabilities: { models: [{ id: 'm', label: 'M', tier: 'deep', where: 'cloud', available: true, health: null }], tasks: [], actions: [], offline: { works: [], needs: [] }, industries: [{ id: 'business', label: 'Business', status: 'functional', note: 'works' }, { id: 'healthcare', label: 'Healthcare', status: 'roadmap', note: 'Not built' }] },
};

// ---- A: full flow, research, report, memory
{
  const { page, errs, calls } = await newPage(browser, base, fns, { verified: true });
  await page.goto(base + '/'); await page.waitForSelector('#bootGate', { state: 'hidden', timeout: 8000 }).catch(() => {});
  await page.fill('#intentionInput', 'Decide whether to enter the Lagos fintech market'); await page.click('#beginBtn');
  await page.waitForSelector('#confirmUnderstandingBtn', { state: 'visible', timeout: 8000 });
  R.ok('A1 understanding shows what was understood', (await page.textContent('#f-understood')).includes('go/no-go'));
  R.ok('A2 shows already-available memory with its reason', (await page.textContent('#f-available')).includes('Launch pilot in Lagos') && (await page.textContent('#f-available')).includes('matched: lagos'));
  R.ok('A3 shows specific unknowns, questions, assumptions, tasks, next steps', (await page.textContent('#f-unknown')).includes('licence') && (await page.textContent('#f-questions')).includes('first users') && (await page.textContent('#f-assumptions')).includes('Naira') && (await page.textContent('#f-tasks')).includes('Check licence') && (await page.textContent('#f-nextsteps')).includes('Confirm'));
  R.ok('A4 early case row id was passed to understand', calls.find(c => c.name === 'understand').body.intentionId === 'r1');
  await page.fill('#f-answers', 'First users are 50 SME owners.');
  await page.click('#confirmUnderstandingBtn');
  await page.waitForSelector('#toRecommendationBtn', { state: 'visible', timeout: 20000 }); await page.click('#toRecommendationBtn');
  await page.waitForSelector('#toConsequenceBtn', { state: 'visible', timeout: 20000 });
  R.ok('A5 answers carried into later stages', JSON.stringify(calls.find(c => c.name === 'recommend').body.understanding).includes('50 SME owners'));
  await page.click('#toConsequenceBtn'); await page.waitForSelector('#toApprovalBtn', { state: 'visible', timeout: 20000 }); await page.click('#toApprovalBtn');
  await page.waitForSelector('#approveBtn', { state: 'visible' }); await page.click('#approveBtn');
  await page.waitForSelector('#runResearchBtn', { state: 'visible', timeout: 15000 });
  // research: bad address refused in the browser before any call
  await page.fill('#researchUrls', 'http://insecure.example.com'); await page.click('#runResearchBtn');
  R.ok('A6 non-https refused before approval is recorded', (await page.textContent('#researchStatus')).includes('https') && !calls.some(c => c.name === 'research'));
  await page.fill('#researchUrls', 'https://ok.example.com/\nhttps://127.0.0.1/'); await page.fill('#researchQuestion', 'What is the market like?'); await page.click('#runResearchBtn');
  await page.waitForSelector('#researchResult .ev', { timeout: 8000 });
  const rc = calls.filter(c => c.name === 'research'), lc = calls.filter(c => c.name === 'ledger' && /research/.test(c.body.permission || ''));
  R.ok('A7 approval recorded first, then research called with that approval id', lc.length === 1 && rc.length === 1 && rc[0].body.approvalId === 'ap-1' && rc[0].body.urls.length === 2);
  const rt = await page.textContent('#researchResult');
  R.ok('A8 verified quote, unverified finding, refused source and fingerprint all shown', rt.includes('Mobile money adoption grew quickly.') && rt.includes('Not verified') && rt.includes('refused') && rt.includes('a'.repeat(20)));
  R.ok('A8b research result is grouped into the eight evidence sections, with assumptions and contradictions',
    ['1. What you provided','2. External sources','3. Verified facts','4. AI interpretation','5. Assumptions','6. Contradictions','7. Missing information','8. Suggestions and risks'].every(h => rt.includes(h)) && rt.includes('Page figures are current') && rt.includes('disagree on speed') && rt.includes('written by the AI, not checked by code'));
  // trust kernel revoke list
  await page.click('#trustBtn'); await page.waitForSelector('#activeApprovals [data-revoke]', { timeout: 5000 });
  R.ok('A9 active approvals listed with a revoke button only for live ones', (await page.$$('#activeApprovals [data-revoke]')).length === 1 && (await page.textContent('#activeApprovals')).includes('revoked'));
  await page.click('#activeApprovals [data-revoke]'); await page.waitForTimeout(300);
  R.ok('A10 revoke calls the server', calls.some(c => c.name === 'permissions' && c.body.action === 'revoke' && c.body.approvalId === 'ap-1'));
  await page.click('#closeTrustBtn');
  // memory check
  await page.click('#memoryBtn'); await page.click('#memCheckBtn'); await page.waitForSelector('#memCheckResult .flag', { timeout: 5000 });
  R.ok('A11 memory check shows the conflict with its reason', (await page.textContent('#memCheckResult')).includes('reversal'));
  R.ok('A12 Memory shows the constant-context line', (await page.textContent('#memPaneGoals')).includes('Human context stays constant'));
  await page.click('#closeMemoryBtn');
  // command center
  await page.click('#ccBtn'); await page.waitForSelector('#ccBody .kpi', { timeout: 6000 });
  const cc = await page.textContent('#ccBody');
  R.ok('A13 Command Center shows live approvals, failures, industries with honest status', cc.includes('Approvals live now') && cc.includes('Healthcare') && cc.includes('roadmap'));
  await page.click('#ccCloseBtn');
  // report (stage 7 button is hidden until then; open through the exported function)
  await page.evaluate(() => window.openRunReport()); await page.waitForSelector('#reportBody .rep-sec', { timeout: 5000 });
  const rep = await page.textContent('#reportBody');
  R.ok('A14 run report lists permissions, models, actions, incomplete, evidence, fingerprint', rep.includes('Approved research') && rep.includes('gpt-oss-120b') && rep.includes('no recorded outcome') && rep.includes('1 of 2 quotes') && rep.includes('f'.repeat(20)));
  R.ok('A15 no console errors in the full flow', errs.length === 0 || (console.log(errs), false));
  await page.close();
}

// ---- E: investor journey, security event end to end
{
  const { page, errs, calls } = await newPage(browser, base, fns, { verified: true });
  await page.goto(base + '/'); await page.waitForSelector('#bootGate', { state: 'hidden', timeout: 8000 }).catch(() => {});
  await page.click('#secDemoBtn'); await page.waitForSelector('#secScn button');
  R.ok('E1 scenarios are offered and labelled as simulated', (await page.textContent('#secBody')).includes('simulated'));
  await page.click('#secScn button'); await page.waitForSelector('#secReanalyse', { timeout: 8000 });
  let t = await page.textContent('#secBody');
  R.ok('E2 event, AI understanding, risk, indicators, unknowns, model route shown', t.includes('Impossible travel') && t.includes('high') && t.includes('Lagos then Rotterdam') && t.includes('VPN use') && t.includes('Answered by'));
  await page.fill('#secCorrection', 'The admin is travelling this week.'); await page.click('#secReanalyse'); await page.waitForSelector('#secApprove', { timeout: 8000 });
  R.ok('E3 correction sent to the server and shown as included', calls.some(c => c.name === 'secops' && c.body.action === 'analyze' && /travelling/.test(c.body.correction || '')) && (await page.textContent('#secBody')).includes('includes your correction'));
  R.ok('E4 recommendation is pre-selected and alternatives listed', await page.$eval('input[value=force_signout]', e => e.checked) && (await page.$$('input[name=secAct]')).length === 2);
  await page.click('#secApprove'); await page.waitForSelector('#secAudit', { timeout: 8000 });
  R.ok('E5a verification shows each server check', (await page.textContent('#secBody')).includes('A control record exists'));
  await page.click('#secAudit'); await page.waitForSelector('#secDl', { timeout: 8000 });
  const order = calls.filter(c => c.name === 'ledger' || c.name === 'secops').map(c => c.name + ':' + (c.body.action || ''));
  R.ok('E5 approval recorded BEFORE execution, then verify, then audit', order.indexOf('ledger:granted') !== -1 && order.indexOf('ledger:granted') < order.indexOf('secops:execute') && order.indexOf('secops:execute') < order.indexOf('secops:verify') && order.indexOf('secops:verify') < order.indexOf('secops:audit'));
  const ex = calls.find(c => c.name === 'secops' && c.body.action === 'execute');
  R.ok('E6 execute carried the approval id and chosen action', ex.body.approvalId === 'ap-1' && ex.body.actionId === 'force_signout');
  const ap = calls.find(c => c.name === 'ledger' && c.body.action === 'granted');
  R.ok('E7 approval text binds the action id', /\[action:force_signout\]/.test(ap.body.permission));
  t = await page.textContent('#secBody');
  R.ok('E8 audit shows ledger entries, control, fingerprint and the simulation limit', t.includes('Permission ledger entries (2)') && t.includes('applied') && t.includes('a'.repeat(20)) && t.includes('No real company system'));
  R.ok('E9 no console errors in the journey', errs.length === 0 || (console.log(errs), false));
  await page.click('#secRestartBtn'); await page.waitForSelector('#secScn button');
  await page.click('#secScn button'); await page.waitForSelector('#secDeny'); await page.click('#secDeny'); await page.waitForSelector('#secAudit');
  R.ok('E10 deny records a denial and applies nothing', calls.some(c => c.name === 'ledger' && c.body.action === 'denied') && calls.filter(c => c.name === 'secops' && c.body.action === 'execute').length === 1);
  await page.close();
}

// ---- B: every navigation item and link
{
  const { page, errs } = await newPage(browser, base, fns, { verified: true });
  await page.goto(base + '/'); await page.waitForSelector('#bootGate', { state: 'hidden', timeout: 8000 }).catch(() => {});
  for (const [btn, modal] of [['ccBtn', 'ccModal'], ['casesBtn', 'casesModal'], ['memoryBtn', 'memoryModal'], ['trustBtn', 'trustModal']]) {
    await page.click('#' + btn); await page.waitForTimeout(150);
    R.ok('B ' + btn + ' opens its panel', await page.$eval('#' + modal, e => e.classList.contains('open')));
    await page.keyboard.press('Escape'); await page.evaluate(m => document.getElementById(m).classList.remove('open'), modal);
  }
  await page.click('#moreMenu summary');
  R.ok('B more menu opens and lists the company pages', (await page.$$('#moreMenu a.mm-item')).length === 5);
  await page.click('#teamBtn'); await page.waitForTimeout(150);
  R.ok('B Team opens from the menu and menu closes', await page.$eval('#teamModal', e => e.classList.contains('open')) && !(await page.$eval('#moreMenu', e => e.open)));
  await page.evaluate(() => document.getElementById('teamModal').classList.remove('open'));
  await page.click('#moreMenu summary'); await page.click('#accountBtn'); await page.waitForTimeout(150);
  R.ok('B My data opens from the menu', await page.$eval('#accountModal', e => e.classList.contains('open')));
  const links = await page.$$eval('a[href]', as => as.map(a => a.getAttribute('href')).filter(h => h && !h.startsWith('mailto:') && !h.startsWith('#')));
  let bad = [];
  for (const h of [...new Set(links)]) { const r = await page.request.get(new URL(h, base + '/').toString()); if (r.status() !== 200) bad.push(h); }
  R.ok('B every internal link on the home page resolves (' + [...new Set(links)].length + ')' + (bad.length ? ' bad: ' + bad : ''), bad.length === 0);
  R.ok('B no console errors across navigation', errs.length === 0 || (console.log(errs), false));
  await page.close();
}

// ---- C: company pages render real content and have no console errors
for (const [p, must] of [['investors.html', 'Business model (proposed)'], ['security.html', 'How to revoke or delete'], ['architecture.html', 'Healthcare'], ['team.html', 'Anurag Yadav']]) {
  const { page, errs } = await newPage(browser, base, {}, {});
  await page.goto(base + '/' + p); await page.waitForTimeout(400);
  const t = await page.textContent('body');
  R.ok('C ' + p + ' renders and mentions "' + must + '"', t.includes(must));
  R.ok('C ' + p + ' makes no unsupported security claims', !/100% secure|unhackable|military.grade/i.test(t));
  R.ok('C ' + p + ' no console errors', errs.length === 0 || (console.log(errs), false));
  await page.close();
}
{
  const { page } = await newPage(browser, base, {}, {});
  await page.goto(base + '/team.html'); await page.waitForSelector('#ms tr'); 
  const t = await page.textContent('#ft');
  R.ok('C team page marks unbuilt features as roadmap, not working', /Healthcare[\s\S]*roadmap/.test(t));
  await page.close();
}

// ---- F: interactive architecture map
{
  const { page, errs } = await newPage(browser, base, {}, {});
  await page.goto(base + '/architecture.html'); await page.waitForSelector('.dnode');
  R.ok('F1 map shows every part, with unbuilt parts marked roadmap', (await page.$$('.dnode')).length === 13 && (await page.$$('.dnode.rm')).length === 2);
  await page.click('.dnode[data-k=router]');
  R.ok('F2 selecting a part explains it and names its file', (await page.textContent('#nodeInfo')).includes('_models.js') && await page.$eval('.dnode[data-k=router]', e => e.classList.contains('sel')));
  await page.click('.dnode[data-k=ind]');
  R.ok('F3 roadmap parts are labelled roadmap in the detail panel', (await page.textContent('#nodeInfo')).includes('roadmap') && (await page.textContent('#nodeInfo')).includes('Not built'));
  await page.click('#playBtn'); await page.waitForTimeout(1800);
  R.ok('F4 playing a request lights a step and describes it', (await page.$$('.dnode.lit')).length >= 1 && /of 12/.test(await page.textContent('#flowMsg')));
  await page.click('#stopBtn'); R.ok('F5 stop clears the highlight', (await page.$$('.dnode.lit')).length === 0);
  R.ok('F6 no console errors on the map', errs.length === 0 || (console.log(errs), false));
  await page.close();
}

// ---- D: responsive: no horizontal scroll, no overlap with the footer
for (const w of [360, 768, 1280]) {
  for (const p of ['/', '/investors.html', '/security.html', '/architecture.html', '/team.html']) {
    const { page } = await newPage(browser, base, fns, { width: w, height: 800, verified: true });
    await page.goto(base + p); await page.waitForTimeout(500);
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    R.ok('D ' + p + ' @' + w + ' has no horizontal scroll (' + o.sw + '/' + o.iw + ')', o.sw <= o.iw + 1);
    if (p === '/') {
      const f = await page.evaluate(() => { const e = document.querySelector('.site-foot'); return e ? getComputedStyle(e).position : 'none'; });
      R.ok('D footer is in the page flow @' + w, f === 'relative' || f === 'static');
    }
    await page.close();
  }
}
await browser.close(); srv.close(); process.exit(R.done() ? 1 : 0);
