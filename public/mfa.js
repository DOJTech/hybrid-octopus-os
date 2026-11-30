'use strict';
// Two-factor sign-in with an authenticator app (TOTP), using the auth service's own MFA.
// Once a person has verified an app, the server refuses approvals and real actions unless the
// session has passed the code check. People who do not turn it on are unaffected.
(function () {
  function $(id) { return document.getElementById(id); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function mfa() { return (typeof supa !== 'undefined' && supa && supa.auth && supa.auth.mfa) ? supa.auth.mfa : null; }
  async function syncSession() { try { var s = await supa.auth.getSession(); if (s && s.data && s.data.session) { currentSession = s.data.session; currentUser = s.data.session.user; } } catch (e) {} }

  async function factors() {
    var m = mfa(); if (!m) return { totp: [] };
    var r = await m.listFactors(); if (r.error) throw r.error; return r.data || { totp: [] };
  }
  async function verified() { var f = await factors(); return (f.totp || []).filter(function (x) { return x.status === 'verified'; })[0] || null; }

  async function render() {
    var box = $('mfaBox'); if (!box) return;
    var st = $('mfaStatus'), setup = $('mfaSetup'), btn = $('mfaStartBtn'), off = $('mfaOffBtn');
    setup.hidden = true;
    var ok = typeof hasVerifiedEmail === 'function' && hasVerifiedEmail();
    if (!ok) { st.textContent = 'Add and confirm your email first. Two-factor sign-in is available for confirmed accounts.'; btn.hidden = true; off.hidden = true; return; }
    try {
      var v = await verified();
      if (v) { st.textContent = 'On. Approvals and real actions now ask for a code from your authenticator app.'; btn.hidden = true; off.hidden = false; off.dataset.factor = v.id; }
      else { st.textContent = 'Off. Add an authenticator app (such as Google Authenticator, Microsoft Authenticator or 1Password) to protect approvals.'; btn.hidden = false; off.hidden = true; }
    } catch (e) { st.textContent = 'Two-factor settings are not available right now. In the Supabase dashboard, check that multi-factor authentication (TOTP) is enabled.'; btn.hidden = true; off.hidden = true; }
  }

  var pending = null;
  async function start() {
    var msg = $('mfaMsg'); msg.textContent = '';
    try {
      // clear an unfinished earlier attempt so enrolment never gets stuck
      var f = await factors(); for (var i = 0; i < (f.totp || []).length; i++) if (f.totp[i].status !== 'verified') await mfa().unenroll({ factorId: f.totp[i].id });
      var r = await mfa().enroll({ factorType: 'totp', friendlyName: 'Hybrid Octopus OS ' + new Date().toISOString().slice(0, 10) });
      if (r.error) throw r.error;
      pending = r.data.id;
      $('mfaQr').innerHTML = '<img alt="QR code to scan with your authenticator app" width="168" height="168" src="' + esc(r.data.totp.qr_code) + '">';
      $('mfaSecret').textContent = r.data.totp.secret;
      $('mfaSetup').hidden = false; $('mfaCode').value = ''; $('mfaCode').focus();
    } catch (e) { msg.textContent = 'Could not start setup: ' + (e && e.message ? e.message : 'try again.'); }
  }
  async function confirmSetup() {
    var msg = $('mfaMsg'), code = $('mfaCode').value.replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) { msg.textContent = 'Enter the 6 digit code shown in your app.'; return; }
    try {
      var ch = await mfa().challenge({ factorId: pending }); if (ch.error) throw ch.error;
      var v = await mfa().verify({ factorId: pending, challengeId: ch.data.id, code: code }); if (v.error) throw v.error;
      await syncSession(); pending = null; msg.textContent = 'Two-factor sign-in is on.'; await render();
    } catch (e) { msg.textContent = 'That code did not work. Check the time on your phone and try the next code.'; }
  }
  async function turnOff() {
    var msg = $('mfaMsg'); msg.textContent = '';
    try {
      await prompt();   // must prove the code before turning protection off
      var r = await mfa().unenroll({ factorId: $('mfaOffBtn').dataset.factor }); if (r.error) throw r.error;
      await syncSession(); msg.textContent = 'Two-factor sign-in is off.'; await render();
    } catch (e) { msg.textContent = e && e.cancelled ? '' : 'Could not turn it off: ' + (e && e.message ? e.message : 'try again.'); }
  }

  // Ask for a code and raise this session to the second-factor level. Resolves when done.
  function prompt() {
    return new Promise(function (resolve, reject) {
      var m = $('mfaModal'), input = $('mfaChallengeCode'), msg = $('mfaChallengeMsg'), go = $('mfaChallengeBtn'), cancel = $('mfaChallengeCancel');
      msg.textContent = ''; input.value = ''; m.classList.add('open'); setTimeout(function () { input.focus(); }, 50);
      function done() { m.classList.remove('open'); go.onclick = null; cancel.onclick = null; input.onkeydown = null; }
      cancel.onclick = function () { done(); var e = new Error('Cancelled'); e.cancelled = true; reject(e); };
      async function submit() {
        var code = input.value.replace(/\s/g, ''); if (!/^\d{6}$/.test(code)) { msg.textContent = 'Enter the 6 digit code.'; return; }
        go.disabled = true;
        try {
          var v = await verified(); if (!v) throw new Error('No authenticator is set up.');
          var ch = await mfa().challenge({ factorId: v.id }); if (ch.error) throw ch.error;
          var r = await mfa().verify({ factorId: v.id, challengeId: ch.data.id, code: code }); if (r.error) throw r.error;
          await syncSession(); done(); resolve();
        } catch (e) { msg.textContent = 'That code did not work. Try the next code from your app.'; }
        go.disabled = false;
      }
      go.onclick = submit; input.onkeydown = function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); submit(); } };
    });
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('button'); if (!t) return;
    if (t.id === 'mfaStartBtn') start(); else if (t.id === 'mfaConfirmBtn') confirmSetup(); else if (t.id === 'mfaOffBtn') turnOff(); else if (t.id === 'accountBtn') setTimeout(render, 150);
  });
  window.HOS_mfa = { prompt: prompt, render: render };
})();
