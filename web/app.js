/* app.js — the interface. One page, rebuilt from state; clicks are handled by delegation. */
(function () {
  'use strict';
  var L = SahbLib, X = SahbXlsx, N = Native;
  var SITE = 'https://jihadth4.github.io/sahb/';
  var RELEASE_PREFIX = 'https://github.com/jihadTH4/jihadTH4.github.io/releases/download/';
  var APP = document.getElementById('app');

  var store = L.createStore({ read: function (k) { return N.readKey(k); }, write: function (k, v) { N.writeKey(k, v); } });
  try { store.load(); } catch (e) { /* empty book */ }

  var S = {
    view: 'today',
    day: L.todayISO(),
    sheet: null,      // {mode:'add'|'edit', id}
    dialog: null,     // {title, msg, ok, danger, run}
    toast: '',
    exp: { range: 'day', from: L.todayISO(), to: L.todayISO() },
    pick: null,       // export format chosen: 'xlsx' | 'pdf'
    update: null,     // {version, notes, a}
    upd: null,        // {state:'idle'|'busy'|'error', n, total, msg}
    banner: store.notice()
  };

  /* ───────────── helpers ───────────── */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function defCur() { return L.normCur(store.book().settings.currency); }
  function sym(c) { return L.curInfo(c).sym; }
  function money(n, c) { return '<span class="num">' + esc(L.fmtMoney(n)) + '</span> ' + esc(sym(c || defCur())); }
  function moneyText(n, c) { return L.fmtMoney(n) + ' ' + sym(c || defCur()); }
  /** one line per currency: "5,600.5 ₪" / "300 $" */
  function sums(o, sep) {
    if (!o.curOrder.length) return money(0, defCur());
    return o.curOrder.map(function (c) { return '<span class="tl">' + money(o.byCur[c].total, c) + '</span>'; }).join(sep || '');
  }
  function $(sel, root) { return (root || APP).querySelector(sel); }

  var ICON = {
    today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
    history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
    export: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
    left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
    save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>'
  };

  /* ───────────── theme ───────────── */
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  function applyTheme() {
    var t = store.book().settings.theme;
    var light = t === 'light' || (t === 'auto' && mq && mq.matches);
    document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
    N.setBars(light ? '#f6f2ea' : '#0f0e0c', light);
  }
  if (mq && mq.addEventListener) mq.addEventListener('change', applyTheme);

  /* ───────────── views ───────────── */
  function topToday() {
    var d = S.day, isToday = d === L.todayISO();
    return '<div class="top"><div class="daybar">' +
      '<button class="iconbtn" data-act="day" data-n="-1" aria-label="اليوم السابق">' + ICON.right + '</button>' +
      '<label class="mid" style="position:relative;cursor:pointer"><b>' + esc(L.dayName(d)) + '</b><span>' + esc(L.dateLabel(d)) + '</span>' +
      '<input type="date" id="jump" value="' + d + '" aria-label="اختر اليوم" style="position:absolute;inset:0;opacity:0;width:100%;height:100%"></label>' +
      '<button class="iconbtn" data-act="day" data-n="1" aria-label="اليوم التالي">' + ICON.left + '</button></div>' +
      '<div class="jump">' + (isToday ? '' : '<button class="chip on" data-act="gotoday">العودة إلى اليوم</button>') + '</div></div>';
  }

  function bannerHtml() {
    var out = '';
    if (S.banner === 'restored') out += '<div class="banner warn"><b>استُعيدت النسخة السابقة</b>كان الملف الرئيسي تالفاً، وفُتحت آخر نسخة سليمة. قد تنقص آخر إضافة.<br><button class="linkbtn" data-act="banner">فهمت</button></div>';
    if (S.banner === 'lost') out += '<div class="banner warn"><b>تعذّر فتح البيانات</b>بدأ التطبيق بدفتر فارغ. إن كانت عندك نسخة احتياطية فاستعدها من الإعدادات.<br><button class="linkbtn" data-act="banner">فهمت</button></div>';
    if (S.update) out += '<div class="banner"><b>يتوفر إصدار جديد ' + esc(S.update.version) + '</b>' + esc(S.update.notes || '') + '<br><button class="linkbtn" data-act="upd-open">تحديث الآن</button></div>';
    return out;
  }

  function viewToday() {
    var recs = store.day(S.day), t = L.totals(recs);
    var h = topToday() + bannerHtml();
    h += '<div class="stats"><div class="stat"><small>عدد السحوبات</small><b class="num">' + t.count + '</b></div>' +
      '<div class="stat hero"><small>إجمالي المبلغ</small><b class="' + (t.curOrder.length > 1 ? 'multi' : '') + '">' + sums(t) + '</b></div></div>';
    if (t.order.length) {
      h += '<div class="banks">' + t.order.map(function (b) {
        return '<div class="bank"><small>' + esc(b) + ' · ' + t.byBank[b].count + '</small><b>' + sums(t.byBank[b]) + '</b></div>';
      }).join('') + '</div>';
    }
    if (!recs.length) {
      h += '<div class="empty"><b>لا توجد سحوبات في هذا اليوم</b>اضغط الزر الأصفر (+) لإضافة أول سحب.</div>';
    } else {
      h += '<div class="sec"><span>السحوبات بترتيب الإضافة</span><span>اضغط على سحب لتعديله</span></div><div class="list">';
      recs.forEach(function (r, i) {
        h += '<button class="row" data-act="edit" data-id="' + esc(r.id) + '"><span class="seq num">' + (i + 1) + '</span>' +
          '<span class="main"><b>' + esc(r.name) + '</b><small>' + esc(r.bank) + '</small>' +
          (r.note ? '<small class="note">' + esc(r.note) + '</small>' : '') + '</span>' +
          '<span class="amt">' + money(r.amount, r.cur) + '<small class="num">' + esc(r.time) + '</small></span></button>';
      });
      h += '</div>';
    }
    return h;
  }

  function viewHistory() {
    var days = store.days();
    var h = '<div class="top"><h1 class="title">سجل الأيام</h1></div>';
    if (!days.length) return h + '<div class="empty"><b>لا يوجد سجل بعد</b>تظهر هنا الأيام التي سجّلت فيها سحوباً.</div>';
    var month = '', open = false;
    days.forEach(function (d) {
      var m = d.date.slice(0, 7);
      if (m !== month) {
        if (open) h += '</div>';
        var mt = L.totals(store.range(m + '-01', m + '-31'));
        h += '<div class="sec"><span>' + esc(L.monthName(d.date) + ' ' + d.date.slice(0, 4)) + '</span><span>' + mt.count + ' سحب · ' + sums(mt, ' + ') + '</span></div><div class="list">';
        month = m; open = true;
      }
      h += '<button class="row" data-act="openday" data-d="' + d.date + '"><span class="main"><b>' + esc(L.dayName(d.date)) + ' · <span class="num">' + d.date + '</span></b><small>' + d.count + ' سحب</small></span>' +
        '<span class="amt">' + sums(d) + '</span></button>';
    });
    return h + (open ? '</div>' : '');
  }

  function expRange() {
    var e = S.exp, t = L.todayISO();
    if (e.range === 'day') return { from: S.day, to: S.day, label: L.dayName(S.day) + ' ' + L.dateLabel(S.day) };
    if (e.range === 'month') {
      var m = S.day.slice(0, 7);
      return { from: m + '-01', to: m + '-31', label: L.monthName(S.day) + ' ' + S.day.slice(0, 4) };
    }
    var f = L.parseISO(e.from) ? e.from : t, to = L.parseISO(e.to) ? e.to : t;
    if (f > to) { var x = f; f = to; to = x; }
    return { from: f, to: to, label: 'من ' + L.dateLabel(f) + ' إلى ' + L.dateLabel(to) };
  }

  function viewExport() {
    var r = expRange(), recs = store.range(r.from, r.to), t = L.totals(recs);
    var h = '<div class="top"><h1 class="title">تصدير</h1></div><div class="ex">';
    h += '<div class="seg"><button data-act="exp-range" data-v="day" class="' + (S.exp.range === 'day' ? 'on' : '') + '">هذا اليوم</button>' +
      '<button data-act="exp-range" data-v="month" class="' + (S.exp.range === 'month' ? 'on' : '') + '">الشهر</button>' +
      '<button data-act="exp-range" data-v="custom" class="' + (S.exp.range === 'custom' ? 'on' : '') + '">مدة محددة</button></div>';
    if (S.exp.range === 'custom') {
      h += '<div class="two"><div class="field"><label>من</label><input class="inp" type="date" id="exp-from" value="' + esc(S.exp.from) + '"></div>' +
        '<div class="field"><label>إلى</label><input class="inp" type="date" id="exp-to" value="' + esc(S.exp.to) + '"></div></div>';
    }
    h += '<div class="sum"><span>' + esc(r.label) + '</span><b>' + t.count + ' سحب · ' + sums(t, ' + ') + '</b></div>';
    h += '<div class="btns"><button class="btn pri" data-act="exp-pick" data-v="xlsx"' + (t.count ? '' : ' disabled style="opacity:.5"') + '>ملف Excel</button>' +
      '<button class="btn sec" data-act="exp-pick" data-v="pdf"' + (t.count ? '' : ' disabled style="opacity:.5"') + '>ملف PDF</button></div>';
    h += '<p style="color:var(--muted);font-size:14px">يُحفظ الملف في الجوال، ويمكنك أيضاً مشاركته مباشرة (واتساب وغيره).' + (t.count ? '' : ' لا توجد سحوبات في هذه المدة.') + '</p></div>';
    return h;
  }

  function viewSettings() {
    var b = store.book(), st = b.settings, v = N.appVersion();
    var h = '<div class="top"><h1 class="title">الإعدادات</h1></div>';
    h += '<div class="h3">المظهر</div><div class="set"><div class="it" style="display:block"><div class="seg" style="margin:0">' +
      [['auto', 'تلقائي'], ['light', 'فاتح'], ['dark', 'داكن']].map(function (x) {
        return '<button data-act="theme" data-v="' + x[0] + '" class="' + (st.theme === x[0] ? 'on' : '') + '">' + x[1] + '</button>';
      }).join('') + '</div></div>' +
      '<div class="it"><span>العملة الافتراضية<small>تُختار عند فتح نموذج جديد، وتغيّرها لكل سحب من النموذج نفسه</small></span><select class="inp" id="cur" style="width:130px">' +
      L.CURRENCIES.map(function (c) { return '<option value="' + c.code + '"' + (L.normCur(st.currency) === c.code ? ' selected' : '') + '>' + esc(c.sym + ' ' + c.name) + '</option>'; }).join('') + '</select></div></div>';
    h += '<div class="h3">البنوك</div><div class="set">';
    b.banks.forEach(function (x) {
      var hid = b.hidden.indexOf(x) >= 0;
      h += '<div class="it"><span' + (hid ? ' style="opacity:.5"' : '') + '>' + esc(x) + '</span><button class="chip' + (hid ? '' : ' on') + '" data-act="bank-toggle" data-b="' + esc(x) + '">' + (hid ? 'مخفي' : 'ظاهر') + '</button></div>';
    });
    h += '<div class="it"><input class="inp" id="newbank" placeholder="إضافة بنك آخر" maxlength="60"><button class="chip on" data-act="bank-add">إضافة</button></div></div>';
    h += '<div class="h3">النسخ الاحتياطي</div><div class="set">' +
      '<button class="it" data-act="backup-save"><span>حفظ نسخة احتياطية<small>ملف يحوي كل السحوبات</small></span>' + ICON.save + '</button>' +
      '<label class="it" style="cursor:pointer"><span>استعادة من نسخة<small>تحلّ محل البيانات الحالية</small></span><input type="file" id="restore" accept=".json,application/json" class="hide"><span class="chip">اختيار ملف</span></label></div>';
    h += '<div class="h3">عن التطبيق</div><div class="set">' +
      '<div class="it"><span>سجل السحب<small>الإصدار <span class="num">' + esc(v.name) + '</span></small></span></div>' +
      '<button class="it" data-act="upd-check"><span>البحث عن تحديث<small id="updmsg">' + esc(updMsg()) + '</small></span></button>' +
      '<button class="it" data-act="site"><span>صفحة التطبيق وروابط التنزيل</span></button></div>';
    return h;
  }

  function updMsg() {
    if (S.upd && S.upd.state === 'checking') return 'جارٍ البحث…';
    if (S.upd && S.upd.state === 'none') return 'أنت على آخر إصدار';
    if (S.upd && S.upd.state === 'error') return S.upd.msg;
    if (S.update) return 'يتوفر الإصدار ' + S.update.version;
    return 'يُتحقّق منها تلقائياً عند الفتح';
  }

  function nav() {
    function tab(id, label) { return '<button class="tab' + (S.view === id ? ' on' : '') + '" data-act="view" data-v="' + id + '">' + ICON[id] + '<span>' + label + '</span></button>'; }
    return '<nav class="nav">' + tab('today', 'اليوم') + tab('history', 'السجل') +
      '<button class="fab" data-act="add" aria-label="إضافة سحب">' + ICON.plus + '</button>' + tab('export', 'تصدير') + tab('settings', 'الإعدادات') + '</nav>';
  }

  function formSheet() {
    var sh = S.sheet, edit = sh.mode === 'edit', r = edit ? store.get(sh.id) : null;
    if (edit && !r) { S.sheet = null; return ''; }
    var banks = store.activeBanks();
    if (r && banks.indexOf(r.bank) < 0) banks = banks.concat([r.bank]);
    var selBank = r ? r.bank : (store.book().settings.lastBank || '');
    if (banks.indexOf(selBank) < 0) selBank = '';
    var date = r ? r.date : S.day;
    S.formCur = r ? L.normCur(r.cur) : (sh.cur || defCur());
    return '<div class="scrim" data-act="scrim"><div class="sheet" role="dialog" aria-label="' + (edit ? 'تعديل سحب' : 'إضافة سحب') + '"><div class="grab"></div>' +
      '<h2>' + (edit ? 'تعديل السحب' : 'إضافة سحب') + '</h2>' +
      '<div class="field"><label for="f-name">اسم صاحب البطاقة</label><input class="inp" id="f-name" autocomplete="off" value="' + esc(r ? r.name : '') + '"></div>' +
      '<div class="sugg" id="f-sugg"></div>' +
      '<div class="field"><label for="f-bank">البنك</label><select class="inp" id="f-bank"><option value="">اختر البنك…</option>' +
      banks.map(function (b) { return '<option' + (b === selBank ? ' selected' : '') + ' value="' + esc(b) + '">' + esc(b) + '</option>'; }).join('') +
      '<option value="__other">بنك آخر…</option></select></div>' +
      '<div class="field hide" id="f-other-w"><input class="inp" id="f-other" placeholder="اسم البنك" maxlength="60"></div>' +
      '<div class="two"><div class="field"><label for="f-amount">المبلغ المسحوب</label><input class="inp num" id="f-amount" inputmode="decimal" autocomplete="off" value="' + (r ? esc(String(r.amount)) : '') + '"></div>' +
      '<div class="field"><label for="f-time">وقت السحب <button class="linkbtn" data-act="now" type="button">الآن</button></label><input class="inp num" id="f-time" inputmode="decimal" autocomplete="off" placeholder="14:30" maxlength="5" value="' + (r ? esc(r.time) : '') + '"></div></div>' +
      '<div class="seg cur" id="f-cur" role="group" aria-label="العملة">' + L.CURRENCIES.map(function (c) {
        return '<button type="button" data-act="pick-cur" data-c="' + c.code + '" class="' + (c.code === S.formCur ? 'on' : '') + '"><b>' + esc(c.sym) + '</b> ' + esc(c.name) + '</button>';
      }).join('') + '</div>' +
      '<div class="field"><label for="f-date">التاريخ</label><input class="inp" type="date" id="f-date" value="' + date + '"></div>' +
      '<div class="field"><label for="f-note">ملاحظات (اختياري)</label><input class="inp" id="f-note" maxlength="200" autocomplete="off" value="' + esc(r ? r.note : '') + '"></div>' +
      '<div class="err" id="f-err" role="alert"></div>' +
      '<div class="btns"><button class="btn pri" data-act="save">' + (edit ? 'حفظ التعديل' : 'حفظ') + '</button>' +
      (edit ? '<button class="btn danger" data-act="del" data-id="' + esc(r.id) + '">' + ICON.trash + 'حذف</button>' : '<button class="btn sec" data-act="save-more">حفظ وإضافة آخر</button>') + '</div></div></div>';
  }

  /** saved names that match what is being typed, shown in the flow under the field (never over it) */
  function updateSugg() {
    var box = $('#f-sugg'), inp = $('#f-name');
    if (!box || !inp) return;
    var q = L.normName(inp.value), out = [];
    store.names().some(function (n) {
      var k = L.normName(n);
      if (k === q) return false;
      if (!q || k.indexOf(q) >= 0) out.push(n);
      return out.length >= 4;
    });
    box.innerHTML = out.map(function (n) { return '<button type="button" class="chip" data-act="pick-name" data-n="' + esc(n) + '">' + esc(n) + '</button>'; }).join('');
  }

  function dialogHtml() {
    var d = S.dialog;
    return '<div class="scrim mid" data-act="dlg-x"><div class="dlg" role="alertdialog"><h3>' + esc(d.title) + '</h3><p>' + esc(d.msg) + '</p>' +
      (d.progress ? '<div class="prog"><i id="progbar" style="width:' + d.progress + '%"></i></div>' : '') +
      '<div class="btns">' + (d.ok ? '<button class="btn ' + (d.danger ? 'danger' : 'pri') + '" data-act="dlg-ok">' + esc(d.ok) + '</button>' : '') +
      (d.cancel === false ? '' : '<button class="btn sec" data-act="dlg-no">' + esc(d.cancel || 'إلغاء') + '</button>') + '</div></div></div>';
  }

  function pickSheet() {
    var f = S.pick, name = f === 'xlsx' ? 'ملف Excel' : 'ملف PDF';
    return '<div class="scrim" data-act="scrim"><div class="sheet"><div class="grab"></div><h2>' + name + '</h2>' +
      '<div class="btns" style="flex-direction:column"><button class="btn pri block" data-act="exp-go" data-m="save">' + ICON.save + 'حفظ في الجوال</button>' +
      '<button class="btn sec block" data-act="exp-go" data-m="share">' + ICON.share + 'مشاركة (واتساب وغيره)</button></div></div></div>';
  }

  function render() {
    var v = S.view === 'history' ? viewHistory() : S.view === 'export' ? viewExport() : S.view === 'settings' ? viewSettings() : viewToday();
    APP.innerHTML = v + nav() + (S.sheet ? formSheet() : '') + (S.pick ? pickSheet() : '') + (S.dialog ? dialogHtml() : '') +
      (S.toast ? '<div class="toast" role="status">' + esc(S.toast) + '</div>' : '');
    applyTheme();
  }

  var toastTimer;
  function toast(msg, noRender) {
    S.toast = msg; if (!noRender) render();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { S.toast = ''; var t = $('.toast'); if (t) t.remove(); }, 2600);
  }

  /* ───────────── add / edit ───────────── */
  function readForm() {
    var bank = $('#f-bank').value;
    if (bank === '__other') bank = $('#f-other').value.trim();
    return { name: $('#f-name').value, bank: bank, amount: $('#f-amount').value, time: $('#f-time').value, date: $('#f-date').value, cur: S.formCur, note: $('#f-note').value };
  }

  function saveForm(more) {
    var f = readForm(), edit = S.sheet.mode === 'edit', res;
    try {
      res = edit ? store.update(S.sheet.id, f) : store.add(f);
    } catch (e) {
      $('#f-err').textContent = 'تعذّر حفظ البيانات في الجهاز. تأكد من وجود مساحة ثم أعد المحاولة.';
      return;
    }
    if (!res.ok) {
      $('#f-err').textContent = res.error;
      ['name', 'bank', 'amount', 'time', 'date', 'note'].forEach(function (k) {
        var el = $('#f-' + k); if (el) el.classList.toggle('bad', k === res.field);
      });
      var focus = $('#f-' + (res.field === 'bank' ? 'bank' : res.field)); if (focus) focus.focus();
      return;
    }
    store.setSetting('lastBank', res.rec.bank);
    S.day = res.rec.date;
    if (more && !edit) {
      S.sheet = { mode: 'add', cur: res.rec.cur };   // keep the chosen currency for the next one
      toast('تمت الإضافة. أضف سحباً آخر');
      var nm = $('#f-name'); if (nm) nm.focus();
      return;
    }
    S.sheet = null; S.view = 'today';
    render();
    toast(edit ? 'تم حفظ التعديل' : 'تمت إضافة السحب');
  }

  function confirmDelete(id) {
    var r = store.get(id);
    if (!r) return;
    S.dialog = {
      title: 'حذف هذا السحب؟',
      msg: r.name + ' · ' + moneyText(r.amount, r.cur) + ' · ' + r.time + '. لا يمكن التراجع عن الحذف.',
      ok: 'نعم، احذف', danger: true,
      run: function () {
        store.remove(id);
        S.sheet = null; S.dialog = null; render();
        toast('تم حذف السحب');
      }
    };
    render();
  }

  /* ───────────── export ───────────── */
  function rowsFor(recs) {
    var rows = [[{ v: 'الرقم', t: 'head' }, { v: 'التاريخ', t: 'head' }, { v: 'اليوم', t: 'head' }, { v: 'الوقت', t: 'head' },
      { v: 'اسم صاحب البطاقة', t: 'head' }, { v: 'البنك', t: 'head' }, { v: 'المبلغ', t: 'head' }, { v: 'العملة', t: 'head' }, { v: 'ملاحظات', t: 'head' }]];
    recs.forEach(function (r, i) {
      var c = L.normCur(r.cur);
      rows.push([i + 1, { v: r.date, t: 'date' }, L.dayName(r.date), r.time, r.name, r.bank, { v: r.amount, t: 'money' }, L.curInfo(c).sym + ' ' + L.curInfo(c).name, r.note || '']);
    });
    var tot = L.totals(recs);
    rows.push([]);
    tot.curOrder.forEach(function (c, i) {
      rows.push([null, null, null, null, { v: i === 0 ? 'الإجمالي' : '', t: 'bold' }, { v: tot.byCur[c].count + ' سحب', t: 'bold' }, { v: tot.byCur[c].total, t: 'boldMoney' }, { v: L.curInfo(c).sym + ' ' + L.curInfo(c).name, t: 'bold' }]);
    });
    return rows;
  }

  function buildXlsxBytes(recs) {
    var tot = L.totals(recs);
    var sum = [[{ v: 'البنك', t: 'head' }, { v: 'عدد السحوبات', t: 'head' }, { v: 'المبلغ', t: 'head' }, { v: 'العملة', t: 'head' }]];
    tot.order.forEach(function (b) {
      var o = tot.byBank[b];
      o.curOrder.forEach(function (c, i) { sum.push([i === 0 ? b : '', o.byCur[c].count, { v: o.byCur[c].total, t: 'money' }, L.curInfo(c).sym + ' ' + L.curInfo(c).name]); });
    });
    tot.curOrder.forEach(function (c, i) {
      sum.push([{ v: i === 0 ? 'الإجمالي' : '', t: 'bold' }, { v: tot.byCur[c].count, t: 'bold' }, { v: tot.byCur[c].total, t: 'boldMoney' }, { v: L.curInfo(c).sym + ' ' + L.curInfo(c).name, t: 'bold' }]);
    });
    return X.build([
      { name: 'السحوبات', cols: [8, 14, 12, 10, 30, 28, 16, 14, 34], freeze: 1, rows: rowsFor(recs) },
      { name: 'مجاميع البنوك', cols: [32, 16, 16, 14], freeze: 1, rows: sum }
    ]);
  }

  function pdfHtml(recs, r) {
    var tot = L.totals(recs);
    function td(x, cls) { return '<td' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(x) + '</td>'; }
    function cn(c) { return L.curInfo(c).sym + ' ' + L.curInfo(c).name; }
    var body = recs.map(function (x, i) {
      return '<tr>' + td(i + 1, 'n') + td(x.date, 'n') + td(L.dayName(x.date)) + td(x.time, 'n') + td(x.name) + td(x.bank) + td(L.fmtMoney(x.amount) + ' ' + sym(x.cur), 'n') + td(x.note || '') + '</tr>';
    }).join('');
    var totRows = tot.curOrder.map(function (c, i) {
      return '<tr class="tot"><td colspan="6">' + (i === 0 ? 'الإجمالي' : '') + ' (' + tot.byCur[c].count + ' سحب)</td><td class="n">' + esc(L.fmtMoney(tot.byCur[c].total) + ' ' + sym(c)) + '</td><td>' + esc(cn(c)) + '</td></tr>';
    }).join('');
    var banks = tot.order.map(function (b) {
      var o = tot.byBank[b];
      return '<tr>' + td(b) + td(o.count, 'n') + td(o.curOrder.map(function (c) { return L.fmtMoney(o.byCur[c].total) + ' ' + sym(c); }).join('  +  '), 'n') + '</tr>';
    }).join('');
    var head = tot.curOrder.map(function (c) { return L.fmtMoney(tot.byCur[c].total) + ' ' + sym(c); }).join(' + ');
    return '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>' +
      'body{font:13px/1.6 Tahoma,"Segoe UI","Noto Sans Arabic",Arial,sans-serif;color:#222;margin:0;padding:14mm}' +
      'h1{font-size:20px;margin:0 0 2px}p{margin:0 0 12px;color:#555}table{width:100%;border-collapse:collapse;margin-bottom:16px}' +
      'th{background:#f2c66e;text-align:center;padding:6px;border:1px solid #c9a24a}td{padding:5px 6px;border:1px solid #ccc}' +
      'td.n{text-align:center;direction:ltr}tr:nth-child(even) td{background:#faf6ec}.tot td{font-weight:700;background:#f2c66e}h2{font-size:15px;margin:10px 0 6px}' +
      '</style></head><body><h1>كشف سحوبات البطاقات</h1><p>' + esc(r.label) + ' · ' + tot.count + ' سحب · الإجمالي ' + esc(head) + '</p>' +
      '<table><thead><tr><th>#</th><th>التاريخ</th><th>اليوم</th><th>الوقت</th><th>اسم صاحب البطاقة</th><th>البنك</th><th>المبلغ</th><th>ملاحظات</th></tr></thead><tbody>' + body +
      totRows + '</tbody></table>' +
      '<h2>مجاميع البنوك</h2><table><thead><tr><th>البنك</th><th>عدد السحوبات</th><th>المبلغ</th></tr></thead><tbody>' + banks + '</tbody></table></body></html>';
  }

  function fileStem(r) { return r.from === r.to ? 'سحوبات ' + r.from : 'سحوبات ' + r.from + ' إلى ' + r.to; }

  function exportNow(fmt, mode) {
    var r = expRange(), recs = store.range(r.from, r.to);
    if (!recs.length) { toast('لا توجد سحوبات لتصديرها'); return; }
    var stem = fileStem(r), p;
    if (fmt === 'xlsx') {
      var bytes = buildXlsxBytes(recs), mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      p = mode === 'share' ? N.shareFile(stem + '.xlsx', mime, bytes) : N.saveFile(stem + '.xlsx', mime, bytes);
    } else {
      p = N.pdf(pdfHtml(recs, r), stem + '.pdf', mode);
    }
    p.then(function (res) {
      if (res && res.ok) toast(mode === 'share' ? 'فُتحت قائمة المشاركة' : 'تم حفظ الملف');
      else if (res && res.msg) toast(res.msg);
    });
  }

  /* ───────────── backup ───────────── */
  function backupSave() {
    var bytes = new TextEncoder().encode(JSON.stringify(store.book(), null, 1));
    N.saveFile('نسخة سجل السحب ' + L.todayISO() + '.json', 'application/json', bytes).then(function (r) {
      if (r && r.ok) toast('تم حفظ النسخة الاحتياطية'); else if (r && r.msg) toast(r.msg);
    });
  }

  function restoreFrom(file) {
    var fr = new FileReader();
    fr.onload = function () {
      var obj;
      try { obj = JSON.parse(String(fr.result)); } catch (e) { toast('الملف ليس نسخة صالحة'); return; }
      var b = L.sanitizeBook(obj);
      if (!Array.isArray(obj.records)) { toast('الملف ليس نسخة صالحة'); return; }
      S.dialog = {
        title: 'استعادة هذه النسخة؟', msg: 'فيها ' + b.records.length + ' سحب، وستحل محل كل البيانات الحالية.', ok: 'استعادة', danger: true,
        run: function () { try { store.replace(b); } catch (e) { toast('تعذّر الحفظ'); return; } S.dialog = null; S.view = 'today'; render(); toast('تمت الاستعادة'); }
      };
      render();
    };
    fr.readAsText(file);
  }

  /* ───────────── updates ───────────── */
  function checkUpdate(manual) {
    if (!N.isAndroid) { if (manual) { S.upd = { state: 'error', msg: 'التحديث من داخل التطبيق متاح على أندرويد فقط' }; render(); } return; }
    if (manual) { S.upd = { state: 'checking' }; render(); }
    var dec = new TextDecoder(), body;
    N.getSmall(SITE + 'version.json').then(function (b) {
      body = b;
      return N.getSmall(SITE + 'version.sig');
    }).then(function (sig) {
      if (!N.verifySig(body, dec.decode(sig).trim())) throw new Error('توقيع معلومات التحديث غير صحيح');
      var m = JSON.parse(dec.decode(body)), a = m.android, v = N.appVersion();
      if (!a || !a.url || !(a.url.indexOf(SITE) === 0 || a.url.indexOf(RELEASE_PREFIX) === 0)) throw new Error('معلومات التحديث غير صالحة');
      if (a.versionCode > v.code && L.cmpVersion(m.version, v.name) > 0) {
        S.update = { version: m.version, notes: m.notes, a: a };
        S.upd = null;
      } else { S.update = null; S.upd = manual ? { state: 'none' } : null; }
      render();
    }).catch(function (e) {
      S.upd = manual ? { state: 'error', msg: 'تعذّر التحقق: ' + (e && e.message ? e.message : 'لا يوجد اتصال') } : null;
      render();
    });
  }

  function startUpdate() {
    var a = S.update.a;
    S.dialog = { title: 'جارٍ تنزيل الإصدار ' + S.update.version, msg: 'لا تغلق التطبيق.', progress: 1, cancel: false };
    render();
    N.updateApk(a, function (n, total) {
      var bar = $('#progbar'); if (bar && total) bar.style.width = Math.min(100, Math.round(n * 100 / total)) + '%';
    }).then(function (r) {
      if (r.status === 'install') { S.dialog = { title: 'التثبيت', msg: 'أكّد التثبيت في نافذة أندرويد، ثم يُفتح التطبيق بالإصدار الجديد.', ok: 'حسناً', cancel: false, run: function () { S.dialog = null; render(); } }; }
      else if (r.status === 'permission') {
        S.dialog = { title: 'يلزم السماح بالتثبيت', msg: 'اسمح لـ«سجل السحب» بتثبيت التحديثات من الإعدادات ثم ارجع وأعد المحاولة.', ok: 'فتح الإعدادات', run: function () { N.updatePermission(); S.dialog = null; render(); } };
      } else {
        S.dialog = { title: 'لم يكتمل التحديث', msg: r.msg || 'حدث خطأ. أعد المحاولة لاحقاً.', ok: 'حسناً', cancel: false, run: function () { S.dialog = null; render(); } };
      }
      render();
    });
  }

  /* ───────────── events ───────────── */
  APP.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'scrim' || act === 'dlg-x') {
      if (e.target !== el) return; // only the backdrop itself
      if (act === 'dlg-x' && S.dialog && S.dialog.progress) return;
      S.sheet = null; S.pick = null; S.dialog = null; render(); return;
    }
    switch (act) {
      case 'view': S.view = el.getAttribute('data-v'); S.sheet = null; render(); window.scrollTo(0, 0); break;
      case 'day': S.day = L.addDays(S.day, +el.getAttribute('data-n')); render(); break;
      case 'gotoday': S.day = L.todayISO(); render(); break;
      case 'openday': S.day = el.getAttribute('data-d'); S.view = 'today'; render(); window.scrollTo(0, 0); break;
      case 'add': S.sheet = { mode: 'add' }; render(); break;
      case 'edit': S.sheet = { mode: 'edit', id: el.getAttribute('data-id') }; render(); break;
      case 'save': saveForm(false); break;
      case 'save-more': saveForm(true); break;
      case 'now': $('#f-time').value = L.nowHM(); break;
      case 'pick-cur':
        S.formCur = el.getAttribute('data-c');
        APP.querySelectorAll('#f-cur button').forEach(function (b) { b.classList.toggle('on', b === el); });
        break;
      case 'pick-name': $('#f-name').value = el.getAttribute('data-n'); updateSugg(); $('#f-amount').focus(); break;
      case 'del': confirmDelete(el.getAttribute('data-id')); break;
      case 'dlg-ok': if (S.dialog && S.dialog.run) S.dialog.run(); break;
      case 'dlg-no': S.dialog = null; render(); break;
      case 'banner': S.banner = ''; render(); break;
      case 'exp-range': S.exp.range = el.getAttribute('data-v'); render(); break;
      case 'exp-pick': S.pick = el.getAttribute('data-v'); render(); break;
      case 'exp-go': var f = S.pick; S.pick = null; render(); exportNow(f, el.getAttribute('data-m')); break;
      case 'theme': store.setSetting('theme', el.getAttribute('data-v')); render(); break;
      case 'bank-toggle':
        var nm = el.getAttribute('data-b'), hidden = store.book().hidden.indexOf(nm) >= 0;
        if (!hidden && store.activeBanks().length <= 1) { toast('يجب أن يبقى بنك واحد ظاهراً'); break; }
        store.setBankHidden(nm, !hidden); render(); break;
      case 'bank-add':
        var inp = $('#newbank');
        if (inp && store.addBank(inp.value)) { render(); toast('أُضيف البنك'); } else toast('اكتب اسم البنك');
        break;
      case 'backup-save': backupSave(); break;
      case 'upd-check': checkUpdate(true); break;
      case 'upd-open': startUpdate(); break;
      case 'site': N.openUrl(SITE); break;
    }
  });

  APP.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'jump' && L.parseISO(t.value)) { S.day = t.value; render(); }
    else if (t.id === 'exp-from' || t.id === 'exp-to') { S.exp[t.id === 'exp-from' ? 'from' : 'to'] = t.value; render(); }
    else if (t.id === 'f-bank') { $('#f-other-w').classList.toggle('hide', t.value !== '__other'); if (t.value === '__other') $('#f-other').focus(); }
    else if (t.id === 'cur') { store.setSetting('currency', L.normCur(t.value)); toast('تم الحفظ'); }
    else if (t.id === 'restore' && t.files && t.files[0]) { restoreFrom(t.files[0]); t.value = ''; }
  });

  APP.addEventListener('input', function (e) {
    var t = e.target;
    if (t.classList && t.classList.contains('bad')) t.classList.remove('bad');
    if (t.id === 'f-time') {
      // number pad: 10.33 / 1033 / 930 → 10:33 / 10:33 / 9:30
      var v = L.typeTime(t.value, !!(e.inputType && e.inputType.indexOf('delete') === 0));
      if (v !== t.value) t.value = v;
    }
    if (t.id === 'f-name') updateSugg();
  });

  APP.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && S.sheet && e.target.tagName === 'INPUT' && e.target.type !== 'date') { e.preventDefault(); saveForm(false); }
    if (e.key === 'Escape') window.sahbBack();
  });

  // Android back button: close the top layer first
  window.sahbBack = function () {
    if (S.dialog && !S.dialog.progress) { S.dialog = null; render(); return true; }
    if (S.pick) { S.pick = null; render(); return true; }
    if (S.sheet) { S.sheet = null; render(); return true; }
    if (S.view !== 'today') { S.view = 'today'; render(); return true; }
    return false;
  };

  window.__sahb = { S: S, store: store, render: render }; // for tests
  render();
  setTimeout(function () { checkUpdate(false); }, 2500);
})();
