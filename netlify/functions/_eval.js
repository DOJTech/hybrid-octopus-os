'use strict';
// Output evaluation, done by code and not by a model.
// It measures how complete and usable an answer is against the shape the product
// promises for that task. It does NOT judge whether the content is true; truth
// is handled separately (research quotes are verified against the source page).
// Each check is named, so a person can see exactly why a score is what it is.

const SHAPES = {
  understand:  { text: ['objective', 'outcome'], lists: [['understood', 2], ['unknown', 3], ['questions', 2], ['constraints', 2], ['tasks', 3], ['nextSteps', 2]] },
  recommend:   { text: ['headline'], lists: [['reasoning', 3], ['evidence', 1], ['risks', 2], ['alternatives', 2], ['missingInfo', 1], ['verifyBefore', 1]] },
  consequence: { text: [], lists: [['risks', 1]] },
  vision:      { text: ['summary'], lists: [['cautions', 1]] },
  code:        { text: ['summary'], lists: [['issues', 1], ['questions', 1]] },
  compare:     { text: [], lists: [] },
  outcome:     { text: [], lists: [] },
  learn:       { text: [], lists: [] },
};

function nonEmpty(v) { return typeof v === 'string' && v.trim().length > 0; }
function countItems(v) { return Array.isArray(v) ? v.filter(nonEmpty).length : 0; }

function evaluate(task, data) {
  const shape = SHAPES[task];
  if (!shape || !data || typeof data !== 'object') return null;
  const checks = [];
  shape.text.forEach(function (k) { checks.push({ name: k, ok: nonEmpty(data[k]), need: 'present' }); });
  shape.lists.forEach(function (p) { const n = countItems(data[p[0]]); checks.push({ name: p[0], ok: n >= p[1], need: 'at least ' + p[1], found: n }); });
  if (!checks.length) return null;
  const passed = checks.filter(function (c) { return c.ok; }).length;
  const dup = (function () {
    const seen = {}; let d = 0;
    ['reasoning', 'risks', 'alternatives'].forEach(function (k) {
      (Array.isArray(data[k]) ? data[k] : []).forEach(function (x) { if (!nonEmpty(x)) return; const key = k + '|' + x.trim().toLowerCase(); if (seen[key]) d++; seen[key] = 1; });
    });
    return d;
  })();
  checks.push({ name: 'no repeated points', ok: dup === 0, need: 'none repeated', found: dup });
  const passed2 = checks.filter(function (c) { return c.ok; }).length;
  return { kind: 'completeness', score: Math.round(100 * passed2 / checks.length), passed: passed2, total: checks.length, checks: checks, note: 'Measured by code: is the answer complete and non-repetitive. It does not prove the content is true.' };
}

module.exports = { evaluate };
