package de.robsen.sentinel;

import android.Manifest;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.ActivityCallback;
import android.provider.DocumentsContract;
import android.database.Cursor;
import android.media.MediaMetadataRetriever;
import android.graphics.Bitmap;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import android.media.projection.MediaProjectionManager;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import android.content.ActivityNotFoundException;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.provider.AlarmClock;
import android.provider.CalendarContract;
import android.view.WindowManager;

import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.wifi.WifiManager;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.Locale;

/**
 * Sentinels Ohren und Stimme als echte Android-Funktionen.
 * - Ohren: Android-Spracherkennung, die sich nach jedem Satz selbst neu startet (kein Antippen nötig).
 * - Stimme: Android-Sprachausgabe. Während er spricht, hört er nicht zu.
 */
@CapacitorPlugin(
    name = "SentinelVoice",
    permissions = {
        @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "mic"),
        @Permission(strings = { Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR }, alias = "calendar"),
        @Permission(strings = { "android.permission.ACTIVITY_RECOGNITION" }, alias = "activity")
    }
)
public class SentinelVoicePlugin extends Plugin implements RecognitionListener {

    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private Intent recognizerIntent;
    private boolean wanted = false;      // soll zuhören
    private boolean listening = false;   // hört gerade
    private boolean speaking = false;    // spricht gerade
    private boolean paused = false;      // App im Hintergrund (z. B. YouTube offen) -> nicht zuhören, nichts stummschalten
    private boolean muteBeep = true;
    private boolean beepMuted = false;
    // Weckwort-Modus wie beim Echo Dot: Vosk hört offline aufs Weckwort, die Google-Erkennung nur danach
    private WeckwortOhren ohren;
    private boolean weckModus = false;
    private long kommandoBis = 0;          // bis wann die normale Erkennung zuhört (nach dem Weckwort / im Gespräch)
    private AudioManager audio;

    private TextToSpeech tts;
    private boolean ttsReady = false;
    private float rate = 1.0f, pitch = 1.0f;
    private String voiceName = null;

