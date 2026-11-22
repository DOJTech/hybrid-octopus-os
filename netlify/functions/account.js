const { api, json, ApiError, log, shortUser } = require('./_common');

// Self service data rights (GDPR / NDPR style):
//   {action:"export"}                      -> everything stored about the caller, as JSON
//   {action:"delete", confirm:"DELETE"}    -> permanently erase all of it, then the login itself
// Runs with the service role but ONLY ever touches rows belonging to the
// authenticated caller.

async function must(promise, label) {
  const res = await promise;
  if (res.error) {
    log('error', 'account_step_failed', { step: label, code: res.error.code || null });
    throw new ApiError(503, 'unavailable', 'We could not complete that request. Nothing further was changed. Please try again or contact support.');
  }
  return res.data;
}

exports.handler = api(async function (ctx) {
  const sb = ctx.supabase;
  const id = ctx.user.id;
  const email = ctx.user.email || '';

  if (ctx.body.action === 'export') {
    const out = {
      exportedAt: new Date().toISOString(),
      account: { id: id, email: email, createdAt: ctx.user.created_at },
      intentions: await must(sb.from('intentions').select('*').eq('user_id', id).order('created_at'), 'export_intentions'),
      permissionLedger: await must(sb.from('permission_ledger').select('*').eq('user_id', id).order('created_at'), 'export_ledger'),
      memory: await must(sb.from('memory_items').select('*').eq('user_id', id).order('created_at'), 'export_memory'),
      goals: await must(sb.from('goals').select('*').eq('user_id', id).order('created_at'), 'export_goals').catch(function () { return []; }),
      sharedLinks: await must(sb.from('case_shares').select('id, intention_id, title, created_at, expires_at, revoked_at, views').eq('user_id', id).order('created_at'), 'export_shares').catch(function () { return []; }),
      teamMemberships: await must(sb.from('team_members').select('*').eq('user_id', id), 'export_team_members'),
      teamsOwned: await must(sb.from('teams').select('*').eq('owner_id', id), 'export_teams'),
      serverEvents: await must(sb.from('intention_events').select('intention_id, kind, ok, detail, created_at').eq('user_id', id).order('created_at'), 'export_events').catch(function () { return []; }),
      securityEvents: await must(sb.from('security_events').select('id, scenario, title, simulated, status, analysis, created_at').eq('user_id', id).order('created_at'), 'export_secevents').catch(function () { return []; }),
      sandboxControls: await must(sb.from('sandbox_controls').select('event_id, action, target, state, applied_at, verified_at, evidence_hash').eq('user_id', id).order('applied_at'), 'export_controls').catch(function () { return []; }),
      toolRuns: await must(sb.from('tool_runs').select('intention_id, tool, target, status, content_hash, created_at').eq('user_id', id).order('created_at'), 'export_tool_runs').catch(function () { return []; }),
      emailsSent: await must(sb.from('email_dispatches').select('recipient, subject, status, created_at').eq('user_id', id).order('created_at'), 'export_emails').catch(function () { return []; }),
    };
    log('info', 'account_export', { u: shortUser(id) });
    return json(200, out);
  }

  if (ctx.body.action === 'delete') {
    if (ctx.body.confirm !== 'DELETE') throw new ApiError(400, 'confirm_required', 'Type DELETE to confirm.');
    // Teams this user owns: detach other people's rows, then remove the team (members cascade).
    const owned = await must(sb.from('teams').select('id').eq('owner_id', id), 'find_owned_teams');
    const ownedIds = (owned || []).map(function (t) { return t.id; });
    if (ownedIds.length) {
      await must(sb.from('permission_ledger').update({ team_id: null }).in('team_id', ownedIds), 'detach_ledger');
      await must(sb.from('intentions').update({ team_id: null }).in('team_id', ownedIds), 'detach_intentions');
      await must(sb.from('teams').delete().in('id', ownedIds), 'delete_teams');
    }
    await must(sb.from('team_members').delete().eq('user_id', id), 'delete_memberships');
    if (email) await must(sb.from('team_members').delete().eq('email', email.toLowerCase()), 'delete_invites');
    await must(sb.from('case_shares').delete().eq('user_id', id), 'delete_shares').catch(function () { return null; });
    await must(sb.from('sandbox_controls').delete().eq('user_id', id), 'delete_controls').catch(function () { return null; });
    await must(sb.from('security_events').delete().eq('user_id', id), 'delete_secevents').catch(function () { return null; });
    await must(sb.from('tool_runs').delete().eq('user_id', id), 'delete_tool_runs').catch(function () { return null; });
    await must(sb.from('intention_events').delete().eq('user_id', id), 'delete_events').catch(function () { return null; });
    await must(sb.from('email_dispatches').delete().eq('user_id', id), 'delete_dispatches').catch(function () { return null; });
    await must(sb.from('permission_ledger').delete().eq('user_id', id), 'delete_ledger');
    await must(sb.from('memory_items').delete().eq('user_id', id), 'delete_memory');
    await must(sb.from('goals').delete().eq('user_id', id), 'delete_goals').catch(function () { return null; });
    await must(sb.from('intentions').delete().eq('user_id', id), 'delete_intentions');
    await must(sb.from('api_usage').delete().eq('user_id', id), 'delete_usage');
    const del = await sb.auth.admin.deleteUser(id);
    if (del.error) {
      log('error', 'account_delete_user_failed', { u: shortUser(id), detail: String(del.error.message || '').slice(0, 160) });
      throw new ApiError(503, 'unavailable', 'Your data was erased, but removing the login itself failed. Please contact support to finish.');
    }
    log('info', 'account_deleted', { u: shortUser(id) });
    return json(200, { deleted: true });
  }

  throw new ApiError(400, 'bad_action', 'Unknown action.');
}, { rateLimit: false, maxBody: 1000 });
