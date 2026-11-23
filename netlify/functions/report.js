const crypto = require('crypto');
const { api, json, ApiError, cleanText } = require('./_common');
const { authorizeIntention, UUID_RE } = require('./_ledger');

// The run report for one case, built ONLY from rows the server wrote:
// the ledger, server-recorded events, tool runs and email dispatches. Nothing
// here is typed in by the browser, so it cannot show activity that did not
// happen. If something has not happened, the report says "not yet".
exports.handler = api(async function (ctx) {
  const sb = ctx.supabase, uid = ctx.user.id;
  const id = ctx.body.intentionId;
  if (!UUID_RE.test(String(id || ''))) throw new ApiError(400, 'bad_intention', 'That item could not be found.');
  const auth = await authorizeIntention(sb, uid, id);
  const owner = auth.intention.user_id;
  const row = (await sb.from('intentions').select('*').eq('id', id).maybeSingle()).data || {};
  const ledRows = (await sb.from('permission_ledger').select('id, intention_id, action, stage, permission, created_at, hash').eq('user_id', owner).order('created_at')).data || [];
  const mine = ledRows.filter(function (x) { return x.intention_id === id; });
  const events = ((await sb.from('intention_events').select('id, kind, ok, detail, created_at').eq('intention_id', id).order('id')).data || []);
  const runs = ((await sb.from('tool_runs').select('tool, target, status, content_hash, created_at').eq('intention_id', id).order('created_at')).data || []);
  const mails = ((await sb.from('email_dispatches').select('recipient, subject, status, created_at').eq('intention_id', id).order('created_at')).data || []);

  const granted = mine.filter(function (x) { return x.action === 'granted' && x.stage === 'Approval'; });
  const denied = mine.filter(function (x) { return x.action === 'denied'; });
  const revoked = mine.filter(function (x) { return x.action === 'revoked'; });
  const actions = mine.filter(function (x) { return x.stage === 'Action'; });
  const models = {};
  events.forEach(function (e) { const m = e.detail && e.detail.model; if (m) models[m] = (models[m] || 0) + 1; });
  const failed = events.filter(function (e) { return !e.ok; }).map(function (e) { return { kind: e.kind, detail: e.detail, at: e.created_at }; })
    .concat(runs.filter(function (r) { return r.status === 'failed'; }).map(function (r) { return { kind: 'tool:' + r.tool, detail: { target: r.target }, at: r.created_at }; }));
  const incomplete = [];
  if (!row.recommendation) incomplete.push('No recommendation has been produced yet.');
  if (row.recommendation && !row.outcome) incomplete.push('The case has no recorded outcome yet.');
  if (runs.some(function (r) { return r.status === 'started'; })) incomplete.push('A tool run started and has not finished.');
  if (row.status !== 'completed') incomplete.push('The case is marked "' + (row.status || 'unknown') + '", not completed.');
  const research = row.research || null;

  const und = events.filter(function (e) { return e.kind === 'understand'; }).pop();
  const dataUsed = {
    objective: 'The objective text you entered for this case.',
    memoryItemsOffered: und && und.detail ? (und.detail.memoryOffered || 0) : 0,
    memoryItemsUsed: und && und.detail ? (und.detail.memoryUsed || 0) : 0,
    webPagesRead: research && research.sources ? research.sources.filter(function (s) { return s.status === 'ok' || s.sha256; }).map(function (s) { return s.url; }) : [],
    emailsSentTo: mails.filter(function (m) { return m.status === 'sent'; }).map(function (m) { return m.recipient; }),
    sentToModelProviders: Object.keys(models),
  };
  const report = {
    generatedAt: new Date().toISOString(),
    requested: { text: cleanText(row.intention, 400), createdAt: row.created_at, domain: row.domain || null },
    permissions: {
      granted: granted.map(function (x) { return { text: x.permission, at: x.created_at, ledgerHash: x.hash }; }),
      denied: denied.length, revoked: revoked.map(function (x) { return { text: x.permission, at: x.created_at }; }),
    },
    toolsAndModels: { modelsUsed: models, toolRuns: runs.map(function (r) { return { tool: r.tool, status: r.status, at: r.created_at }; }), emailsSent: mails.filter(function (m) { return m.status === 'sent'; }).length },
    dataUsed: dataUsed,
    actionsPerformed: actions.map(function (x) { return { text: x.permission, at: x.created_at, ledgerHash: x.hash }; }),
    succeeded: events.filter(function (e) { return e.ok; }).length,
    failed: failed,
    incomplete: incomplete,
    evidence: research ? {
      sources: (research.sources || []).map(function (s) { return { url: s.url, status: s.status, sha256: s.sha256 || null }; }),
      verifiedQuotes: research.verification ? research.verification.quotesFoundInSource : 0,
      quotesChecked: research.verification ? research.verification.quotesChecked : 0,
    } : null,
    timeline: events.map(function (e) { return { at: e.created_at, kind: e.kind, ok: e.ok, detail: e.detail }; }),
    outcome: row.outcome ? { summary: cleanText(row.outcome.actual || row.outcome.summary || '', 500) } : null,
    source: 'Built from server-written ledger, event, tool and email records for this case.',
  };
  report.reportHash = crypto.createHash('sha256').update(JSON.stringify(report)).digest('hex');
  return json(200, report);
}, { rateLimit: false, maxBody: 300 });
