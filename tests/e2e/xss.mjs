import { serve, launch, newPage, reporter, ROUTE } from './harness.mjs';
const R = reporter();
const { srv, base } = await serve(); const browser = await launch();
const U = { domain: 'business', objective: 'Decide whether to enter the Lagos fintech market', context: 'c', outcome: 'A go or no-go', timeline: 'Q1', resources: 'r', constraints: ['Licensing'], risks: ['Regulation'], missing: 'm',
  understood: ['You want a go/no-go on Lagos'], available: [{ ref: 'G1', type: 'goal', text: 'Launch pilot in Lagos', reason: 'matched: lagos' }], unknown: ['Which licence the pilot needs'], questions: ['Who are the first users?'], assumptions: ['Naira pricing'], tasks: ['Define users', 'Check licence'], nextSteps: ['Confirm licence'],
  capabilities: ['research', 'analysis'], actionType: 'other', route: ROUTE };
const RES = { summary: 'Market growing.', findings: [{ claim: 'Mobile money grew', quote: 'Mobile money adoption grew quickly.', source: 'https://ok.example.com/', verified: true }], unverified: [{ claim: 'Invented', quote: 'x', source: null, verified: false }],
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


// Every free-text string that comes back from the server or a model carries an active payload.
const PAY = '<img src=x onerror="window.__x=1"><svg onload="window.__x=1">';
const taint = (v) => typeof v === 'string' ? (v.length > 12 || v.includes(' ') ? PAY + v : v) : Array.isArray(v) ? v.map(taint) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, taint(x)])) : v;
const bad = {};
for (const k of Object.keys(fns)) { const f = fns[k]; bad[k] = typeof f === 'function' ? (b) => taint(f(b)) : taint(f); }
{
  const { page, errs, calls } = await newPage(browser, base, bad, { verified: true });
  await page.addInitScript(() => { window.__x = 0; });
  await page.goto(base + '/'); await page.waitForSelector('#bootGate', { state: 'hidden', timeout: 8000 }).catch(() => {});
  await page.fill('#intentionInput', 'Decide whether to enter the Lagos fintech market'); await page.click('#beginBtn');
  await page.waitForSelector('#confirmUnderstandingBtn', { state: 'visible', timeout: 8000 });
  await page.click('#confirmUnderstandingBtn');
  await page.waitForSelector('#toRecommendationBtn', { state: 'visible', timeout: 20000 }); await page.click('#toRecommendationBtn');
  await page.waitForSelector('#toConsequenceBtn', { state: 'visible', timeout: 20000 }); await page.click('#toConsequenceBtn');
  await page.waitForSelector('#toApprovalBtn', { state: 'visible', timeout: 20000 }); await page.click('#toApprovalBtn');
  await page.waitForSelector('#approveBtn', { state: 'visible' }); await page.click('#approveBtn');
  await page.waitForSelector('#runResearchBtn', { state: 'visible', timeout: 15000 });
  await page.fill('#researchUrls', 'https://ok.example.com/'); await page.click('#runResearchBtn'); await page.waitForSelector('#researchResult .ev', { timeout: 8000 });
  await page.click('#trustBtn'); await page.waitForTimeout(400); await page.keyboard.press('Escape');
  await page.click('#memoryBtn'); await page.click('#memCheckBtn'); await page.waitForSelector('#memCheckResult .flag'); await page.keyboard.press('Escape');
  await page.click('#ccBtn'); await page.waitForTimeout(600); await page.keyboard.press('Escape');
  await page.evaluate(() => window.openRunReport()); await page.waitForSelector('#reportBody .rep-sec'); await page.keyboard.press('Escape');
  await page.evaluate(() => document.getElementById('secDemoMenuBtn').click()); await page.waitForSelector('#secScn button'); await page.click('#secScn button'); await page.waitForSelector('#secApprove');
  await page.click('#secApprove'); await page.waitForSelector('#secAudit'); await page.click('#secAudit'); await page.waitForSelector('#secDl');
  R.ok('X1 no payload from server or model text executed anywhere in the app', (await page.evaluate(() => window.__x)) === 0);
  R.ok('X2 the payload is shown as inert text', (await page.textContent('#secBody')).includes('<img src=x'));
  await page.close();
}
await browser.close(); srv.close(); process.exit(R.done() ? 1 : 0);
