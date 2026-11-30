'use strict';
// Expense intelligence: organise expense rows, compare two periods and flag unusual changes.
// Founder - Anurag Yadav. Partner and Builder - Dolapo Oyatomi.
// Every number here is computed by code from the rows the person supplied. Nothing is estimated by a model.
// The rules are plain and are returned with every flag so the person can see why it was raised.

const MAX_ROWS = 2000, MAX_CHARS = 200000;
const RULES = {
  categoryChangePct: 25,        // a category is "unusual" if it moved by at least this percent
  categoryChangeShareOfTotal: 3, // and by at least this percent of the earlier period's total spend
  newVendorShareOfTotal: 2,      // a vendor absent before is unusual if it is at least this percent of the earlier total
  duplicateWindowDays: 7,        // same vendor and amount within this many days is a possible duplicate
};

function splitLine(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out.map(function (x) { return x.trim(); });
}

// Returns { rows, problems }. Rows: { line, date (YYYY-MM-DD), vendor, category, amount, note }.
function parseCsv(text) {
  const problems = [];
  const src = String(text || '');
  if (!src.trim()) return { rows: [], problems: ['No data was provided.'] };
  if (src.length > MAX_CHARS) return { rows: [], problems: ['The data is too large (limit ' + MAX_CHARS + ' characters).'] };
  const lines = src.replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); });
  const head = splitLine(lines[0]).map(function (h) { return h.toLowerCase(); });
  const idx = function (names) { for (let i = 0; i < names.length; i++) { const k = head.indexOf(names[i]); if (k >= 0) return k; } return -1; };
  const cDate = idx(['date']), cVendor = idx(['vendor', 'supplier', 'payee']), cCat = idx(['category']), cAmt = idx(['amount', 'total']), cNote = idx(['note', 'description', 'memo']);
  if (cDate < 0 || cVendor < 0 || cCat < 0 || cAmt < 0) return { rows: [], problems: ['The first line must name the columns: date, vendor, category, amount (note is optional).'] };
  if (lines.length - 1 > MAX_ROWS) problems.push('Only the first ' + MAX_ROWS + ' rows were read.');
  const rows = [];
  lines.slice(1, MAX_ROWS + 1).forEach(function (l, k) {
    const c = splitLine(l), line = k + 2;
    const d = c[cDate] || '', amt = Number(String(c[cAmt] || '').replace(/[,\s]/g, '').replace(/^[^\d.-]+/, ''));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d))) { problems.push('Line ' + line + ': date "' + d.slice(0, 20) + '" is not YYYY-MM-DD, skipped.'); return; }
    if (!isFinite(amt) || amt <= 0) { problems.push('Line ' + line + ': amount "' + String(c[cAmt] || '').slice(0, 20) + '" is not a positive number, skipped.'); return; }
    const vendor = (c[cVendor] || '').slice(0, 80), category = (c[cCat] || '').slice(0, 60);
    if (!vendor || !category) { problems.push('Line ' + line + ': vendor or category is empty, skipped.'); return; }
    rows.push({ line: line, date: d, vendor: vendor, category: category, amount: Math.round(amt * 100) / 100, note: cNote >= 0 ? (c[cNote] || '').slice(0, 120) : '' });
  });
  return { rows: rows, problems: problems.slice(0, 30) };
}

const r2 = function (n) { return Math.round(n * 100) / 100; };
function inPeriod(row, p) { return row.date >= p.from && row.date <= p.to; }
function sum(rows) { return r2(rows.reduce(function (s, r) { return s + r.amount; }, 0)); }
function groupBy(rows, key) { const m = {}; rows.forEach(function (r) { (m[r[key]] = m[r[key]] || []).push(r); }); return m; }

