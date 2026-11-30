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
    "function b64(s){var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u}",
    "async function cps(rows){var box=document.getElementById('cp');box.textContent='';var L=D.checkpoints||[];",
    "if(!L.length){box.textContent='No signed checkpoint is included in this pack. The chain above still proves the entries were not edited after being written, but it does not prove when.';return}",
    "for(var i=0;i<L.length;i++){var c=L[i],p=document.createElement('p'),msg;try{var k=await crypto.subtle.importKey('spki',b64(c.public_key),{name:'Ed25519'},false,['verify']);",
    "var ok=await crypto.subtle.verify('Ed25519',k,b64(c.signature),new TextEncoder().encode(c.payload));var q=JSON.parse(c.payload);",
    "var match=rows.length>=q.entry_count&&rows[q.entry_count-1]&&rows[q.entry_count-1].hash===q.head_hash;",
    "if(!ok){p.className='bad';msg='Signed checkpoint '+(i+1)+': the signature is NOT valid.'}",
    "else if(!match){p.className='bad';msg='Signed checkpoint '+(i+1)+': the signature is valid, but the entries no longer match what was signed.'}",
    "else{p.className='ok';msg='Signed checkpoint '+(i+1)+': valid signature (key '+c.key_id+'). The first '+q.entry_count+' entries match what the server signed on '+q.signed_at+'.'}}",
    "catch(e){msg='Signed checkpoint '+(i+1)+': this browser cannot check Ed25519 signatures. Open the pack in a current Chrome, Edge, Safari or Firefox.'}",
    "p.textContent=msg;box.appendChild(p)}}",
    "async function run(rows){var r=await check(rows);show(rows,r);if(r.ok)await cps(rows);else document.getElementById('cp').textContent=''}",
    "document.getElementById('go').onclick=function(){run(D.entries)};",
    "document.getElementById('tamper').onclick=function(){var c=JSON.parse(JSON.stringify(D.entries));var k=Math.floor(c.length/2);c[k].action=c[k].action==='granted'?'denied':'granted';run(c)};",
    "run(D.entries);"
  ].join('\n');

  function entryOf(r) {
    return { user_id: r.user_id, intention_id: r.intention_id, action: r.action, stage: r.stage, permission: r.permission,
      created_at: new Date(r.created_at).toISOString(), prev_hash: r.prev_hash, hash: r.hash };
  }

  function buildPack(rows, now, checkpoints) {
    var entries = rows.filter(function (r) { return r.hash; }).map(entryOf);
    var data = JSON.stringify({ type: 'hybrid-octopus-evidence-pack', version: 2, issuedAt: now, entries: entries, checkpoints: checkpoints || [] })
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
      '<div class="box"><div id="cp" class="meta" role="status"></div><p class="meta">A signed checkpoint is the ledger head signed by the operator\'s own key. It shows the ledger had this history at that time. It is vouched for by the operator, not witnessed by an outside party. Compare the key ID with the one the operator publishes.</p></div><div class="box"><table><thead><tr><th>#</th><th>Time (UTC)</th><th>Action</th><th>Stage</th><th>Wording approved</th><th>Fingerprint</th></tr></thead><tbody id="rows"></tbody></table></div>' +
      '<div class="box meta"><b>What this proves:</b> these entries are in the order written and none was edited, removed from the middle or inserted afterwards. Each entry\'s SHA-256 fingerprint covers its own content and the fingerprint of the entry before it.<br><b>What it does not prove:</b> that the person told the truth, that the action later succeeded, or that nothing newer was removed from the end. For the end of the chain, compare against a saved ledger receipt.</div>' +
      '<script type="application/json" id="d">' + data + '</' + 'script><script>' + VERIFIER + '</' + 'script></body></html>';
  }

  window.HOS_evidence = { buildPack: buildPack, VERIFIER: VERIFIER };

  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('#checkpointBtn'); if (!b) return;
    var out = document.getElementById('tkVerifyResult'); b.disabled = true;
    try {
      var r = await callFn('checkpoint', { action: 'create' });
      out.innerHTML = '<span style="color:var(--signal);">Signed. ' + r.entryCount + ' entries are now covered by a checkpoint from key ' + String(r.keyId).replace(/[<>&]/g, '') + '. Download a new evidence pack to include it.</span>';
    } catch (err) { out.textContent = (err && err.message) || 'Could not sign a checkpoint.'; }
    b.disabled = false;
  });

  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('evidenceBtn');
    if (!btn) return;
    btn.addEventListener('click', async function () {
      var out = document.getElementById('tkVerifyResult');
      try {
        var rows = (typeof fetchFullLedger === 'function') ? await fetchFullLedger() : [];
        var chained = rows.filter(function (r) { return r.hash; });
        if (!chained.length) { out.textContent = 'Nothing to put in an evidence pack yet. Approve or deny something first.'; return; }
        var cps = [];
        try {
          var pk = await callFn('checkpoint', { action: 'public' });
          var q = await supa.from('ledger_checkpoints').select('payload,signature,key_id').eq('user_id', currentUser.id).order('created_at', { ascending: false }).limit(5);
          (q.data || []).filter(function (c) { return c.key_id === pk.keyId; }).forEach(function (c) { cps.push({ payload: c.payload, signature: c.signature, key_id: c.key_id, public_key: pk.publicKey }); });
        } catch (e) { /* signing not switched on: the pack is built without a checkpoint */ }
        var html = buildPack(rows, new Date().toISOString(), cps);
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
        a.download = 'hybrid-octopus-evidence-pack-' + new Date().toISOString().slice(0, 10) + '.html';
        document.body.appendChild(a); a.click(); a.remove();
        out.innerHTML = '<span style="color:var(--signal);">Evidence pack saved with ' + chained.length + ' entries' + (cps.length ? ' and ' + cps.length + ' signed checkpoint' + (cps.length > 1 ? 's' : '') : ' (no signed checkpoint yet)') + '. Open it on any device to check them with no account.</span>';
      } catch (e) { out.textContent = 'Could not build the evidence pack: ' + (e && e.message ? e.message : 'unknown error'); }
    });
  });
})();
