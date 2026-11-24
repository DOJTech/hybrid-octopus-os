import { serve, launch, newPage } from './harness.mjs'; import fs from 'fs';
const src = fs.readFileSync(new URL('./v7.mjs', import.meta.url),'utf8');
const { srv, base } = await serve(); const browser = await launch();
const fix = src.slice(src.indexOf('const U ='), src.indexOf('// ---- A:'));
const fns = new Function('ROUTE', fix + '; return fns;')({ model: { id: 'm', label: 'x', where: 'cloud', tier: 'fast' }, ms: 1, why: 'x', fallbackUsed: false, demoted: [] });
const lum=(r,g,b)=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(r)+.7152*f(g)+.0722*f(b)};
for (const [w,h,n] of [[390,844,'phone'],[1366,768,'laptop'],[2560,1080,'wide'],[820,1180,'tablet']]) {
  const { page } = await newPage(browser, base, fns, { width: w, height: h, verified: true });
  await page.goto(base + '/'); await page.waitForTimeout(800);
  await page.addStyleTag({ content: 'body>*{visibility:hidden!important}' });
  const buf = await page.screenshot();
  const { PNG } = await import('/tmp/pwlink/node_modules/pngjs/lib/png.js').catch(()=>({PNG:null}));
  if(!PNG){ console.log('no pngjs'); break; }
  const img = PNG.sync.read(buf); let mx=0, p99=[]; for(let i=0;i<img.data.length;i+=4*7){ const L=lum(img.data[i],img.data[i+1],img.data[i+2]); p99.push(L); if(L>mx)mx=L; }
  p99.sort((a,b)=>a-b); const q=p99[Math.floor(p99.length*.99)];
  const ink = lum(0xBC,0xCD,0xD4); const cr = L=> ((ink+.05)/(L+.05)).toFixed(2);
  console.log(n,'bg max lum',mx.toFixed(3),'p99',q.toFixed(3),'dim-text contrast vs max',cr(mx),'vs p99',cr(q));
}
await browser.close(); srv.close();
