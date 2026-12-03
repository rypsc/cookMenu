package com.internal.recipe.book;

import android.content.ContentValues;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * JS 桥接：把 base64 PNG 长图保存到系统相册（MediaStore）
 */
public class SaveImageInterface {
    private static final String TAG = "XHSaveImage";
    private final Context context;
    private final WebView webView;

    SaveImageInterface(Context context, WebView webView) {
        this.context = context;
        this.webView = webView;
    }

    @JavascriptInterface
    public void saveImage(final String dataUrl, final String name) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                boolean ok = false;
                try {
                    // 解析 dataUrl，判断 MIME（支持 image/png 与 image/jpeg）
                    String mime = "image/png";
                    String ext = ".png";
                    String base64 = dataUrl;
                    int comma = dataUrl.indexOf(',');
                    if (comma >= 0) {
                        String head = dataUrl.substring(0, comma); // data:image/jpeg;base64
                        if (head.contains("image/jpeg") || head.contains("image/jpg")) {
                            mime = "image/jpeg"; ext = ".jpg";
                        }
                        base64 = dataUrl.substring(comma + 1);
                    }
                    byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                    if (bytes == null || bytes.length == 0) { notifyResult(false); return; }

                    String fileName = name + "_" +
                            new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.getDefault()).format(new Date()) + ext;

                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Images.Media.DISPLAY_NAME, fileName);
                    values.put(MediaStore.Images.Media.MIME_TYPE, mime);
                    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                        values.put(MediaStore.Images.Media.RELATIVE_PATH,
                                Environment.DIRECTORY_PICTURES + "/菜谱大全");
                        values.put(MediaStore.Images.Media.IS_PENDING, 1);
                    }

                    Uri uri = context.getContentResolver().insert(
                            MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) { notifyResult(false); return; }

                    // 直接写入已编码字节，不重新编码（保真且快）
                    OutputStream out = context.getContentResolver().openOutputStream(uri);
                    if (out != null) {
                        out.write(bytes);
                        out.flush();
                        out.close();
                        ok = true;
                    }

                    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                        values.clear();
                        values.put(MediaStore.Images.Media.IS_PENDING, 0);
                        context.getContentResolver().update(uri, values, null, null);
                    } else {
                        MediaScannerConnection.scanFile(context,
                                new String[]{uri.getPath()}, new String[]{mime}, null);
                    }
                } catch (Exception e) {
                    Log.e(TAG, "saveImage error: " + e.getMessage());
                    ok = false;
                }
                notifyResult(ok);
            }
        }).start();
    }

    private void notifyResult(final boolean ok) {
        new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(context, ok ? "已保存到相册" : "保存失败，请重试", Toast.LENGTH_SHORT).show();
                if (webView != null) {
                    webView.evaluateJavascript(
                            "window.XH_SAVE_CALLBACK && window.XH_SAVE_CALLBACK(" + ok + ");", null);
                }
            }
        });
    }
}
