package de.robsen.sentinel;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.graphics.Bitmap;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.transformer.Composition;
import androidx.media3.transformer.EditedMediaItem;
import androidx.media3.transformer.EditedMediaItemSequence;
import androidx.media3.transformer.ExportException;
import androidx.media3.transformer.ExportResult;
import androidx.media3.transformer.Transformer;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * Sentinel als Video-Cutter: Vorschaubilder mit Zeitstempel ansehen, dann die guten Stellen
 * ausschneiden und zu einem neuen Video zusammensetzen (Galerie → Filme/Sentinel).
 */
@androidx.annotation.OptIn(markerClass = androidx.media3.common.util.UnstableApi.class)
public class VideoSchnitt {

    /** Gleichmäßig verteilte Vorschaubilder (320 px) mit Sekundenangabe. */
    static JSObject bilder(Context ctx, Uri uri, int anzahl, double von, double bis) throws Exception {
        MediaMetadataRetriever m = new MediaMetadataRetriever();
        try {
            m.setDataSource(ctx, uri);
            String d = m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            double laenge = d == null ? 0 : Long.parseLong(d) / 1000.0;
            if (laenge <= 0) throw new Exception("keine Länge");
            double a = Math.max(0, von), b = bis > 0 ? Math.min(bis, laenge) : laenge;
            if (b <= a) { a = 0; b = laenge; }
            JSArray arr = new JSArray();
            for (int i = 0; i < anzahl; i++) {
                double t = a + (b - a) * (i + 0.5) / anzahl;
                Bitmap bm = m.getFrameAtTime((long) (t * 1_000_000), MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                if (bm == null) continue;
                float f = 320f / Math.max(bm.getWidth(), bm.getHeight());
                Bitmap k = Bitmap.createScaledBitmap(bm, Math.max(1, Math.round(bm.getWidth() * f)), Math.max(1, Math.round(bm.getHeight() * f)), true);
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                k.compress(Bitmap.CompressFormat.JPEG, 65, out);
                arr.put(new JSObject().put("t", Math.round(t * 10) / 10.0).put("bild", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)));
            }
            return new JSObject().put("sekunden", Math.round(laenge * 10) / 10.0).put("bilder", arr);
        } finally { try { m.release(); } catch (Exception ignored) {} }
    }

    /** Schneidet die Teile [{von, bis}] (Sekunden) aus und setzt sie der Reihe nach zusammen. Muss auf dem Haupt-Thread starten. */
    static void schneiden(Context ctx, Uri uri, JSArray teile, PluginCall call) throws Exception {
        List<EditedMediaItem> liste = new ArrayList<>();
        double gesamt = 0;
        for (int i = 0; i < teile.length(); i++) {
            org.json.JSONObject t = teile.getJSONObject(i);
            double von = t.optDouble("von", 0), bis = t.optDouble("bis", 0);
            if (bis <= von) continue;
            gesamt += bis - von;
            MediaItem mi = new MediaItem.Builder().setUri(uri)
                .setClippingConfiguration(new MediaItem.ClippingConfiguration.Builder()
                    .setStartPositionMs((long) (von * 1000)).setEndPositionMs((long) (bis * 1000)).build())
                .build();
            liste.add(new EditedMediaItem.Builder(mi).build());
        }
        if (liste.isEmpty()) throw new Exception("keine gültigen Teile");
        final double laenge = gesamt;
        List<EditedMediaItemSequence> seqs = new ArrayList<>();
        seqs.add(new EditedMediaItemSequence(liste));
        Composition comp = new Composition.Builder(seqs).build();
        File aus = new File(ctx.getCacheDir(), "schnitt_" + System.currentTimeMillis() + ".mp4");
        Transformer tr = new Transformer.Builder(ctx)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .addListener(new Transformer.Listener() {
                @Override public void onCompleted(Composition c, ExportResult r) {
                    new Thread(() -> {
                        try {
                            String ziel = inGalerie(ctx, aus);
                            call.resolve(new JSObject().put("uri", ziel).put("sekunden", Math.round(laenge)));
                        } catch (Exception e) { call.reject("Speichern ging nicht: " + e.getMessage()); }
                        finally { aus.delete(); }
                    }).start();
                }
                @Override public void onError(Composition c, ExportResult r, ExportException e) {
                    aus.delete();
                    call.reject("Schneiden ging nicht: " + e.getMessage());
                }
            })
            .build();
        tr.start(comp, aus.getAbsolutePath());
    }

    static String inGalerie(Context ctx, File datei) throws Exception {
        String name = "Sentinel_Schnitt_" + new java.text.SimpleDateFormat("yyyyMMdd_HHmmss", java.util.Locale.GERMANY).format(new java.util.Date()) + ".mp4";
        if (Build.VERSION.SDK_INT < 29) {
            File d = new File(ctx.getExternalFilesDir(android.os.Environment.DIRECTORY_MOVIES), name);
            try (InputStream in = new FileInputStream(datei); OutputStream o = new java.io.FileOutputStream(d)) { kopiere(in, o); }
            return Uri.fromFile(d).toString();
        }
        ContentResolver cr = ctx.getContentResolver();
        ContentValues v = new ContentValues();
        v.put(MediaStore.Video.Media.DISPLAY_NAME, name);
        v.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
        v.put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/Sentinel");
        v.put(MediaStore.Video.Media.IS_PENDING, 1);
        Uri ziel = cr.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, v);
        if (ziel == null) throw new Exception("Galerie nicht erreichbar");
        try (InputStream in = new FileInputStream(datei); OutputStream o = cr.openOutputStream(ziel)) { kopiere(in, o); }
        ContentValues f = new ContentValues();
        f.put(MediaStore.Video.Media.IS_PENDING, 0);
        cr.update(ziel, f, null, null);
        return ziel.toString();
    }

    private static void kopiere(InputStream in, OutputStream o) throws Exception {
        byte[] b = new byte[65536]; int n;
        while ((n = in.read(b)) > 0) o.write(b, 0, n);
    }
}
