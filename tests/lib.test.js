const assert = require('assert');
const L = require('../web/lib.js');
const X = require('../web/xlsx.js');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };

t('amount parsing', () => {
  assert.strictEqual(L.parseAmount('١٢٣٫٥'), 123.5);
  assert.strictEqual(L.parseAmount('1,250'), 1250);
  assert.ok(isNaN(L.parseAmount('0')));
  assert.ok(isNaN(L.parseAmount('-5')));
  assert.ok(isNaN(L.parseAmount('12.345')));
  assert.ok(isNaN(L.parseAmount('abc')));
  assert.strictEqual(L.fmtMoney(1234567.5), '1,234,567.5');
  assert.strictEqual(L.fmtMoney(10), '10');
  assert.strictEqual(L.fmtMoney(0.05), '0.05');
});
t('time parsing', () => {
  assert.strictEqual(L.parseTime('930'), '09:30');
  assert.strictEqual(L.parseTime('9:05'), '09:05');
  assert.strictEqual(L.parseTime('٢١٫٠٥'), '21:05');
  assert.strictEqual(L.parseTime('2359'), '23:59');
  assert.strictEqual(L.parseTime('24:00'), null);
  assert.strictEqual(L.parseTime('12:60'), null);
  assert.strictEqual(L.parseTime('9'), null);
});
t('dates', () => {
  assert.strictEqual(L.dayName('2026-12-05'), 'السبت');
  assert.strictEqual(L.dateLabel('2026-12-05'), '5 كانون الأول 2026');
  assert.strictEqual(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(L.addDays('2026-03-01', -1), '2026-02-28');
  assert.strictEqual(L.parseISO('2026-02-30'), null);
  assert.strictEqual(L.todayISO(new Date(2026, 11, 5, 23, 59)), '2026-12-05');
});
function mem() { const m = {}; return { read: k => (k in m ? m[k] : null), write: (k, v) => { m[k] = v; }, m }; }
const f = (o) => Object.assign({ name: 'أحمد علي', bank: 'بنك فلسطين', amount: '100', time: '09:30', date: '2026-12-05' }, o);

t('add keeps entry order and totals', () => {
  const io = mem(), s = L.createStore(io); s.load();
  assert.ok(s.add(f({ time: '12:00', amount: '50' })).ok);
  assert.ok(s.add(f({ time: '08:00', amount: '25.5', bank: 'بنك القدس', name: 'سارة' })).ok);
  assert.ok(s.add(f({ date: '2026-12-04' })).ok);
  const d = s.day('2026-12-05');
  assert.deepStrictEqual(d.map(r => r.time), ['12:00', '08:00']); // entry order, not time order
  const tt = L.totals(d);
  assert.strictEqual(tt.byCur.ILS.total, 75.5);
  assert.strictEqual(tt.byBank['بنك القدس'].byCur.ILS.total, 25.5);
  assert.strictEqual(s.days()[0].date, '2026-12-05');
});
t('validation', () => {
  const s = L.createStore(mem()); s.load();
  assert.strictEqual(s.add(f({ name: ' ' })).field, 'name');
  assert.strictEqual(s.add(f({ bank: '' })).field, 'bank');
  assert.strictEqual(s.add(f({ amount: '' })).field, 'amount');
  assert.strictEqual(s.add(f({ time: '' })).field, 'time');
  assert.strictEqual(s.add(f({ time: '25:00' })).field, 'time');
  assert.strictEqual(s.add(f({ time: '9:' })).field, 'time');
  assert.strictEqual(s.book().records.length, 0);
});
t('edit and delete', () => {
  const s = L.createStore(mem()); s.load();
  const a = s.add(f()).rec;
  assert.ok(s.update(a.id, f({ amount: '200', name: 'جديد' })).ok);
  assert.strictEqual(s.get(a.id).amount, 200);
  assert.strictEqual(s.get(a.id).n, a.n);
  assert.strictEqual(s.update('nope', f()).ok, false);
  assert.ok(s.remove(a.id));
  assert.strictEqual(s.remove(a.id), false);
  assert.strictEqual(s.day('2026-12-05').length, 0);
});
t('persistence and damaged file falls back to previous copy', () => {
  const io = mem(), s = L.createStore(io); s.load();
  s.add(f()); s.add(f({ name: 'ثاني' }));
  const s2 = L.createStore(io); s2.load();
  assert.strictEqual(s2.book().records.length, 2);
  io.m.main = '{broken';
  const s3 = L.createStore(io); s3.load();
  assert.strictEqual(s3.notice(), 'restored');
  assert.strictEqual(s3.book().records.length, 1); // prev = before the last save
  io.m.prev = 'x';
  const s4 = L.createStore(io); s4.load();
  assert.strictEqual(s4.notice(), 'lost');
});
t('banks: defaults, custom, hidden', () => {
  const s = L.createStore(mem()); s.load();
  assert.strictEqual(s.activeBanks().length, 8);
  assert.ok(s.addBank('بنك جديد'));
  s.setBankHidden('بنك الأردن', true);
  assert.ok(!s.activeBanks().includes('بنك الأردن'));
  assert.ok(s.activeBanks().includes('بنك جديد'));
  const s2 = L.createStore(s.book && (() => { const io = mem(); io.write('main', JSON.stringify(s.book())); return io; })()); s2.load();
  assert.ok(s2.book().banks.includes('بنك جديد'));
});
t('range and names', () => {
  const s = L.createStore(mem()); s.load();
  s.add(f({ date: '2026-12-01' })); s.add(f({ date: '2026-12-05', name: 'ب' })); s.add(f({ date: '2026-12-09', name: 'ج' }));
  assert.strictEqual(s.range('2026-12-01', '2026-12-05').length, 2);
  assert.deepStrictEqual(s.names(), ['ج', 'ب', 'أحمد علي']);
});
t('version compare', () => {
  assert.strictEqual(L.cmpVersion('1.2.10', '1.2.9'), 1);
  assert.strictEqual(L.cmpVersion('1.0', '1.0.0'), 0);
  assert.strictEqual(L.cmpVersion('0.9.9', '1.0.0'), -1);
});
t('xlsx bytes are a zip with the right parts', () => {
  const b = X.build([{ name: 'a', rows: [[{ v: 'x', t: 'head' }], [{ v: '2026-12-05', t: 'date' }, { v: 12.5, t: 'money' }]] }]);
  assert.strictEqual(b[0], 0x50); assert.strictEqual(b[1], 0x4b);
  assert.strictEqual(X.crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
  assert.strictEqual(X.serial('2026-12-05'), 46361);
  require('fs').writeFileSync('/tmp/sahb-test.xlsx', b);
});
t('typing a time with a number pad', () => {
  // simulate typing character by character, as the input handler does
  const type = (s) => { let v = ''; for (const ch of s) v = L.typeTime(v + ch, false); return v; };
  assert.strictEqual(type('10.33'), '10:33');
  assert.strictEqual(type('10,33'), '10:33');
  assert.strictEqual(type('1033'), '10:33');
  assert.strictEqual(type('930'), '9:30');
  assert.strictEqual(type('9.30'), '9:30');
  assert.strictEqual(type('0905'), '09:05');
  assert.strictEqual(type('2359'), '23:59');
  assert.strictEqual(type('١٠٫٣٣'), '10:33');
  assert.strictEqual(type('45'), '4:5');
  assert.strictEqual(type('.'), '');
  assert.strictEqual(L.typeTime('10', true), '10');       // deleting does not re-add the colon
  assert.strictEqual(L.typeTime('10:', true), '10:');
  for (const s of ['10.33', '1033', '930', '9.30', '0905']) assert.ok(L.parseTime(type(s)), s);
  assert.strictEqual(L.parseTime(type('10.33')), '10:33');
});
t('name matching ignores diacritics and hamza forms', () => {
  assert.strictEqual(L.normName('أَحمد'), L.normName('احمد'));
  assert.strictEqual(L.normName('إبراهيم'), L.normName('ابراهيم'));
  assert.strictEqual(L.normName('  فاطمة  '), L.normName('فاطمه'));
});
t('currencies: per-record, never summed together', () => {
  const s = L.createStore(mem()); s.load();
  assert.strictEqual(s.add(f({ amount: '100' })).rec.cur, 'ILS');           // default
  assert.strictEqual(s.add(f({ amount: '50', cur: 'USD' })).rec.cur, 'USD');
  s.add(f({ amount: '25.5', cur: 'USD', bank: 'بنك القدس' }));
  assert.strictEqual(s.add(f({ cur: 'XXX' })).rec.cur, 'ILS');              // unknown → default
  const t = L.totals(s.day('2026-12-05'));
  assert.deepStrictEqual(t.curOrder, ['ILS', 'USD']);
  assert.strictEqual(t.byCur.USD.total, 75.5);
  assert.strictEqual(t.byCur.ILS.total, 200);
  assert.strictEqual(t.byBank['بنك القدس'].byCur.USD.total, 25.5);
  assert.strictEqual(s.days()[0].byCur.USD.count, 2);
  // editing the currency
  const r = s.day('2026-12-05')[0];
  assert.strictEqual(s.update(r.id, f({ amount: '100', cur: 'JOD' })).rec.cur, 'JOD');
});
t('optional note', () => {
  const s = L.createStore(mem()); s.load();
  assert.strictEqual(s.add(f()).rec.note, '');
  const r = s.add(f({ note: '  دفعة   أولى ' })).rec;
  assert.strictEqual(r.note, 'دفعة أولى');
  assert.strictEqual(s.add(f({ note: 'x'.repeat(201) })).field, 'note');
  assert.strictEqual(s.update(r.id, f({ note: '' })).rec.note, '');
});
t('older data (no currency, symbol setting) opens as shekel', () => {
  const io = mem();
  io.write('main', JSON.stringify({ v: 1, settings: { theme: 'dark', currency: '₪' },
    records: [{ id: 'a', n: 1, name: 'قديم', bank: 'بنك فلسطين', amount: 10, time: '10:00', date: '2026-12-05' }] }));
  const s = L.createStore(io); s.load();
  assert.strictEqual(s.book().settings.currency, 'ILS');
  assert.strictEqual(s.get('a').cur, 'ILS');
  assert.strictEqual(s.get('a').note, '');
  assert.strictEqual(L.totals(s.day('2026-12-05')).byCur.ILS.total, 10);
});
console.log(n + ' tests passed');
