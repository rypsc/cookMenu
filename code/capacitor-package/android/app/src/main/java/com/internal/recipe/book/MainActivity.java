package com.internal.recipe.book;

import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            // 全局覆盖 WebView User-Agent 为 PC UA：
            // 官网对手机 UA 会 302 跳到 m 站导致接口失效；
            // CapacitorHttp 的 GET 走 WebView fetch 代理路径，无法用 JS 设置 UA，
            // 必须在原生层全局设置，保证所有请求都带 PC UA。
            String pcUa = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
            webView.getSettings().setUserAgentString(pcUa);

            // 原生层禁用 WebView 的越界回弹（橡皮筋效果）
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            // 注入保存长图到相册的 JS 桥接
            webView.addJavascriptInterface(new SaveImageInterface(this, webView), "XHNative");
            // 注入视频下载桥接（原生下载HLS分片并合并保存）
            webView.addJavascriptInterface(new SaveVideoInterface(this, webView), "XHVideo");
            // 注入版本更新桥：读取版本、下载并安装 APK
            webView.addJavascriptInterface(new UpdateInterface(this, webView), "XHUpdater");
        }
    }
}
