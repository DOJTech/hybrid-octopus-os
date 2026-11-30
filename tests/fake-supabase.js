'use strict';
// A tiny in-memory stand in for the Supabase client, just enough for the
// function tests: select/insert/update/delete with eq, gte, order, limit.
function makeFake(seed) {
  const tables = JSON.parse(JSON.stringify(seed || {}));
  const failures = {}; // 'table.op' -> error object to return
  let idc = 1;
  function from(name) {
    tables[name] = tables[name] || [];
    const st = { op: 'select', filters: [], rows: null, patch: null, order: null, lim: null, head: false, count: false, want: false };
    const run = function () {
      const fk = failures[name + '.' + st.op];
      if (fk) return { data: null, error: fk };
      const match = function (r) { return st.filters.every(function (f) { return f(r); }); };
      if (st.op === 'insert') {
        if (Array.isArray(st.rows)) { st.rows.forEach(function (r) { tables[name].push(Object.assign({ id: 'a-' + (idc++) }, r)); }); return { data: null, error: null }; }
        const uniqs = name === 'email_dispatches' ? ['approval_id'] : name === 'case_shares' ? ['approval_id', 'token_hash'] : name === 'tool_runs' ? ['approval_id'] : (name === 'sandbox_controls' || name === 'connector_dispatches') ? ['approval_id'] : [];
        for (let u = 0; u < uniqs.length; u++) { if (tables[name].some(function (r) { return r[uniqs[u]] === st.rows[uniqs[u]]; })) return { data: null, error: { code: '23505', message: 'duplicate' } }; }
        const row = Object.assign({ id: '00000000-0000-4000-8000-' + String(idc++).padStart(12, '0') }, st.rows);
        tables[name].push(row);
        return { data: st.single ? Object.assign({}, row) : [row], error: null };
      }
      if (st.op === 'update') { tables[name].filter(match).forEach(function (r) { Object.assign(r, st.patch); }); return { data: null, error: null }; }
      if (st.op === 'delete') { tables[name] = tables[name].filter(function (r) { return !match(r); }); return { data: null, error: null }; }
      let rows = tables[name].filter(match);
      if (st.order) rows = rows.slice().sort(function (a, b) { return (a[st.order.c] < b[st.order.c] ? -1 : 1) * (st.order.asc ? 1 : -1); });
      if (st.lim != null) rows = rows.slice(0, st.lim);
      if (st.head) return { data: null, count: rows.length, error: null };
      if (st.cols && st.op === 'select') rows = rows.map(function (r) { const x = {}; st.cols.forEach(function (c) { if (c in r) x[c] = r[c]; }); return x; });
      return { data: st.maybe || st.single ? (rows[0] || null) : rows, error: null };
    };
    const o = {
      select: function (c, opts) { if (st.op === 'select' && typeof c === 'string' && c !== '*' && !(opts && opts.head)) st.cols = c.split(',').map(function (x) { return x.trim(); }); if (opts && opts.head) st.head = true; return o; },
      insert: function (r) { st.op = 'insert'; st.rows = r; return o; },
      update: function (p) { st.op = 'update'; st.patch = p; return o; },
      delete: function () { st.op = 'delete'; return o; },
      eq: function (c, v) { st.filters.push(function (r) { return r[c] === v; }); return o; },
      neq: function (c, v) { st.filters.push(function (r) { return r[c] !== v; }); return o; },
      in: function (c, vs) { st.filters.push(function (r) { return vs.indexOf(r[c]) !== -1; }); return o; },
      gt: function (c, v) { st.filters.push(function (r) { return r[c] > v; }); return o; },
      is: function (c, v) { st.filters.push(function (r) { return v === null ? (r[c] === null || r[c] === undefined) : r[c] === v; }); return o; },
      gte: function (c, v) { st.filters.push(function (r) { return r[c] >= v; }); return o; },
      order: function (c, opts) { st.order = { c: c, asc: !opts || opts.ascending !== false }; return o; },
      limit: function (n) { st.lim = n; return o; },
      maybeSingle: function () { st.maybe = true; return Promise.resolve(run()); },
      single: function () { st.single = true; return Promise.resolve(run()); },
      then: function (a, b) { return Promise.resolve(run()).then(a, b); },
    };
    return o;
  }
  const client = {
    from: from,
    rpc: function (name, args) {
      if (name === 'hos_bump_usage') {
        const t = tables.__usage = tables.__usage || {};
        const k = args.p_user + args.p_day;
        if ((t[k] || 0) >= args.p_limit) return Promise.resolve({ data: [{ allowed: false, used: t[k] }], error: null });
        t[k] = (t[k] || 0) + 1;
        return Promise.resolve({ data: [{ allowed: true, used: t[k] }], error: null });
      }
      if (name === 'hos_bump_ip') {
        const t = tables.__ip = tables.__ip || {};
        const k = args.p_ip + args.p_day;
        if ((t[k] || 0) >= args.p_limit) return Promise.resolve({ data: [{ allowed: false, used: t[k] }], error: null });
        t[k] = (t[k] || 0) + 1;
        return Promise.resolve({ data: [{ allowed: true, used: t[k] }], error: null });
      }
      if (name === 'hos_public_metrics') {
        const T = tables;
        return Promise.resolve({ data: { workspaces: 3, workspaces_anonymous: 2, workspaces_verified: 1, active_7d: 2, active_today: 1, reasoning_calls_total: 10, reasoning_calls_7d: 8, intentions: (T.intentions || []).length, intentions_completed: 0, ledger_entries: (T.permission_ledger || []).length, approvals_granted: 1, denials: 0, goals_saved: (T.goals || []).length, lessons_saved: 0, emails_sent: 0, links_shared: 0, first_activity: '2026-10-01T00:00:00Z' }, error: null });
      }
      if (name === 'hos_model_health') {
        const agg = {};
        (tables.model_stats || []).forEach(function (r) { const a = agg[r.model_id] = agg[r.model_id] || { model_id: r.model_id, attempts: 0, failures: 0, ms: 0, okc: 0 }; a.attempts++; if (!r.ok) a.failures++; else { a.ms += r.ms; a.okc++; } });
        return Promise.resolve({ data: Object.keys(agg).map(function (k) { const a = agg[k]; return { model_id: a.model_id, attempts: a.attempts, failures: a.failures, avg_ms: a.okc ? Math.round(a.ms / a.okc) : 0 }; }), error: null });
      }
      if (name === 'hos_share_view') {
        const row = (tables.case_shares || []).find(function (r) { return r.token_hash === args.p_hash && !r.revoked_at && r.expires_at > new Date().toISOString(); });
        if (!row) return Promise.resolve({ data: [], error: null });
        row.views = (row.views || 0) + 1;
        return Promise.resolve({ data: [{ title: row.title, snapshot: row.snapshot, expires_at: row.expires_at }], error: null });
      }
      return Promise.resolve({ data: null, error: { code: 'PGRST202' } });
    },
    auth: { admin: { deleteUser: function (id) { client.deleted = id; return Promise.resolve({ error: null }); } }, getUser: function (token) { const users = { good: { id: 'user-1', email: 'me@x.com' }, anon: { id: 'anon-1', email: '', is_anonymous: true } }; if (/^mfa/.test(token)) users[token] = { id: 'user-1', email: 'me@x.com', factors: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] }; return Promise.resolve(users[token] ? { data: { user: users[token] }, error: null } : { data: null, error: { message: 'bad' } }); } },
  };
  return { client: client, tables: tables, failures: failures };
}
module.exports = { makeFake };