function analyse(rows, A, B) {
  const a = rows.filter(function (r) { return inPeriod(r, A); }), b = rows.filter(function (r) { return inPeriod(r, B); });
  const totalA = sum(a), totalB = sum(b);
  const missing = [], assumptions = ['All amounts are in one currency; none was converted.', 'Each row is one payment actually made in that period.', 'The two periods are the same length. Differences in length would change the comparison.'];
  if (!a.length) missing.push('No rows fall in the earlier period (' + A.from + ' to ' + A.to + ').');
  if (!b.length) missing.push('No rows fall in the later period (' + B.from + ' to ' + B.to + ').');
  const daysOf = function (p) { return Math.round((Date.parse(p.to) - Date.parse(p.from)) / 86400000) + 1; };
  const lenA = daysOf(A), lenB = daysOf(B);
  const contradictions = [];
  if (Math.abs(lenA - lenB) > 7) contradictions.push('The periods differ in length (' + lenA + ' vs ' + lenB + ' days), so totals are not directly comparable.');
  const ga = groupBy(a, 'category'), gb = groupBy(b, 'category');
  const cats = Array.from(new Set(Object.keys(ga).concat(Object.keys(gb))));
  const byCategory = cats.map(function (c) {
    const x = sum(ga[c] || []), y = sum(gb[c] || []), delta = r2(y - x);
    const pct = x > 0 ? r2((delta / x) * 100) : null;
    return { category: c, before: x, after: y, change: delta, changePct: pct, newCategory: x === 0 };
  }).sort(function (p, q) { return q.change - p.change; });
  const flags = []; let n = 0;
  const flag = function (o) { n++; flags.push(Object.assign({ id: 'F' + n }, o)); return o; };
  byCategory.forEach(function (c) {
    const share = totalA > 0 ? (Math.abs(c.change) / totalA) * 100 : 0;
    const big = c.newCategory ? c.after > 0 && share >= RULES.categoryChangeShareOfTotal : (Math.abs(c.changePct) >= RULES.categoryChangePct && share >= RULES.categoryChangeShareOfTotal);
    if (big && c.change !== 0) {
      const ev = (c.change > 0 ? (gb[c.category] || []) : (ga[c.category] || [])).slice().sort(function (p, q) { return q.amount - p.amount; }).slice(0, 5).map(function (r) { return r.line; });
      flag({ type: c.change > 0 ? 'category_increase' : 'category_decrease', category: c.category, change: c.change, changePct: c.changePct,
        why: c.category + (c.newCategory ? ' is new in the later period' : ' moved ' + (c.changePct > 0 ? '+' : '') + c.changePct + '%') + ' (' + (c.change > 0 ? '+' : '') + c.change + '), which is ' + r2(share) + '% of the earlier period\'s total. Rule: at least ' + RULES.categoryChangePct + '% and ' + RULES.categoryChangeShareOfTotal + '% of the earlier total.', evidenceLines: ev });
    }
  });
  const va = groupBy(a, 'vendor'), vb = groupBy(b, 'vendor');
  Object.keys(vb).forEach(function (v) {
    if (va[v]) return;
    const t = sum(vb[v]); const share = totalA > 0 ? (t / totalA) * 100 : 0;
    if (share >= RULES.newVendorShareOfTotal) flag({ type: 'new_vendor', vendor: v, amount: t, why: v + ' did not appear in the earlier period and now totals ' + t + ' (' + r2(share) + '% of the earlier total). Rule: at least ' + RULES.newVendorShareOfTotal + '%.', evidenceLines: vb[v].map(function (r) { return r.line; }).slice(0, 5) });
  });
  Object.keys(va).forEach(function (v) {
    if (!vb[v]) return;
    const x = sum(va[v]), y = sum(vb[v]); const share = totalA > 0 ? ((y - x) / totalA) * 100 : 0;
    if (x > 0 && (y - x) / x >= 0.4 && share >= RULES.categoryChangeShareOfTotal) flag({ type: 'vendor_increase', vendor: v, change: r2(y - x), changePct: r2(((y - x) / x) * 100), why: v + ' rose from ' + x + ' to ' + y + ' (+' + r2(((y - x) / x) * 100) + '%). Rule: at least +40% and ' + RULES.categoryChangeShareOfTotal + '% of the earlier total.', evidenceLines: vb[v].slice().sort(function (p, q) { return q.amount - p.amount; }).slice(0, 5).map(function (r) { return r.line; }) });
  });
  // possible duplicate payments, in either period
  const seen = {};
  a.concat(b).slice().sort(function (p, q) { return p.date < q.date ? -1 : 1; }).forEach(function (r) {
    const k = r.vendor + '|' + r.amount; const prev = seen[k];
    if (prev && Math.abs(Date.parse(r.date) - Date.parse(prev.date)) / 86400000 <= RULES.duplicateWindowDays) flag({ type: 'possible_duplicate', vendor: r.vendor, amount: r.amount, why: 'Two payments of ' + r.amount + ' to ' + r.vendor + ' within ' + RULES.duplicateWindowDays + ' days (lines ' + prev.line + ' and ' + r.line + '). This may be a duplicate or two real purchases.', evidenceLines: [prev.line, r.line] });
    seen[k] = r;
  });
  const lineMap = {}; rows.forEach(function (r) { lineMap[r.line] = r; });
  flags.forEach(function (f) { f.evidence = f.evidenceLines.map(function (l) { return lineMap[l]; }).filter(Boolean); });
  const increase = r2(totalB - totalA);
  const explained = r2(flags.filter(function (f) { return f.type === 'category_increase'; }).reduce(function (s, f) { return s + f.change; }, 0));
  return { periodA: Object.assign({ days: lenA }, A), periodB: Object.assign({ days: lenB }, B), rowsA: a.length, rowsB: b.length, totalA: totalA, totalB: totalB, change: increase, changePct: totalA > 0 ? r2((increase / totalA) * 100) : null,
    byCategory: byCategory, flags: flags, flaggedIncreaseTotal: explained, missing: missing, assumptions: assumptions, contradictions: contradictions, rules: RULES };
}

