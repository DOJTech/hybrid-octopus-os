'use strict';
const crypto = require('crypto');
const { api, json, ApiError, log } = require('./_common');

// Signed ledger checkpoints.
// The server signs "this person's ledger had N entries and this head hash at this time" with its
// own Ed25519 key (HOS_SIGNING_KEY). Anyone with the public key can later check the signature and
// that the ledger still matches. Be clear about what this is: the operator vouches for the head
// at that moment. It is not witnessed by an independent outside party, and if the operator's key
// were stolen, false checkpoints could be signed.

const DAILY_CAP = 20;

function loadKey() {
  const raw = process.env.HOS_SIGNING_KEY;
  if (!raw) return null;
  try {
    const priv = crypto.createPrivateKey({ key: Buffer.from(raw, 'base64'), format: 'der', type: 'pkcs8' });
    const der = crypto.createPublicKey(priv).export({ type: 'spki', format: 'der' });
    return { priv: priv, publicKey: der.toString('base64'), keyId: crypto.createHash('sha256').update(der).digest('hex').slice(0, 16) };
  } catch (e) { return null; }
}

exports.handler = api(async function (ctx) {
  const key = loadKey();
  if (!key) throw new ApiError(503, 'not_configured', 'Signed checkpoints are not switched on for this deployment. The operator needs to set a signing key.');
  const action = ctx.body.action || 'create';
  if (action === 'public') return json(200, { publicKey: key.publicKey, keyId: key.keyId, algorithm: 'Ed25519' });
  if (action !== 'create') throw new ApiError(400, 'bad_action', 'Unknown action.');
  const sb = ctx.supabase, uid = ctx.user.id;

  const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
  const cnt = await sb.from('ledger_checkpoints').select('id', { count: 'exact', head: true }).eq('user_id', uid).gte('created_at', dayStart.toISOString());
  if (cnt.error) { log('error', 'checkpoint_table_unreadable', { code: cnt.error.code }); throw new ApiError(503, 'not_configured', 'Checkpoint tables are not installed yet. Run supabase/hardening.sql.'); }
  if ((cnt.count || 0) >= DAILY_CAP) throw new ApiError(429, 'checkpoint_cap', 'Daily checkpoint limit reached (' + DAILY_CAP + '). Try again tomorrow.');

  const led = await sb.from('permission_ledger').select('hash, created_at').eq('user_id', uid).order('created_at', { ascending: true });
  if (led.error) throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.');
  const rows = (led.data || []).filter(function (r) { return r.hash; });
  if (!rows.length) throw new ApiError(409, 'empty_ledger', 'There is nothing to sign yet. Approve or deny something first.');

  const signedAt = new Date().toISOString();
  const payload = JSON.stringify({ v: 1, user_id: uid, entry_count: rows.length, head_hash: rows[rows.length - 1].hash, signed_at: signedAt });
  const signature = crypto.sign(null, Buffer.from(payload, 'utf8'), key.priv).toString('base64');
  const ins = await sb.from('ledger_checkpoints').insert({ user_id: uid, entry_count: rows.length, head_hash: rows[rows.length - 1].hash, payload: payload, signature: signature, key_id: key.keyId }).select('id').single();
  if (ins.error) { log('error', 'checkpoint_insert_failed', { code: ins.error.code }); throw new ApiError(503, 'unavailable', 'The service is temporarily unavailable.'); }
  return json(200, { id: ins.data.id, payload: payload, signature: signature, keyId: key.keyId, publicKey: key.publicKey, entryCount: rows.length });
}, { maxBody: 600 });

exports.loadKey = loadKey;
