const { api, json, DAILY_LIMIT } = require('./_common');
const models = require('./_models');
const { getSupabaseAdmin } = require('./_common');

// A read only, secret free description of how this deployment works right now:
// which models are available and how each kind of task is routed, which real
// world actions exist and what guards them, and what keeps working offline.

const ACTIONS = [
  {
    id: 'send_email', label: 'Send an email',
    guard: 'Needs your recorded approval on that exact intention (valid 30 minutes, usable once), a confirmed email on your workspace, and the intention must be an email action.',
    limits: '5 per day per person', recorded: 'Every send is written to your tamper evident permission ledger.',
  },
  {
    id: 'share_case', label: 'Share a case by link',
    guard: 'Needs your recorded approval on that exact case (valid 30 minutes, usable once). The link shows only a frozen summary, expires in 7 days and you can revoke it at any time.',
    limits: '5 active links per person', recorded: 'Creation and revocation are written to your permission ledger.',
  },
];

const OFFLINE = {
  works: [
    'Opening the app (it installs like an app on phone or desktop)',
    'Reading your goals, projects, lessons and case files saved on this device',
    'Verifying the permission ledger integrity (the check runs in your browser)',
    'Exporting your ledger as CSV or PDF and your cases as JSON or PDF',
  ],
  needs: [
    'Running any of the reasoning stages and comparing options (the models run in the cloud)',
    'Saving new goals or lessons, approving actions, sending email',
  ],
};

exports.handler = api(async function () {
  let health = {};
  try { health = await models.loadHealth(getSupabaseAdmin(), 1440); } catch (e) { health = {}; }
  const d = models.describe(health);
  return json(200, { models: d.models, tasks: d.tasks, actions: ACTIONS, offline: OFFLINE, healthWindow: 'last 24 hours', limits: { dailyReasoningCalls: DAILY_LIMIT, dailyEmails: 5, activeShareLinks: 5 } });
}, { method: 'GET', rateLimit: false });