// Options with estimates computed from the flagged rows. They are hypotheticals, labelled as such.
function options(an) {
  const incs = an.flags.filter(function (f) { return f.type === 'category_increase'; });
  const top = incs.slice().sort(function (p, q) { return q.change - p.change; })[0];
  const out = [];
  if (top) {
    const half = r2(top.change / 2), all = r2(top.change);
    out.push({ name: 'Option A: review and renegotiate "' + top.category + '"', estimate: 'If half of the increase in ' + top.category + ' were reversed, the saving would be about ' + half + ' per period.', basis: 'Half of the +' + top.change + ' computed for ' + top.category + '.', hypothetical: true, pros: ['Targets the largest computed increase.', 'Does not cut other activity.'], cons: ['Needs a conversation with the vendor or team.', 'Part of the increase may be real growth.'], unknowns: ['Why the category rose is not known from the data.'] });
    out.push({ name: 'Option B: set a spending cap on "' + top.category + '"', estimate: 'Returning ' + top.category + ' to its earlier level would save up to ' + all + ' per period.', basis: 'The full +' + top.change + ' computed for ' + top.category + '.', hypothetical: true, pros: ['Simple to apply and to check next period.'], cons: ['May block spending that was needed.', 'Does not explain the cause.'], unknowns: ['Whether the earlier level is still enough.'] });
  }
  const dup = an.flags.filter(function (f) { return f.type === 'possible_duplicate'; });
  if (dup.length) out.push({ name: 'Option C: check the possible duplicate payments', estimate: 'If all ' + dup.length + ' flagged pair(s) were real duplicates, the recoverable amount would be ' + r2(dup.reduce(function (s, f) { return s + f.amount; }, 0)) + '.', basis: 'The amounts of the flagged payments.', hypothetical: true, pros: ['Cheap to check.'], cons: ['Some pairs may be two real purchases.'], unknowns: ['Which pairs are true duplicates.'] });
  return out;
}

