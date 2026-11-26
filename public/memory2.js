'use strict';
// Memory screen behaviour: add with conflict check, correct with scope, edit, history, search, preview, demonstration.
(function () {
  function $(id) { return document.getElementById(id); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(iso) { try { return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); } catch (e) { return ''; } }
  var busy = false;
  async function engine(body) { return callFn('memory-engine', body); }
  async function refresh() {
    if (!(typeof supa !== 'undefined' && supa)) return;
    var r = await supa.from('memory_items').select('*').order('created_at', { ascending: false }).limit(100);
    if (r.error) return;
    memoryItems = (r.data || []).map(function (x) { return { id: x.id, text: x.text, why: x.why, uses: x.uses || 0, last_used_at: x.last_used_at || null, source: x.source, scope: x.scope, not_for: x.not_for, status: x.status, history: x.history, created_at: x.created_at, updated_at: x.updated_at }; });
    renderMemoryList();
  }
  function guard(fn) { return async function () { if (busy) return; busy = true; try { await fn.apply(null, arguments); } finally { busy = false; } }; }

  document.addEventListener('DOMContentLoaded', function () {
    var addBtn = $('memAddBtn'); if (!addBtn) return;
    var status = $('memAddStatus'), conflict = $('memAddConflict');

    async function save(force) {
      var text = $('memAddText').value.trim(), scope = $('memAddScope').value.trim();
      if (!text) { status.textContent = 'Write the memory first.'; return; }
      status.textContent = 'Saving…'; conflict.innerHTML = '';
      try {
        var r = await engine({ action: 'add', text: text, scope: scope, force: !!force });
        if (r.needsDecision) {
          status.textContent = 'This may conflict with something already remembered.';
          conflict.innerHTML = r.conflicts.map(function (c) {
            return '<div class="mem-conf"><b>' + (c.kind === 'duplicate' ? 'Already remembered' : 'Possible conflict') + ':</b> "' + esc(c.text) + '"<br><span class="mi-meta">Source: ' + esc(c.source) + ' · saved ' + day(c.created_at) + ' · ' + (c.scope ? 'only for ' + esc(c.scope) : 'used everywhere') + '</span><br><span class="mi-meta">' + esc(c.why) + '</span></div>';
          }).join('') + '<div class="gf-row"><button class="btn primary" id="memConfCorrect" type="button">Correct the earlier one with this</button><button class="btn ghost" id="memConfBoth" type="button">Keep both</button><button class="btn ghost" id="memConfCancel" type="button">Cancel</button></div><p class="mf-note">Octopus does not choose between them. "Correct" asks where the new wording applies and keeps the old one in history.</p>';
          var first = r.conflicts[0];
          $('memConfBoth').onclick = guard(async function () { await save(true); });
          $('memConfCancel').onclick = function () { conflict.innerHTML = ''; status.textContent = 'Nothing was saved.'; };
          $('memConfCorrect').onclick = function () { conflict.innerHTML = ''; status.textContent = ''; openCorrect(first.id, text, scope); };
          return;
        }
        status.textContent = 'Saved.'; $('memAddText').value = ''; $('memAddScope').value = ''; await refresh();
      } catch (e) { status.textContent = 'Not saved: ' + (e && e.message ? e.message : 'unknown error'); }
    }
    addBtn.addEventListener('click', guard(function () { return save(false); }));
    $('memSearch').addEventListener('input', function () { renderMemoryList(); });

    // Item buttons (delegated, because the list is re-rendered)
    $('memoryList').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var item = b.closest('.mem-item'); if (!item) return;
      var m = memoryItems[Number(b.dataset.i)]; if (!m) return;
      if (b.classList.contains('mem-hist')) { var h = item.querySelector('.mi-hist'); h.hidden = !h.hidden; b.setAttribute('aria-expanded', String(!h.hidden)); }
      else if (b.classList.contains('mem-edit')) openEdit(item, m);
      else if (b.classList.contains('mem-correct')) openCorrect(m.id, '', '');
    });

    function panel(item) { var p = item.querySelector('.mi-edit'); p.hidden = false; return p; }
    function findItem(id) { return $('memoryList').querySelector('.mem-item[data-id="' + id + '"]'); }
    function openEdit(item, m) {
      var p = panel(item);
      p.innerHTML = '<label class="mf-l">New wording (the old wording is kept in history)</label><textarea rows="2" maxlength="400">' + esc(m.text) + '</textarea><div class="gf-row"><button class="btn primary ed-save" type="button">Save edit</button><button class="btn ghost ed-cancel" type="button">Cancel</button><span class="gf-status" role="status"></span></div>';
      p.querySelector('.ed-cancel').onclick = function () { p.hidden = true; };
      p.querySelector('.ed-save').onclick = guard(async function () {
        var st = p.querySelector('.gf-status'), t = p.querySelector('textarea').value.trim();
        if (!t) { st.textContent = 'Write the new wording first.'; return; }
        st.textContent = 'Saving…';
        try { await engine({ action: 'edit', id: m.id, text: t }); await refresh(); } catch (e) { st.textContent = 'Not saved: ' + (e && e.message ? e.message : 'unknown error'); }
      });
    }
    function openCorrect(id, text, scope) {
      var m = memoryItems.filter(function (x) { return x.id === id; })[0]; if (!m) return;
      var item = findItem(id); if (!item) return;
      var p = panel(item);
      p.innerHTML = '<div class="cmp2"><div><span class="mi-meta">Previous</span><div>"' + esc(m.text) + '"</div></div><div><span class="mi-meta">Corrected</span><textarea rows="2" maxlength="400" class="c-text" placeholder="Write the corrected memory">' + esc(text) + '</textarea></div></div>' +
        '<label class="mf-l">Where does the correction apply?</label><input class="c-scope" type="text" maxlength="120" value="' + esc(scope) + '" placeholder="For example: investor reports. Leave empty to replace it everywhere.">' +
        '<p class="mf-note">With a place filled in, the old memory stays and is not used there. With it empty, the old memory is replaced everywhere. Either way the old wording is kept in History.</p>' +
        '<div class="gf-row"><button class="btn primary c-save" type="button">Save correction</button><button class="btn ghost c-cancel" type="button">Cancel</button><span class="gf-status" role="status"></span></div>';
      p.querySelector('.c-cancel').onclick = function () { p.hidden = true; };
      p.querySelector('.c-save').onclick = guard(async function () {
        var st = p.querySelector('.gf-status'), t = p.querySelector('.c-text').value.trim(), sc = p.querySelector('.c-scope').value.trim();
        if (!t) { st.textContent = 'Write the corrected memory first.'; return; }
        st.textContent = 'Saving…';
        try { await engine({ action: 'correct', id: id, text: t, scope: sc }); $('memAddText').value = ''; $('memAddScope').value = ''; await refresh(); } catch (e) { st.textContent = 'Not saved: ' + (e && e.message ? e.message : 'unknown error'); }
      });
    }

    // Preview what a request would use
    $('memPreviewBtn').addEventListener('click', guard(async function () {
      var out = $('memPreview');
      out.innerHTML = '<div class="mem-conf"><label class="mf-l" for="memPreviewQ">Type a request to preview</label><input id="memPreviewQ" type="text" maxlength="300" placeholder="For example: Write an investor report"><div class="gf-row"><button class="btn primary" id="memPreviewGo" type="button">Preview</button></div><div id="memPreviewRes"></div></div>';
      $('memPreviewGo').onclick = guard(async function () {
        var res = $('memPreviewRes'), text = $('memPreviewQ').value.trim();
        if (!text) { res.textContent = 'Type a request first.'; return; }
        res.textContent = 'Checking…';
        try {
          var r = await engine({ action: 'preview', query: text });
          res.innerHTML = r.items.length ? '<ul class="du-list">' + r.items.map(function (i) { return '<li><b>' + (i.used ? 'Allowed' : 'Not used') + ':</b> "' + esc(i.text) + '" <span class="mi-meta">(' + esc(i.reason) + ')</span></li>'; }).join('') + '</ul><p class="mf-note">' + esc(r.note) + '</p>' : 'You have no saved memories yet.';
        } catch (e) { res.textContent = 'Could not preview: ' + (e && e.message ? e.message : 'unknown error'); }
      });
    }));

    // Dedicated demonstration
    $('memDemoBtn').addEventListener('click', guard(async function () {
      var out = $('memDemoOut'); out.textContent = 'Running…';
      try {
        var d = await engine({ action: 'demo' });
        var h = '<div class="mem-conf"><b>Fictional data. Real retrieval code. No AI model called.</b></div><ol class="demo-steps">';
        d.steps.forEach(function (s) {
          h += '<li><b>' + esc(s.title) + '</b><br>';
          if (Array.isArray(s.result)) {
            h += '<span class="mi-meta">Request: "' + esc(s.request) + '"</span><ul class="du-list">' + s.result.map(function (r) { return '<li>' + (r.used ? 'Used' : 'Not used') + ': "' + esc(r.text) + '" <span class="mi-meta">(' + esc(r.reason) + ')</span></li>'; }).join('') + '</ul><span class="mi-meta">Sent to the model:</span><pre class="sent">' + esc(s.sentToModel) + '</pre><b>' + (s.pass ? 'Pass' : 'Fail') + '</b>';
          } else h += esc(s.result);
          h += '</li>';
        });
        h += '</ol><p><b>Result:</b> investor report uses the updated preference: <b>' + (d.verdict.investorReportUsesUpdatedPreference ? 'yes' : 'no') + '</b>. The short summary avoids the investor preference: <b>' + (d.verdict.summaryAvoidsInvestorPreference ? 'yes' : 'no') + '</b>.</p><ul class="du-list">' + d.limits.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>';
        out.innerHTML = h;
      } catch (e) { out.textContent = 'Could not run the demonstration: ' + (e && e.message ? e.message : 'unknown error'); }
    }));
  });
})();
