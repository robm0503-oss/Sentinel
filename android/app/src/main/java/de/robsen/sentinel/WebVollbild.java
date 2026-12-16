package de.robsen.sentinel;

import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

/** Webseite (z. B. Live-Webcam) bildschirmfüllend in einem eigenen Fenster – ohne iframe-Sperren der Anbieter. */
public class WebVollbild extends Activity {
    static WebVollbild offen = null;
    private WebView web;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        offen = this;
        FrameLayout rahmen = new FrameLayout(this); rahmen.setBackgroundColor(Color.BLACK);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true); s.setUseWideViewPort(true); s.setBuiltInZoomControls(true); s.setDisplayZoomControls(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                return !(u.startsWith("http://") || u.startsWith("https://")); // fremde App-Links (intent:, market:) nicht öffnen
            }
        });
        rahmen.addView(web, new FrameLayout.LayoutParams(-1, -1));
        TextView zu = new TextView(this); zu.setText("✕"); zu.setTextSize(22); zu.setTextColor(Color.WHITE); zu.setGravity(Gravity.CENTER);
        zu.setBackgroundColor(0x99000000); zu.setOnClickListener(v -> finish());
        int g = (int) (48 * getResources().getDisplayMetrics().density);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(g, g, Gravity.TOP | Gravity.END); lp.setMargins(0, g / 3, g / 3, 0);
        rahmen.addView(zu, lp);
        setContentView(rahmen);
        vollbild();
        String url = getIntent().getStringExtra("url");
        if (url != null) web.loadUrl(url);
    }

    private void vollbild() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
        } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override public void onBackPressed() { if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onDestroy() { offen = null; if (web != null) { web.loadUrl("about:blank"); web.destroy(); } super.onDestroy(); }
}
