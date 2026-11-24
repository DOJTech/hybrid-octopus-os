'use strict';
// Evidence pack: one self-contained HTML file holding the person's ledger
// entries and a small verifier. It re-computes every SHA-256 hash in the
// opener's own browser with no server, no account and no network. The data
// is only what the person already sees in their Trust ledger.
(function () {
  var VERIFIER = [
    "var D=JSON.parse(document.getElementById('d').textContent);",
    "function hex(b){return Array.from(new Uint8Array(b)).map(function(x){return x.toString(16).padStart(2,'0')}).join('')}",
    "async function sha(s){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))}",
    "async function check(rows){var prev='genesis';for(var i=0;i<rows.length;i++){var r=rows[i];",
    "var p=JSON.stringify({user_id:r.user_id,intention_id:r.intention_id,action:r.action,stage:r.stage,permission:r.permission,created_at:r.created_at,prev_hash:r.prev_hash});",
    "if(r.prev_hash!==prev)return{ok:false,at:i,why:'links to a different earlier entry than the one before it'};",
    "if(await sha(p)!==r.hash)return{ok:false,at:i,why:'content does not match its fingerprint'};prev=r.hash}return{ok:true}}",
    "function show(rows,res){var tb=document.getElementById('rows');tb.textContent='';rows.forEach(function(r,i){var tr=document.createElement('tr');",
    "if(!res.ok&&i===res.at)tr.className='bad';[i+1,r.created_at,r.action,r.stage,r.permission||'',r.hash.slice(0,16)+'…'].forEach(function(v){var td=document.createElement('td');td.textContent=v;tr.appendChild(td)});tb.appendChild(tr)});",
    "var o=document.getElementById('out');o.className=res.ok?'ok':'bad';",
    "o.textContent=res.ok?'Verified in this browser: all '+rows.length+' entries form an unbroken chain. Nothing was changed after it was written.':'Problem at entry '+(res.at+1)+': '+res.why+'.'}",
    "async function run(rows){show(rows,await check(rows))}",
    "document.getElementById('go').onclick=function(){run(D.entries)};",
    "document.getElementById('tamper').onclick=function(){var c=JSON.parse(JSON.stringify(D.entries));var k=Math.floor(c.length/2);c[k].action=c[k].action==='granted'?'denied':'granted';run(c)};",
    "run(D.entries);"
  ].join('\n');

  function entryOf(r) {
    return { user_id: r.user_id, intention_id: r.intention_id, action: r.action, stage: r.stage, permission: r.permission,
      created_at: new Date(r.created_at).toISOString(), prev_hash: r.prev_hash, hash: r.hash };
  }

  function buildPack(rows, now) {
    var entries = rows.filter(function (r) { return r.hash; }).map(entryOf);
    var data = JSON.stringify({ type: 'hybrid-octopus-evidence-pack', version: 1, issuedAt: now, entries: entries })
      .replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    var css = 'body{font:15px/1.55 system-ui,sans-serif;background:#050E15;color:#E7F1F0;margin:0;padding:24px;max-width:960px;margin:auto}h1{font-size:1.4rem}' +
      '.box{border:1px solid #1d3340;border-radius:10px;padding:14px;margin:14px 0;background:#0A1822}.ok{color:#4BD9BC}.bad{color:#FF8A7A}' +
      'table{border-collapse:collapse;width:100%;font-size:.8rem}td,th{border-bottom:1px solid #1d3340;padding:6px;text-align:left;vertical-align:top;word-break:break-word}tr.bad td{background:#3a1a1a}' +
      'button{background:#4BD9BC;color:#04120f;border:0;border-radius:8px;padding:9px 14px;font-weight:600;margin:4px 6px 4px 0;cursor:pointer}button.g{background:#16303d;color:#E7F1F0}.meta{color:#9fb6b8;font-size:.85rem}';
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Hybrid Octopus OS evidence pack</title><style>' + css + '</style></head><body>' +
      '<h1>Hybrid Octopus OS evidence pack</h1><p class="meta">Issued ' + now.replace(/[<>&]/g, '') + '. Contains ' + entries.length + ' ledger entries. This page checks them on your own device. It needs no account and no internet.</p>' +
      '<div class="box"><div id="out" role="status">Checking…</div><button id="go">Verify again</button><button id="tamper" class="g">Show what tampering looks like</button>' +
      '<p class="meta">The second button changes one entry in memory only, then re-checks, so you can see the chain catch it. Your file is not changed.</p></div>' +
      '<div class="box"><table><thead><tr><th>#</th><th>Time (UTC)</th><th>Action</th><th>Stage</th><th>Wording approved</th><th>Fingerprint</th></tr></thead><tbody id="rows"></tbody></table></div>' +
      '<div class="box meta"><b>What this proves:</b> these entries are in the order written and none was edited, removed from the middle or inserted afterwards. Each entry\'s SHA-256 fingerprint covers its own content and the fingerprint of the entry before it.<br><b>What it does not prove:</b> that the person told the truth, that the action later succeeded, or that nothing newer was removed from the end. For the end of the chain, compare against a saved ledger receipt.</div>' +
      '<script type="application/json" id="d">' + data + '</' + 'script><script>' + VERIFIER + '</' + 'script></body></html>';
  }

  window.HOS_evidence = { buildPack: buildPack, VERIFIER: VERIFIER };

  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('evidenceBtn');
    if (!btn) return;
    btn.addEventListener('click', async function () {
      var out = document.getElementById('tkVerifyResult');
      try {
        var rows = (typeof fetchFullLedger === 'function') ? await fetchFullLedger() : [];
        var chained = rows.filter(function (r) { return r.hash; });
        if (!chained.length) { out.textContent = 'Nothing to put in an evidence pack yet. Approve or deny something first.'; return; }
        var html = buildPack(rows, new Date().toISOString());
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
        a.download = 'hybrid-octopus-evidence-pack-' + new Date().toISOString().slice(0, 10) + '.html';
        document.body.appendChild(a); a.click(); a.remove();
        out.innerHTML = '<span style="color:var(--signal);">Evidence pack saved with ' + chained.length + ' entries. Open it on any device to check them with no account.</span>';
      } catch (e) { out.textContent = 'Could not build the evidence pack: ' + (e && e.message ? e.message : 'unknown error'); }
    });
  });
})();
