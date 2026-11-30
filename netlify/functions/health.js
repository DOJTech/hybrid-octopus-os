const { getSupabaseAdmin, json } = require('./_common');

// Public uptime probe for monitors (UptimeRobot, Better Stack, etc.).
//   /.netlify/functions/health          -> {ok:true}
//   /.netlify/functions/health?deep=1   -> also checks the database answers
// Never reveals configuration, keys or error text.
let deepCache = null;   // the database probe is remembered for 15 seconds so the public endpoint cannot be used to hammer the database
exports.handler = async function (event) {
  const out = { ok: true, service: 'hybrid-octopus-os', time: new Date().toISOString() };
  if (event.queryStringParameters && event.queryStringParameters.deep) {
    if (deepCache && Date.now() - deepCache.at < 15000) { out.database = deepCache.db; out.ok = deepCache.db; return json(out.ok ? 200 : 503, out); }
    try {
      const { error } = await getSupabaseAdmin().from('api_usage').select('id', { head: true, count: 'exact' }).limit(1);
      out.database = !error;
      if (error) out.ok = false;
    } catch (e) { out.database = false; out.ok = false; }
    deepCache = { at: Date.now(), db: out.database };
  }
  return json(out.ok ? 200 : 503, out);
};
