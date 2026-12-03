package com.internal.recipe.book;

import android.content.ContentValues;
import android.content.Context;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * JS 桥接：原生层下载 HLS(m3u8) 视频并合并分片，保存到系统相册/视频目录。
 * 官网视频源为 HLS（m3u8 + TS 分片），无 mp4 直链；
 * 这里把 TS 分片顺序合并为一个 .ts 文件——手机自带播放器普遍可直接播放。
 */
public class SaveVideoInterface {
    private static final String TAG = "XHSaveVideo";
    private final Context context;
    private final WebView webView;

    SaveVideoInterface(Context context, WebView webView) {
        this.context = context;
        this.webView = webView;
    }

    @JavascriptInterface
    public void saveVideo(final String m3u8Url, final String name) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                boolean ok = false;
                try {
                    notifyProgress(0);
                    // 1. 下载 m3u8 播放列表
                    String playlist = httpGet(m3u8Url);
                    if (playlist == null || playlist.trim().isEmpty()) {
                        notifyResult(false, "无法获取视频列表"); return;
                    }
                    // 2. 解析 TS 分片地址
                    List<String> segs = parseSegments(playlist, m3u8Url);
                    if (segs.isEmpty()) {
                        notifyResult(false, "视频暂无可下载内容"); return;
                    }
                    // 3. 创建输出文件（MediaStore）
                    String fileName = sanitize(name) + "_" +
                            new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.getDefault()).format(new Date()) + ".ts";
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Video.Media.DISPLAY_NAME, fileName);
                    values.put(MediaStore.Video.Media.MIME_TYPE, "video/mp2t");
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        values.put(MediaStore.Video.Media.RELATIVE_PATH,
                                Environment.DIRECTORY_MOVIES + "/菜谱大全");
                        values.put(MediaStore.Video.Media.IS_PENDING, 1);
                    }
                    Uri uri = context.getContentResolver().insert(
                            MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) { notifyResult(false, "无法创建视频文件"); return; }

                    OutputStream out = context.getContentResolver().openOutputStream(uri);
                    if (out == null) { notifyResult(false, "无法写入视频"); return; }

                    // 4. 顺序下载合并分片
                    int total = segs.size();
                    for (int i = 0; i < total; i++) {
                        byte[] chunk = httpGetBytes(segs.get(i));
                        if (chunk != null) out.write(chunk);
                        notifyProgress((i + 1) * 100 / total);
                    }
                    out.flush();
                    out.close();
                    ok = true;

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        values.clear();
                        values.put(MediaStore.Video.Media.IS_PENDING, 0);
                        context.getContentResolver().update(uri, values, null, null);
                    } else {
                        MediaScannerConnection.scanFile(context,
                                new String[]{uri.getPath()}, new String[]{"video/mp2t"}, null);
                    }
                    notifyResult(true, "视频已保存到相册");
                } catch (Exception e) {
                    Log.e(TAG, "saveVideo error: " + e.getMessage());
                    notifyResult(false, "保存失败：" + e.getMessage());
                }
            }
        }).start();
    }

    private String httpGet(String urlStr) throws Exception {
        byte[] b = httpGetBytes(urlStr);
        return b == null ? null : new String(b, "UTF-8");
    }

    private byte[] httpGetBytes(String urlStr) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(20000);
            conn.setInstanceFollowRedirects(true);
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) return null;
            InputStream in = conn.getInputStream();
            java.io.ByteArrayOutputStream buf = new java.io.ByteArrayOutputStream();
            byte[] tmp = new byte[8192];
            int n;
            while ((n = in.read(tmp)) != -1) buf.write(tmp, 0, n);
            in.close();
            return buf.toByteArray();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private List<String> parseSegments(String playlist, String m3u8Url) throws Exception {
        List<String> segs = new ArrayList<String>();
        String base = m3u8Url.substring(0, m3u8Url.lastIndexOf('/') + 1);
        BufferedReader r = new BufferedReader(new InputStreamReader(
                new java.io.ByteArrayInputStream(playlist.getBytes("UTF-8")), "UTF-8"));
        String line;
        String host = new URL(m3u8Url).getProtocol() + "://" + new URL(m3u8Url).getHost();
        while ((line = r.readLine()) != null) {
            line = line.trim();
            if (line.isEmpty() || line.startsWith("#")) continue;
            if (line.startsWith("http://") || line.startsWith("https://")) {
                segs.add(line);
            } else if (line.startsWith("/")) {
                segs.add(host + line);
            } else {
                segs.add(base + line);
            }
        }
        r.close();
        return segs;
    }

    private String sanitize(String s) {
        if (s == null) return "菜谱视频";
        return s.replaceAll("[\\\\/:*?\"<>|]", "").trim();
    }

    private void notifyProgress(final int pct) {
        if (webView == null) return;
        new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override
            public void run() {
                webView.evaluateJavascript(
                        "window.XH_SAVE_VIDEO_PROGRESS && window.XH_SAVE_VIDEO_PROGRESS(" + pct + ");", null);
            }
        });
    }

    private void notifyResult(final boolean ok, final String msg) {
        new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(context, msg, Toast.LENGTH_SHORT).show();
                if (webView != null) {
                    webView.evaluateJavascript(
                            "window.XH_SAVE_VIDEO_CALLBACK && window.XH_SAVE_VIDEO_CALLBACK(" + ok + ");", null);
                }
            }
        });
    }
}