// Fictional data. Two quarters, with planted and obvious changes so the output can be checked by hand.
function sampleCsv() {
  const rows = [
    ['2026-04-03', 'Lagos Office Rentals', 'Rent', 900000, 'Office rent April'], ['2026-05-03', 'Lagos Office Rentals', 'Rent', 900000, 'Office rent May'], ['2026-06-03', 'Lagos Office Rentals', 'Rent', 900000, 'Office rent June'],
    ['2026-04-10', 'Northgate Staffing', 'Salaries', 1400000, 'April payroll'], ['2026-05-10', 'Northgate Staffing', 'Salaries', 1400000, 'May payroll'], ['2026-06-10', 'Northgate Staffing', 'Salaries', 1400000, 'June payroll'],
    ['2026-04-15', 'CloudHost Africa', 'Software', 180000, 'Hosting'], ['2026-05-15', 'CloudHost Africa', 'Software', 180000, 'Hosting'], ['2026-06-15', 'CloudHost Africa', 'Software', 180000, 'Hosting'],
    ['2026-04-20', 'FastFuel Logistics', 'Delivery', 320000, 'Deliveries April'], ['2026-05-20', 'FastFuel Logistics', 'Delivery', 330000, 'Deliveries May'], ['2026-06-20', 'FastFuel Logistics', 'Delivery', 310000, 'Deliveries June'],
    ['2026-04-22', 'BrightAds', 'Marketing', 150000, 'Social ads'], ['2026-05-22', 'BrightAds', 'Marketing', 140000, 'Social ads'], ['2026-06-22', 'BrightAds', 'Marketing', 160000, 'Social ads'],
    ['2026-04-25', 'PowerGrid Utilities', 'Utilities', 210000, 'Electricity'], ['2026-05-25', 'PowerGrid Utilities', 'Utilities', 205000, 'Electricity'], ['2026-06-25', 'PowerGrid Utilities', 'Utilities', 215000, 'Electricity'],
    ['2026-07-03', 'Lagos Office Rentals', 'Rent', 900000, 'Office rent July'], ['2026-08-03', 'Lagos Office Rentals', 'Rent', 900000, 'Office rent August'], ['2026-09-03', 'Lagos Office Rentals', 'Rent', 900000, 'Office rent September'],
    ['2026-07-10', 'Northgate Staffing', 'Salaries', 1400000, 'July payroll'], ['2026-08-10', 'Northgate Staffing', 'Salaries', 1400000, 'August payroll'], ['2026-09-10', 'Northgate Staffing', 'Salaries', 1400000, 'September payroll'],
    ['2026-07-15', 'CloudHost Africa', 'Software', 180000, 'Hosting'], ['2026-08-15', 'CloudHost Africa', 'Software', 180000, 'Hosting'], ['2026-09-15', 'CloudHost Africa', 'Software', 180000, 'Hosting'],
    ['2026-07-18', 'DataSuite Pro', 'Software', 260000, 'New analytics licence'], ['2026-08-18', 'DataSuite Pro', 'Software', 260000, 'New analytics licence'], ['2026-09-18', 'DataSuite Pro', 'Software', 260000, 'New analytics licence'],
    ['2026-07-20', 'FastFuel Logistics', 'Delivery', 450000, 'Deliveries July'], ['2026-08-20', 'FastFuel Logistics', 'Delivery', 520000, 'Deliveries August'], ['2026-09-20', 'FastFuel Logistics', 'Delivery', 540000, 'Deliveries September'],
    ['2026-07-22', 'BrightAds', 'Marketing', 150000, 'Social ads'], ['2026-08-22', 'BrightAds', 'Marketing', 150000, 'Social ads'], ['2026-09-22', 'BrightAds', 'Marketing', 155000, 'Social ads'],
    ['2026-07-25', 'PowerGrid Utilities', 'Utilities', 215000, 'Electricity'], ['2026-08-25', 'PowerGrid Utilities', 'Utilities', 220000, 'Electricity'], ['2026-09-25', 'PowerGrid Utilities', 'Utilities', 218000, 'Electricity'],
    ['2026-08-28', 'QuickRepairs', 'Maintenance', 95000, 'Generator repair'], ['2026-08-30', 'QuickRepairs', 'Maintenance', 95000, 'Generator repair'],
  ];
  return 'date,vendor,category,amount,note\n' + rows.map(function (r) { return r.join(','); }).join('\n') + '\n';
}
const SAMPLE_PERIODS = { A: { label: 'Q2 2026', from: '2026-04-01', to: '2026-06-30' }, B: { label: 'Q3 2026', from: '2026-07-01', to: '2026-09-30' } };

module.exports = { parseCsv, analyse, options, sampleCsv, SAMPLE_PERIODS, RULES };
