/* lib.js — pure logic (no DOM): dates, money, totals, the data store.
   Works in the app, in a browser and under Node (tests). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SahbLib = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULT_BANKS = [
    'بنك فلسطين',
    'البنك الإسلامي الفلسطيني',
    'البنك العربي الإسلامي',
    'البنك العربي',
    'بنك القاهرة عمان',
    'بنك القدس',
    'بنك الأردن',
    'البنك العقاري المصري'
  ];

  var DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول',
    'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];

  var CURRENCIES = [
    { code: 'ILS', sym: '₪', name: 'شيكل' },
    { code: 'USD', sym: '$', name: 'دولار' },
    { code: 'JOD', sym: 'د.أ', name: 'دينار' },
    { code: 'EUR', sym: '€', name: 'يورو' }
  ];
  function curInfo(code) {
    for (var i = 0; i < CURRENCIES.length; i++) if (CURRENCIES[i].code === code) return CURRENCIES[i];
    return CURRENCIES[0];
  }
  /** accepts a code ("USD") or an old-style symbol ("₪", "$"); anything else → ILS */
  function normCur(c) {
    c = String(c == null ? '' : c).trim();
    for (var i = 0; i < CURRENCIES.length; i++) if (CURRENCIES[i].code === c.toUpperCase() || CURRENCIES[i].sym === c) return CURRENCIES[i].code;
    return 'ILS';
  }

  function toLatinDigits(t) {
    return String(t == null ? '' : t)
      .replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); });
  }

  /** Live formatting while the user types a time with a number pad: 10.33 → 10:33, 1033 → 10:33, 930 → 9:30. */
  function typeTime(raw, deleting) {
    var t = toLatinDigits(raw);
    var sep = /[.:,٫\s]/.exec(t);
    if (sep) {
      var h = t.slice(0, sep.index).replace(/\D/g, '').slice(0, 2);
      var m = t.slice(sep.index + 1).replace(/\D/g, '').slice(0, 2);
      return h ? h + ':' + m : '';
    }
    var d = t.replace(/\D/g, '').slice(0, 4);
    if (d.length <= 1) return d;
    if (d.length === 2) return +d <= 23 ? (deleting ? d : d + ':') : d[0] + ':' + d[1];
    if (d.length === 3) return d[0] + ':' + d.slice(1);
    return d.slice(0, 2) + ':' + d.slice(2);
  }

  /** for matching typed names against saved ones: ignores diacritics, hamza forms, ta marbuta, case */
  function normName(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ').trim();
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayISO(now) { return isoOf(now || new Date()); }
  function nowHM(now) { var d = now || new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  /** "2026-12-05" → local Date at noon (avoids DST edges); null when invalid. */
  function parseISO(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0);
    return isoOf(d) === s ? d : null;
  }

  function addDays(iso, n) {
    var d = parseISO(iso);
    if (!d) return iso;
    d.setDate(d.getDate() + n);
    return isoOf(d);
  }

  function dayName(iso) { var d = parseISO(iso); return d ? DAYS[d.getDay()] : ''; }
  function monthName(iso) { var d = parseISO(iso); return d ? MONTHS[d.getMonth()] : ''; }
  /** "5 كانون الأول 2026" */
  function dateLabel(iso) {
    var d = parseISO(iso);
    return d ? d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() : '';
  }

  /** Accepts Arabic-Indic digits and separators; returns a positive number or NaN. */
  function parseAmount(s) {
    if (typeof s === 'number') return isFinite(s) && s > 0 ? Math.round(s * 100) / 100 : NaN;
    var t = String(s == null ? '' : s).trim();
    t = t.replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); })
      .replace(/[٫]/g, '.').replace(/[٬،,\s]/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
    var n = parseFloat(t);
    return n > 0 && n < 1e9 ? Math.round(n * 100) / 100 : NaN;
  }

  function fmtMoney(n) {
    var neg = n < 0;
    var c = Math.round(Math.abs(n) * 100);
    var whole = Math.floor(c / 100), frac = c % 100;
    var w = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + w + (frac ? '.' + pad(frac).replace(/0$/, '') : '');
  }

  /** "930", "9:30", "٠٩٫٣٠", "21.05" → "HH:MM" (24-hour) or null */
  function parseTime(s) {
    var t = String(s == null ? '' : s).trim()
      .replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); });
    var m = /^(\d{1,2})\s*[:.٫]\s*(\d{1,2})$/.exec(t) || /^(\d{1,2})(\d{2})$/.exec(t);
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (h > 23 || mi > 59) return null;
    return pad(h) + ':' + pad(mi);
  }

  function validTime(s) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(s || ''); }

  /** Returns {ok, error, rec} for the fields of the add/edit form. */
  function checkRecord(f) {
    var name = String(f.name || '').replace(/\s+/g, ' ').trim();
    var bank = String(f.bank || '').trim();
    var amount = parseAmount(f.amount);
    if (!name) return { ok: false, error: 'اكتب اسم صاحب البطاقة', field: 'name' };
    if (name.length > 80) return { ok: false, error: 'الاسم طويل جداً', field: 'name' };
    if (!bank) return { ok: false, error: 'اختر البنك', field: 'bank' };
    if (isNaN(amount)) return { ok: false, error: 'اكتب مبلغاً صحيحاً أكبر من صفر', field: 'amount' };
    var note = String(f.note == null ? '' : f.note).replace(/\s+/g, ' ').trim();
    if (note.length > 200) return { ok: false, error: 'الملاحظة طويلة (الحد 200 حرفاً)', field: 'note' };
    var tm = parseTime(f.time);
    if (!tm) return { ok: false, error: 'اكتب وقت السحب', field: 'time' };
    if (!parseISO(f.date)) return { ok: false, error: 'التاريخ غير صحيح', field: 'date' };
    return { ok: true, rec: { name: name, bank: bank, amount: amount, cur: normCur(f.cur), time: tm, date: f.date, note: note } };
  }

  function round2(n) { return Math.round(n * 100) / 100; }

  /** Amounts in different currencies are never added together: every sum is kept per currency. */
  function totals(records) {
    var out = { count: 0, byCur: {}, curOrder: [], byBank: {}, order: [] };
    function add(o, c, a) {
      var x = o.byCur[c];
      if (!x) { x = o.byCur[c] = { count: 0, total: 0 }; o.curOrder.push(c); }
      x.count++; x.total = round2(x.total + a);
    }
    records.forEach(function (r) {
      var c = normCur(r.cur);
      out.count++;
      add(out, c, r.amount);
      var b = out.byBank[r.bank];
      if (!b) { b = out.byBank[r.bank] = { count: 0, byCur: {}, curOrder: [] }; out.order.push(r.bank); }
      b.count++;
      add(b, c, r.amount);
    });
    function byList(o) {
      o.curOrder.sort(function (x, y) { return CURRENCIES.indexOf(curInfo(x)) - CURRENCIES.indexOf(curInfo(y)); });
    }
    byList(out);
    out.order.forEach(function (k) { byList(out.byBank[k]); });
    return out;
  }

  /* ───────────── data store ─────────────
     io = { read():string|null, write(string):void }. The whole book is one small
     JSON document; the previous copy is kept as a fallback when the main file is damaged. */
  var VERSION = 1;

  function emptyBook() { return { v: VERSION, banks: DEFAULT_BANKS.slice(), hidden: [], records: [], settings: { theme: 'auto', currency: 'ILS' }, seq: 0 }; }

  function sanitizeBook(b) {
    var out = emptyBook();
    if (!b || typeof b !== 'object') return out;
    if (Array.isArray(b.banks)) {
      var seen = {};
      out.banks = [];
      b.banks.forEach(function (x) {
        x = String(x || '').trim();
        if (x && !seen[x]) { seen[x] = 1; out.banks.push(x); }
      });
      DEFAULT_BANKS.forEach(function (x) { if (!seen[x]) out.banks.push(x); });
    }
    if (Array.isArray(b.hidden)) out.hidden = b.hidden.filter(function (x) { return out.banks.indexOf(x) >= 0; });
    if (b.settings && typeof b.settings === 'object') {
      if (['auto', 'light', 'dark'].indexOf(b.settings.theme) >= 0) out.settings.theme = b.settings.theme;
      if (typeof b.settings.currency === 'string') out.settings.currency = normCur(b.settings.currency);
      if (typeof b.settings.lastBank === 'string' && b.settings.lastBank.length <= 60) out.settings.lastBank = b.settings.lastBank;
    }
    if (Array.isArray(b.records)) {
      b.records.forEach(function (r) {
        if (!r || typeof r !== 'object') return;
        var c = checkRecord(r);
        if (!c.ok) return;
        var rec = c.rec;
        rec.id = typeof r.id === 'string' && r.id ? r.id : 'r' + (++out.seq);
        rec.n = typeof r.n === 'number' ? r.n : out.records.length + 1; // order of entry
        rec.at = typeof r.at === 'number' ? r.at : 0;
        if (out.banks.indexOf(rec.bank) < 0) out.banks.push(rec.bank);
        out.records.push(rec);
      });
    }
    var maxN = 0;
    out.records.forEach(function (r) { if (r.n > maxN) maxN = r.n; });
    out.seq = Math.max(typeof b.seq === 'number' ? b.seq : 0, maxN, out.records.length);
    return out;
  }

  function createStore(io, clock) {
    var book = emptyBook();
    var notice = '';
    var now = clock || function () { return Date.now(); };

    function parse(text) {
      try { return sanitizeBook(JSON.parse(text)); } catch (e) { return null; }
    }

    function load() {
      var main = io.read('main');
      if (main == null) {
        var prev0 = io.read('prev');
        if (prev0 != null) { var p0 = parse(prev0); if (p0) { book = p0; notice = 'restored'; return; } }
        book = emptyBook();
        return;
      }
      var b = parse(main);
      if (b) { book = b; return; }
      var prev = io.read('prev');
      var p = prev == null ? null : parse(prev);
      if (p) { book = p; notice = 'restored'; } else { book = emptyBook(); notice = 'lost'; }
    }

    function save() {
      var text = JSON.stringify(book);
      var cur = io.read('main');
      if (cur != null && parse(cur)) io.write('prev', cur);
      io.write('main', text);
    }

    function nextId() { book.seq++; return 'r' + book.seq + '-' + now().toString(36); }

    return {
      load: load,
      save: save,
      notice: function () { var n = notice; notice = ''; return n; },
      book: function () { return book; },
      replace: function (b) { book = sanitizeBook(b); save(); },
      add: function (f) {
        var c = checkRecord(f);
        if (!c.ok) return c;
        var rec = c.rec;
        rec.id = nextId();
        rec.n = book.seq;
        rec.at = now();
        if (book.banks.indexOf(rec.bank) < 0) book.banks.push(rec.bank);
        book.records.push(rec);
        save();
        return { ok: true, rec: rec };
      },
      update: function (id, f) {
        var i = indexOf(id);
        if (i < 0) return { ok: false, error: 'السجل غير موجود' };
        var c = checkRecord(f);
        if (!c.ok) return c;
        var old = book.records[i];
        c.rec.id = old.id; c.rec.n = old.n; c.rec.at = old.at;
        if (book.banks.indexOf(c.rec.bank) < 0) book.banks.push(c.rec.bank);
        book.records[i] = c.rec;
        save();
        return { ok: true, rec: c.rec };
      },
      remove: function (id) {
        var i = indexOf(id);
        if (i < 0) return false;
        book.records.splice(i, 1);
        save();
        return true;
      },
      get: function (id) { var i = indexOf(id); return i < 0 ? null : book.records[i]; },
      /** records of one day, in the order they were entered */
      day: function (iso) {
        return book.records.filter(function (r) { return r.date === iso; }).sort(function (a, b) { return a.n - b.n; });
      },
      /** records between two dates (inclusive), by date then entry order */
      range: function (from, to) {
        return book.records.filter(function (r) { return r.date >= from && r.date <= to; })
          .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.n - b.n; });
      },
      /** [{date, count, total}] newest day first */
      days: function () {
        var m = {};
        book.records.forEach(function (r) { (m[r.date] || (m[r.date] = [])).push(r); });
        return Object.keys(m).sort().reverse().map(function (k) {
          var t = totals(m[k]);
          return { date: k, count: t.count, byCur: t.byCur, curOrder: t.curOrder };
        });
      },
      names: function () {
        var seen = {}, out = [];
        book.records.slice().sort(function (a, b) { return b.n - a.n; }).forEach(function (r) {
          if (!seen[r.name]) { seen[r.name] = 1; out.push(r.name); }
        });
        return out;
      },
      activeBanks: function () { return book.banks.filter(function (b) { return book.hidden.indexOf(b) < 0; }); },
      setSetting: function (k, v) { book.settings[k] = v; save(); },
      addBank: function (name) {
        name = String(name || '').trim();
        if (!name || name.length > 60) return false;
        if (book.banks.indexOf(name) < 0) book.banks.push(name);
        var h = book.hidden.indexOf(name);
        if (h >= 0) book.hidden.splice(h, 1);
        save();
        return true;
      },
      setBankHidden: function (name, hide) {
        var h = book.hidden.indexOf(name);
        if (hide && h < 0 && book.banks.indexOf(name) >= 0) book.hidden.push(name);
        if (!hide && h >= 0) book.hidden.splice(h, 1);
        save();
      }
    };

    function indexOf(id) {
      for (var i = 0; i < book.records.length; i++) if (book.records[i].id === id) return i;
      return -1;
    }
  }

  /** version compare "1.2.10" > "1.2.9" */
  function cmpVersion(a, b) {
    var x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var p = x[i] || 0, q = y[i] || 0;
      if (p !== q) return p < q ? -1 : 1;
    }
    return 0;
  }

  return {
    DEFAULT_BANKS: DEFAULT_BANKS, DAYS: DAYS, MONTHS: MONTHS,
    pad: pad, isoOf: isoOf, todayISO: todayISO, nowHM: nowHM, parseISO: parseISO, addDays: addDays,
    CURRENCIES: CURRENCIES, curInfo: curInfo, normCur: normCur, typeTime: typeTime, normName: normName,
    dayName: dayName, monthName: monthName, dateLabel: dateLabel,
    parseAmount: parseAmount, parseTime: parseTime, fmtMoney: fmtMoney, validTime: validTime,
    checkRecord: checkRecord, totals: totals, emptyBook: emptyBook, sanitizeBook: sanitizeBook,
    createStore: createStore, cmpVersion: cmpVersion
  };
});
