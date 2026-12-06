// UI test: runs the real page in Chrome (dark + light, phone size).
let pw; try { pw = require('playwright-core'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const { chromium } = pw;
const http = require('http'), fs = require('fs'), path = require('path');
const assert = require('assert');
const root = path.join(__dirname, '..', 'web');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  const f = path.join(root, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
});
const OUT = process.env.SHOTS || '/tmp/sahb-shots';
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  await new Promise(r => srv.listen(0, r));
  const url = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  for (const scheme of ['dark', 'light']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, acceptDownloads: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(url);
    assert.strictEqual(await page.getAttribute('html', 'data-theme'), scheme);
    // header shows day + date
    const head = await page.textContent('.daybar .mid');
    assert.ok(/\d{4}/.test(head) && /(الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت)/.test(head), head);
    await page.screenshot({ path: `${OUT}/${scheme}-1-empty.png` });

    async function add(name, bank, amount, time, more) {
      if (!(await page.$('#f-name'))) await page.click('.fab');
      await page.fill('#f-name', name);
      await page.selectOption('#f-bank', bank);
      await page.fill('#f-amount', amount);
      await page.fill('#f-time', time);
      await page.click(more ? '[data-act=save-more]' : '[data-act=save]');
    }
    // validation
    await page.click('.fab'); await page.click('[data-act=save]');
    assert.ok((await page.textContent('#f-err')).includes('اسم'));
    await page.fill('#f-name', 'محمد'); await page.click('[data-act=save]');
    assert.ok((await page.textContent('#f-err')).includes('البنك'));
    await page.screenshot({ path: `${OUT}/${scheme}-2-form.png` });
    await page.selectOption('#f-bank', 'بنك فلسطين'); await page.fill('#f-amount', '500'); await page.click('[data-act=save]');
    assert.ok((await page.textContent('#f-err')).includes('وقت'));
    await page.fill('#f-time', '1430');            // auto colon
    assert.strictEqual(await page.inputValue('#f-time'), '14:30');
    await page.click('[data-act=save-more]');
    await page.waitForSelector('.toast');
    // sheet stays open for another, bank kept
    assert.strictEqual(await page.inputValue('#f-bank'), 'بنك فلسطين');
    // real typing on the pad: 10.33 must become 10:33 (v0.2 fix)
    await page.fill('#f-time', '');
    await page.click('#f-time'); await page.keyboard.type('10.33');
    assert.strictEqual(await page.inputValue('#f-time'), '10:33');
    await page.fill('#f-time', ''); await page.keyboard.type('930');
    assert.strictEqual(await page.inputValue('#f-time'), '9:30');
    // name suggestions appear in the flow below the field and never cover it
    await page.click('#f-name'); await page.keyboard.type('مح');
    const sg = await page.$$eval('#f-sugg .chip', e => e.map(x => x.textContent));
    assert.deepStrictEqual(sg, ['محمد']);
    const bn = await page.$eval('#f-name', e => e.getBoundingClientRect().bottom), bs = await page.$eval('#f-sugg', e => e.getBoundingClientRect().top);
    assert.ok(bs >= bn - 1, 'suggestions overlap the name field');
    assert.strictEqual(await page.inputValue('#f-name'), 'مح');
    await page.click('#f-sugg .chip');
    assert.strictEqual(await page.inputValue('#f-name'), 'محمد');
    await page.fill('#f-name', '');
    // currency is one tap; note is optional
    assert.strictEqual(await page.$eval('#f-cur .on', e => e.dataset.c), 'ILS');
    await page.click('#f-cur [data-c=USD]');
    assert.strictEqual(await page.$eval('#f-cur .on', e => e.dataset.c), 'USD');
    await page.fill('#f-note', 'دفعة أولى');
    await add('جون دولار', 'بنك فلسطين', '300', '12:00', true);
    await page.waitForSelector('.toast');
    assert.strictEqual(await page.$eval('#f-cur .on', e => e.dataset.c), 'USD');   // choice is kept for the next entry
    await page.click('#f-cur [data-c=ILS]');
    await page.screenshot({ path: `${OUT}/${scheme}-2b-form-cur.png` });
    await add('سارة خليل', 'بنك القدس', '١٢٠٫٥', '09:05', false);
    await add('أحمد', 'بنك القدس', '80', '11:00', false);
    // entry order, not time order
    let names = await page.$$eval('.list .row .main b', e => e.map(x => x.textContent));
    assert.deepStrictEqual(names, ['محمد', 'جون دولار', 'سارة خليل', 'أحمد']);
    const stats = await page.$$eval('.stat b', e => e.map(x => x.textContent.trim()));
    assert.strictEqual(stats[0], '4');
    assert.ok(stats[1].includes('700.5') && stats[1].includes('₪') && stats[1].includes('300') && stats[1].includes('$'), stats[1]);   // per currency, never mixed
    assert.ok((await page.textContent('.list')).includes('دفعة أولى'));
    await page.waitForTimeout(100);
    await page.screenshot({ path: `${OUT}/${scheme}-3-day.png` });
    // edit
    await page.click('.row >> nth=2');
    assert.strictEqual(await page.inputValue('#f-name'), 'سارة خليل');
    assert.strictEqual(await page.$eval('#f-cur .on', e => e.dataset.c), 'ILS');
    await page.fill('#f-amount', '200'); await page.click('[data-act=save]');
    assert.ok((await page.textContent('.stats')).includes('780'));
    // delete needs confirmation
    await page.click('.row >> nth=3'); await page.click('[data-act=del]');
    await page.waitForSelector('.dlg');
    await page.screenshot({ path: `${OUT}/${scheme}-4-confirm.png` });
    await page.click('[data-act=dlg-no]');
    assert.strictEqual((await page.$$('.list .row')).length, 4);   // cancelled: still 4
    await page.click('[data-act=del]'); await page.click('[data-act=dlg-ok]');
    await page.waitForSelector('.toast');
    assert.strictEqual((await page.$$('.list .row')).length, 3);
    // survives reload
    await page.reload();
    assert.strictEqual((await page.$$('.list .row')).length, 3);
    // previous day is empty, history lists today
    await page.click('[data-act=day][data-n="-1"]');
    assert.ok((await page.textContent('.empty')).includes('لا توجد'));
    await page.click('[data-act=gotoday]');
    await page.click('[data-act=view][data-v=history]');
    assert.strictEqual((await page.$$('.list .row')).length, 1);
    await page.screenshot({ path: `${OUT}/${scheme}-5-history.png` });
    // export xlsx
    await page.click('[data-act=view][data-v=export]');
    await page.screenshot({ path: `${OUT}/${scheme}-6-export.png` });
    await page.click('[data-act=exp-pick][data-v=xlsx]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=exp-go][data-m=save]')]);
    const f = `/tmp/sahb-ui-${scheme}.xlsx`; await dl.saveAs(f);
    
    // settings: theme switch persists
    await page.click('[data-act=view][data-v=settings]');
    await page.screenshot({ path: `${OUT}/${scheme}-7-settings.png`, fullPage: false });
    const other = scheme === 'dark' ? 'light' : 'dark';
    await page.click(`[data-act=theme][data-v=${other}]`);
    assert.strictEqual(await page.getAttribute('html', 'data-theme'), other);
    await page.reload();
    assert.strictEqual(await page.getAttribute('html', 'data-theme'), other);
    // no horizontal scroll
    const ow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(ow <= 0, 'horizontal overflow ' + ow);
    assert.deepStrictEqual(errors, []);
    await ctx.close();
    console.log(scheme, 'ok');
  }
  await browser.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
