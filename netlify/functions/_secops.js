'use strict';
// The fixed catalogue behind the security-response journey. The AI may only
// RECOMMEND an id from the allowed list of the event in front of it; it can
// never invent an action. Events are SIMULATED scenario data (documentation IP
// ranges, .test domains) and every action is applied to a sandbox control plane
// the app itself owns. Real integrations (identity provider, firewall, payment
// system) are roadmap and are not claimed anywhere.

const ACTIONS = {
  force_signout:        { label: 'Force sign-out of the account',        target: 'identity-provider (sandbox)', effect: 'All sessions for the account are ended.', reversible: true },
  require_mfa_reset:    { label: 'Require MFA re-enrolment',              target: 'identity-provider (sandbox)', effect: 'The account must register a new second factor before next login.', reversible: true },
  hold_payment:         { label: 'Hold the payment for review',           target: 'payments-queue (sandbox)',    effect: 'The payment is paused and not released.', reversible: true },
  require_second_approver: { label: 'Require a second approver',          target: 'payments-queue (sandbox)',    effect: 'The payment needs another authorised person before release.', reversible: true },
  suspend_contractor:   { label: 'Suspend contractor access',             target: 'file-store (sandbox)',        effect: 'The contractor account loses access to company files.', reversible: true },
  revoke_share_links:   { label: 'Revoke the account\'s shared links',    target: 'file-store (sandbox)',        effect: 'Existing share links created by the account stop working.', reversible: true },
  isolate_device:       { label: 'Isolate the device from the network',   target: 'endpoint-manager (sandbox)',  effect: 'The device can only talk to the security console.', reversible: true },
  notify_security_lead: { label: 'Notify the security lead (log only)',   target: 'notification-log (sandbox)',  effect: 'A notification record is created. No real message is sent.', reversible: true },
  monitor_only:         { label: 'Keep watching, take no action',         target: 'watchlist (sandbox)',         effect: 'The account is added to a watchlist. Nothing is blocked.', reversible: true },
};

const SCENARIOS = {
  impossible_travel: {
    title: 'Finance administrator signs in from two countries within 9 minutes', severity: 'high',
    allowed: ['force_signout', 'require_mfa_reset', 'notify_security_lead', 'monitor_only'],
    build: function (now) { return {
      account: 'finance.admin@acme-demo.test', role: 'Finance administrator',
      logins: [{ at: new Date(now - 14 * 60000).toISOString(), city: 'Lagos', country: 'NG', ip: '198.51.100.23', device: 'Known laptop', mfa: 'passkey' },
               { at: new Date(now - 5 * 60000).toISOString(), city: 'Rotterdam', country: 'NL', ip: '203.0.113.77', device: 'Unknown browser', mfa: 'push approved after 4 prompts' }],
      after: 'Opened the payment approvals page and exported the beneficiary list.' }; },
  },
  large_payment: {
    title: 'Large payment to a beneficiary added 20 minutes ago', severity: 'high',
    allowed: ['hold_payment', 'require_second_approver', 'notify_security_lead', 'monitor_only'],
    build: function (now) { return {
      amount: 'NGN 4,800,000', requestedBy: 'ops.clerk@acme-demo.test', beneficiary: 'Delta Supplies Ltd (new)', beneficiaryAddedAt: new Date(now - 20 * 60000).toISOString(),
      note: 'Usual supplier payments are below NGN 600,000. Bank details were changed by email request.', approvals: 'Single approver on file' }; },
  },
  mass_download: {
    title: 'Contractor account downloads 3,200 files outside working hours', severity: 'medium',
    allowed: ['suspend_contractor', 'revoke_share_links', 'notify_security_lead', 'monitor_only'],
    build: function (now) { return {
      account: 'contractor.k@partner-demo.test', files: 3200, window: '02:10 to 02:48', usualPerDay: 25, folders: ['Finance/2026', 'HR/Payroll', 'Legal/Contracts'],
      sharedLinks: 2, contractEnds: new Date(now + 6 * 86400000).toISOString().slice(0, 10) }; },
  },
  malware_alert: {
    title: 'Endpoint protection flags ransomware behaviour on a finance laptop', severity: 'critical',
    allowed: ['isolate_device', 'force_signout', 'notify_security_lead', 'monitor_only'],
    build: function (now) { return {
      device: 'FIN-LAP-014', user: 'accounts.lead@acme-demo.test', signal: 'Rapid renaming of documents with a new extension', filesAffected: 118, sinceMinutes: 6,
      detectedAt: new Date(now - 6 * 60000).toISOString(), networkShares: 'Mapped to 2 shared drives' }; },
  },
};

module.exports = { ACTIONS, SCENARIOS };
