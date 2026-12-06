// Regenerates the download page's screenshots (site/img) with made-up data.
let pw; try { pw = require('playwright-core'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', 'web');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  const f = path.join(root, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
});
const OUT = path.join(__dirname, '..', 'site', 'img');
fs.mkdirSync(OUT, { recursive: true });
const DEMO = [
  ['خالد محمود', 'بنك فلسطين', '1500', '08:40'], ['ليلى حسن', 'البنك العربي', '300', '09:15'],
  ['يوسف أبو سمرة', 'بنك القدس', '750.5', '10:05'], ['منى الشريف', 'البنك الإسلامي الفلسطيني', '2000', '11:30'],
  ['عمر نصار', 'بنك القاهرة عمان', '450', '12:10'], ['هدى زيدان', 'البنك العقاري المصري', '600', '13:25']
];
(async () => {
  await new Promise(r => srv.listen(0, r));
  const url = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  for (const scheme of ['dark', 'light']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, deviceScaleFactor: 2, locale: 'ar' });
    const page = await ctx.newPage();
    await page.goto(url);
    // a plausible past day for the history screen
    await page.evaluate(() => {
      const s = window.__sahb.store, d = new Date(); d.setDate(d.getDate() - 1);
      const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      [['سعيد عودة', 'بنك الأردن', '900', '09:00'], ['رنا خليل', 'بنك فلسطين', '1200', '14:10']].forEach(r => s.add({ name: r[0], bank: r[1], amount: r[2], time: r[3], date: iso }));
    });
    for (const [n, b, a, t] of DEMO) {
      await page.click('.fab'); await page.fill('#f-name', n); await page.selectOption('#f-bank', b);
      await page.fill('#f-amount', a); await page.fill('#f-time', t); await page.click('[data-act=save]');
    }
    await page.click('.fab'); await page.fill('#f-name', 'ليلى صالح'); await page.selectOption('#f-bank', 'البنك العربي');
    await page.fill('#f-amount', '300'); await page.fill('#f-time', '16.20'); await page.click('#f-cur [data-c=USD]');
    await page.fill('#f-note', 'سحب بالدولار'); await page.click('[data-act=save]');
    await page.waitForTimeout(2800);
    await page.screenshot({ path: `${OUT}/day-${scheme}.png` });
    await page.click('.fab'); await page.fill('#f-name', 'نور الدين'); await page.selectOption('#f-bank', 'بنك القدس');
    await page.fill('#f-amount', '350'); await page.fill('#f-time', '1445');
    await page.screenshot({ path: `${OUT}/form-${scheme}.png` });
    await page.click('[data-act=save]'); await page.waitForTimeout(2800);
    await page.click('[data-act=view][data-v=history]'); await page.screenshot({ path: `${OUT}/history-${scheme}.png` });
    await page.click('[data-act=view][data-v=export]'); await page.screenshot({ path: `${OUT}/export-${scheme}.png` });
    await ctx.close();
  }
  await browser.close(); srv.close();
  // small webp files for the page
  require('child_process').execFileSync('python3', ['-c', `
from PIL import Image
import glob, os
for f in glob.glob('${OUT}/*.png'):
    Image.open(f).convert('RGB').resize((390, 844), Image.LANCZOS).save(f[:-4] + '.webp', quality=82, method=6)
    os.remove(f)
`]);
})().catch(e => { console.error(e); process.exit(1); });
