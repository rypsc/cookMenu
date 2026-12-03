package com.internal.recipe.book;

import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * JS 桥接：读取本机版本、下载并安装新 APK。
 * 下载走系统 DownloadManager，安装走 FileProvider，不静默安装。
 */
public class UpdateInterface {
    private static final String TAG = "XHUpdater";
    private final Context context;
    private final WebView webView;
    private final DownloadManager downloadManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private volatile String pendingMd5 = "";
    private volatile String pendingFileName = "";

    private final BroadcastReceiver downloadReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context ctx, Intent intent) {
            if (!DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) return;
            long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
            if (id < 0) return;
            new Thread(new Runnable() {
                @Override
                public void run() {
                    handleDownloadComplete(id);
                }
            }).start();
        }
    };

    UpdateInterface(Context context, WebView webView) {
        this.context = context.getApplicationContext();
        this.webView = webView;
        this.downloadManager = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
        context.registerReceiver(downloadReceiver, new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE));
    }

    @JavascriptInterface
    public int getVersionCode() {
        try {
            PackageInfo pi = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return pi.versionCode;
        } catch (Exception e) {
            Log.e(TAG, "getVersionCode failed", e);
            return 0;
        }
    }

    @JavascriptInterface
    public String getVersionName() {
        try {
            PackageInfo pi = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return pi.versionName == null ? "" : pi.versionName;
        } catch (Exception e) {
            return "";
        }
    }

    @JavascriptInterface
    public void downloadApk(String url, String fileName, String md5, String size) {
        if (downloadManager == null) { toast("下载服务不可用"); return; }
        if (url == null || url.length() == 0) { toast("下载地址为空"); return; }
        pendingMd5 = md5 == null ? "" : md5.trim().toLowerCase(Locale.US);
        pendingFileName = (fileName == null || fileName.length() == 0) ? "cookmenu-update.apk" : fileName;
        try {
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            req.setTitle("菜谱大全更新");
            req.setDescription("正在下载新版本");
            req.setMimeType("application/vnd.android.package-archive");
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, pendingFileName);
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.allowScanningByMediaScanner();
            downloadManager.enqueue(req);
        } catch (Exception e) {
            Log.e(TAG, "enqueue failed", e);
            toast("下载启动失败");
        }
    }

    private void handleDownloadComplete(long id) {
        String localUri = null;
        DownloadManager.Query query = new DownloadManager.Query();
        query.setFilterById(id);
        Cursor c = downloadManager.query(query);
        if (c != null) {
            try {
                if (c.moveToFirst()) {
                    int status = c.getInt(c.getColumnIndex(DownloadManager.COLUMN_STATUS));
                    if (status == DownloadManager.STATUS_SUCCESSFUL) {
                        localUri = c.getString(c.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI));
                    }
                }
            } finally { c.close(); }
        }
        if (localUri == null) { toast("安装包下载失败"); return; }

        File out = new File(context.getCacheDir(), pendingFileName);
        try {
            InputStream in = context.getContentResolver().openInputStream(Uri.parse(localUri));
            if (in == null) { toast("读取安装包失败"); return; }
            FileOutputStream fos = new FileOutputStream(out);
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) fos.write(buf, 0, n);
            fos.flush(); fos.close(); in.close();
        } catch (Exception e) {
            Log.e(TAG, "copy apk failed", e);
            toast("安装包保存失败");
            return;
        }

        if (pendingMd5.length() > 0) {
            String actual = md5Of(out);
            if (!pendingMd5.equals(actual)) {
                toast("安装包校验失败，请重试");
                return;
            }
        }
        install(out);
    }

    private void install(File apk) {
        if (!context.getPackageManager().canRequestPackageInstalls()) {
            toast("请允许安装未知来源后重试");
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", apk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        } catch (Exception e) {
            Log.e(TAG, "install failed", e);
            toast("打开安装界面失败");
        }
    }

    private String md5Of(File file) {
        try {
            MessageDigest md = MessageDigest.getInstance("MD5");
            InputStream in = new java.io.FileInputStream(file);
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
            in.close();
            byte[] d = md.digest();
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) { return ""; }
    }

    private void toast(final String msg) {
        mainHandler.post(new Runnable() {
            @Override public void run() { Toast.makeText(context, msg, Toast.LENGTH_LONG).show(); }
        });
    }
}
