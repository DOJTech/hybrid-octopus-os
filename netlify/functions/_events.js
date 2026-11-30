'use strict';
// Server-recorded events. These are things the SERVER observed (a model
// answered, a tool ran, a permission check passed or failed). The browser can
// read them but can never write them, so the run report cannot be faked from
// the page. Recording is best effort: a failure here never blocks the work.
const { log } = require('./_common');

const KINDS = ['understand', 'recommend', 'execute', 'outcome', 'research', 'permission', 'email', 'share', 'memory_check', 'secops', 'connector'];

async function recordEvent(sb, userId, intentionId, kind, ok, detail) {
  try {
    if (!sb || !userId) return false;
    const clean = {};
    Object.keys(detail || {}).slice(0, 12).forEach(function (k) {
      const v = detail[k];
      clean[k] = typeof v === 'string' ? v.slice(0, 300) : (typeof v === 'number' || typeof v === 'boolean' || v === null) ? v : JSON.stringify(v).slice(0, 300);
    });
    const r = await sb.from('intention_events').insert({
      user_id: userId, intention_id: intentionId || null, kind: String(kind).slice(0, 40), ok: !!ok, detail: clean,
    });
    if (r && r.error) { log('warn', 'event_write_failed', { code: r.error.code || null }); return false; }
    return true;
  } catch (e) { log('warn', 'event_write_exception', {}); return false; }
}

module.exports = { recordEvent, KINDS };
