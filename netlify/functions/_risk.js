'use strict';
// Risk level, decided by code from the person's own words. It is deliberately simple and cautious:
// wording that suggests money moving, deleting, publishing, sending or shutting things down counts
// as high. The AI cannot lower it, and a person cannot change it by editing a saved record,
// because it is recomputed from the case text whenever it matters.
const HIGH = /\b(delete|erase|remove all|send|email|e-?mail|pay|payment|transfer|publish|deploy|production|wire|fire|terminate|shutdown|shut down|block|disable|revoke access|refund|invoice)\b/i;
function classifyRisk(text) {
  const t = String(text || '');
  if (HIGH.test(t)) return 'high';
  return t.length > 120 ? 'medium' : 'low';
}
module.exports = { classifyRisk };
