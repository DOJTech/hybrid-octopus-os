'use strict';
// Private vault: notes that are encrypted in THIS browser before they are saved.
// A key is made from your passphrase (PBKDF2-SHA256, 310,000 rounds) and used with AES-256-GCM.
// The server and database only ever hold ciphertext. The AI never sees vault notes unless you copy one out yourself.
// Honest limits: a lost passphrase cannot be recovered by anyone; someone who copied the database could try
// guesses offline, so use a long passphrase; while the vault is unlocked, code running in this page could read it.
(function () {
  function $(id) { return document.getElementById(id); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var enc = new TextEncoder(), dec = new TextDecoder(), ITER = 310000, CHECK = 'hos-vault-v1', IDLE_MS = 5 * 60 * 1000;
  var key = null, idle = null, fails = 0, lockedUntil = 0;
  function b64(buf) { var s = ''; new Uint8Array(buf).forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s); }
  function unb64(t) { var s = atob(t), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  async function derive(pass, salt, iter) {
    var base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(k, text) { var iv = crypto.getRandomValues(new Uint8Array(12)); var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, enc.encode(text)); return { iv: b64(iv), ct: b64(ct) }; }
  async function open(k, iv, ct) { return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, k, unb64(ct))); }
  function uid() { return (typeof currentUser !== 'undefined' && currentUser && currentUser.id) || null; }
  function touch() { clearTimeout(idle); if (key) idle = setTimeout(lock, IDLE_MS); }
  function lock(msg) { key = null; clearTimeout(idle); if ($('vaultBody')) { render(msg || 'The vault is locked. Nothing is kept in this page.'); } }
  function note(t) { $('vaultMsg').textContent = t || ''; }

  async function meta() { var r = await supa.from('vault_meta').select('salt,iterations,check_iv,check_ct').eq('user_id', uid()).maybeSingle(); if (r.error) throw new Error('Could not reach your vault right now.'); return r.data; }

  async function render(msg) {
    var body = $('vaultBody'); body.innerHTML = '<p class="mf-note">Opening…</p>';
    var m; try { m = await meta(); } catch (e) { body.innerHTML = '<p class="mf-note">' + esc(e.message) + '</p>'; return; }
    var anon = typeof currentUser !== 'undefined' && currentUser && currentUser.is_anonymous;
    var head = '<p class="pm-status"><b>End-to-end encrypted.</b> Notes are locked in this browser before they are saved, so we and the database host only hold scrambled text. <b>If you forget the passphrase, nobody can recover your notes.</b> The AI never reads the vault unless you copy a note out yourself.' + (anon ? ' <b>You are on an anonymous workspace:</b> add an email first, or clearing this browser can cost you access.' : '') + '</p>';
    if (!m) {
      body.innerHTML = head + '<div class="field"><label for="vpA">Choose a passphrase (at least 12 characters)</label><input type="password" id="vpA" autocomplete="new-password"></div><div class="field"><label for="vpB">Type it again</label><input type="password" id="vpB" autocomplete="new-password"></div><button class="btn" id="vCreate" type="button">Create vault</button>';
      return;
    }
    if (!key) {
      body.innerHTML = head + (msg ? '<p class="mf-note">' + esc(msg) + '</p>' : '') + '<div class="field"><label for="vpA">Passphrase</label><input type="password" id="vpA" autocomplete="current-password"></div><button class="btn" id="vUnlock" type="button">Unlock</button>';
      return;
    }
    var rows = await supa.from('vault_items').select('id,iv,ct,created_at').eq('user_id', uid());
    var items = [];
    for (var i = 0; i < (rows.data || []).length; i++) {
      var r = rows.data[i]; try { var o = JSON.parse(await open(key, r.iv, r.ct)); items.push({ id: r.id, t: o.t, b: o.b, at: r.created_at }); } catch (e) { items.push({ id: r.id, bad: true }); }
    }
    body.innerHTML = head + '<div class="vault-bar"><button class="btn ghost" id="vLock" type="button">Lock now</button><span class="mf-note">Locks by itself after 5 idle minutes.</span></div>' +
      '<div class="field"><label for="vTitle">Note title</label><input id="vTitle" maxlength="80"></div><div class="field"><label for="vText">Note</label><textarea id="vText" rows="4" maxlength="6000"></textarea></div><button class="btn" id="vAdd" type="button">Encrypt and save</button>' +
      '<h4>Your notes (' + items.length + ')</h4>' + (items.length ? '<ul class="vault-list">' + items.map(function (x) {
        return x.bad ? '<li class="pm-item"><p>This note could not be opened.</p><button class="btn ghost vault-del" data-id="' + esc(x.id) + '" type="button">Delete</button></li>'
          : '<li class="pm-item"><h4>' + esc(x.t) + '</h4><p style="white-space:pre-wrap">' + esc(x.b) + '</p><button class="btn ghost vault-copy" data-id="' + esc(x.id) + '" type="button">Copy</button> <button class="btn ghost vault-del" data-id="' + esc(x.id) + '" type="button">Delete</button></li>';
      }).join('') + '</ul>' : '<p class="mf-note">Nothing yet.</p>');
    body._items = items; touch();
  }

  document.addEventListener('click', async function (e) {
    var t = e.target; if (!t.closest) return;
    if (t.closest('#vaultMenuBtn')) { var d = t.closest('details'); if (d) d.open = false; $('vaultModal').classList.add('open'); note(''); render(); return; }
    if (t.closest('#closeVaultBtn')) { $('vaultModal').classList.remove('open'); key = null; clearTimeout(idle); $('vaultBody').innerHTML = ''; return; }
    var b = t.closest('button'); if (!b || !$('vaultBody') || !$('vaultBody').contains(b)) return;
    try {
      if (b.id === 'vCreate') {
        var p = $('vpA').value; if (p.length < 12 || /^(.)\1+$/.test(p)) { note('Use at least 12 characters, not all the same.'); return; }
        if (p !== $('vpB').value) { note('The two passphrases do not match. Nothing was saved.'); return; }
        b.disabled = true; note('Creating…');
        var salt = crypto.getRandomValues(new Uint8Array(16)), k = await derive(p, salt, ITER), chk = await seal(k, CHECK);
        var ins = await supa.from('vault_meta').insert({ user_id: uid(), salt: b64(salt), iterations: ITER, check_iv: chk.iv, check_ct: chk.ct });
        if (ins.error) throw new Error('Could not create the vault.');
        key = k; note(''); await render();
      } else if (b.id === 'vUnlock') {
        if (Date.now() < lockedUntil) { note('Too many wrong attempts. Wait ' + Math.ceil((lockedUntil - Date.now()) / 1000) + ' seconds.'); return; }
        var m = await meta(); b.disabled = true; note('Unlocking…');
        try { var k2 = await derive($('vpA').value, unb64(m.salt), m.iterations); if ((await open(k2, m.check_iv, m.check_ct)) !== CHECK) throw 0; key = k2; fails = 0; note(''); await render(); }
        catch (x) { fails++; if (fails >= 5) { lockedUntil = Date.now() + 30000; fails = 0; } await render('That passphrase did not open the vault.'); }
      } else if (b.id === 'vLock') { lock(); }
      else if (b.id === 'vAdd') {
        var title = $('vTitle').value.trim(), text = $('vText').value; if (!title || !text) { note('Add a title and a note.'); return; }
        var s = await seal(key, JSON.stringify({ t: title, b: text }));
        var r = await supa.from('vault_items').insert({ user_id: uid(), iv: s.iv, ct: s.ct });
        if (r.error) throw new Error(/full/.test(r.error.message || '') ? 'The vault is full (200 notes).' : 'Could not save that note.');
        note(''); await render();
      } else if (b.classList.contains('vault-del')) {
        if (!confirm('Delete this note? This cannot be undone.')) return;
        var dr = await supa.from('vault_items').delete().eq('id', b.dataset.id); if (dr.error) throw new Error('Could not delete.'); await render();
      } else if (b.classList.contains('vault-copy')) {
        var it = ($('vaultBody')._items || []).filter(function (x) { return x.id === b.dataset.id; })[0];
        if (it) { try { await navigator.clipboard.writeText(it.t + '\n\n' + it.b); note('Copied. Anything you paste into another tool leaves the vault.'); } catch (x) { note('Copy was blocked by the browser.'); } }
      }
      touch();
    } catch (err) { note(err && err.message ? err.message : 'Something went wrong.'); if (b) b.disabled = false; }
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden && key) lock('The vault locked because you left this page.'); });
  document.addEventListener('keydown', function () { if (key) touch(); });
})();
