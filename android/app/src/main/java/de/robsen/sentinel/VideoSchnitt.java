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

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import androidx.media3.common.Effect;
import androidx.media3.effect.BitmapOverlay;
import androidx.media3.effect.Contrast;
import androidx.media3.effect.HslAdjustment;
import androidx.media3.effect.OverlayEffect;
import androidx.media3.effect.RgbAdjustment;
import androidx.media3.effect.RgbFilter;
import androidx.media3.effect.TextureOverlay;
import androidx.media3.transformer.Effects;
import com.google.common.collect.ImmutableList;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.ShortBuffer;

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

    // ================= Untertitel =================

    /** Ton eines Abschnitts als WAV (16 kHz mono, 16 Bit), Base64. */
    static JSObject ton(Context ctx, Uri uri, double von, double bis) throws Exception {
        MediaExtractor ex = new MediaExtractor();
        ex.setDataSource(ctx, uri, null);
        int spur = -1; MediaFormat f = null;
        for (int i = 0; i < ex.getTrackCount(); i++) { MediaFormat t = ex.getTrackFormat(i); String m = t.getString(MediaFormat.KEY_MIME); if (m != null && m.startsWith("audio/")) { spur = i; f = t; break; } }
        if (spur < 0) { ex.release(); throw new Exception("Das Video hat keinen Ton."); }
        double dauer = f.containsKey(MediaFormat.KEY_DURATION) ? f.getLong(MediaFormat.KEY_DURATION) / 1e6 : 0;
        if (bis <= 0 || (dauer > 0 && bis > dauer)) bis = dauer > 0 ? dauer : von + 60;
        ex.selectTrack(spur);
        ex.seekTo((long) (von * 1e6), MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
        MediaCodec dec = MediaCodec.createDecoderByType(f.getString(MediaFormat.KEY_MIME));
        dec.configure(f, null, null, 0); dec.start();
        int rate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE), kan = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
        java.io.ByteArrayOutputStream pcm = new java.io.ByteArrayOutputStream();
        double pos = 0; // Resampler-Position in Quell-Samples
        double schritt = rate / 16000.0; long quelleGesamt = 0; boolean einEnde = false;
        long startUs = (long) (von * 1e6), endUs = (long) (bis * 1e6);
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        short[] rest = new short[1 << 16]; int restLen = 0;
        outer:
        while (true) {
            if (!einEnde) {
                int ii = dec.dequeueInputBuffer(10000);
                if (ii >= 0) {
                    ByteBuffer ib = dec.getInputBuffer(ii);
                    int n = ex.readSampleData(ib, 0);
                    if (n < 0 || ex.getSampleTime() > endUs + 200000) { dec.queueInputBuffer(ii, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); einEnde = true; }
                    else { dec.queueInputBuffer(ii, 0, n, ex.getSampleTime(), 0); ex.advance(); }
                }
            }
            int oi = dec.dequeueOutputBuffer(info, 10000);
            if (oi == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) { MediaFormat of = dec.getOutputFormat(); rate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE); kan = of.getInteger(MediaFormat.KEY_CHANNEL_COUNT); schritt = rate / 16000.0; }
            else if (oi >= 0) {
                ByteBuffer ob = dec.getOutputBuffer(oi);
                if (ob != null && info.size > 0) {
                    ob.position(info.offset); ob.limit(info.offset + info.size);
                    ShortBuffer sb = ob.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer();
                    int frames = sb.remaining() / kan;
                    long t0 = info.presentationTimeUs;
                    for (int fr = 0; fr < frames; fr++) {
                        long tUs = t0 + (long) (fr * 1e6 / rate);
                        if (tUs < startUs) continue;
                        if (tUs > endUs) break outer;
                        int summe = 0; for (int k = 0; k < kan; k++) summe += sb.get(fr * kan + k);
                        if (restLen == rest.length) rest = java.util.Arrays.copyOf(rest, rest.length * 2);
                        rest[restLen++] = (short) (summe / kan);
                    }
                    // grob resamplen, damit der Speicher klein bleibt
                    while (pos + 1 < restLen) {
                        int a = (int) pos; double w = pos - a;
                        int v = (int) Math.round(rest[a] * (1 - w) + rest[a + 1] * w);
                        pcm.write(v & 0xff); pcm.write((v >> 8) & 0xff);
                        pos += schritt;
                    }
                    int weg = Math.max(0, (int) pos - 1);
                    if (weg > 0) { System.arraycopy(rest, weg, rest, 0, restLen - weg); restLen -= weg; pos -= weg; }
                }
                dec.releaseOutputBuffer(oi, false);
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
            }
        }
        try { dec.stop(); } catch (Exception ignored) {}
        dec.release(); ex.release();
        byte[] daten = pcm.toByteArray();
        java.io.ByteArrayOutputStream wav = new java.io.ByteArrayOutputStream();
        java.io.DataOutputStream o = new java.io.DataOutputStream(wav);
        o.writeBytes("RIFF"); o.writeInt(Integer.reverseBytes(36 + daten.length)); o.writeBytes("WAVEfmt ");
        o.writeInt(Integer.reverseBytes(16)); o.writeShort(Short.reverseBytes((short) 1)); o.writeShort(Short.reverseBytes((short) 1));
        o.writeInt(Integer.reverseBytes(16000)); o.writeInt(Integer.reverseBytes(32000)); o.writeShort(Short.reverseBytes((short) 2)); o.writeShort(Short.reverseBytes((short) 16));
        o.writeBytes("data"); o.writeInt(Integer.reverseBytes(daten.length)); o.write(daten);
        return new JSObject().put("wav", Base64.encodeToString(wav.toByteArray(), Base64.NO_WRAP)).put("dauer", dauer).put("bis", bis);
    }

    /** Brennt Untertitel (aktuelles Wort hervorgehoben) + optional einen Farb-Look ins Video. */
    static void untertitel(Context ctx, Uri uri, JSArray zeilen, String look, String farbe, String lage, PluginCall call) throws Exception {
        MediaMetadataRetriever m = new MediaMetadataRetriever();
        int w, h;
        try {
            m.setDataSource(ctx, uri);
            w = Integer.parseInt(m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH));
            h = Integer.parseInt(m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT));
            String rot = m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION);
            if (rot != null && (rot.equals("90") || rot.equals("270"))) { int t = w; w = h; h = t; }
        } finally { try { m.release(); } catch (Exception ignored) {} }
        // Zeilen einlesen
        final int n = zeilen.length();
        final double[] za = new double[n], ze = new double[n];
        final String[][] wort = new String[n][]; final double[][] wa = new double[n][];
        for (int i = 0; i < n; i++) {
            org.json.JSONObject z = zeilen.getJSONObject(i);
            za[i] = z.optDouble("a"); ze[i] = z.optDouble("e");
            org.json.JSONArray ws = z.getJSONArray("w");
            wort[i] = new String[ws.length()]; wa[i] = new double[ws.length()];
            for (int k = 0; k < ws.length(); k++) { wort[i][k] = ws.getJSONObject(k).optString("w"); wa[i][k] = ws.getJSONObject(k).optDouble("a"); }
        }
        final int W = w, H = h;
        int hl = 0xFFFFD400;
        try { if (farbe != null && farbe.startsWith("#")) hl = android.graphics.Color.parseColor(farbe); } catch (Exception ignored) {}
        final int HL = hl;
        final float yAnteil = "oben".equals(lage) ? 0.16f : "mitte".equals(lage) ? 0.5f : 0.72f;
        BitmapOverlay overlay = new BitmapOverlay() {
            final Bitmap[] puffer = { Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888), Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888) };
            int welcher = 0; String zustand = null;
            final Paint text = new Paint(Paint.ANTI_ALIAS_FLAG), rand = new Paint(Paint.ANTI_ALIAS_FLAG), box = new Paint(Paint.ANTI_ALIAS_FLAG);
            {
                float gr = W * 0.068f;
                text.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD)); text.setTextSize(gr); text.setColor(0xFFFFFFFF);
                rand.set(text); rand.setStyle(Paint.Style.STROKE); rand.setStrokeWidth(gr * 0.16f); rand.setColor(0xFF000000); rand.setStrokeJoin(Paint.Join.ROUND);
                box.setColor(HL);
            }
            @Override public Bitmap getBitmap(long us) {
                double t = us / 1e6;
                int zi = -1; for (int i = 0; i < n; i++) if (t >= za[i] && t < ze[i]) { zi = i; break; }
                int wi = -1;
                if (zi >= 0) for (int k = 0; k < wa[zi].length; k++) if (t >= wa[zi][k]) wi = k;
                String neu = zi + ":" + wi;
                if (neu.equals(zustand)) return puffer[welcher];
                zustand = neu; welcher = 1 - welcher;
                Bitmap b = puffer[welcher]; b.eraseColor(0);
                if (zi < 0) return b;
                Canvas c = new Canvas(b);
                // in max. 2 Zeilen umbrechen
                float maxB = W * 0.86f, abst = text.measureText(" ");
                java.util.List<java.util.List<Integer>> reihen = new java.util.ArrayList<>();
                java.util.List<Integer> r = new java.util.ArrayList<>(); float breite = 0;
                for (int k = 0; k < wort[zi].length; k++) {
                    float bw = text.measureText(wort[zi][k]);
                    if (!r.isEmpty() && breite + abst + bw > maxB) { reihen.add(r); r = new java.util.ArrayList<>(); breite = 0; }
                    breite += (r.isEmpty() ? 0 : abst) + bw; r.add(k);
                }
                if (!r.isEmpty()) reihen.add(r);
                float zh = text.getTextSize() * 1.35f, y0 = H * yAnteil - (reihen.size() - 1) * zh / 2;
                for (int ri = 0; ri < reihen.size(); ri++) {
                    java.util.List<Integer> rr = reihen.get(ri);
                    float gesamt = 0; for (int k : rr) gesamt += text.measureText(wort[zi][k]); gesamt += abst * (rr.size() - 1);
                    float x = (W - gesamt) / 2, y = y0 + ri * zh;
                    for (int k : rr) {
                        String s = wort[zi][k]; float bw = text.measureText(s);
                        if (k == wi) {
                            float p = text.getTextSize() * 0.18f;
                            c.drawRoundRect(new RectF(x - p, y - text.getTextSize() * 0.92f, x + bw + p, y + text.getTextSize() * 0.28f), p * 1.4f, p * 1.4f, box);
                            int dunkel = (android.graphics.Color.red(HL) * 299 + android.graphics.Color.green(HL) * 587 + android.graphics.Color.blue(HL) * 114) / 1000 > 150 ? 0xFF111111 : 0xFFFFFFFF;
                            Paint t2 = new Paint(text); t2.setColor(dunkel); c.drawText(s, x, y, t2);
                        } else { c.drawText(s, x, y, rand); c.drawText(s, x, y, text); }
                        x += bw + abst;
                    }
                }
                return b;
            }
        };
        java.util.ArrayList<Effect> fx = new java.util.ArrayList<>();
        String l = look == null ? "" : look.toLowerCase(java.util.Locale.ROOT);
        if (l.startsWith("schwarz")) fx.add(RgbFilter.createGrayscaleFilter());
        else if (l.startsWith("warm") || l.startsWith("gold")) { fx.add(new RgbAdjustment.Builder().setRedScale(1.08f).setGreenScale(1.02f).setBlueScale(0.88f).build()); if (l.startsWith("gold")) fx.add(new Contrast(0.12f)); }
        else if (l.startsWith("kalt")) fx.add(new RgbAdjustment.Builder().setRedScale(0.92f).setBlueScale(1.1f).build());
        else if (l.startsWith("kino")) { fx.add(new Contrast(0.18f)); fx.add(new HslAdjustment.Builder().adjustSaturation(-18).build()); }
        else if (l.startsWith("lebendig") || l.startsWith("knallig")) { fx.add(new HslAdjustment.Builder().adjustSaturation(25).build()); fx.add(new Contrast(0.08f)); }
        if (n > 0) fx.add(new OverlayEffect(ImmutableList.<TextureOverlay>of(overlay)));
        if (fx.isEmpty()) throw new Exception("Weder Untertitel noch Look angegeben.");
        EditedMediaItem item = new EditedMediaItem.Builder(MediaItem.fromUri(uri)).setEffects(new Effects(ImmutableList.of(), fx)).build();
        File aus = new File(ctx.getCacheDir(), "untertitel_" + System.currentTimeMillis() + ".mp4");
        Transformer tr = new Transformer.Builder(ctx)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .addListener(new Transformer.Listener() {
                @Override public void onCompleted(Composition c, ExportResult r) {
                    new Thread(() -> {
                        try { call.resolve(new JSObject().put("uri", inGalerie(ctx, aus))); }
                        catch (Exception e) { call.reject("Speichern ging nicht: " + e.getMessage()); }
                        finally { aus.delete(); }
                    }).start();
                }
                @Override public void onError(Composition c, ExportResult r, ExportException e) { aus.delete(); call.reject("Untertitel gingen nicht: " + e.getMessage()); }
            })
            .build();
        tr.start(item, aus.getAbsolutePath());
    }
}
