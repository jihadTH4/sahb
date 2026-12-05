package com.sahb.app;

import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.activity.ComponentActivity;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.HttpsURLConnection;

/**
 * تحديث التطبيق من داخله.
 * نواة البرنامج تتحقق أولاً من توقيع معلومات الإصدار في موقع سجل السحب، ثم يصل إلى هنا
 * رابط ملف APK وبصمته SHA-256 وحجمه. هنا:
 * 1) يُنزَّل الملف من صفحة إصدارات GitHub فقط (ومن خوادم ملفاتها عند التحويل).
 * 2) يُرفض إن اختلف حجمه أو بصمته.
 * 3) يُرفض إن لم يكن موقّعاً بمفتاح التطبيق المثبت نفسه أو لم يكن أحدث منه.
 * 4) يُسلَّم إلى مثبّت أندرويد، والمستخدم يؤكد التثبيت في نافذة النظام.
 * الردود: sahbUpdProgress(id, done, total) و sahbUpdDone(id, status, message)
 * حيث status: install | permission | blocked | error.
 */
final class Updater {
    /** The signed version.json may point to a GitHub Release file of the site repo, or to a file on the site. */
    static final String PREFIX = "https://github.com/jihadTH4/jihadTH4.github.io/releases/download/sahb-v";
    static final String SITE_PREFIX = "https://jihadth4.github.io/sahb/";
    static final String ACTION_STATUS = "com.sahb.app.UPDATE_STATUS";
    private static final Set<String> HOSTS = new HashSet<>(Arrays.asList(
            "github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com", "jihadth4.github.io"));
    private static final long MAX = 150L << 20;

    private final ComponentActivity act;
    private final Net.Js js;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private volatile String current; // the request being worked on

    Updater(ComponentActivity act, Net.Js js) {
        this.act = act;
        this.js = js;
    }

    private void done(String id, String status, String msg) {
        js.run("window.sahbUpdDone && window.sahbUpdDone(" + JSONObject.quote(id) + ", " + JSONObject.quote(status) + ", "
                + JSONObject.quote(msg == null ? "" : msg) + ")");
    }

    private void progress(String id, long n, long total) {
        js.run("window.sahbUpdProgress && window.sahbUpdProgress(" + JSONObject.quote(id) + ", " + n + ", " + total + ")");
    }