    @Override
    public void load() {
        audio = (AudioManager) getContext().getSystemService(android.content.Context.AUDIO_SERVICE);
        ohren = new WeckwortOhren(getContext(), new WeckwortOhren.Rueckmeldung() {
            @Override public void weckwort(String text) {
                kommandoBis = System.currentTimeMillis() + 8000;
                listening = false;
                notifyListeners("weckwort", new JSObject().put("text", text));
                restart(120);
            }
            @Override public void laden(int prozent, String status) {
                notifyListeners("ohrenLaden", new JSObject().put("prozent", prozent).put("status", status));
                if (prozent >= 100 && wanted && !speaking && System.currentTimeMillis() > kommandoBis) { destroyRecognizer(); restart(200); }
            }
            @Override public void fehler(String grund) {
                notifyListeners("error", new JSObject().put("code", -2).put("message", "Weckwort-Ohren: " + grund));
                listening = false; restart(1500);
            }
        });
        tts = new TextToSpeech(getContext(), status -> {
            if (status == TextToSpeech.SUCCESS) {
                tts.setLanguage(Locale.GERMANY);
                ttsReady = true;
                applyVoice();
            }
        });
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { notifyListeners("ttsStart", new JSObject().put("id", id)); }
            @Override public void onDone(String id) { main.post(() -> { try { afterSpeak(id); } catch (Throwable ignored) {} }); }
            @Override public void onError(String id) { main.post(() -> { try { afterSpeak(id); } catch (Throwable ignored) {} }); }
        });
    }

    // ---------------- Ohren ----------------

    private long busyBackoff = 1000;
    private String lastPartial = "";
    private final Runnable listenRunnable = () -> { try { listen(); } catch (Throwable t) { listening = false; restart(2000); } };

    // Text in die Zwischenablage (die WebView darf das oft nicht selbst)
    @PluginMethod
    public void copyText(PluginCall call) {
        String t = call.getString("text", "");
        getActivity().runOnUiThread(() -> {
            try {
                ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText("Sentinel", t));
                call.resolve(new JSObject().put("ok", true));
            } catch (Exception e) { call.reject("Kopieren ging nicht: " + e.getMessage()); }
        });
    }

    @PluginMethod
    public void pasteText(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                String t = "";
                if (cm != null && cm.hasPrimaryClip() && cm.getPrimaryClip() != null && cm.getPrimaryClip().getItemCount() > 0) {
                    CharSequence c = cm.getPrimaryClip().getItemAt(0).coerceToText(getContext());
                    if (c != null) t = c.toString();
                }
                call.resolve(new JSObject().put("text", t));
            } catch (Exception e) { call.reject("Einfügen ging nicht: " + e.getMessage()); }
        });
    }

    @PluginMethod
    public void start(PluginCall call) {
        muteBeep = call.getBoolean("muteBeep", true);
        if (call.getBoolean("trotzMusik", false)) trotzMusikBis = System.currentTimeMillis() + 15000;
        weckModus = call.getBoolean("weckwort", false);
        String muster = call.getString("wakeRegex");
        if (muster != null && !muster.isEmpty()) ohren.setMuster(muster); else ohren.setMuster("");
        if (weckModus) ohren.vorbereiten();
        if (getPermissionState("mic") != PermissionState.GRANTED) {
            requestPermissionForAlias("mic", call, "micCallback");
            return;
        }
        wanted = true;
        if (!listening && !speaking) restart(100);
        call.resolve();
    }

    @PermissionCallback
    private void micCallback(PluginCall call) {
        if (getPermissionState("mic") == PermissionState.GRANTED) {
            wanted = true;
            restart(100);
            call.resolve();
        } else {
            call.reject("Mikrofon nicht erlaubt");
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        wanted = false;
        main.post(() -> {
            main.removeCallbacks(listenRunnable);
            destroyRecognizer();
            if (ohren != null) ohren.stopp();
            listening = false;
            unmuteBeep();
        });
        call.resolve();
    }

    // Gespräch läuft (nach einer Antwort, Kochmodus, Dolmetscher …): so lange hört die normale Erkennung ohne Weckwort zu
    @PluginMethod
    public void nachfrage(PluginCall call) {
        long ms = call.getLong("ms", 0L);
        main.post(() -> {
            long bis = ms > 0 ? System.currentTimeMillis() + ms : 0;
            boolean warWeck = ohren != null && ohren.laeuft();
            kommandoBis = bis;
            if (warWeck && bis > 0 && wanted && !speaking) { ohren.stopp(); listening = false; restart(100); }
        });
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("wanted", wanted);
        r.put("listening", listening);
        r.put("speaking", speaking);
        r.put("available", SpeechRecognizer.isRecognitionAvailable(getContext()));
        call.resolve(r);
    }

    private Intent intent() {
        if (recognizerIntent == null) {
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, hoerSprache);
            i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
            recognizerIntent = i;
        }
        return recognizerIntent;
    }

    // Jede Zuhör-Runde bekommt einen frischen Erkenner. Das vermeidet "Fehler 8 – Erkenner beschäftigt",
    // den manche Tablets werfen, wenn man denselben Erkenner sofort wieder startet.
    private boolean musikLief = false;
    private long trotzMusikBis = 0;
    private void listen() {
        if (!wanted || speaking || listening || paused) return;
        // Läuft Musik oder ein Video in einer anderen App, nicht zuhören: Das Zuhören würde die Musik
        // jedes Mal anhalten bzw. stumm schalten. Alle 3 Sekunden nachsehen, ob sie vorbei ist.
        boolean weckBereit = weckModus && ohren != null && ohren.bereit() && System.currentTimeMillis() > kommandoBis;
        // Die Weckwort-Ohren stören laufende Musik nicht (wie beim Echo Dot) – nur die Google-Erkennung würde sie anhalten
        boolean musik = !weckBereit && audio != null && audio.isMusicActive() && System.currentTimeMillis() > trotzMusikBis;
        if (musik) {
            if (beepMuted) unmuteBeep();
            if (!musikLief) { musikLief = true; notifyListeners("musik", new JSObject().put("aktiv", true)); }
            restart(3000);
            return;
        }
        if (musikLief) { musikLief = false; notifyListeners("musik", new JSObject().put("aktiv", false)); }
        if (demo != null && Build.VERSION.SDK_INT >= 29) { // Aufnahme läuft: selbst zuhören (Erkenner käme nicht ans Mikro)
            destroyRecognizer();
            listening = true;
            final DemoAufnahme d = demo;
            d.vadStarten((wav, anfang) -> main.post(() -> {
                if (anfang) { notifyListeners("speechStart", new JSObject()); return; }
                listening = false;
                notifyListeners("demoSprache", new JSObject().put("wav", android.util.Base64.encodeToString(wav, android.util.Base64.NO_WRAP)));
                restart(250);
            }));
            notifyListeners("ready", new JSObject());
            return;
        }
        if (weckModus && ohren != null && ohren.bereit() && System.currentTimeMillis() > kommandoBis) {
            destroyRecognizer();
            unmuteBeep();                       // die Weckwort-Ohren piepen nicht – Ton bleibt normal an
            if (ohren.start()) { listening = true; notifyListeners("ready", new JSObject().put("weckwort", true)); return; }
        }
        if (ohren != null) ohren.stopp();
        try {
            destroyRecognizer();
            recognizer = neuerErkenner();
            recognizer.setRecognitionListener(this);
            muteBeepIfWanted();
            recognizer.startListening(demoIntent());
            listening = true;
        } catch (Exception e) {
            listening = false;
            notifyListeners("error", new JSObject().put("code", -1).put("message", String.valueOf(e.getMessage())));
            restart(1500);
        }
    }

    // Ab Android 13: Erkennung direkt auf dem Gerät (ohne Google-Dienst-Oberfläche -> kein Piepton bei jedem Neustart).
    // Klappt sie nicht (Sprachpaket fehlt o. ä.), automatisch zurück zur normalen Erkennung.
    private boolean geraetErkennerAus = false, geraetGemeldet = false, paketAngefragt = false;
    private boolean nutztGeraet = false;
    private SpeechRecognizer neuerErkenner() {
        nutztGeraet = false;
        if (Build.VERSION.SDK_INT >= 33 && !geraetErkennerAus) {
            try {
                if (SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext())) {
                    SpeechRecognizer r = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
                    nutztGeraet = true;
                    if (!geraetGemeldet) { geraetGemeldet = true; notifyListeners("erkenner", new JSObject().put("art", "geraet")); }
                    return r;
                }
            } catch (Exception e) { geraetErkennerAus = true; }
        }
        if (!geraetGemeldet) { geraetGemeldet = true; notifyListeners("erkenner", new JSObject().put("art", "google")); }
        return SpeechRecognizer.createSpeechRecognizer(getContext());
    }
    private int geraetFehler = 0;
    private void geraetFehlgeschlagen(int error) {
        if (!nutztGeraet) return;
        if (error == 12 || error == 13) { // Sprache nicht verfügbar/unterstützt -> Paket anfordern, normale Erkennung nehmen
            if (Build.VERSION.SDK_INT >= 33 && !paketAngefragt && recognizer != null) {
                paketAngefragt = true;
                try { recognizer.triggerModelDownload(intent()); } catch (Exception ignored) {}
            }
            umschalten("Sprachpaket fehlt");
        } else if (error == SpeechRecognizer.ERROR_CLIENT || error == SpeechRecognizer.ERROR_SERVER || error == 11) {
            if (++geraetFehler >= 4) umschalten("Fehler " + error);
        }
    }
    private void umschalten(String grund) {
        if (geraetErkennerAus) return;
        geraetErkennerAus = true;
        notifyListeners("erkenner", new JSObject().put("art", "google").put("grund", grund));
    }

    // Demo-Aufnahme läuft: Sentinel hält das Mikro selbst und reicht den Ton an die Erkennung weiter (ab Android 13).
    private android.os.ParcelFileDescriptor demoLese;
    private Intent demoIntent() {
        if (Build.VERSION.SDK_INT < 33 || DemoAufnahme.aktiv == null) return intent();
        try {
            android.os.ParcelFileDescriptor[] p = android.os.ParcelFileDescriptor.createPipe();
            Intent i = new Intent(intent());
            i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, p[0]);
            i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1);
            i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, android.media.AudioFormat.ENCODING_PCM_16BIT);
            i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, DemoAufnahme.RATE);
            DemoAufnahme.aktiv.pipeOeffnen(p[1]);
            demoLese = p[0];
            return i;
        } catch (Exception e) { return intent(); }
    }
    private void demoPipeZu() {
        if (Build.VERSION.SDK_INT >= 29 && DemoAufnahme.aktiv != null) DemoAufnahme.aktiv.pipeSchliessen();
        if (demoLese != null) { try { demoLese.close(); } catch (Exception ignored) {} demoLese = null; }
    }

    private DemoAufnahme demo;
    @PluginMethod
    public void demoStart(PluginCall call) {
        if (Build.VERSION.SDK_INT < 29) { call.reject("Die Aufnahme geht erst ab Android 10."); return; }
        if (getPermissionState("mic") != PermissionState.GRANTED) { call.reject("Mikrofon-Erlaubnis fehlt."); return; }
        getActivity().runOnUiThread(() -> {
            try {
                if (demo != null) { call.resolve(new JSObject().put("aktiv", true)); return; }
                DemoAufnahme d = new DemoAufnahme(getActivity());
                d.start();
                demo = d;
                // laufende Zuhör-Runde neu starten, damit sie ab jetzt über Sentinels Mikro läuft
                if (listening) { listening = false; destroyRecognizer(); restart(300); }
                main.postDelayed(() -> { if (demo == d) demoStoppIntern(null); }, 10 * 60 * 1000);
                call.resolve(new JSObject().put("aktiv", true).put("erkennerTon", Build.VERSION.SDK_INT >= 33));
            } catch (Exception e) { call.reject("Aufnahme ging nicht: " + e.getMessage()); }
        });
    }
    @PluginMethod
    public void demoStopp(PluginCall call) { demoStoppIntern(call); }
    private void demoStoppIntern(PluginCall call) {
        final DemoAufnahme d = demo;
        demo = null;
        if (d == null) { if (call != null) call.reject("Es läuft keine Aufnahme."); return; }
        main.post(() -> { if (listening) { listening = false; destroyRecognizer(); restart(600); } });
        new Thread(() -> {
            try {
                long sek = (System.currentTimeMillis() - d.startMs) / 1000;
                String uri = d.stopp();
                JSObject r = new JSObject().put("uri", uri).put("sekunden", sek);
                if (call != null) call.resolve(r); else notifyListeners("demoFertig", r);
            } catch (Exception e) {
                if (call != null) call.reject("Speichern ging nicht: " + e.getMessage());
                else notifyListeners("demoFertig", new JSObject().put("fehler", String.valueOf(e.getMessage())));
            }
        }).start();
    }

    private void destroyRecognizer() {
        demoPipeZu();
        if (Build.VERSION.SDK_INT >= 29 && demo != null) demo.vadStopp();
        if (recognizer != null) {
            try { recognizer.cancel(); } catch (Exception ignored) {}
            try { recognizer.destroy(); } catch (Exception ignored) {}
            recognizer = null;
        }
    }

    private void restart(long delayMs) {
        listening = false;
        main.removeCallbacks(listenRunnable);
        main.postDelayed(listenRunnable, delayMs);
    }

    private int leerlauf = 0;
    @Override public void onReadyForSpeech(Bundle params) { geraetFehler = 0; busyBackoff = 1000; lastPartial = ""; notifyListeners("ready", new JSObject()); }
    @Override public void onBeginningOfSpeech() { notifyListeners("speechStart", new JSObject()); }
    private void verstanden() { leerlauf = 0; }
    @Override public void onRmsChanged(float rmsdB) {}
    @Override public void onBufferReceived(byte[] buffer) {}
    @Override public void onEndOfSpeech() {}
    @Override public void onEvent(int eventType, Bundle params) {}

    @Override
    public void onPartialResults(Bundle b) {
        try {
        String t = first(b);
        if (t != null && !t.isEmpty()) { lastPartial = t; notifyListeners("partial", new JSObject().put("text", t)); }
            } catch (Throwable t) { listening = false; try { destroyRecognizer(); } catch (Throwable ignored) {} restart(1500); }
    }

    @Override
    public void onResults(Bundle b) {
        try {
        String t = first(b);
        // Manche Tablets liefern am Ende ein leeres Ergebnis, obwohl vorher Text kam -> den nehmen
        if ((t == null || t.isEmpty()) && !lastPartial.isEmpty()) t = lastPartial;
        lastPartial = "";
        notifyListeners("final", new JSObject().put("text", t == null ? "" : t));
        if (t != null && !t.isEmpty()) verstanden();
        listening = false;
        destroyRecognizer();
        restart(250);
            } catch (Throwable t) { listening = false; try { destroyRecognizer(); } catch (Throwable ignored) {} restart(1500); }
    }

    @Override
    public void onError(int error) {
        try {
        listening = false;
        // "Nichts verstanden", aber vorher kam schon Text -> den Text trotzdem weitergeben
        if ((error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) && !lastPartial.isEmpty()) {
            notifyListeners("final", new JSObject().put("text", lastPartial));
            lastPartial = "";
            destroyRecognizer();
            restart(250);
            return;
        }
        notifyListeners("error", new JSObject().put("code", error));
        geraetFehlgeschlagen(error);
        destroyRecognizer();
        switch (error) {
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                leerlauf++;
                restart(leerlauf < 4 ? 250 : Math.min(250L * leerlauf, 2500L)); break; // weiter zuhören, bei Dauer-Leerlauf gemächlicher
            case 11:                                        // ERROR_TOO_MANY_REQUESTS ("überlastet")
            case SpeechRecognizer.ERROR_CLIENT:
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:   // 8: kurz warten, jedes Mal etwas länger
                restart(busyBackoff);
                busyBackoff = Math.min(busyBackoff * 2, 8000);
                break;
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
            case SpeechRecognizer.ERROR_SERVER:
                restart(2500); break;                      // Internet-Schluckauf
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                wanted = false; unmuteBeep(); break;
            default:
                restart(1200);
        }
            } catch (Throwable t) { listening = false; try { destroyRecognizer(); } catch (Throwable ignored) {} restart(1500); }
    }

    private String first(Bundle b) {
        if (b == null) return null;
        ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return (r != null && !r.isEmpty()) ? r.get(0) : null;
    }

    private int[] beepStreams() {
        return Build.VERSION.SDK_INT >= 26
            ? new int[] { AudioManager.STREAM_MUSIC, AudioManager.STREAM_NOTIFICATION, AudioManager.STREAM_SYSTEM, AudioManager.STREAM_ACCESSIBILITY }
            : new int[] { AudioManager.STREAM_MUSIC, AudioManager.STREAM_NOTIFICATION, AudioManager.STREAM_SYSTEM };
    }

    // Der Start-Piepton der Spracherkennung wird stummgeschaltet (sonst piept es bei jedem Satz)
    private void muteBeepIfWanted() {
        if (!muteBeep || beepMuted || audio == null || Build.VERSION.SDK_INT < 23) return;
        for (int st : beepStreams()) { try { audio.adjustStreamVolume(st, AudioManager.ADJUST_MUTE, 0); } catch (Exception ignored) {} }
        beepMuted = true;
    }

    private void unmuteBeep() {
        if (!beepMuted || audio == null || Build.VERSION.SDK_INT < 23) return;
        for (int st : beepStreams()) { try { audio.adjustStreamVolume(st, AudioManager.ADJUST_UNMUTE, 0); } catch (Exception ignored) {} }
        beepMuted = false;
    }

    // ---------------- Stimme ----------------

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        String id = call.getString("id", String.valueOf(System.currentTimeMillis()));
        if (call.getFloat("rate") != null) rate = call.getFloat("rate");
        if (call.getFloat("pitch") != null) pitch = call.getFloat("pitch");
        if (!ttsReady || text.isEmpty()) {
            notifyListeners("ttsDone", new JSObject().put("id", id));
            call.resolve();
            return;
        }
        final String lang = call.getString("lang");
        final float vol = Math.max(0.05f, Math.min(1f, call.getFloat("volume", 1f)));
        final long guardMs = Math.max(8000, text.length() * 150L);
        main.post(() -> {
            main.removeCallbacks(speakGuard);
            main.postDelayed(speakGuard, guardMs);   // falls Android nie "fertig" meldet
            speaking = true;
            main.removeCallbacks(listenRunnable);
            destroyRecognizer();                            // beim Sprechen nicht zuhören
            if (ohren != null) ohren.stopp();
            listening = false;
            unmuteBeep();                                   // Ton an, sonst hört man ihn nicht
            try {
                if (lang != null && !lang.isEmpty()) { tts.setLanguage(Locale.forLanguageTag(lang)); fremdSprache = true; }
                else if (fremdSprache) { fremdSprache = false; if (voiceName != null && !voiceName.isEmpty()) applyVoice(); else tts.setLanguage(Locale.GERMANY); }
            } catch (Exception ignored) {}
            tts.setSpeechRate(rate);
            tts.setPitch(pitch);
            Bundle p = new Bundle();
            p.putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC);
            p.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, vol);   // Nachtmodus: leiser
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, p, id);
        });
        call.resolve();
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        main.post(() -> { if (tts != null) tts.stop(); afterSpeak("stop"); });
        call.resolve();
    }

    private final Runnable speakGuard = () -> {
        if (speaking) { try { tts.stop(); } catch (Exception ignored) {} afterSpeak("guard"); }
    };

    private void afterSpeak(String id) {
        main.removeCallbacks(speakGuard);
        speaking = false;
        notifyListeners("ttsDone", new JSObject().put("id", id));
        if (wanted) restart(350);                         // danach direkt wieder zuhören
    }

    @PluginMethod
    public void voices(PluginCall call) {
        JSArray arr = new JSArray();
        if (ttsReady && tts.getVoices() != null) {
            for (Voice v : tts.getVoices()) {
                if (v.getLocale() != null && "de".equals(v.getLocale().getLanguage())) {
                    JSObject o = new JSObject();
                    o.put("name", v.getName());
                    o.put("quality", v.getQuality());
                    o.put("network", v.isNetworkConnectionRequired());
                    arr.put(o);
                }
            }
        }
        JSObject res = new JSObject();
        try { res.put("voices", arr); } catch (Exception ignored) {}
        call.resolve(res);
    }

    // ---------------- Dolmetscher: Sprache fürs Zuhören ----------------
    private String hoerSprache = "de-DE";
    private boolean fremdSprache = false;

    @PluginMethod
    public void listenLang(PluginCall call) {
        String l = call.getString("lang", "de-DE");
        hoerSprache = (l == null || l.isEmpty()) ? "de-DE" : l;
        recognizerIntent = null;   // beim nächsten Zuhören neu bauen
        call.resolve();
    }

    // ---------------- Schrittzähler (Hardware-Sensor, bleibt auf dem Gerät) ----------------
    private SensorManager sensorManager;
    private SensorEventListener stepListener;
    private volatile long stepsSinceBoot = -1;

    @PluginMethod
    public void steps(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 29 && getPermissionState("activity") != PermissionState.GRANTED) {
            if (call.getBoolean("ask", true)) { requestPermissionForAlias("activity", call, "stepsCallback"); return; }
            call.resolve(new JSObject().put("erlaubt", false));
            return;
        }
        readSteps(call);
    }

    @PermissionCallback
    private void stepsCallback(PluginCall call) {
        if (getPermissionState("activity") == PermissionState.GRANTED) readSteps(call);
        else call.resolve(new JSObject().put("erlaubt", false));
    }

    private void readSteps(PluginCall call) {
        if (sensorManager == null) sensorManager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        Sensor s = sensorManager == null ? null : sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (s == null) { call.resolve(new JSObject().put("erlaubt", true).put("sensor", false)); return; }
        if (stepListener == null) {
            stepListener = new SensorEventListener() {
                @Override public void onSensorChanged(SensorEvent e) { stepsSinceBoot = (long) e.values[0]; }
                @Override public void onAccuracyChanged(Sensor sensor, int accuracy) {}
            };
            // Dauerhaft angemeldet lassen: nur dann zählt der Sensor zuverlässig weiter
            sensorManager.registerListener(stepListener, s, SensorManager.SENSOR_DELAY_NORMAL, 10_000_000);
        }
        final long start = System.currentTimeMillis();
        Runnable warte = new Runnable() {
            @Override public void run() {
                if (stepsSinceBoot >= 0 || System.currentTimeMillis() - start > 3000) {
                    call.resolve(new JSObject().put("erlaubt", true).put("sensor", true).put("seitStart", stepsSinceBoot)
                        .put("bootZeit", System.currentTimeMillis() - android.os.SystemClock.elapsedRealtime()));
                } else main.postDelayed(this, 200);
            }
        };
        main.post(warte);
    }

    // ---------------- Gerätesteuerung (nur Test-Ausführung „geraet“) ----------------
    @PluginMethod
    public void steuerungStatus(PluginCall call) {
        boolean verfuegbar;
        try { getContext().getPackageManager().getServiceInfo(new android.content.ComponentName(getContext(), SentinelGeraetesteuerung.class), 0); verfuegbar = true; }
        catch (Exception e) { verfuegbar = false; }
        call.resolve(new JSObject().put("verfuegbar", verfuegbar).put("aktiv", SentinelGeraetesteuerung.instanz != null));
    }

    @PluginMethod
    public void steuerungEinrichten(PluginCall call) {
        try {
            android.content.Intent i = new android.content.Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS);
            i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) { call.reject("Einstellungen ließen sich nicht öffnen: " + e.getMessage()); }
    }

    @PluginMethod
    public void steuerung(PluginCall call) {
        final SentinelGeraetesteuerung g = SentinelGeraetesteuerung.instanz;
        if (g == null) { call.reject("Die Gerätesteuerung ist noch nicht eingeschaltet (Einstellungen → Bedienungshilfen → Sentinel Gerätesteuerung)."); return; }
        final String aktion = call.getString("aktion", "lesen");
        new Thread(() -> {
            try {
                boolean ok = true;
                switch (aktion) {
                    case "lesen": break;
                    case "tippen": ok = g.tippen(call.getInt("nr", -1), false); break;
                    case "lang_tippen": ok = g.tippen(call.getInt("nr", -1), true); break;
                    case "schreiben": ok = g.schreiben(call.getInt("nr", -1), call.getString("text", "")); break;
                    case "wischen": ok = g.wischen(call.getString("richtung", "runter")); break;
                    case "zurueck": case "home": case "apps": case "benachrichtigungen": ok = g.global(aktion); break;
                    case "warten": break;
                    case "zeigen": { JSObject z = new JSObject(); org.json.JSONObject e = g.zeigen(call.getInt("nr", -1), call.getString("text", ""), call.getString("hinweis", "")); z.put("ok", true); z.put("gezeigt", e.optString("gezeigt")); call.resolve(z); return; }
                    case "zeigen_weg": g.zeigWegExtern(); call.resolve(new JSObject().put("ok", true)); return;
                    default: throw new IllegalArgumentException("unbekannte Aktion: " + aktion);
                }
                if (!"lesen".equals(aktion)) Thread.sleep("warten".equals(aktion) ? 2000 : 1100);
                JSObject r = new JSObject();
                r.put("ok", ok);
                r.put("bildschirm", g.lesen().toString());
                call.resolve(r);
            } catch (Throwable e) { call.reject(e.getMessage() != null ? e.getMessage() : e.toString()); }
        }).start();
    }

    @PluginMethod
    public void setVoice(PluginCall call) {
        voiceName = call.getString("name");
        main.post(this::applyVoice);
        call.resolve();
    }

    private void applyVoice() {
        if (!ttsReady || voiceName == null || tts.getVoices() == null) return;
        if (voiceName.isEmpty()) { try { if (tts.getDefaultVoice() != null) tts.setVoice(tts.getDefaultVoice()); } catch (Exception ignored) {} return; }
        for (Voice v : tts.getVoices()) {
            if (v.getName().equals(voiceName)) { tts.setVoice(v); return; }
        }
    }

    // ---------------- Tablet bedienen (Stufe 1) ----------------

    @PluginMethod
    public void listApps(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        Intent i = new Intent(Intent.ACTION_MAIN, null);
        i.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> list = pm.queryIntentActivities(i, 0);
        JSArray arr = new JSArray();
        for (ResolveInfo r : list) {
            JSObject o = new JSObject();
            o.put("name", String.valueOf(r.loadLabel(pm)));
            o.put("package", r.activityInfo.packageName);
            arr.put(o);
        }
        JSObject res = new JSObject();
        try { res.put("apps", arr); } catch (Exception ignored) {}
        call.resolve(res);
    }

    @PluginMethod
    public void launchApp(PluginCall call) {
        String pkg = call.getString("package", "");
        Intent i = getContext().getPackageManager().getLaunchIntentForPackage(pkg);
        if (i == null) { call.reject("App nicht gefunden"); return; }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { getContext().startActivity(i); call.resolve(); }
        catch (Exception e) { call.reject("App ließ sich nicht öffnen (" + e.getClass().getSimpleName() + ": " + e.getMessage() + ")"); }
    }

    // ---- Video-Ordner für Instagram (Zugriff nur auf den einen Ordner, den der Nutzer wählt) ----
    @PluginMethod
    public void ordnerWaehlen(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "ordnerErgebnis");
    }

    // ---------------- Video-Schnitt ----------------
    @PluginMethod
    public void videoWaehlen(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("video/*");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "videoErgebnis");
    }
    @ActivityCallback
    private void videoErgebnis(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) { call.reject("abgebrochen"); return; }
        Uri u = result.getData().getData();
        try { getContext().getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) {}
        String name = "Video";
        try (Cursor c = getContext().getContentResolver().query(u, new String[]{ android.provider.OpenableColumns.DISPLAY_NAME }, null, null, null)) { if (c != null && c.moveToFirst()) name = c.getString(0); } catch (Exception ignored) {}
        call.resolve(new JSObject().put("uri", u.toString()).put("name", name));
    }
    @PluginMethod
    public void videoBilder(PluginCall call) {
        String uri = call.getString("uri", ""); int anzahl = Math.max(4, Math.min(40, call.getInt("anzahl", 24)));
        double von = call.getDouble("von", 0.0), bis = call.getDouble("bis", -1.0);
        new Thread(() -> {
            try { call.resolve(VideoSchnitt.bilder(getContext(), Uri.parse(uri), anzahl, von, bis)); }
            catch (Exception e) { call.reject("Video nicht lesbar: " + e.getMessage()); }
        }).start();
    }
    @PluginMethod
    public void videoSchneiden(PluginCall call) {
        String uri = call.getString("uri", "");
        JSArray teile = call.getArray("teile", new JSArray());
        getActivity().runOnUiThread(() -> {
            try { VideoSchnitt.schneiden(getContext(), Uri.parse(uri), teile, call); }
            catch (Exception e) { call.reject("Schneiden ging nicht: " + e.getMessage()); }
        });
    }

    @PluginMethod
    public void videoTon(PluginCall call) {
        String uri = call.getString("uri", ""); double von = call.getDouble("von", 0.0), bis = call.getDouble("bis", -1.0);
        new Thread(() -> { try { call.resolve(VideoSchnitt.ton(getContext(), Uri.parse(uri), von, bis)); } catch (Exception e) { call.reject("Ton nicht lesbar: " + e.getMessage()); } }).start();
    }
    @PluginMethod
    public void videoUntertitel(PluginCall call) {
        String uri = call.getString("uri", ""); JSArray z = call.getArray("zeilen", new JSArray());
        String look = call.getString("look", ""), farbe = call.getString("farbe", "#FFD400"), lage = call.getString("lage", "unten");
        getActivity().runOnUiThread(() -> { try { VideoSchnitt.untertitel(getContext(), Uri.parse(uri), z, look, farbe, lage, call); } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); } });
    }

    @ActivityCallback
    private void ordnerErgebnis(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) { call.reject("abgebrochen"); return; }
        Uri baum = result.getData().getData();
        try { getContext().getContentResolver().takePersistableUriPermission(baum, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) {}
        JSObject r = new JSObject(); r.put("uri", baum.toString());
        String id = DocumentsContract.getTreeDocumentId(baum); r.put("name", id.contains(":") ? id.substring(id.indexOf(':') + 1) : id);
        call.resolve(r);
    }

    @PluginMethod
    public void ordnerListe(PluginCall call) {
        String baumText = call.getString("uri", ""); int vorschau = call.getInt("vorschau", 0);
        java.util.Set<String> ausser = new java.util.HashSet<>(); try { JSArray a = call.getArray("ausser", new JSArray()); for (int i = 0; i < a.length(); i++) ausser.add(a.getString(i)); } catch (Exception ignored) {}
        new Thread(() -> {
            try {
                Uri baum = Uri.parse(baumText);
                Uri kinder = DocumentsContract.buildChildDocumentsUriUsingTree(baum, DocumentsContract.getTreeDocumentId(baum));
                JSArray arr = new JSArray(); int n = 0;
                try (Cursor c = getContext().getContentResolver().query(kinder, new String[]{ DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED }, null, null, null)) {
                    while (c != null && c.moveToNext()) {
                        String mime = c.getString(2); if (mime == null || !mime.startsWith("video/")) continue;
                        Uri datei = DocumentsContract.buildDocumentUriUsingTree(baum, c.getString(0));
                        JSObject o = new JSObject(); o.put("uri", datei.toString()); o.put("name", c.getString(1)); o.put("groesse", c.getLong(3)); o.put("datum", c.getLong(4));
                        arr.put(o);
                    }
                }
                // Vorschaubilder für die neuesten (max. „vorschau“ Stück), damit Sentinel sieht, was drin ist
                java.util.List<JSObject> liste = new java.util.ArrayList<>();
                for (int i = 0; i < arr.length(); i++) liste.add(JSObject.fromJSONObject(arr.getJSONObject(i)));
                liste.sort((x, y) -> Long.compare(y.optLong("datum"), x.optLong("datum")));
                JSArray aus = new JSArray();
                for (JSObject o : liste) {
                    if (n < vorschau && !ausser.contains(o.getString("uri"))) {
                        MediaMetadataRetriever m = new MediaMetadataRetriever();
                        try {
                            m.setDataSource(getContext(), Uri.parse(o.getString("uri")));
                            String d = m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION); if (d != null) o.put("sekunden", Math.round(Long.parseLong(d) / 1000.0));
                            Bitmap b = m.getFrameAtTime(1_500_000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                            if (b != null) {
                                float f = 360f / Math.max(b.getWidth(), b.getHeight());
                                Bitmap k = Bitmap.createScaledBitmap(b, Math.max(1, Math.round(b.getWidth() * f)), Math.max(1, Math.round(b.getHeight() * f)), true);
                                java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream(); k.compress(Bitmap.CompressFormat.JPEG, 70, out);
                                o.put("bild", android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP)); n++;
                            }
                        } catch (Exception ignored) {} finally { try { m.release(); } catch (Exception ignored) {} }
                    }
                    aus.put(o);
                }
                JSObject r = new JSObject(); r.put("videos", aus); call.resolve(r);
            } catch (Exception e) { call.reject("Ordner nicht lesbar: " + e.getMessage()); }
        }).start();
    }

    @PluginMethod
    public void ordnerHochladen(PluginCall call) {
        String datei = call.getString("uri", ""), ziel = call.getString("url", ""); JSObject kopf = call.getObject("headers", new JSObject());
        new Thread(() -> {
            java.net.HttpURLConnection c = null;
            try {
                Uri u = Uri.parse(datei); long groesse = -1;
                try (Cursor cur = getContext().getContentResolver().query(u, new String[]{ DocumentsContract.Document.COLUMN_SIZE }, null, null, null)) { if (cur != null && cur.moveToFirst()) groesse = cur.getLong(0); }
                c = (java.net.HttpURLConnection) new java.net.URL(ziel).openConnection();
                c.setRequestMethod("POST"); c.setDoOutput(true); c.setConnectTimeout(15000); c.setReadTimeout(120000);
                java.util.Iterator<String> ks = kopf.keys(); while (ks.hasNext()) { String k = ks.next(); c.setRequestProperty(k, kopf.getString(k)); }
                if (groesse > 0) c.setFixedLengthStreamingMode(groesse); else c.setChunkedStreamingMode(64 * 1024);
                try (java.io.InputStream in = getContext().getContentResolver().openInputStream(u); java.io.OutputStream out = c.getOutputStream()) {
                    byte[] b = new byte[64 * 1024]; int n; while ((n = in.read(b)) > 0) out.write(b, 0, n);
                }
                int code = c.getResponseCode();
                java.io.InputStream ant = code < 400 ? c.getInputStream() : c.getErrorStream();
                String text = ""; if (ant != null) { java.util.Scanner sc = new java.util.Scanner(ant, "UTF-8").useDelimiter("\\A"); text = sc.hasNext() ? sc.next() : ""; }
                JSObject r = new JSObject(); r.put("status", code); r.put("text", text); call.resolve(r);
            } catch (Exception e) { call.reject("Hochladen ging nicht: " + e.getMessage()); }
            finally { if (c != null) c.disconnect(); }
        }).start();
    }

    // ---- Bildschirm mitsehen (nur nach Zustimmung im Android-Dialog) ----
    @PluginMethod
    public void bildschirmStart(PluginCall call) {
        if (BildschirmDienst.laeuft != null) { JSObject r = new JSObject(); r.put("aktiv", true); call.resolve(r); return; }
        MediaProjectionManager mpm = (MediaProjectionManager) getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        startActivityForResult(call, mpm.createScreenCaptureIntent(), "bildschirmErgebnis");
    }

    @ActivityCallback
    private void bildschirmErgebnis(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null) { call.reject("abgelehnt"); return; }
        Intent s = new Intent(getContext(), BildschirmDienst.class);
        s.putExtra("code", result.getResultCode()); s.putExtra("daten", result.getData());
        try { ContextCompat.startForegroundService(getContext(), s); } catch (Exception e) { call.reject("Dienst startet nicht: " + e.getMessage()); return; }
        JSObject r = new JSObject(); r.put("aktiv", true); call.resolve(r);
    }

    @PluginMethod
    public void bildschirmBild(PluginCall call) {
        BildschirmDienst d = BildschirmDienst.laeuft;
        if (d == null) { call.reject("aus"); return; }
        String j = d.bildJpeg();
        if (j == null) { call.reject("noch kein Bild"); return; }
        JSObject r = new JSObject(); r.put("data", j); call.resolve(r);
    }

    @PluginMethod
    public void bildschirmStopp(PluginCall call) {
        BildschirmDienst d = BildschirmDienst.laeuft; if (d != null) d.aufraeumen();
        try { getContext().stopService(new Intent(getContext(), BildschirmDienst.class)); } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void webVollbild(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://") && !url.startsWith("http://")) { call.reject("Nur Webadressen"); return; }
        Intent i = new Intent(getContext(), WebVollbild.class); i.putExtra("url", url); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { getContext().startActivity(i); call.resolve(); } catch (Exception e) { call.reject("Ging nicht: " + e.getMessage()); }
    }

    @PluginMethod
    public void webVollbildZu(PluginCall call) {
        WebVollbild w = WebVollbild.offen; if (w != null) w.runOnUiThread(w::finish);
        call.resolve();
    }

    @PluginMethod
    public void kameraBild(PluginCall call) {
        String url = call.getString("url", "");
        KameraGrabber.holen(getContext(), url, new KameraGrabber.Fertig() {
            @Override public void ok(String jpg) { JSObject r = new JSObject(); r.put("data", jpg); call.resolve(r); }
            @Override public void fehler(String grund) { call.reject(grund); }
        });
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        String pkg = call.getString("package");
        String app = call.getString("app");   // Notlösung: diese App einfach starten, wenn der Link nicht geht
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (pkg != null && !pkg.isEmpty()) i.setPackage(pkg);
        String fehler = "";
        try { getContext().startActivity(i); call.resolve(); return; } catch (Exception e) { fehler = e.getClass().getSimpleName() + ": " + e.getMessage(); }
        if (pkg != null && !pkg.isEmpty()) {   // App nicht da -> ohne feste App nochmal
            i.setPackage(null);
            try { getContext().startActivity(i); call.resolve(); return; } catch (Exception e) { fehler = e.getClass().getSimpleName() + ": " + e.getMessage(); }
        }
        if (app != null && !app.isEmpty()) {
            Intent l = getContext().getPackageManager().getLaunchIntentForPackage(app);
            if (l != null) {
                l.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try { getContext().startActivity(l); JSObject r = new JSObject(); r.put("nurApp", true); call.resolve(r); return; } catch (Exception e) { fehler = e.getClass().getSimpleName() + ": " + e.getMessage(); }
            } else fehler += " | App " + app + " nicht sichtbar";
        }
        call.reject("Link ließ sich nicht öffnen (" + fehler + ")");
    }

    @PluginMethod
    public void setAlarm(PluginCall call) {
        Intent i = new Intent(AlarmClock.ACTION_SET_ALARM);
        i.putExtra(AlarmClock.EXTRA_HOUR, call.getInt("hour", 7));
        i.putExtra(AlarmClock.EXTRA_MINUTES, call.getInt("minute", 0));
        String label = call.getString("label");
        if (label != null) i.putExtra(AlarmClock.EXTRA_MESSAGE, label);
        i.putExtra(AlarmClock.EXTRA_SKIP_UI, true);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { getContext().startActivity(i); call.resolve(); }
        catch (Exception e) { call.reject("Keine Wecker-App gefunden"); }
    }

    @PluginMethod
    public void addEvent(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_INSERT).setData(CalendarContract.Events.CONTENT_URI);
        i.putExtra(CalendarContract.Events.TITLE, call.getString("title", "Termin"));
        Double begin = call.getDouble("begin");
        Double end = call.getDouble("end");
        if (begin != null) i.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, begin.longValue());
        if (end != null) i.putExtra(CalendarContract.EXTRA_EVENT_END_TIME, end.longValue());
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { getContext().startActivity(i); call.resolve(); }
        catch (Exception e) { call.reject("Keine Kalender-App gefunden"); }
    }

    // Erinnerung direkt in den Google-Kalender schreiben (ohne Nachfrage). Der Kalender synchronisiert
    // sie aufs Handy – so klingelt sie dort auch, wenn das Tablet aus ist.
    @PluginMethod
    public void reminderEvent(PluginCall call) {
        if (getPermissionState("calendar") != PermissionState.GRANTED) { requestPermissionForAlias("calendar", call, "calendarCallback"); return; }
        doReminderEvent(call);
    }

    @PermissionCallback
    private void calendarCallback(PluginCall call) {
        if (getPermissionState("calendar") == PermissionState.GRANTED) doReminderEvent(call);
        else call.reject("Kalender nicht erlaubt");
    }

    private void doReminderEvent(PluginCall call) {
        try {
            android.content.ContentResolver cr = getContext().getContentResolver();
            long calId = -1; String account = "";
            String[] proj = { CalendarContract.Calendars._ID, CalendarContract.Calendars.ACCOUNT_NAME, CalendarContract.Calendars.ACCOUNT_TYPE,
                CalendarContract.Calendars.IS_PRIMARY, CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL };
            try (android.database.Cursor c = cr.query(CalendarContract.Calendars.CONTENT_URI, proj, CalendarContract.Calendars.VISIBLE + "=1", null, null)) {
                int best = -1;
                while (c != null && c.moveToNext()) {
                    if (c.getInt(4) < CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR) continue;
                    int score = ("com.google".equals(c.getString(2)) ? 2 : 0) + (c.getInt(3) == 1 ? 1 : 0);
                    if (score > best) { best = score; calId = c.getLong(0); account = c.getString(1); }
                }
            }
            if (calId < 0) { call.reject("Kein Kalender auf dem Tablet gefunden"); return; }
            long begin = call.getDouble("begin", (double) System.currentTimeMillis()).longValue();
            android.content.ContentValues v = new android.content.ContentValues();
            v.put(CalendarContract.Events.CALENDAR_ID, calId);
            v.put(CalendarContract.Events.TITLE, call.getString("title", "Erinnerung"));
            v.put(CalendarContract.Events.DESCRIPTION, "Von Sentinel");
            v.put(CalendarContract.Events.DTSTART, begin);
            v.put(CalendarContract.Events.DTEND, begin + 15 * 60000L);
            v.put(CalendarContract.Events.EVENT_TIMEZONE, java.util.TimeZone.getDefault().getID());
            v.put(CalendarContract.Events.HAS_ALARM, 1);
            Uri u = cr.insert(CalendarContract.Events.CONTENT_URI, v);
            if (u == null) { call.reject("Kalender hat den Eintrag abgelehnt"); return; }
            long id = Long.parseLong(u.getLastPathSegment());
            android.content.ContentValues r = new android.content.ContentValues();
            r.put(CalendarContract.Reminders.EVENT_ID, id);
            r.put(CalendarContract.Reminders.MINUTES, 0);
            r.put(CalendarContract.Reminders.METHOD, CalendarContract.Reminders.METHOD_ALERT);
            cr.insert(CalendarContract.Reminders.CONTENT_URI, r);
            JSObject o = new JSObject(); o.put("id", id); o.put("account", account);
            call.resolve(o);
        } catch (Exception e) { call.reject("Kalender-Fehler: " + e.getMessage()); }
    }

    @PluginMethod
    public void deleteEvent(PluginCall call) {
        try {
            long id = call.getDouble("id", -1d).longValue();
            if (id > 0 && getPermissionState("calendar") == PermissionState.GRANTED)
                getContext().getContentResolver().delete(android.content.ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id), null, null);
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        int pct = Math.max(0, Math.min(100, call.getInt("percent", 50)));
        int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        audio.setStreamVolume(AudioManager.STREAM_MUSIC, Math.round(max * pct / 100f), 0);
        call.resolve();
    }

    @PluginMethod
    public void setBrightness(PluginCall call) {
        final int pc = call.getInt("percent", 60);
        // -1 = wieder automatisch / Systemhelligkeit
        final float v = pc < 0 ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : Math.max(0.02f, Math.min(1f, pc / 100f));
        getActivity().runOnUiThread(() -> {
            WindowManager.LayoutParams lp = getActivity().getWindow().getAttributes();
            lp.screenBrightness = v;
            getActivity().getWindow().setAttributes(lp);
        });
        call.resolve();
    }

    // Akkustand und ob gerade geladen wird
    @PluginMethod
    public void battery(PluginCall call) {
        Intent b = getContext().registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        JSObject r = new JSObject();
        if (b == null) { r.put("level", -1); r.put("charging", false); call.resolve(r); return; }
        int level = b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), scale = b.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        int status = b.getIntExtra(BatteryManager.EXTRA_STATUS, -1), plugged = b.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
        r.put("level", scale > 0 ? Math.round(level * 100f / scale) : level);
        r.put("charging", plugged != 0 || status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL);
        r.put("full", status == BatteryManager.BATTERY_STATUS_FULL);
        call.resolve(r);
    }

    // Dokument speichern: ab Android 10 in „Downloads/Sentinel“, davor im App-Ordner „Dokumente“
    @PluginMethod
    public void saveFile(PluginCall call) {
        String name = call.getString("name", "Dokument.txt"), mime = call.getString("mime", "text/plain"), data = call.getString("base64", "");
        try {
            byte[] bytes = android.util.Base64.decode(data, android.util.Base64.DEFAULT);
            String where;
            if (Build.VERSION.SDK_INT >= 29) {
                android.content.ContentValues v = new android.content.ContentValues();
                v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime);
                v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/Sentinel");
                Uri u = getContext().getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                try (java.io.OutputStream o = getContext().getContentResolver().openOutputStream(u)) { o.write(bytes); }
                where = "Downloads/Sentinel/" + name;
            } else {
                java.io.File dir = new java.io.File(getContext().getExternalFilesDir(android.os.Environment.DIRECTORY_DOCUMENTS), "Sentinel");
                dir.mkdirs();
                java.io.File f = new java.io.File(dir, name);
                try (java.io.FileOutputStream o = new java.io.FileOutputStream(f)) { o.write(bytes); }
                where = f.getAbsolutePath();
            }
            JSObject r = new JSObject(); r.put("path", where); call.resolve(r);
        } catch (Exception e) { call.reject("Speichern ging nicht: " + e.getMessage()); }
    }

    // Android-Einstellungsseite öffnen, z. B. Bildschirm übertragen (android.settings.CAST_SETTINGS)
    @PluginMethod
    public void openSettingsPage(PluginCall call) {
        String action = call.getString("action", "android.settings.CAST_SETTINGS");
        try {
            Intent i = new Intent(action); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i); call.resolve();
        } catch (Exception e) {
            try { Intent i = new Intent(android.provider.Settings.ACTION_SETTINGS); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(i); call.resolve(); }
            catch (Exception e2) { call.reject("Einstellungen nicht gefunden"); }
        }
    }

    private void pipVorher() {
        if (getActivity() instanceof MainActivity) {
            final MainActivity m = (MainActivity) getActivity();
            getActivity().runOnUiThread(m::enterPip);
            try { Thread.sleep(250); } catch (InterruptedException ignored) {}
        }
    }

    @PluginMethod
    public void pip(PluginCall call) {
        if (call.getBoolean("auto") != null) { MainActivity.autoPip = call.getBoolean("auto"); if (getActivity() instanceof MainActivity) getActivity().runOnUiThread(((MainActivity) getActivity())::refreshPip); }
        if (call.getBoolean("enter", false) && getActivity() instanceof MainActivity) getActivity().runOnUiThread(((MainActivity) getActivity())::enterPip);
        call.resolve();
    }

    // Musik/Video steuern wie mit Kopfhörer-Tasten (geht bei Spotify, YouTube, Amazon Music …)
    @PluginMethod
    public void mediaKey(PluginCall call) {
        String k = call.getString("key", "pause");
        int code = "play".equals(k) ? android.view.KeyEvent.KEYCODE_MEDIA_PLAY
                 : "weiter".equals(k) ? android.view.KeyEvent.KEYCODE_MEDIA_NEXT
                 : "zurueck".equals(k) ? android.view.KeyEvent.KEYCODE_MEDIA_PREVIOUS
                 : "stopp".equals(k) ? android.view.KeyEvent.KEYCODE_MEDIA_STOP
                 : android.view.KeyEvent.KEYCODE_MEDIA_PAUSE;
        audio.dispatchMediaKeyEvent(new android.view.KeyEvent(android.view.KeyEvent.ACTION_DOWN, code));
        audio.dispatchMediaKeyEvent(new android.view.KeyEvent(android.view.KeyEvent.ACTION_UP, code));
        call.resolve();
    }

    // Andere App "schließen": Sentinel nach vorne holen und die App im Hintergrund beenden
    @PluginMethod
    public void closeApp(PluginCall call) {
        final String pkg = call.getString("package", "");
        Intent i = getContext().getPackageManager().getLaunchIntentForPackage(getContext().getPackageName());
        if (i != null) { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT); getContext().startActivity(i); }
        if (!pkg.isEmpty()) main.postDelayed(() -> {
            try { ((android.app.ActivityManager) getContext().getSystemService(android.content.Context.ACTIVITY_SERVICE)).killBackgroundProcesses(pkg); } catch (Exception ignored) {}
        }, 1500);
        call.resolve();
    }

    @PluginMethod
    public void bringToFront(PluginCall call) {
        Intent i = getContext().getPackageManager().getLaunchIntentForPackage(getContext().getPackageName());
        if (i != null) { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT); getContext().startActivity(i); }
        call.resolve();
    }

    // ---------------- WLAN-Scanner ----------------

    private static final int[] SCAN_PORTS = { 80, 443, 5555, 8008, 9999, 1400, 8080, 554 };
    private static final String[] MDNS_TYPES = { "_googlecast._tcp.", "_hue._tcp.", "_hap._tcp.", "_amzn-wplay._tcp.",
        "_spotify-connect._tcp.", "_airplay._tcp.", "_shelly._tcp.", "_http._tcp.", "_printer._tcp.", "_sonos._tcp." };

    private String localIp() {
        try {
            for (Enumeration<NetworkInterface> e = NetworkInterface.getNetworkInterfaces(); e.hasMoreElements();) {
                NetworkInterface ni = e.nextElement();
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (Enumeration<InetAddress> a = ni.getInetAddresses(); a.hasMoreElements();) {
                    InetAddress ad = a.nextElement();
                    if (ad instanceof Inet4Address && ad.isSiteLocalAddress()) return ad.getHostAddress();
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    @PluginMethod
    public void scanNetwork(PluginCall call) {
        new Thread(() -> {
            String myIp = localIp();
            if (myIp == null) { call.reject("Kein WLAN gefunden"); return; }
            String prefix = myIp.substring(0, myIp.lastIndexOf('.') + 1);
            Map<String, List<Integer>> open = new ConcurrentHashMap<>();
            Map<String, List<String>> mdns = new ConcurrentHashMap<>();

            // 1) Geräte-Namen per Bonjour/mDNS einsammeln (läuft parallel zum Port-Test)
            Thread mdnsThread = new Thread(() -> discoverMdns(mdns, 6000));
            mdnsThread.start();

            // 2) Alle Adressen im Netz auf typische Geräte-Ports prüfen
            ExecutorService ex = Executors.newFixedThreadPool(64);
            List<Future<?>> jobs = new ArrayList<>();
            for (int h = 1; h < 255; h++) {
                final String ip = prefix + h;
                if (ip.equals(myIp)) continue;
                for (int port : SCAN_PORTS) {
                    final int pp = port;
                    jobs.add(ex.submit(() -> {
                        try (Socket sk = new Socket()) {
                            sk.connect(new InetSocketAddress(ip, pp), 400);
                            open.computeIfAbsent(ip, k -> Collections.synchronizedList(new ArrayList<>())).add(pp);
                        } catch (Exception ignored) {}
                    }));
                }
            }
            for (Future<?> f : jobs) { try { f.get(); } catch (Exception ignored) {} }

            // 3) Namen beim Router nachfragen (falls bekannt)
            Map<String, String> host = new ConcurrentHashMap<>();
            List<Future<?>> nameJobs = new ArrayList<>();
            List<String> ips = new ArrayList<>(open.keySet());
            for (String ip : mdns.keySet()) if (!ips.contains(ip)) ips.add(ip);
            for (String ip : ips) {
                nameJobs.add(ex.submit(() -> {
                    try { String n = InetAddress.getByName(ip).getCanonicalHostName(); if (n != null && !n.equals(ip)) host.put(ip, n); } catch (Exception ignored) {}
                }));
            }
            for (Future<?> f : nameJobs) { try { f.get(1500, TimeUnit.MILLISECONDS); } catch (Exception ignored) {} }
            ex.shutdownNow();
            try { mdnsThread.join(7000); } catch (Exception ignored) {}

            JSArray arr = new JSArray();
            for (String ip : ips) {
                JSObject o = new JSObject();
                o.put("ip", ip);
                if (host.containsKey(ip)) o.put("name", host.get(ip));
                JSArray ports = new JSArray();
                List<Integer> pl = open.get(ip);
                if (pl != null) for (Integer pt : pl) ports.put(pt);
                JSArray svc = new JSArray();
                List<String> sl = mdns.get(ip);
                if (sl != null) for (String sv : sl) svc.put(sv);
                try { o.put("ports", ports); o.put("dienste", svc); } catch (Exception ignored) {}
                arr.put(o);
            }
            JSObject res = new JSObject();
            res.put("eigeneIp", myIp);
            try { res.put("geraete", arr); } catch (Exception ignored) {}
            call.resolve(res);
        }).start();
    }

    private void discoverMdns(Map<String, List<String>> out, long ms) {
        WifiManager wifi = (WifiManager) getContext().getApplicationContext().getSystemService(android.content.Context.WIFI_SERVICE);
        WifiManager.MulticastLock lock = null;
        try { lock = wifi.createMulticastLock("sentinel-scan"); lock.setReferenceCounted(false); lock.acquire(); } catch (Exception ignored) {}
        NsdManager nsd = (NsdManager) getContext().getSystemService(android.content.Context.NSD_SERVICE);
        List<NsdServiceInfo> found = Collections.synchronizedList(new ArrayList<>());
        List<NsdManager.DiscoveryListener> listeners = new ArrayList<>();
        for (String type : MDNS_TYPES) {
            NsdManager.DiscoveryListener l = new NsdManager.DiscoveryListener() {
                @Override public void onStartDiscoveryFailed(String t, int c) {}
                @Override public void onStopDiscoveryFailed(String t, int c) {}
                @Override public void onDiscoveryStarted(String t) {}
                @Override public void onDiscoveryStopped(String t) {}
                @Override public void onServiceFound(NsdServiceInfo si) { found.add(si); }
                @Override public void onServiceLost(NsdServiceInfo si) {}
            };
            try { nsd.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, l); listeners.add(l); } catch (Exception ignored) {}
        }
        try { Thread.sleep(ms / 2); } catch (Exception ignored) {}
        for (NsdManager.DiscoveryListener l : listeners) { try { nsd.stopServiceDiscovery(l); } catch (Exception ignored) {} }
        // Gefundene Dienste nacheinander auflösen (Android kann nur einen gleichzeitig)
        long until = System.currentTimeMillis() + ms / 2;
        List<NsdServiceInfo> copy = new ArrayList<>(found);
        for (NsdServiceInfo si : copy) {
            if (System.currentTimeMillis() > until) break;
            final CountDownLatch latch = new CountDownLatch(1);
            try {
                nsd.resolveService(si, new NsdManager.ResolveListener() {
                    @Override public void onResolveFailed(NsdServiceInfo s, int c) { latch.countDown(); }
                    @Override public void onServiceResolved(NsdServiceInfo s) {
                        if (s.getHost() != null) {
                            String ip = s.getHost().getHostAddress();
                            out.computeIfAbsent(ip, k -> Collections.synchronizedList(new ArrayList<>()))
                               .add(s.getServiceName() + " (" + s.getServiceType().replace(".", "").replace("_tcp", "").replace("_", "") + ")");
                        }
                        latch.countDown();
                    }
                });
                latch.await(1200, TimeUnit.MILLISECONDS);
            } catch (Exception ignored) {}
        }
        try { if (lock != null) lock.release(); } catch (Exception ignored) {}
    }

    // ---------------- Lebenszyklus ----------------

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        paused = false;
        if (wanted) restart(500);
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        // Im Bild-in-Bild-Fenster bleibt Sentinel sichtbar und hört weiter zu
        if (Build.VERSION.SDK_INT >= 24 && getActivity() != null && getActivity().isInPictureInPictureMode()) return;
        paused = true;
        main.removeCallbacks(listenRunnable);
        destroyRecognizer();
        if (ohren != null) ohren.stopp();
        listening = false;
        unmuteBeep();
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        wanted = false;
        unmuteBeep();
        destroyRecognizer();
        if (ohren != null) ohren.stopp();
        if (tts != null) tts.shutdown();
    }
}
