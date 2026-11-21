(function(){
  function e(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  var rows=[['Business','functional','Business research workflow works end to end.'],['Healthcare','roadmap','Not built. Needs clinical safety review and privacy compliance first.'],['Education','roadmap','Not built.'],['Robotics','roadmap','Not built. No hardware integration exists.'],['Hybrid Verse','roadmap','Concept only.']];
  document.getElementById('ind').innerHTML=rows.map(function(r){return '<tr><td>'+e(r[0])+'</td><td><span class="tag '+r[1]+'">'+(r[1]==='functional'?'working':'roadmap')+'</span></td><td>'+e(r[2])+'</td></tr>';}).join('');
})();
