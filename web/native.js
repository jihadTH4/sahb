/* native.js — the one place that talks to the Android shell (window.AndroidSAHB),
   with browser fallbacks so the same page also runs in a plain browser (and in tests). */
(function () {
  'use strict';
  var A = window.AndroidSAHB || null;
  var enc = new TextEncoder(), dec = new TextDecoder();

  function b64FromBytes(u8) {
    var s = '', CH = 0x8000;
    for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(s);
  }
  function bytesFromB64(b) {
    var s = atob(b), u = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }

  var pending = {}, seq = 0;
  function wait(prefix) {
    var id = prefix + (++seq);
    return { id: id, p: new Promise(function (res) { pending[id] = res; }) };
  }
  function settle(id, v) { var f = pending[id]; if (f) { delete pending[id]; f(v); } }

  // callbacks the Android shell calls
  window.sahbSaveDone = function (id, ok, msg) { settle(id, { ok: !!ok, msg: msg || '' }); };
  window.sahbHttpDone = function (id, status, bodyB64, err) { settle(id, { status: status, body: bodyB64 ? bytesFromB64(bodyB64) : new Uint8Array(0), error: err || '' }); };
  window.sahbPdfDone = function (id, ok, msg) { settle(id, { ok: !!ok, msg: msg || '' }); };
  var updHandlers = { progress: null, done: null };
  window.sahbUpdProgress = function (id, n, total) { if (updHandlers.progress) updHandlers.progress(n, total); };
  window.sahbUpdDone = function (id, status, msg) { if (updHandlers.done) updHandlers.done(status, msg); };

  function download(name, mime, bytes) {
    var url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  window.Native = {
    isAndroid: !!A,

    /* storage: key "main" | "prev" */
    readKey: function (k) {
      if (A) {
        var b = A.fsRead('book/' + k + '.json');
        return b == null ? null : dec.decode(bytesFromB64(b));
      }
      try { return localStorage.getItem('sahb.' + k); } catch (e) { return null; }
    },
    writeKey: function (k, text) {
      if (A) {
        var err = A.fsWrite('book/' + k + '.json', b64FromBytes(enc.encode(text)));
        if (err) throw new Error(err);
        return;
      }
      localStorage.setItem('sahb.' + k, text);
    },

    /** save to a place the user chooses (Android: system file picker) */
    saveFile: function (name, mime, bytes) {
      if (A) {
        var w = wait('s');
        A.saveFile(w.id, name, mime, b64FromBytes(bytes));
        return w.p;
      }
      download(name, mime, bytes);
      return Promise.resolve({ ok: true, msg: '' });
    },
    /** share sheet (WhatsApp, email, …) */
    shareFile: function (name, mime, bytes) {
      if (A) {
        var w = wait('h');
        A.shareFile(w.id, name, mime, b64FromBytes(bytes));
        return w.p;
      }
      try {
        var f = new File([bytes], name, { type: mime });
        if (navigator.canShare && navigator.canShare({ files: [f] })) {
          return navigator.share({ files: [f], title: name }).then(function () { return { ok: true, msg: '' }; },
            function () { return { ok: false, msg: '' }; });
        }
      } catch (e) { /* fall through */ }
      download(name, mime, bytes);
      return Promise.resolve({ ok: true, msg: '' });
    },
    /** html → PDF. mode: "save" | "share". Browser: print dialog. */
    pdf: function (html, name, mode) {
      if (A) {
        var w = wait('p');
        A.exportPdf(w.id, name, html, mode);
        return w.p;
      }
      var fr = document.createElement('iframe');
      fr.style.cssText = 'position:fixed;inset-inline-start:-9999px;width:800px;height:600px;border:0';
      document.body.appendChild(fr);
      fr.srcdoc = html;
      fr.onload = function () {
        try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { /* ignore */ }
        setTimeout(function () { fr.remove(); }, 4000);
      };
      return Promise.resolve({ ok: true, msg: '' });
    },

    setBars: function (color, light) { if (A) A.setBars(color, !!light); },
    copyText: function (t) { if (A) A.copyText(t); else if (navigator.clipboard) navigator.clipboard.writeText(t); },

    /* updates */
    appVersion: function () { return A ? { name: A.appVersionName(), code: +A.appVersionCode() } : { name: '0.0.0', code: 0 }; },
    getSmall: function (url) {
      if (A) {
        var w = wait('g');
        A.httpGet(w.id, url);
        return w.p.then(function (r) {
          if (r.error) throw new Error(r.error);
          if (r.status !== 200) throw new Error('HTTP ' + r.status);
          return r.body;
        });
      }
      return fetch(url, { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
      }).then(function (b) { return new Uint8Array(b); });
    },
    verifySig: function (bodyBytes, sigText) {
      return A ? A.verifySig(b64FromBytes(bodyBytes), String(sigText)) === true : false;
    },
    updateApk: function (m, onProgress) {
      return new Promise(function (res) {
        updHandlers.progress = onProgress;
        updHandlers.done = function (status, msg) { res({ status: status, msg: msg }); };
        A.updateApk('u1', m.url, m.sha256, String(m.size), String(m.versionCode || 0));
      });
    },
    updatePermission: function () { if (A) A.updatePermission(); },
    openUrl: function (u) { if (A) A.openUrl(u); else window.open(u, '_blank', 'noopener'); },

    bytes: { b64: b64FromBytes, fromB64: bytesFromB64 }
  };
})();
