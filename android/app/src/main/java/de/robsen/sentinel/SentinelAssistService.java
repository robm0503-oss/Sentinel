package de.robsen.sentinel;

import android.content.Intent;
import android.os.Bundle;
import android.service.voice.VoiceInteractionService;
import android.service.voice.VoiceInteractionSession;
import android.service.voice.VoiceInteractionSessionService;
import android.speech.RecognitionService;

/**
 * Sentinel als Standard-Assistent (Ein/Aus-Taste lang drücken oder aus der Ecke wischen).
 * Android verlangt dafür einen VoiceInteractionService mit Session- und Erkennungsdienst.
 * Die Sitzung öffnet nur Sentinel und lässt ihn sofort zuhören – die eigentliche Arbeit macht die App.
 */
public class SentinelAssistService extends VoiceInteractionService {

    public static class SessionService extends VoiceInteractionSessionService {
        @Override
        public VoiceInteractionSession onNewSession(Bundle args) { return new Session(this); }
    }

    public static class Session extends VoiceInteractionSession {
        Session(android.content.Context c) { super(c); }
        @Override
        public void onShow(Bundle args, int showFlags) {
            super.onShow(args, showFlags);
            try {
                Intent i = new Intent(getContext(), MainActivity.class);
                i.setAction(MainActivity.AKTION_ASSIST);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                startAssistantActivity(i);
            } catch (Throwable t) {
                try {
                    Intent i = new Intent(getContext(), MainActivity.class);
                    i.setAction(MainActivity.AKTION_ASSIST);
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(i);
                } catch (Throwable ignored) {}
            }
            finish();
        }
    }

    /** Pflicht-Platzhalter für Android – Sentinel nutzt seine eigene Spracherkennung in der App. */
    public static class Erkennung extends RecognitionService {
        @Override protected void onStartListening(Intent recognizerIntent, Callback listener) {
            try { listener.error(android.speech.SpeechRecognizer.ERROR_CLIENT); } catch (Throwable ignored) {}
        }
        @Override protected void onCancel(Callback listener) {}
        @Override protected void onStopListening(Callback listener) {}
    }
}
