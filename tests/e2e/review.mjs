import { serve, launch, newPage } from './harness.mjs';
const { srv, base } = await serve(); const b = await launch();
const out = process.argv[2] || '/tmp';
for (const [n, w, h] of [['mobile', 390, 844], ['tablet', 820, 1100], ['desktop', 1366, 800]]) {
  const { page } = await newPage(b, base, {}, { width: w, height: h });
  await page.goto(base); await page.waitForTimeout(1000);
  const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  console.log(n, 'scrollWidth', ov.sw, 'clientWidth', ov.cw);
  await page.screenshot({ path: out + '/home_' + n + '.png' });
}
await b.close(); srv.close();
