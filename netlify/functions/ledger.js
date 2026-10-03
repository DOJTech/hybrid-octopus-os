const crypto = require('crypto');
const { requireUser, getSupabaseAdmin, json } = require('./_common');

// Every permission event is chained to the one before it for this user:
// hash = sha256(this row's fields + the previous row's hash). Change or
// delete a single old row and every hash after it stops matching, which is
// exactly what /verifyLedger on the frontend checks for. This only works
// because writes happen here, server-side with the service-role key, not
// directly from the browser — see schema note in supabase/ledger_hash.sql.

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  const auth = await requireUser(event);
  if (auth.error) return json(401, { error: auth.error });

  let body;
  try { body = JSON.parse(event.body); } catch (e) { return json(400, { error: 'bad_json' }); }
  const { intentionId, action, stage, permission } = body;
  if (!action || ['granted', 'denied', 'revoked'].indexOf(action) === -1) {
    return json(400, { error: 'bad_action' });
  }

  const supabase = getSupabaseAdmin();
  let teamId = null;

  // Authorization: must be the intention's own creator, OR an owner/approver
  // on the team it belongs to, if any. Checked here server-side rather than
  // trusted to RLS alone, since this is the actual approval gate.
  if (intentionId) {
    const { data: intentionRow, error: intErr } = await supabase
      .from('intentions').select('user_id, team_id').eq('id', intentionId).maybeSingle();
    if (intErr) return json(502, { error: 'intention_lookup_failed', message: intErr.message });
    if (intentionRow) {
      teamId = intentionRow.team_id || null;
      const isOwner = intentionRow.user_id === auth.user.id;
      let isTeamApprover = false;
      if (!isOwner && intentionRow.team_id) {
        const { data: member } = await supabase
          .from('team_members').select('role')
          .eq('team_id', intentionRow.team_id).eq('user_id', auth.user.id).maybeSingle();
        isTeamApprover = !!member && (member.role === 'owner' || member.role === 'approver');
      }
      if (!isOwner && !isTeamApprover) {
        return json(403, { error: 'not_authorized', message: 'You are not authorized to act on this intention.' });
      }
    }
  }

  const { data: last, error: lastErr } = await supabase
    .from('permission_ledger')
    .select('hash')
    .eq('user_id', auth.user.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastErr) return json(502, { error: 'ledger_read_failed', message: lastErr.message });

  const prevHash = (last && last.hash) || 'genesis';
  const createdAt = new Date().toISOString();
  const row = {
    user_id: auth.user.id,
    intention_id: intentionId || null,
    action: action,
    stage: stage || '',
    permission: permission || '',
    created_at: createdAt,
    prev_hash: prevHash,
  };
  const hash = crypto.createHash('sha256').update(JSON.stringify(row)).digest('hex');

  const { error: insErr } = await supabase.from('permission_ledger').insert(
    Object.assign({}, row, { hash: hash, team_id: teamId })
  );
  if (insErr) return json(502, { error: 'ledger_write_failed', message: insErr.message });

  return json(200, { hash: hash, prevHash: prevHash });
};
