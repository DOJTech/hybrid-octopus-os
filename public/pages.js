(function(){
  function e(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  var LAB={done:'done',in_progress:'in progress',planned:'planned',roadmap:'roadmap',functional:'working',partial:'partial'};
  function tag(s){return '<span class="tag '+e(s)+'">'+e(LAB[s]||s)+'</span>';}
  var isTeam=!!document.getElementById('ms');
  if(isTeam){
    fetch('data/project.json').then(function(r){return r.json();}).then(function(d){
      document.getElementById('team').innerHTML=d.team.map(function(t){return '<div class="card"><h3>'+e(t.name)+'</h3><p><b>'+e(t.role)+'</b></p><p>'+e(t.focus)+'</p></div>';}).join('');
      document.getElementById('ms').innerHTML=d.milestones.map(function(m){return '<tr><td>'+e(m.title)+'</td><td>'+tag(m.status)+'</td></tr>';}).join('');
      document.getElementById('ft').innerHTML=d.features.map(function(m){return '<tr><td>'+e(m.name)+'</td><td>'+tag(m.status)+'</td><td>'+e(m.note||'')+'</td></tr>';}).join('');
      document.getElementById('upd').textContent='Last updated '+d.updated;
    }).catch(function(){document.getElementById('upd').textContent='Could not load progress data.';});
  }
})();
