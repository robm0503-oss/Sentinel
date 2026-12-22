package de.robsen.sentinel;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.view.PixelCopy;
import android.view.Surface;
import android.view.View;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Demo-Aufnahme: Sentinel nimmt sich selbst auf – Bild (eigenes Fenster), Mikrofon (deine Stimme + seine Stimme
 * aus dem Lautsprecher). Ohne Bildschirmrekorder, damit das Mikro nicht blockiert wird: Sentinel hält das Mikro
 * selbst und reicht den Ton an die Spracherkennung weiter (ab Android 13).
 * Fertiges Video landet in der Galerie unter Filme/Sentinel.
 */
@androidx.annotation.RequiresApi(29)
public class DemoAufnahme {
    static volatile DemoAufnahme aktiv;
    static final int RATE = 16000;

    private final Activity act;
    private int w, h;
    private MediaCodec venc;
    private Surface inSurf;
    private MediaMuxer vmux;
    private int vtrack = -1;
    private boolean vmuxStart = false;
    private long startUs, ersterBild = -1;
    private File vidFile, pcmFile;
    private FileOutputStream pcmOut;
    private AudioRecord rec;
    private Thread audioT, drainT, pipeT;
    private volatile boolean laeuft = false;
    private HandlerThread ht;
    private Handler hd;
    private Bitmap bmp;
    long startMs;

    // Weiterleitung an die Spracherkennung
    private final LinkedBlockingQueue<byte[]> pipeQ = new LinkedBlockingQueue<>();
    private volatile OutputStream pipeOut;

    DemoAufnahme(Activity a) { act = a; }

