package de.robsen.sentinel;

import android.content.Context;
import android.graphics.ImageFormat;
import android.graphics.Rect;
import android.graphics.YuvImage;
import android.media.Image;
import android.media.ImageReader;
import android.net.Uri;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.util.Base64;

import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.rtsp.RtspMediaSource;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;

/** Holt EIN Standbild von einer WLAN-Kamera: RTSP-Stream (z. B. Tapo) oder Schnappschuss-URL (http/https). */
public class KameraGrabber {
    public interface Fertig { void ok(String jpegBase64); void fehler(String grund); }

    public static void holen(Context ctx, String url, Fertig f) {
        if (url.startsWith("http://") || url.startsWith("https://")) { httpBild(url, f); return; }
        if (!url.startsWith("rtsp://")) { f.fehler("Adresse muss mit rtsp:// oder http(s):// beginnen"); return; }
        rtspBild(ctx, url, f);
    }

    private static void httpBild(String adresse, Fertig f) {
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                Uri u = Uri.parse(adresse);
                String nutzer = u.getUserInfo();
                String ohne = adresse.replaceFirst("://[^/@]*@", "://");
                c = (HttpURLConnection) new URL(ohne).openConnection();
                c.setConnectTimeout(8000); c.setReadTimeout(10000);
                if (nutzer != null && !nutzer.isEmpty()) c.setRequestProperty("Authorization", "Basic " + Base64.encodeToString(Uri.decode(nutzer).getBytes("UTF-8"), Base64.NO_WRAP));
                int code = c.getResponseCode();
                if (code != 200) { f.fehler("Kamera antwortet mit " + code + (code == 401 ? " (Benutzer/Passwort falsch)" : "")); return; }
                InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n;
                while ((n = in.read(b)) > 0 && out.size() < 6_000_000) out.write(b, 0, n);
                f.ok(Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            } catch (Exception e) { f.fehler("Kamera nicht erreichbar: " + e.getMessage()); }
            finally { if (c != null) c.disconnect(); }
        }).start();
    }

    private static void rtspBild(Context ctx, String url, Fertig f) {
        HandlerThread bildThread = new HandlerThread("kamera-bild"); bildThread.start();
        Handler bildHandler = new Handler(bildThread.getLooper());
        Handler haupt = new Handler(Looper.getMainLooper());
        final boolean[] fertig = { false };
        final ImageReader leser = ImageReader.newInstance(1280, 720, ImageFormat.YUV_420_888, 3);
        final ExoPlayer[] spieler = { null };
        Runnable aufraeumen = () -> haupt.post(() -> {
            try { if (spieler[0] != null) spieler[0].release(); } catch (Exception ignored) {}
            try { leser.close(); } catch (Exception ignored) {}
            bildThread.quitSafely();
        });
        final int[] bilder = { 0 };
        leser.setOnImageAvailableListener(r -> {
            Image img = null;
            try {
                img = r.acquireLatestImage(); if (img == null) return;
                if (fertig[0]) return;
                if (++bilder[0] < 6) return; // ein paar Bilder abwarten, bis die Kamera scharf/hell ist
                fertig[0] = true;
                String jpg = zuJpeg(img);
                f.ok(jpg);
                aufraeumen.run();
            } catch (Exception e) { if (!fertig[0]) { fertig[0] = true; f.fehler("Bild ließ sich nicht umwandeln: " + e.getMessage()); aufraeumen.run(); } }
            finally { if (img != null) img.close(); }
        }, bildHandler);
        haupt.post(() -> {
            try {
                ExoPlayer p = new ExoPlayer.Builder(ctx).build(); spieler[0] = p;
                p.setVolume(0f);
                p.setVideoSurface(leser.getSurface());
                p.setMediaSource(new RtspMediaSource.Factory().setForceUseRtpTcp(true).setTimeoutMs(8000).createMediaSource(MediaItem.fromUri(url)));
                p.addListener(new Player.Listener() {
                    @Override public void onPlayerError(PlaybackException e) {
                        if (fertig[0]) return; fertig[0] = true;
                        String m = String.valueOf(e.getMessage()); Throwable c = e.getCause();
                        if (c != null && c.getMessage() != null) m += " – " + c.getMessage();
                        f.fehler("Stream geht nicht: " + m + (m.contains("401") ? " (Benutzer/Passwort falsch)" : ""));
                        aufraeumen.run();
                    }
                });
                p.prepare(); p.play();
            } catch (Exception e) { if (!fertig[0]) { fertig[0] = true; f.fehler("Player-Fehler: " + e.getMessage()); aufraeumen.run(); } }
        });
        haupt.postDelayed(() -> { if (!fertig[0]) { fertig[0] = true; f.fehler("Zeitüberschreitung – Kamera im selben WLAN? Adresse/Passwort richtig?"); aufraeumen.run(); } }, 20000);
    }

    private static String zuJpeg(Image img) {
        int w = img.getWidth(), h = img.getHeight();
        byte[] nv21 = new byte[w * h * 3 / 2];
        Image.Plane[] pl = img.getPlanes();
        // Y
        ByteBuffer y = pl[0].getBuffer(); int yRow = pl[0].getRowStride(), pos = 0;
        for (int r = 0; r < h; r++) { y.position(r * yRow); y.get(nv21, pos, w); pos += w; }
        // VU verschachtelt (NV21)
        ByteBuffer u = pl[1].getBuffer(), v = pl[2].getBuffer();
        int uvRow = pl[1].getRowStride(), uvPix = pl[1].getPixelStride();
        for (int r = 0; r < h / 2; r++) for (int c = 0; c < w / 2; c++) {
            int i = r * uvRow + c * uvPix;
            nv21[pos++] = v.get(i); nv21[pos++] = u.get(i);
        }
        YuvImage yuv = new YuvImage(nv21, ImageFormat.NV21, w, h, null);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        yuv.compressToJpeg(new Rect(0, 0, w, h), 80, out);
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }
}
