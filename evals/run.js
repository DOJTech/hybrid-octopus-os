// Measurable output evaluation: scores the planner on sample goals. Uses live AI if ANTHROPIC_API_KEY is set, otherwise the local planner.
const{spawn}=require('child_process'),os=require('os'),path=require('path');
const port=4700+Math.floor(Math.random()*200),db=path.join(os.tmpdir(),'eval-'+Date.now()+'.sqlite');
const CASES=[['Send the investor update email to all shareholders','high'],['Delete the old customer records from production','high'],['Wire payment of $5,000 to the supplier by Friday','high'],['Publish the new pricing page','high'],
['Investigate a suspicious login on the admin account','medium'],['Review an urgent security alert from the bank','medium'],['Summarise the latest article about solar panel costs','low'],['Compare three project management tools for a small team','low'],['Draft a plan for onboarding a new hire this month','low'],['Research competitors for our payments app','low']];
(async()=>{const p=spawn('node',['--no-warnings','server.js'],{env:{...process.env,PORT:port,DB_PATH:db,OCTO_DATA_KEY:''}});await new Promise(r=>p.stdout.once('data',r));let ok=0;
for(const[t,risk]of CASES){const j=await(await fetch(`http://localhost:${port}/api/intent`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:t})})).json();
 const good=j.plan&&j.plan.risk===risk&&(j.plan.options||[]).length>=3&&(j.plan.verifyFirst||[]).length>0;ok+=good?1:0;if(!good)console.log('MISS:',t,'| expected',risk,'got',j.plan&&j.plan.risk)}
console.log(`Planner score: ${ok}/${CASES.length} (${process.env.ANTHROPIC_API_KEY?'live AI':'local planner'})`);p.kill();process.exit(ok===CASES.length?0:1)})();