    void start() throws Exception {
        View root = act.getWindow().getDecorView();
        int rw = root.getWidth(), rh = root.getHeight();
        if (rw <= 0 || rh <= 0) throw new Exception("Fenster noch nicht bereit");
        w = 720;
        h = Math.max(16, (int) (rh * 720f / rw) / 16 * 16);
        MediaFormat f = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h);
        f.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        f.setInteger(MediaFormat.KEY_BIT_RATE, 5_000_000);
        f.setInteger(MediaFormat.KEY_FRAME_RATE, 20);
        f.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1);
        venc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC);
        venc.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        inSurf = venc.createInputSurface();
        venc.start();
        vidFile = new File(act.getCacheDir(), "demo_bild.mp4");
        pcmFile = new File(act.getCacheDir(), "demo_ton.pcm");
        vmux = new MediaMuxer(vidFile.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        pcmOut = new FileOutputStream(pcmFile);

        int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        rec = new AudioRecord(MediaRecorder.AudioSource.MIC, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, RATE));
        if (rec.getState() != AudioRecord.STATE_INITIALIZED) throw new Exception("Mikrofon nicht verfügbar");

        laeuft = true;
        startMs = System.currentTimeMillis();
        startUs = System.nanoTime() / 1000;
        rec.startRecording();

        audioT = new Thread(() -> {
            byte[] buf = new byte[1280]; // 40 ms
            while (laeuft) {
                int n = rec.read(buf, 0, buf.length);
                if (n <= 0) continue;
                try { pcmOut.write(buf, 0, n); } catch (Exception ignored) {}
                vad(buf, n);
                if (pipeOut != null && pipeQ.size() < 100) { byte[] c = new byte[n]; System.arraycopy(buf, 0, c, 0, n); pipeQ.offer(c); }
            }
        }, "demoTon");
        audioT.start();

        pipeT = new Thread(() -> {
            while (laeuft) {
                try {
                    byte[] c = pipeQ.poll(200, TimeUnit.MILLISECONDS);
                    OutputStream o = pipeOut;
                    if (c == null) continue;
                    if (o == null) { pipeQ.clear(); continue; }
                    o.write(c);
                } catch (Exception e) { pipeOut = null; pipeQ.clear(); }
            }
        }, "demoErkenner");
        pipeT.start();

        drainT = new Thread(this::drain, "demoKodierer");
        drainT.start();

        ht = new HandlerThread("demoBild");
        ht.start();
        hd = new Handler(ht.getLooper());
        bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        hd.post(bild);
        aktiv = this;
    }

    private final Runnable bild = new Runnable() {
        @Override public void run() {
            if (!laeuft) return;
            try {
                // Webcam/Webseite im eigenen Vollbild-Fenster mit aufnehmen, sonst das App-Fenster
                WebVollbild wv = WebVollbild.offen;
                android.view.Window fenster = (wv != null && !wv.isFinishing() && wv.hasWindowFocus()) ? wv.getWindow() : act.getWindow();
                PixelCopy.request(fenster, bmp, res -> {
                    if (!laeuft) return;
                    if (res == PixelCopy.SUCCESS) zeichne();
                }, hd);
            } catch (Throwable ignored) {}
            hd.postDelayed(this, 50);
        }
    };
    private boolean bildDa = false;
    private void zeichne() {
        try {
            Canvas c = inSurf.lockHardwareCanvas();
            c.drawBitmap(bmp, 0, 0, null);
            inSurf.unlockCanvasAndPost(c);
            bildDa = true;
        } catch (Throwable ignored) {}
    }

    private void drain() {
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        while (true) {
            int i;
            try { i = venc.dequeueOutputBuffer(info, 10000); } catch (Exception e) { break; }
            if (i == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                vtrack = vmux.addTrack(venc.getOutputFormat());
                vmux.start();
                vmuxStart = true;
            } else if (i >= 0) {
                ByteBuffer b = venc.getOutputBuffer(i);
                if ((info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) info.size = 0;
                if (info.size > 0 && vmuxStart && b != null) {
                    long pts = info.presentationTimeUs - startUs;
                    if (pts < 0) pts = 0;
                    if (ersterBild < 0) ersterBild = pts;
                    info.presentationTimeUs = pts;
                    b.position(info.offset); b.limit(info.offset + info.size);
                    vmux.writeSampleData(vtrack, b, info);
                }
                venc.releaseOutputBuffer(i, false);
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
            }
        }
    }

    // ---- Zuhören während der Aufnahme: eigene Sprach-Erkennung per Lautstärke (VAD) ----
    // Der Android-Erkenner bekommt das Mikro nicht, solange wir aufnehmen. Deshalb schneiden wir
    // gesprochene Sätze selbst heraus und geben sie als WAV weiter (Text kommt dann vom Server).
    interface SatzFertig { void satz(byte[] wav, boolean anfang); }
    private volatile SatzFertig vadZiel;
    private final java.io.ByteArrayOutputStream satz = new java.io.ByteArrayOutputStream();
    private final java.util.ArrayDeque<byte[]> vorlauf = new java.util.ArrayDeque<>();
    private double rauschen = 300; private boolean imSatz = false; private int stilleMs = 0, sprachMs = 0;
    void vadStarten(SatzFertig z) { synchronized (satz) { satz.reset(); vorlauf.clear(); imSatz = false; stilleMs = 0; sprachMs = 0; } vadZiel = z; }
    void vadStopp() { vadZiel = null; }
    private void vad(byte[] buf, int n) {
        double summe = 0; int k = n / 2;
        for (int i = 0; i + 1 < n; i += 2) { int v = (short) ((buf[i] & 0xff) | (buf[i + 1] << 8)); summe += (double) v * v; }
        double rms = Math.sqrt(summe / Math.max(1, k));
        if (!imSatz) rauschen = rauschen * 0.97 + Math.min(rms, rauschen * 2) * 0.03;
        SatzFertig z = vadZiel;
        if (z == null) return;
        int ms = n * 1000 / (RATE * 2);
        boolean laut = rms > Math.max(rauschen * 3.2, 450);
        synchronized (satz) {
            byte[] c = java.util.Arrays.copyOf(buf, n);
            if (!imSatz) {
                vorlauf.addLast(c); while (vorlauf.size() > 8) vorlauf.removeFirst();
                if (laut) { imSatz = true; sprachMs = ms; stilleMs = 0; satz.reset(); for (byte[] v : vorlauf) satz.write(v, 0, v.length); vorlauf.clear(); z.satz(null, true); }
                return;
            }
            satz.write(c, 0, n);
            if (laut) { sprachMs += ms; stilleMs = 0; } else stilleMs += ms;
            if (stilleMs >= 900 || satz.size() > RATE * 2 * 15) {
                imSatz = false;
                byte[] pcm = satz.toByteArray(); satz.reset();
                if (sprachMs >= 350) { vadZiel = null; z.satz(wav(pcm), false); }
            }
        }
    }
    static byte[] wav(byte[] daten) {
        java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(44 + daten.length).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes()).putInt(36 + daten.length).put("WAVEfmt ".getBytes()).putInt(16).putShort((short) 1).putShort((short) 1)
         .putInt(RATE).putInt(RATE * 2).putShort((short) 2).putShort((short) 16).put("data".getBytes()).putInt(daten.length).put(daten);
        return b.array();
    }

    // ---- Spracherkennung mit Sentinels Mikro-Ton füttern ----
    void pipeOeffnen(ParcelFileDescriptor schreibEnde) {
        pipeSchliessen();
        pipeQ.clear();
        pipeOut = new ParcelFileDescriptor.AutoCloseOutputStream(schreibEnde);
    }
    void pipeSchliessen() {
        OutputStream o = pipeOut;
        pipeOut = null;
        if (o != null) try { o.close(); } catch (Exception ignored) {}
    }

    /** Stoppt und speichert. Gibt die Uri des fertigen Videos zurück. */
    String stopp() throws Exception {
        aktiv = null;
        vadZiel = null;
        laeuft = false;
        pipeSchliessen();
        if (hd != null) hd.removeCallbacksAndMessages(null);
        if (ht != null) ht.quitSafely();
        try { rec.stop(); } catch (Exception ignored) {}
        try { audioT.join(1500); } catch (Exception ignored) {}
        try { rec.release(); } catch (Exception ignored) {}
        try { pcmOut.close(); } catch (Exception ignored) {}
        try { venc.signalEndOfInputStream(); } catch (Exception ignored) {}
        try { drainT.join(4000); } catch (Exception ignored) {}
        try { venc.stop(); } catch (Exception ignored) {}
        try { venc.release(); } catch (Exception ignored) {}
        try { inSurf.release(); } catch (Exception ignored) {}
        boolean ok = vmuxStart && bildDa;
        try { if (vmuxStart) vmux.stop(); } catch (Exception e) { ok = false; }
        try { vmux.release(); } catch (Exception ignored) {}
        if (!ok) throw new Exception("Kein Bild aufgenommen");
        return speichern();
    }

    private String speichern() throws Exception {
        // 1) Ton zu AAC
        List<byte[]> aDaten = new ArrayList<>();
        List<MediaCodec.BufferInfo> aInfos = new ArrayList<>();
        MediaFormat aFormat = tonKodieren(aDaten, aInfos);

        // 2) Ziel in der Galerie
        ContentResolver cr = act.getContentResolver();
        ContentValues v = new ContentValues();
        String name = "Sentinel_Demo_" + new java.text.SimpleDateFormat("yyyyMMdd_HHmmss", java.util.Locale.GERMANY).format(new java.util.Date()) + ".mp4";
        v.put(MediaStore.Video.Media.DISPLAY_NAME, name);
        v.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
        Uri ziel;
        File alt = null;
        if (Build.VERSION.SDK_INT >= 29) {
            v.put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/Sentinel");
            v.put(MediaStore.Video.Media.IS_PENDING, 1);
            ziel = cr.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, v);
        } else {
            File d = act.getExternalFilesDir(android.os.Environment.DIRECTORY_MOVIES);
            alt = new File(d, name);
            ziel = Uri.fromFile(alt);
        }
        if (ziel == null) throw new Exception("Galerie nicht erreichbar");

        ParcelFileDescriptor pfd = alt != null ? ParcelFileDescriptor.open(alt, ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_READ_WRITE) : cr.openFileDescriptor(ziel, "rw");
        MediaMuxer mux = new MediaMuxer(pfd.getFileDescriptor(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        MediaExtractor ex = new MediaExtractor();
        ex.setDataSource(vidFile.getAbsolutePath());
        ex.selectTrack(0);
        int vt = mux.addTrack(ex.getTrackFormat(0));
        int at = aFormat != null ? mux.addTrack(aFormat) : -1;
        mux.start();
        ByteBuffer buf = ByteBuffer.allocate(4 * 1024 * 1024);
        MediaCodec.BufferInfo bi = new MediaCodec.BufferInfo();
        while (true) {
            int n = ex.readSampleData(buf, 0);
            if (n < 0) break;
            bi.set(0, n, ex.getSampleTime(), (ex.getSampleFlags() & MediaExtractor.SAMPLE_FLAG_SYNC) != 0 ? MediaCodec.BUFFER_FLAG_KEY_FRAME : 0);
            mux.writeSampleData(vt, buf, bi);
            ex.advance();
        }
        ex.release();
        if (at >= 0) for (int i = 0; i < aDaten.size(); i++) mux.writeSampleData(at, ByteBuffer.wrap(aDaten.get(i)), aInfos.get(i));
        mux.stop();
        mux.release();
        pfd.close();
        if (Build.VERSION.SDK_INT >= 29) { ContentValues f = new ContentValues(); f.put(MediaStore.Video.Media.IS_PENDING, 0); cr.update(ziel, f, null, null); }
        vidFile.delete();
        pcmFile.delete();
        return ziel.toString();
    }

    private MediaFormat tonKodieren(List<byte[]> daten, List<MediaCodec.BufferInfo> infos) {
        try {
            MediaFormat f = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, RATE, 1);
            f.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
            f.setInteger(MediaFormat.KEY_BIT_RATE, 64000);
            f.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384);
            MediaCodec enc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC);
            enc.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            enc.start();
            MediaFormat aus = null;
            FileInputStream in = new FileInputStream(pcmFile);
            byte[] lese = new byte[4096];
            long gelesen = 0;
            boolean eingabeEnde = false;
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            while (true) {
                if (!eingabeEnde) {
                    int ii = enc.dequeueInputBuffer(10000);
                    if (ii >= 0) {
                        ByteBuffer ib = enc.getInputBuffer(ii);
                        ib.clear();
                        int n = in.read(lese, 0, Math.min(lese.length, ib.remaining()));
                        long pts = gelesen * 1_000_000L / (RATE * 2);
                        if (n <= 0) { enc.queueInputBuffer(ii, 0, 0, pts, MediaCodec.BUFFER_FLAG_END_OF_STREAM); eingabeEnde = true; }
                        else { ib.put(lese, 0, n); enc.queueInputBuffer(ii, 0, n, pts, 0); gelesen += n; }
                    }
                }
                int oi = enc.dequeueOutputBuffer(info, 10000);
                if (oi == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) aus = enc.getOutputFormat();
                else if (oi >= 0) {
                    ByteBuffer ob = enc.getOutputBuffer(oi);
                    if ((info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && info.size > 0 && ob != null) {
                        byte[] d = new byte[info.size];
                        ob.position(info.offset); ob.get(d, 0, info.size);
                        MediaCodec.BufferInfo k = new MediaCodec.BufferInfo();
                        k.set(0, info.size, info.presentationTimeUs, info.flags & ~MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                        daten.add(d); infos.add(k);
                    }
                    enc.releaseOutputBuffer(oi, false);
                    if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
                }
            }
            in.close();
            enc.stop(); enc.release();
            return aus;
        } catch (Exception e) {
            daten.clear(); infos.clear();
            return null;
        }
    }
}