    /** يفتح إعداد «تثبيت التطبيقات غير المعروفة» الخاص بسجل السحب. */
    void openPermission() {
        if (Build.VERSION.SDK_INT < 26) return;
        act.runOnUiThread(() -> {
            try {
                act.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + act.getPackageName())));
            } catch (Exception ignored) {
                // إعداد غير موجود في هذا الهاتف
            }
        });
    }

    void start(String id, String url, String sha256, String sizeText, String codeText) {
        io.execute(() -> {
            current = id;
            try {
                long size = Long.parseLong(sizeText);
                int code = Integer.parseInt(codeText);
                if (url == null || !(url.startsWith(PREFIX) || url.startsWith(SITE_PREFIX)) || size <= 0 || size > MAX || sha256 == null || sha256.length() != 64) {
                    done(id, "error", "معلومات التحديث غير صالحة.");
                    return;
                }
                if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
                    done(id, "permission", "");
                    return;
                }
                File dir = new File(act.getCacheDir(), "update");
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
                File apk = new File(dir, "Sahb.apk");
                //noinspection ResultOfMethodCallIgnored
                apk.delete();
                String err = download(id, url, apk, size, sha256);
                if (err == null) err = check(apk, code);
                if (err != null) {
                    //noinspection ResultOfMethodCallIgnored
                    apk.delete();
                    done(id, "error", err);
                    return;
                }
                install(apk);
                done(id, "install", "");
            } catch (NumberFormatException e) {
                done(id, "error", "معلومات التحديث غير صالحة.");
            } catch (Exception e) {
                done(id, "error", "تعذر بدء تثبيت التحديث.");
            }
        });
    }

    private static boolean allowed(URL u) {
        return "https".equals(u.getProtocol()) && HOSTS.contains(u.getHost().toLowerCase(Locale.ROOT));
    }

    /** null عند النجاح، وإلا رسالة الخطأ. */
    private String download(String id, String url, File out, long size, String sha256) {
        HttpsURLConnection c = null;
        try {
            URL u = new URL(url);
            for (int hop = 0; ; hop++) {
                if (hop > 5 || !allowed(u)) return "تحويل غير مسموح أثناء تنزيل التحديث.";
                c = (HttpsURLConnection) u.openConnection();
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(20000);
                c.setReadTimeout(60000);
                c.setUseCaches(false);
                int rc = c.getResponseCode();
                if (rc >= 300 && rc < 400) {
                    String loc = c.getHeaderField("Location");
                    c.disconnect();
                    c = null;
                    if (loc == null) return "تعذر تنزيل التحديث.";
                    u = new URL(u, loc);
                    continue;
                }
                if (rc != 200) return "لم يُعثر على ملف التحديث في الموقع (" + rc + ").";
                break;
            }
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            long n = 0, last = 0;
            try (InputStream in = c.getInputStream(); OutputStream os = new FileOutputStream(out)) {
                byte[] buf = new byte[65536];
                int k;
                while ((k = in.read(buf)) > 0) {
                    n += k;
                    if (n > size) return "حجم ملف التحديث لا يطابق المعلومات الموقّعة، لذلك رُفض.";
                    os.write(buf, 0, k);
                    md.update(buf, 0, k);
                    long now = System.currentTimeMillis();
                    if (now - last > 250) {
                        last = now;
                        progress(id, n, size);
                    }
                }
            }
            progress(id, n, size);
            if (n != size || !hex(md.digest()).equalsIgnoreCase(sha256)) {
                return "ملف التحديث لا يطابق البصمة الموقّعة، لذلك رُفض ولم يُثبَّت.";
            }
            return null;
        } catch (IOException e) {
            return "انقطع تنزيل التحديث. تحقق من الإنترنت وأعد المحاولة.";
        } catch (Exception e) {
            return "تعذر تنزيل التحديث.";
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** الملف لنفس التطبيق، وأحدث منه، وموقّع بالمفتاح نفسه. */
    @SuppressWarnings("deprecation")
    private String check(File apk, int expectCode) {
        PackageManager pm = act.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo neu = pm.getPackageArchiveInfo(apk.getPath(), flags);
        if (neu == null || !act.getPackageName().equals(neu.packageName)) return "ملف التحديث ليس لتطبيق سجل السحب.";
        try {
            PackageInfo cur = pm.getPackageInfo(act.getPackageName(), flags);
            long curCode = Build.VERSION.SDK_INT >= 28 ? cur.getLongVersionCode() : cur.versionCode;
            long newCode = Build.VERSION.SDK_INT >= 28 ? neu.getLongVersionCode() : neu.versionCode;
            if (newCode <= curCode) return "ملف التحديث ليس أحدث من الإصدار المثبت.";
            if (expectCode > 0 && newCode != expectCode) return "رقم إصدار الملف لا يطابق المعلومات الموقّعة.";
            Set<String> a = certs(cur), b = certs(neu);
            // when Android cannot read the file's certificates here its installer
            // still refuses an APK signed with another key
            if (!a.isEmpty() && !b.isEmpty() && !a.equals(b)) return "ملف التحديث غير موقّع بمفتاح سجل السحب، لذلك رُفض.";
        } catch (PackageManager.NameNotFoundException e) {
            return "تعذر قراءة الإصدار المثبت.";
        }
        return null;
    }

    @SuppressWarnings("deprecation")
    private static Set<String> certs(PackageInfo p) {
        Set<String> out = new HashSet<>();
        Signature[] sigs = null;
        if (Build.VERSION.SDK_INT >= 28 && p.signingInfo != null) {
            sigs = p.signingInfo.hasMultipleSigners() ? p.signingInfo.getApkContentsSigners() : p.signingInfo.getSigningCertificateHistory();
        } else if (p.signatures != null) {
            sigs = p.signatures;
        }
        if (sigs == null) return out;
        for (Signature s : sigs) {
            try {
                out.add(hex(MessageDigest.getInstance("SHA-256").digest(s.toByteArray())));
            } catch (Exception ignored) {
                // لا شيء
            }
        }
        return out;
    }

    private void install(File apk) throws IOException {
        PackageInstaller pi = act.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(act.getPackageName());
        params.setSize(apk.length());
        int sid = pi.createSession(params);
        try (PackageInstaller.Session s = pi.openSession(sid)) {
            try (InputStream in = new FileInputStream(apk); OutputStream out = s.openWrite("base.apk", 0, apk.length())) {
                byte[] buf = new byte[65536];
                int k;
                while ((k = in.read(buf)) > 0) out.write(buf, 0, k);
                s.fsync(out);
            }
            Intent cb = new Intent(act, MainActivity.class).setAction(ACTION_STATUS).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
            int f = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 31) f |= PendingIntent.FLAG_MUTABLE; // Android adds the result to it
            PendingIntent p = PendingIntent.getActivity(act, 7, cb, f);
            s.commit(p.getIntentSender());
        }
    }

    /** نتيجة مثبّت أندرويد (من MainActivity.onNewIntent). */
    @SuppressWarnings("deprecation")
    void onStatus(Intent intent) {
        String id = current;
        int st = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = Build.VERSION.SDK_INT >= 33
                    ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class)
                    : intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) {
                try {
                    act.startActivity(confirm);
                    return;
                } catch (Exception ignored) {
                    // يقع في رسالة الخطأ أدناه
                }
            }
            if (id != null) done(id, "error", "تعذر فتح نافذة التثبيت.");
            return;
        }
        if (st == PackageInstaller.STATUS_SUCCESS || id == null) return;
        String msg;
        switch (st) {
            case PackageInstaller.STATUS_FAILURE_ABORTED:
                // أُلغيت نافذة التثبيت، وأكثر سبب لذلك تحذير Play Protect
                done(id, "blocked", "أُلغي التثبيت، وبقي الإصدار الحالي كما هو.");
                return;
            case PackageInstaller.STATUS_FAILURE_STORAGE:
                msg = "لا توجد مساحة كافية في الهاتف لتثبيت التحديث.";
                break;
            case PackageInstaller.STATUS_FAILURE_CONFLICT:
            case PackageInstaller.STATUS_FAILURE_INCOMPATIBLE:
                msg = "رفض أندرويد التحديث لأنه لا يتوافق مع التطبيق المثبت.";
                break;
            case PackageInstaller.STATUS_FAILURE_BLOCKED:
                done(id, "blocked", "منع الهاتف تثبيت التحديث.");
                return;
            default:
                msg = "تعذر تثبيت التحديث، وبقي الإصدار الحالي كما هو.";
        }
        done(id, "error", msg);
    }

    private static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder(b.length * 2);
        for (byte x : b) sb.append(String.format(Locale.ROOT, "%02x", x));
        return sb.toString();
    }
}
