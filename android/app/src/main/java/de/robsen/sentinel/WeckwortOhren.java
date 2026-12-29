package de.robsen.sentinel;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.RecognitionListener;
import org.vosk.android.SpeechService;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Weckwort-Ohren wie beim Echo Dot: Ein kleines Sprachmodell (Vosk) hört dauerhaft und komplett
 * auf dem Gerät mit – ohne Piepton und ohne ständiges Neustarten der Google-Erkennung.
 * Erst wenn „Sentinel“ fällt, übernimmt die normale Spracherkennung für den eigentlichen Satz.
 */
public class WeckwortOhren implements RecognitionListener {

    public interface Rueckmeldung {
        void weckwort(String text);
        void laden(int prozent, String status);
        void fehler(String grund);
    }

    private static final String MODELL_URL = "https://alphacephei.com/vosk/models/vosk-model-small-de-0.15.zip";
    private static final String MODELL_ORDNER = "vosk-model-small-de-0.15";

    private final Context ctx;
    private final Rueckmeldung rueck;
    private final Handler main = new Handler(Looper.getMainLooper());
    private Model model;
    private SpeechService dienst;
    private Pattern weck;
    private volatile boolean laedt = false;
    private boolean laeuft = false;

    public WeckwortOhren(Context ctx, Rueckmeldung rueck) {
        this.ctx = ctx.getApplicationContext();
        this.rueck = rueck;
    }

    public void setMuster(String regex) {
        try { weck = Pattern.compile("\\b(?:" + regex + ")\\b", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE); }
        catch (Exception e) { weck = Pattern.compile("\\b(?:sentin\\w*|zentin\\w*|sendin\\w*|santin\\w*|sent in el|send in el)\\b", Pattern.CASE_INSENSITIVE); }
    }

    public boolean bereit() { return model != null; }
    public boolean laeuft() { return laeuft; }

    private File ziel() { return new File(ctx.getFilesDir(), "vosk-de"); }

    /** Modell laden – beim ersten Mal einmalig herunterladen (ca. 45 MB). */
    public void vorbereiten() {
        if (model != null || laedt) return;
        laedt = true;
        new Thread(() -> {
            try {
                File dir = new File(ziel(), MODELL_ORDNER);
                File fertig = new File(ziel(), "fertig");
                if (!fertig.exists()) {
                    melden(0, "lade");
                    herunterladen(ziel());
                    if (!fertig.createNewFile() && !fertig.exists()) throw new Exception("Konnte Modell nicht speichern");
                }
                Model m = new Model(dir.getAbsolutePath());
                main.post(() -> { model = m; melden(100, "bereit"); });
            } catch (Throwable e) {
                melden(-1, "fehler: " + e.getMessage());
            } finally { laedt = false; }
        }).start();
    }

    private void melden(int p, String s) { main.post(() -> { try { rueck.laden(p, s); } catch (Throwable ignored) {} }); }

    private void herunterladen(File dir) throws Exception {
        deleteRec(dir);
        if (!dir.mkdirs() && !dir.exists()) throw new Exception("Ordner fehlt");
        HttpURLConnection c = (HttpURLConnection) new URL(MODELL_URL).openConnection();
        c.setConnectTimeout(20000); c.setReadTimeout(30000); c.setInstanceFollowRedirects(true);
        long gesamt = c.getContentLengthLong();
        long gelesen = 0; int letzte = -1;
        try (InputStream in = new BufferedInputStream(c.getInputStream());
             ZipInputStream zip = new ZipInputStream(new ZaehlStrom(in))) {
            ZipEntry e; byte[] buf = new byte[65536];
            while ((e = zip.getNextEntry()) != null) {
                File f = new File(dir, e.getName());
                if (!f.getCanonicalPath().startsWith(dir.getCanonicalPath())) continue; // Schutz vor ../
                if (e.isDirectory()) { f.mkdirs(); continue; }
                File p = f.getParentFile(); if (p != null) p.mkdirs();
                try (FileOutputStream out = new FileOutputStream(f)) {
                    int n; while ((n = zip.read(buf)) > 0) out.write(buf, 0, n);
                }
                gelesen = ZaehlStrom.zaehler;
                if (gesamt > 0) { int pz = (int) (gelesen * 99 / gesamt); if (pz != letzte) { letzte = pz; melden(pz, "lade"); } }
            }
        } finally { c.disconnect(); }
    }

    private static class ZaehlStrom extends java.io.FilterInputStream {
        static volatile long zaehler = 0;
        ZaehlStrom(InputStream in) { super(in); zaehler = 0; }
        @Override public int read() throws java.io.IOException { int b = super.read(); if (b >= 0) zaehler++; return b; }
        @Override public int read(byte[] b, int o, int l) throws java.io.IOException { int n = super.read(b, o, l); if (n > 0) zaehler += n; return n; }
    }

    private static void deleteRec(File f) {
        if (f == null || !f.exists()) return;
        File[] k = f.listFiles(); if (k != null) for (File x : k) deleteRec(x);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    /** Dauerhaft mithören (nur aufs Weckwort). */
    public boolean start() {
        if (model == null) return false;
        if (laeuft) return true;
        try {
            Recognizer r = new Recognizer(model, 16000.0f);
            dienst = new SpeechService(r, 16000.0f);
            dienst.startListening(this);
            laeuft = true;
            return true;
        } catch (Throwable e) {
            stopp();
            return false;
        }
    }

    /** Mikro sofort freigeben (z. B. bevor die Google-Erkennung übernimmt oder Sentinel spricht). */
    public void stopp() {
        laeuft = false;
        SpeechService d = dienst; dienst = null;
        if (d != null) { try { d.stop(); } catch (Throwable ignored) {} try { d.shutdown(); } catch (Throwable ignored) {} }
    }

    private void pruefen(String json, String feld) {
        if (!laeuft || weck == null) return;
        try {
            String t = new JSONObject(json).optString(feld, "");
            if (!t.isEmpty() && weck.matcher(t).find()) {
                stopp();
                rueck.weckwort(t);
            }
        } catch (Throwable ignored) {}
    }

    @Override public void onPartialResult(String h) { pruefen(h, "partial"); }
    @Override public void onResult(String h) { pruefen(h, "text"); }
    @Override public void onFinalResult(String h) { pruefen(h, "text"); }
    @Override public void onError(Exception e) { stopp(); main.post(() -> { try { rueck.fehler(String.valueOf(e.getMessage())); } catch (Throwable ignored) {} }); }
    @Override public void onTimeout() { }
}
