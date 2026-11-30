'use strict';
// Sends one approved, signed message to a company system the operator connected.
// The destination list comes from the server; the browser never sees an address or a secret.
(function () {
  function $(id) { return document.getElementById(id); }
  var loaded = false;
  async function load() {
    if (loaded || typeof callFn !== 'function' || typeof hasVerifiedEmail !== 'function') return;
    try {
      var r = await callFn('connector-send', { action: 'list' });
      loaded = true;
      var list = r.connectors || [];
      if (!list.length) return;
      $('connectorSelect').innerHTML = list.map(function (c) { return '<option value="' + String(c.id).replace(/[^a-z0-9_-]/g, '') + '">' + String(c.label).replace(/[&<>"]/g, '') + '</option>'; }).join('');
      $('connectorPanel').hidden = false;
    } catch (e) { /* not connected on this deployment: the panel stays hidden */ }
  }
  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('#connectorSendBtn'); if (!b) return;
    var st = $('connectorStatus'), msg = $('connectorMessage').value.trim(), sel = $('connectorSelect');
    if (!hasVerifiedEmail()) { st.textContent = 'Add and confirm your email under My data first, so the receiving system knows who approved this.'; return; }
    if (!session.intentionRowId) { st.textContent = 'Start and finish the earlier steps for this case first.'; return; }
    if (!msg) { st.textContent = 'Write the message first.'; return; }
    var label = sel.options[sel.selectedIndex].text;
    if (!window.confirm('Send this message to "' + label + '"? It will be signed and recorded in your ledger. This cannot be recalled.')) return;
    b.disabled = true; st.textContent = 'Recording your approval…';
    try {
      var appr = await callFn('ledger', { action: 'granted', stage: 'Approval', intentionId: session.intentionRowId, permission: 'Approved sending to a company system: ' + label });
      st.textContent = 'Sending…';
      var r = await callFn('connector-send', { action: 'send', connector: sel.value, message: msg, intentionId: session.intentionRowId, approvalId: appr.id });
      st.textContent = 'Sent to ' + r.connector + ' (it answered HTTP ' + r.httpStatus + '). Recorded in your ledger. Delivery means the system accepted it, not that it acted on it.';
      if (session.execLog) session.execLog.push('Sent one approved, signed message to ' + r.connector + '.');
      $('connectorMessage').value = '';
    } catch (err) { st.textContent = 'Not sent: ' + (err && err.message ? err.message : 'unknown error'); }
    b.disabled = false;
  });
  document.addEventListener('DOMContentLoaded', function () { setTimeout(load, 1500); });
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#accountBtn,#beginBtn')) load(); });
})();
