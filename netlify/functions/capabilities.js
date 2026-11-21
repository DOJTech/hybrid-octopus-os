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
    id: 'research', label: 'Read pages you supply and extract verified evidence',
    guard: 'Needs your recorded approval for research (valid 30 minutes, usable once). Reads only the https addresses you typed, never private networks. Every quote is checked in code against the page text and each page is fingerprinted.',
    limits: 'up to 3 pages, 400 KB each; no searching or crawling', recorded: 'The run and its verified-quote count are written to your ledger and run report.',
  },
  {
    id: 'share_case', label: 'Share a case by link',
    guard: 'Needs your recorded approval on that exact case (valid 30 minutes, usable once). The link shows only a frozen summary, expires in 7 days and you can revoke it at any time.',
    limits: '5 active links per person', recorded: 'Creation and revocation are written to your permission ledger.',
  },
];

// Industry modules share one core (understand, remember, permit, verify). A module
// only adds domain vocabulary and checks. Only Business has been exercised end to end.
const INDUSTRIES = [
  { id: 'business', label: 'Business', status: 'functional', note: 'Business research workflow works end to end.' },
  { id: 'healthcare', label: 'Healthcare', status: 'roadmap', note: 'Not built. Would need clinical safety review and privacy compliance first.' },
  { id: 'education', label: 'Education', status: 'roadmap', note: 'Not built.' },
  { id: 'robotics', label: 'Robotics', status: 'roadmap', note: 'Not built. The permission model is designed to carry over; no hardware integration exists.' },
  { id: 'hybrid_verse', label: 'Hybrid Verse', status: 'roadmap', note: 'Concept only.' },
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
  return json(200, { models: d.models, tasks: d.tasks, actions: ACTIONS, industries: INDUSTRIES, offline: OFFLINE, healthWindow: 'last 24 hours', limits: { dailyReasoningCalls: DAILY_LIMIT, dailyEmails: 5, activeShareLinks: 5 } });
}, { method: 'GET', rateLimit: false });
