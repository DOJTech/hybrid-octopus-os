'use strict';
// Server side core of the permission ledger. Used by ledger.js and by
// send-email.js, so that a real world action can record itself in the very
// same tamper evident chain as the human approval that allowed it.

const crypto = require('crypto');
const { ApiError, log } = require('./_common');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS = ['granted', 'denied', 'revoked'];

// The exact fields, in the exact order, that are hashed. The browser
// verifier in public/app.js rebuilds this string the same way. Do not
// reorder these keys without migrating the verifier.
function canonicalRow(r) {
  return JSON.stringify({
    user_id: r.user_id,
    intention_id: r.intention_id,
    action: r.action,
    stage: r.stage,
    permission: r.permission,
    created_at: r.created_at,
    prev_hash: r.prev_hash,
  });
}

function hashRow(r) {
  return crypto.createHash('sha256').update(canonicalRow(r)).digest('hex');
}

// Confirms this user may act on this intention: they created it, or they
// are an owner/approver of the team it belongs to. Always enforced.
async function authorizeIntention(supabase, userId, intentionId) {
  if (!UUID_RE.test(String(intentionId))) throw new ApiError(400, 'bad_intention', 'That item could not be found.');
  const { data: row, error } = await supabase
    .from('intentions').select('id, user_id, team_id, understanding').eq('id', intentionId).maybeSingle();
  if (error) { log('error', 'intention_lookup_failed', { code: error.code }); throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.'); }
  if (!row) throw new ApiError(404, 'not_found', 'That item could not be found.');
  if (row.user_id === userId) return { teamId: row.team_id || null, intention: row };
  if (row.team_id) {
    const { data: m } = await supabase
      .from('team_members').select('role').eq('team_id', row.team_id).eq('user_id', userId).maybeSingle();
    if (m && (m.role === 'owner' || m.role === 'approver')) return { teamId: row.team_id, intention: row };
  }
  throw new ApiError(403, 'not_authorized', 'You are not authorized to act on this item.');
}

// Appends one entry to this user's chain. Retries if two writes race for
// the same previous hash (the unique index in hardening.sql makes the
// loser fail instead of forking the chain).
async function appendLedger(supabase, userId, entry) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: last, error: lastErr } = await supabase
      .from('permission_ledger').select('hash')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (lastErr) { log('error', 'ledger_read_failed', { code: lastErr.code }); throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.'); }

    const row = {
      user_id: userId,
      intention_id: entry.intentionId || null,
      action: entry.action,
      stage: entry.stage,
      permission: entry.permission,
      created_at: new Date().toISOString(),
      prev_hash: (last && last.hash) || 'genesis',
    };
    const hash = hashRow(row);
    const { data: ins, error: insErr } = await supabase
      .from('permission_ledger')
      .insert(Object.assign({}, row, { hash: hash, team_id: entry.teamId || null }))
      .select('id').single();
    if (!insErr) return { id: ins.id, hash: hash, prevHash: row.prev_hash, createdAt: row.created_at };
    if (insErr.code === '23505') { await new Promise(function (r) { setTimeout(r, 40 + attempt * 40); }); continue; }
    log('error', 'ledger_write_failed', { code: insErr.code });
    throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.');
  }
  throw new ApiError(409, 'ledger_busy', 'The ledger is busy. Please try again.');
}

module.exports = { canonicalRow, hashRow, authorizeIntention, appendLedger, UUID_RE, ACTIONS };
