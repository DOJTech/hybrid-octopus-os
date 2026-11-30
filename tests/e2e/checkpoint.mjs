import os from 'os'; import path from 'path'; import fs from 'fs'; import crypto from 'crypto';
import { chromium, firefox, webkit } from 'playwright';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'hos-cp-'));
globalThis.window = {}; globalThis.document = { addEventListener() {} };
await import(new URL('../../public/evidence.js', import.meta.url).href);
const E = window.HOS_evidence;
let pass = 0, fail = 0; const ok = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); c ? pass++ : fail++; };
function mk(n) { const rows = []; let prev = 'genesis'; for (let i = 0; i < n; i++) { const r = { user_id: 'u1', intention_id: i % 2 ? 'i1' : null, action: 'granted', stage: 'Approval', permission: 'Approved ' + i, created_at: new Date(1795900000000 + i * 1000).toISOString(), prev_hash: prev }; r.hash = crypto.createHash('sha256').update(JSON.stringify({ user_id: r.user_id, intention_id: r.intention_id, action: r.action, stage: r.stage, permission: r.permission, created_at: r.created_at, prev_hash: r.prev_hash })).digest('hex'); prev = r.hash; rows.push(r); } return rows; }
const kp = crypto.generateKeyPairSync('ed25519'); const pub = kp.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const keyId = crypto.createHash('sha256').update(kp.publicKey.export({ type: 'spki', format: 'der' })).digest('hex').slice(0, 16);
function cp(rows, n, key) { const payload = JSON.stringify({ v: 1, user_id: 'u1', entry_count: n, head_hash: rows[n - 1].hash, signed_at: '2026-11-29T00:00:00.000Z' }); return { payload, signature: crypto.sign(null, Buffer.from(payload), key || kp.privateKey).toString('base64'), key_id: keyId, public_key: pub }; }
const rows = mk(6);
const files = {
  good: E.buildPack(rows, '2026-11-29T00:00:00Z', [cp(rows, 4)]),
  none: E.buildPack(rows, '2026-11-29T00:00:00Z', []),
  forged: E.buildPack(rows, '2026-11-29T00:00:00Z', [cp(rows, 4, crypto.generateKeyPairSync('ed25519').privateKey)]),
  rewritten: E.buildPack(mk(6).map((r, i) => r), '2026-11-29T00:00:00Z', [(() => { const other = mk(6); other[3].hash = 'f'.repeat(64); return cp(other, 4); })()]),
};
for (const k of Object.keys(files)) fs.writeFileSync(path.join(TMP, k + '.html'), files[k]);
const b = await ({ firefox, webkit, chromium }[process.env.PW_BROWSER] || chromium).launch(process.env.PW_BROWSER ? {} : { args: ['--no-sandbox'] }); const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
async function open(n) { await p.goto('file://' + path.join(TMP, n + '.html')); await p.waitForFunction(() => document.getElementById('out').className); await p.waitForTimeout(400); return { out: await p.textContent('#out'), cp: await p.textContent('#cp') }; }
let r = await open('good');
ok('K1 chain verifies', r.out.includes('unbroken chain'));
ok('K2 a real signature over the true head is reported valid and names the key and time', r.cp.includes('valid signature') && r.cp.includes(keyId) && r.cp.includes('first 4 entries'));
r = await open('none'); ok('K3 no checkpoint: says so and does not claim a time', r.cp.includes('No signed checkpoint') && r.cp.includes('does not prove when'));
r = await open('forged'); ok('K4 a signature made with a different key is reported NOT valid', r.cp.includes('NOT valid'));
r = await open('rewritten'); ok('K5 a valid signature over a different history is reported as not matching', r.cp.includes('no longer match'));
await open('good'); await p.click('#tamper'); await p.waitForTimeout(400);
ok('K6 tampering is still caught by the chain', (await p.textContent('#out')).includes('Problem at entry'));
ok('K7 no page errors', errs.length === 0);
await b.close(); console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
