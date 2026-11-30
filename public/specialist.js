'use strict';
// Specialist tools: read an image, review code or text. Read-only analysis; nothing is stored or acted on.
// The answer is always shown as unverified, with the model that produced it and its measured cost if configured.
(function () {
  function $(id) { return document.getElementById(id); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var tab = 'vision', imageData = null, busy = false;

  function setTab(t) {
    tab = t;
    document.querySelectorAll('.sp-tab').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.t === t)); });
    $('spVision').hidden = t !== 'vision'; $('spCode').hidden = t !== 'code';
    $('spOut').innerHTML = ''; $('spMsg').textContent = '';
  }
  function routeLine(r) {
    if (!r || !r.model) return '';
    var bits = ['Answered by ' + esc(r.model.label) + (r.model.specialist ? ' (specialist model)' : ' (general model: no code specialist is set)') + ', ' + esc(r.model.where) + '.'];
    if (r.tokens) bits.push('Used ' + (r.tokens.input + r.tokens.output).toLocaleString() + ' tokens.');
    bits.push(r.cost ? 'Estimated cost: $' + r.cost.usd.toFixed(4) + ' at your configured prices.' : 'Cost not estimated (no prices configured).');
    if (r.evaluation) bits.push('Completeness check: ' + r.evaluation.passed + ' of ' + r.evaluation.total + ' parts.');
    return '<p class="sp-route">' + bits.join(' ') + '</p>';
  }
  function show(res) {
    var h = '<p class="sp-note"><b>Not verified.</b> ' + esc(res.note) + '</p><p>' + esc(res.summary) + '</p>';
    if (res.fields && res.fields.length) h += '<table class="sp-table"><caption>Facts the model says it can see</caption><tbody>' + res.fields.map(function (f) { return '<tr><th scope="row">' + esc(f.label) + '</th><td>' + esc(f.value) + '</td></tr>'; }).join('') + '</tbody></table>';
    if (res.textFound && res.textFound.length) h += '<h4>Text it says it can read</h4><ul>' + res.textFound.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    if (res.issues) h += '<h4>Possible problems</h4>' + (res.issues.length ? '<ul>' + res.issues.map(function (i) { return '<li><span class="sp-sev sp-' + esc(i.severity) + '">' + esc(i.severity) + '</span> ' + esc(i.what) + (i.fix ? '<br><em>Suggested fix:</em> ' + esc(i.fix) : '') + '</li>'; }).join('') + '</ul>' : '<p>None found by the model. That does not prove there are none.</p>');
    var c = res.cautions || res.questions || [];
    if (c.length) h += '<h4>' + (res.cautions ? 'What it was unsure about' : 'Questions to settle first') + '</h4><ul>' + c.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    $('spOut').innerHTML = h + routeLine(res.route);
  }
  async function run() {
    if (busy) return; busy = true; $('spRun').disabled = true; $('spOut').innerHTML = ''; $('spMsg').textContent = 'Working…';
    try {
      var payload;
      if (tab === 'vision') { if (!imageData) throw new Error('Choose an image first.'); payload = { kind: 'vision', image: imageData, question: $('spQuestion').value }; }
      else { payload = { kind: 'code', text: $('spText').value }; }
      var res = await callFn('specialist', payload);
      $('spMsg').textContent = ''; show(res);
    } catch (e) {
      $('spMsg').textContent = (e && e.message) || 'Something went wrong. Please try again.';
    } finally { busy = false; $('spRun').disabled = false; }
  }
  // Shrink the picture in the browser first: smaller upload, faster answer, and no metadata leaves the device.
  function loadImage(file) {
    imageData = null; $('spPreview').hidden = true; $('spMsg').textContent = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { $('spMsg').textContent = 'Use a JPEG, PNG or WebP image.'; return; }
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var max = 1280, sc = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      imageData = c.toDataURL('image/jpeg', 0.82); URL.revokeObjectURL(url);
      $('spPreview').src = imageData; $('spPreview').hidden = false;
      if (imageData.length > 2700000) { imageData = null; $('spPreview').hidden = true; $('spMsg').textContent = 'That image is still too large after shrinking. Try a simpler picture.'; }
    };
    img.onerror = function () { URL.revokeObjectURL(url); $('spMsg').textContent = 'That image could not be opened.'; };
    img.src = url;
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('.sp-tab'); if (t) { setTab(t.dataset.t); return; }
    if (e.target.closest && e.target.closest('#specialistMenuBtn')) { var d = e.target.closest('details'); if (d) d.open = false; setTab('vision'); $('specialistModal').classList.add('open'); return; }
    if (e.target.closest && e.target.closest('#closeSpBtn')) { $('specialistModal').classList.remove('open'); return; }
    if (e.target.closest && e.target.closest('#spRun')) run();
  });
  document.addEventListener('change', function (e) { if (e.target && e.target.id === 'spFile') loadImage(e.target.files && e.target.files[0]); });
})();
