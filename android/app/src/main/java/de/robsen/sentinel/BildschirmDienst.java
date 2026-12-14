package de.robsen.sentinel;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.WindowManager;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;

/** „Bildschirm mitsehen“: Bildschirmaufnahme NUR nach Zustimmung (Android-Dialog), sichtbar als Benachrichtigung, jederzeit beendbar. */
public class BildschirmDienst extends Service {
    static volatile BildschirmDienst laeuft = null;
    private MediaProjection projektion; private VirtualDisplay anzeige; private ImageReader leser; private HandlerThread thread;
    private volatile Bitmap letztes = null; private int breite, hoehe;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String kanal = "bildschirm";
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(kanal, "Bildschirm mitsehen", NotificationManager.IMPORTANCE_LOW));
        Notification.Builder nb = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, kanal) : new Notification.Builder(this);
        Notification n = nb.setContentTitle("Sentinel sieht deinen Bildschirm").setContentText("Zum Beenden: zu Sentinel sagen „Hör auf mitzusehen“").setSmallIcon(android.R.drawable.ic_menu_view).setOngoing(true).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(42, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION); else startForeground(42, n);
        try {
            int code = intent.getIntExtra("code", 0); Intent daten = intent.getParcelableExtra("daten");
            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            projektion = mpm.getMediaProjection(code, daten);
            if (projektion == null) { stopSelf(); return START_NOT_STICKY; }
            thread = new HandlerThread("bildschirm"); thread.start(); Handler h = new Handler(thread.getLooper());
            projektion.registerCallback(new MediaProjection.Callback() { @Override public void onStop() { aufraeumen(); stopSelf(); } }, h);
            DisplayMetrics dm = new DisplayMetrics(); ((WindowManager) getSystemService(WINDOW_SERVICE)).getDefaultDisplay().getRealMetrics(dm);
            float f = Math.min(1f, 1080f / Math.max(dm.widthPixels, dm.heightPixels)) ; // höchstens 1080 px lange Seite
            breite = Math.max(2, Math.round(dm.widthPixels * f) / 2 * 2); hoehe = Math.max(2, Math.round(dm.heightPixels * f) / 2 * 2);
            leser = ImageReader.newInstance(breite, hoehe, PixelFormat.RGBA_8888, 2);
            leser.setOnImageAvailableListener(r -> {
                Image img = null;
                try {
                    img = r.acquireLatestImage(); if (img == null) return;
                    Image.Plane p = img.getPlanes()[0]; ByteBuffer buf = p.getBuffer();
                    int pixStride = p.getPixelStride(), rowStride = p.getRowStride(), pad = rowStride - pixStride * breite;
                    Bitmap b = Bitmap.createBitmap(breite + pad / pixStride, hoehe, Bitmap.Config.ARGB_8888);
                    b.copyPixelsFromBuffer(buf);
                    letztes = pad > 0 ? Bitmap.createBitmap(b, 0, 0, breite, hoehe) : b;
                } catch (Exception ignored) {} finally { if (img != null) img.close(); }
            }, h);
            anzeige = projektion.createVirtualDisplay("sentinel-sieht", breite, hoehe, Math.max(1, Math.round(dm.densityDpi * f)), DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, leser.getSurface(), null, h);
            laeuft = this;
        } catch (Exception e) { aufraeumen(); stopSelf(); }
        return START_NOT_STICKY;
    }

    String bildJpeg() {
        Bitmap b = letztes; if (b == null) return null;
        ByteArrayOutputStream out = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.JPEG, 70, out);
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    void aufraeumen() {
        laeuft = null;
        try { if (anzeige != null) anzeige.release(); } catch (Exception ignored) {}
        try { if (leser != null) leser.close(); } catch (Exception ignored) {}
        try { if (projektion != null) projektion.stop(); } catch (Exception ignored) {}
        try { if (thread != null) thread.quitSafely(); } catch (Exception ignored) {}
        anzeige = null; leser = null; projektion = null; letztes = null;
    }

    @Override public void onDestroy() { aufraeumen(); super.onDestroy(); }
}
