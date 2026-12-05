package com.sahb.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PdfWriter;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * سجل السحب على الهاتف.
 * الواجهة (HTML/JS) تعمل داخل WebView، وهذا الملف يوفر لها فقط: حفظ ملفات البيانات في مجلد التطبيق الخاص،
 * حفظ ملفات التصدير حيث يختار المستخدم، مشاركتها (واتساب وغيره)، إنشاء PDF، والتحديث الموقّع.
 * لا يوجد حساب ولا خادم، والاتصال الوحيد بالإنترنت قراءة معلومات التحديث من موقع التطبيق.
 */
public class MainActivity extends ComponentActivity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/assets/web/index.html";

    // نفس المفتاح العام الذي تثبّته تطبيقات المطوّر الأخرى (دفتري). المفتاح الخاص لا يغادر جهاز المطوّر ولا أسرار GitHub.
    private static final byte[] UPDATE_KEY = Base64.decode("X9Do+V4qD4izmfyKOK/nHPdsTvptUNRQox9M1qFY/1s=", Base64.DEFAULT);

    private WebView web;
    private WebView pdfWeb; // خفي، لإنشاء ملفات PDF
    private File root;

    private ActivityResultLauncher<String[]> openLauncher;
    private ValueCallback<Uri[]> fileCallback;
    private ActivityResultLauncher<Intent> saveLauncher;
    private String saveId;
    private byte[] saveBytes;
    private final Net site = new Net();
    private Updater updater;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        root = getFilesDir();

        openLauncher = registerForActivityResult(new ActivityResultContracts.OpenDocument(), uri -> {
            if (fileCallback != null) {
                fileCallback.onReceiveValue(uri == null ? null : new Uri[]{uri});
                fileCallback = null;
            }
        });

        saveLauncher = registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), res -> {
            String id = saveId;
            byte[] data = saveBytes;
            saveId = null;
            saveBytes = null;
            if (id == null) return;
            Uri uri = res.getData() == null ? null : res.getData().getData();
            if (res.getResultCode() != Activity.RESULT_OK || uri == null || data == null) {
                done(id, false, "");
                return;
            }
            try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                if (out == null) throw new IOException("no stream");
                out.write(data);
                done(id, true, "");
            } catch (IOException e) {
                done(id, false, "تعذر حفظ الملف");
            }
        });

        updater = new Updater(this, this::js);
        if (Updater.ACTION_STATUS.equals(getIntent().getAction())) updater.onStatus(getIntent());

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0F0E0C"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/assets/", this::asset)
                .build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return loader.shouldInterceptRequest(req.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !HOST.equals(req.getUrl().getHost()); // لا تنقل إلى أي موقع خارجي
            }
        });
        // لاختيار ملف النسخة الاحتياطية عند الاستعادة
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    openLauncher.launch(new String[]{"*/*"});
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidSAHB");

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                web.evaluateJavascript("(window.sahbBack ? window.sahbBack() : false)", v -> {
                    if (!"true".equals(v)) moveTaskToBack(true);
                });
            }
        });

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(START);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        site.shutdown();
        if (pdfWeb != null) pdfWeb.destroy();
        web.destroy();
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null && Updater.ACTION_STATUS.equals(intent.getAction())) updater.onStatus(intent);
    }

    /* ───────────── ملفات الواجهة من داخل التطبيق ───────────── */

    private WebResourceResponse asset(String path) {
        try {
            InputStream in = getAssets().open(path);
            String mime = mimeOf(path);
            boolean text = mime.startsWith("text/") || mime.contains("javascript") || mime.contains("json") || mime.contains("svg");
            return new WebResourceResponse(mime, text ? "utf-8" : null, in);
        } catch (IOException e) {
            return null;
        }
    }

    private static String mimeOf(String p) {
        String l = p.toLowerCase(Locale.ROOT);
        if (l.endsWith(".html")) return "text/html";
        if (l.endsWith(".js")) return "text/javascript";
        if (l.endsWith(".css")) return "text/css";
        if (l.endsWith(".woff2")) return "font/woff2";
        if (l.endsWith(".png")) return "image/png";
        if (l.endsWith(".svg")) return "image/svg+xml";
        if (l.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    private void js(String code) {
        web.post(() -> web.evaluateJavascript(code, null));
    }

    private void done(String id, boolean ok, String msg) {
        js("window.sahbSaveDone && window.sahbSaveDone(" + JSONObject.quote(id) + ", " + ok + ", " + JSONObject.quote(msg) + ")");
    }

    private File safeFile(String rel) throws IOException {
        if (rel == null || rel.isEmpty() || rel.startsWith("/") || rel.contains("..") || rel.contains("\\")) {
            throw new IOException("bad path");
        }
        File f = new File(root, rel);
        String base = root.getCanonicalPath() + File.separator;
        if (!f.getCanonicalPath().startsWith(base)) throw new IOException("bad path");
        return f;
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
        return b.toByteArray();
    }

    /** اسم ملف آمن لمجلد المشاركة (بلا مسارات ولا رموز خاصة). */
    private static String safeName(String name) {
        String n = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", " ").trim();
        if (n.isEmpty() || n.startsWith(".")) n = "file" + n;
        return n.length() > 100 ? n.substring(n.length() - 100) : n;
    }

    private File shareDir() {
        File d = new File(getCacheDir(), "share");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        File[] old = d.listFiles();
        if (old != null) for (File f : old) {
            //noinspection ResultOfMethodCallIgnored
            f.delete();
        }
        return d;
    }

    private void launchShare(String id, File f, String mime) {
        try {
            Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".share", f);
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType(mime);
            i.putExtra(Intent.EXTRA_STREAM, uri);
            i.putExtra(Intent.EXTRA_SUBJECT, f.getName());
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(i, "مشاركة الملف"));
            done(id, true, "");
        } catch (Exception e) {
            done(id, false, "تعذرت مشاركة الملف");
        }
    }

    private void launchSave(String id, String name, String mime, byte[] data) {
        saveId = id;
        saveBytes = data;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
        i.putExtra(Intent.EXTRA_TITLE, name);
        try {
            saveLauncher.launch(i);
        } catch (Exception e) {
            saveId = null;
            saveBytes = null;
            done(id, false, "لا يوجد تطبيق لحفظ الملفات على هذا الهاتف");
        }
    }

    /** يحوّل صفحة HTML إلى ملف PDF في مجلد المشاركة ثم يحفظه أو يشاركه. */
    private void renderPdf(final String id, final String name, String html, final String mode) {
        if (pdfWeb != null) pdfWeb.destroy();
        pdfWeb = new WebView(this);
        pdfWeb.getSettings().setJavaScriptEnabled(false);
        pdfWeb.getSettings().setAllowFileAccess(false);
        pdfWeb.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                final File out = new File(shareDir(), safeName(name));
                try {
                    PdfWriter.write(view.createPrintDocumentAdapter(safeName(name)), out, ok -> runOnUiThread(() -> {
                        if (!ok) {
                            printDialog(id, name);
                            return;
                        }
                        if ("share".equals(mode)) {
                            launchShare(id, out, "application/pdf");
                            return;
                        }
                        try (FileInputStream in = new FileInputStream(out)) {
                            launchSave(id, name, "application/pdf", readAll(in));
                        } catch (IOException e) {
                            done(id, false, "تعذّر إنشاء ملف PDF");
                        }
                    }));
                } catch (Throwable t) {
                    // بعض الأجهزة ترفض الكتابة المباشرة: نفتح نافذة الطباعة العادية (فيها «حفظ كملف PDF»)
                    printDialog(id, name);
                }
            }
        });
        pdfWeb.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }

    private void printDialog(String id, String name) {
        try {
            PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
            pm.print(safeName(name), pdfWeb.createPrintDocumentAdapter(safeName(name)), new PrintAttributes.Builder().build());
            done(id, true, "");
        } catch (Throwable t) {
            done(id, false, "تعذّر إنشاء ملف PDF");
        }
    }

    /* ───────────── الجسر مع الواجهة ───────────── */

    private class Bridge {
        @JavascriptInterface
        public String fsRead(String rel) {
            try {
                File f = safeFile(rel);
                if (!f.isFile()) return null;
                try (FileInputStream in = new FileInputStream(f)) {
                    return Base64.encodeToString(readAll(in), Base64.NO_WRAP);
                }
            } catch (IOException e) {
                return null;
            }
        }

        // كتابة ذرية: ملف مؤقت + fsync ثم إعادة تسمية
        @JavascriptInterface
        public String fsWrite(String rel, String b64) {
            try {
                File f = safeFile(rel);
                File dir = f.getParentFile();
                if (dir != null && !dir.isDirectory() && !dir.mkdirs()) return "تعذر إنشاء المجلد";
                byte[] data = Base64.decode(b64, Base64.DEFAULT);
                File tmp = new File(f.getPath() + ".tmp");
                try (FileOutputStream out = new FileOutputStream(tmp)) {
                    out.write(data);
                    out.getFD().sync();
                }
                if (!tmp.renameTo(f)) {
                    //noinspection ResultOfMethodCallIgnored
                    tmp.delete();
                    return "تعذر حفظ الملف";
                }
                return "";
            } catch (Exception e) {
                return "تعذر الحفظ: " + e.getClass().getSimpleName();
            }
        }

        @JavascriptInterface
        public void saveFile(String id, String name, String mime, String b64) {
            final byte[] data = Base64.decode(b64, Base64.DEFAULT);
            runOnUiThread(() -> launchSave(id, name, mime, data));
        }

        @JavascriptInterface
        public void shareFile(String id, String name, String mime, String b64) {
            final byte[] data = Base64.decode(b64, Base64.DEFAULT);
            runOnUiThread(() -> {
                try {
                    File f = new File(shareDir(), safeName(name));
                    try (FileOutputStream out = new FileOutputStream(f)) {
                        out.write(data);
                    }
                    launchShare(id, f, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                } catch (IOException e) {
                    done(id, false, "تعذرت مشاركة الملف");
                }
            });
        }

        @JavascriptInterface
        public void exportPdf(String id, String name, String html, String mode) {
            runOnUiThread(() -> renderPdf(id, name, html, mode));
        }

        // لون شريطي الحالة والتنقل حسب الثيم المختار (#RRGGBB)
        @JavascriptInterface
        public void setBars(String color, boolean light) {
            runOnUiThread(() -> applyBars(light, color));
        }

        @JavascriptInterface
        public void copyText(String text) {
            runOnUiThread(() -> {
                android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                if (cm != null) cm.setPrimaryClip(android.content.ClipData.newPlainText("سجل السحب", text == null ? "" : text));
            });
        }

        // قراءة (GET) من موقع التطبيق فقط
        @JavascriptInterface
        public void httpGet(String id, String url) {
            site.get(id, url, MainActivity.this::js);
        }

        /** يتحقق من توقيع Ed25519 لمعلومات التحديث بالمفتاح المثبّت في التطبيق. */
        @JavascriptInterface
        public boolean verifySig(String bodyB64, String sigB64) {
            try {
                return Ed25519.verify(UPDATE_KEY, Base64.decode(bodyB64, Base64.DEFAULT), Base64.decode(sigB64.trim(), Base64.DEFAULT));
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String appVersionName() {
            try {
                PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
                return p.versionName == null ? "0.0.0" : p.versionName;
            } catch (Exception e) {
                return "0.0.0";
            }
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public String appVersionCode() {
            try {
                PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
                return String.valueOf(Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode);
            } catch (Exception e) {
                return "0";
            }
        }

        // يفتح صفحة التطبيق في المتصفح (لا شيء غيرها)
        @JavascriptInterface
        public void openUrl(String url) {
            if (url == null || !url.startsWith(Net.SITE)) return;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {
                    // لا يوجد متصفح
                }
            });
        }

        // تحديث التطبيق من داخله (انظر Updater)
        @JavascriptInterface
        public void updateApk(String id, String url, String sha256, String size, String versionCode) {
            updater.start(id, url, sha256, size, versionCode);
        }

        @JavascriptInterface
        public void updatePermission() {
            updater.openPermission();
        }
    }

    @SuppressWarnings("deprecation")
    private void applyBars(boolean light, String color) {
        Window w = getWindow();
        int c;
        try {
            c = Color.parseColor(color != null && color.matches("#[0-9a-fA-F]{6}") ? color : (light ? "#F6F2EA" : "#0F0E0C"));
        } catch (IllegalArgumentException e) {
            c = Color.parseColor(light ? "#F6F2EA" : "#0F0E0C");
        }
        w.setStatusBarColor(c);
        w.setNavigationBarColor(c);
        web.setBackgroundColor(c);
        View d = w.getDecorView();
        int f = d.getSystemUiVisibility();
        if (light) {
            f |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) f |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        } else {
            f &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) f &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        d.setSystemUiVisibility(f);
    }
}
