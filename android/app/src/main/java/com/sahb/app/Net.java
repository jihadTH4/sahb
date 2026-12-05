package com.sahb.app;

import android.util.Base64;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.HttpsURLConnection;

/**
 * The only general network door of the app: GET requests to the app's own site
 * (update information). Nothing else is reachable, and no data is ever sent.
 * Reply: window.sahbHttpDone(id, status, bodyBase64, error).
 */
final class Net {
    interface Js {
        void run(String code);
    }

    static final String SITE = "https://jihadth4.github.io/sahb/";

    private final ExecutorService io = Executors.newSingleThreadExecutor();

    void get(String id, String url, Js js) {
        io.execute(() -> {
            String[] r = fetch(url);
            js.run("window.sahbHttpDone && window.sahbHttpDone(" + JSONObject.quote(id) + ", " + r[0] + ", "
                    + JSONObject.quote(r[1]) + ", " + JSONObject.quote(r[2]) + ")");
        });
    }

    void shutdown() {
        io.shutdownNow();
    }

    private static String[] fetch(String url) {
        if (url == null || !url.startsWith(SITE)) return new String[]{"0", "", "عنوان غير مسموح"};
        HttpsURLConnection c = null;
        try {
            c = (HttpsURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(20000);
            c.setReadTimeout(60000);
            c.setUseCaches(false);
            c.setRequestMethod("GET");
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            byte[] out = in == null ? new byte[0] : readAll(in);
            return new String[]{String.valueOf(code), Base64.encodeToString(out, Base64.NO_WRAP), ""};
        } catch (IOException e) {
            return new String[]{"0", "", "لا يوجد اتصال بالإنترنت"};
        } catch (Exception e) {
            return new String[]{"0", "", "فشل الطلب"};
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) {
            b.write(buf, 0, n);
            if (b.size() > 1024 * 1024) throw new IOException("too big");
        }
        return b.toByteArray();
    }
}
