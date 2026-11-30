'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluate } = require('../netlify/functions/_eval');

test('complete recommendation scores 100 and names every check', function () {
  const r = evaluate('recommend', { headline: 'Do X', reasoning: ['a', 'b', 'c'], evidence: ['e'], risks: ['r1', 'r2'], alternatives: ['a1', 'a2'], missingInfo: ['m'], verifyBefore: ['v'] });
  assert.equal(r.score, 100); assert.equal(r.passed, r.total);
  assert.ok(r.checks.every(function (c) { return c.name; }));
});
test('thin answer loses points and says which parts are short', function () {
  const r = evaluate('recommend', { headline: 'Do X', reasoning: ['a'], risks: [], alternatives: ['a1'] });
  assert.ok(r.score < 60);
  const short = r.checks.filter(function (c) { return !c.ok; }).map(function (c) { return c.name; });
  assert.ok(short.includes('reasoning') && short.includes('risks') && short.includes('verifyBefore'));
});
test('blank strings and repeated points do not count', function () {
  const r = evaluate('recommend', { headline: '  ', reasoning: ['same', 'same', ' '], evidence: [''], risks: ['x', 'x'], alternatives: [], missingInfo: [], verifyBefore: [] });
  assert.ok(r.score <= 25);
  assert.equal(r.checks.find(function (c) { return c.name === 'no repeated points'; }).ok, false);
});
test('understanding is measured against its own shape', function () {
  const r = evaluate('understand', { objective: 'o', outcome: 'o', understood: ['a', 'b'], unknown: ['1', '2', '3'], questions: ['q1', 'q2'], constraints: ['c1', 'c2'], tasks: ['t1', 't2', 't3'], nextSteps: ['n1', 'n2'] });
  assert.equal(r.score, 100);
});
test('unknown task or bad input gives no score instead of a made-up one', function () {
  assert.equal(evaluate('nope', {}), null); assert.equal(evaluate('recommend', null), null);
});
test('the note says it is a completeness measure, not a truth check', function () {
  assert.match(evaluate('recommend', { headline: 'x' }).note, /does not prove/);
});
