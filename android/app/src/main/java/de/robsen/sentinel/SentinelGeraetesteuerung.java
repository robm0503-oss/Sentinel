package de.robsen.sentinel;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.graphics.Path;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Gerätesteuerung (nur in der Test-Ausführung „geraet“ im Manifest eingetragen, nie im Play Store).
 * Liest den Bildschirm als Liste von Elementen und führt Tippen/Schreiben/Wischen aus – nur auf Befehl aus Sentinel.
 */
public class SentinelGeraetesteuerung extends AccessibilityService {
    static volatile SentinelGeraetesteuerung instanz;
    private final List<AccessibilityNodeInfo> elemente = new ArrayList<>();

    @Override protected void onServiceConnected() { instanz = this; }
    @Override public void onAccessibilityEvent(AccessibilityEvent event) {
        // Zeig-Kreis ausblenden, sobald der Nutzer weitergetippt hat und ein neuer Bildschirm kommt
        if (zeigView != null && event != null && event.getEventType() == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
                && System.currentTimeMillis() - zeigSeit > 1200 && !"de.robsen.sentinel".equals(String.valueOf(event.getPackageName())))
            haupt.post(this::zeigWeg);
    }

    // ---------------- Zeigen: leuchtender Kreis über dem richtigen Knopf (wie ein Finger auf dem Bildschirm) ----------------
    private final android.os.Handler haupt = new android.os.Handler(android.os.Looper.getMainLooper());
    private android.view.View zeigView;
    private long zeigSeit;

    /** Sucht das Element (per Text oder Nummer) und legt einen pulsierenden Kreis + Hinweis darüber. */
    synchronized JSONObject zeigen(int nr, String text, String hinweis) throws Exception {
        AccessibilityNodeInfo n = null;
        if (text != null && !text.trim().isEmpty()) n = suchen(text.trim());
        else if (nr >= 0) n = element(nr);
        if (n == null) throw new IllegalArgumentException("„" + text + "“ ist gerade nicht auf dem Bildschirm – evtl. erst scrollen oder den Bildschirm neu lesen.");
        final Rect r = new Rect(); n.getBoundsInScreen(r);
        final String h = hinweis == null ? "" : hinweis;
        haupt.post(() -> zeigAn(r, h));
        JSONObject o = new JSONObject();
        CharSequence t = n.getText() != null ? n.getText() : n.getContentDescription();
        o.put("gezeigt", t == null ? "" : t.toString());
        o.put("x", r.centerX()); o.put("y", r.centerY());
        return o;
    }

    private AccessibilityNodeInfo suchen(String text) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return null;
        String such = text.toLowerCase(java.util.Locale.GERMANY);
        List<AccessibilityNodeInfo> alle = new ArrayList<>();
        sammelnAlle(root, alle, 0);
        AccessibilityNodeInfo best = null; int bestWert = -1;
        for (AccessibilityNodeInfo k : alle) {
            CharSequence t = k.getText(), d = k.getContentDescription();
            String s = ((t != null ? t.toString() : "") + " " + (d != null ? d.toString() : "")).trim().toLowerCase(java.util.Locale.GERMANY);
            if (s.isEmpty() || !s.contains(such)) continue;
            int wert = (s.equals(such) ? 100 : 50) - Math.min(40, s.length() - such.length());
            if (k.isClickable() || k.isCheckable()) wert += 20;
            if (wert > bestWert) { best = k; bestWert = wert; }
        }
        return best;
    }
    private void sammelnAlle(AccessibilityNodeInfo n, List<AccessibilityNodeInfo> l, int tiefe) {
        if (n == null || tiefe > 40 || l.size() > 600 || !n.isVisibleToUser()) return;
        l.add(n);
        for (int i = 0; i < n.getChildCount(); i++) sammelnAlle(n.getChild(i), l, tiefe + 1);
    }

    private void zeigAn(Rect r, String hinweis) {
        zeigWeg();
        final android.view.WindowManager wm = (android.view.WindowManager) getSystemService(WINDOW_SERVICE);
        final float dp = getResources().getDisplayMetrics().density;
        android.view.View v = new android.view.View(this) {
            final android.graphics.Paint dunkel = new android.graphics.Paint(), ring = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG),
                    loch = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG), blase = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG),
                    schrift = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
            final long start = System.currentTimeMillis();
            {
                setLayerType(LAYER_TYPE_SOFTWARE, null);
                dunkel.setColor(0x66000000);
                loch.setXfermode(new android.graphics.PorterDuffXfermode(android.graphics.PorterDuff.Mode.CLEAR));
                ring.setStyle(android.graphics.Paint.Style.STROKE); ring.setColor(0xFFE3A13B);
                blase.setColor(0xF01F3A5F);
                schrift.setColor(0xFFFFFFFF); schrift.setTextSize(15 * dp); schrift.setFakeBoldText(true);
            }
            @Override protected void onDraw(android.graphics.Canvas c) {
                int[] o = new int[2]; getLocationOnScreen(o);
                float cx = r.centerX() - o[0], cy = r.centerY() - o[1];
                float basis = Math.max(28 * dp, Math.min(Math.max(r.width(), r.height()) / 2f + 10 * dp, 110 * dp));
                float t = ((System.currentTimeMillis() - start) % 1200) / 1200f;
                c.drawRect(0, 0, getWidth(), getHeight(), dunkel);
                c.drawCircle(cx, cy, basis, loch);
                ring.setStrokeWidth(4 * dp); ring.setAlpha(255);
                c.drawCircle(cx, cy, basis, ring);
                ring.setStrokeWidth(3 * dp); ring.setAlpha((int) (255 * (1 - t)));
                c.drawCircle(cx, cy, basis + t * 26 * dp, ring);
                if (!hinweis.isEmpty()) {
                    float pad = 12 * dp, maxB = getWidth() - 32 * dp;
                    String txt = hinweis;
                    while (schrift.measureText(txt) + 2 * pad > maxB && txt.length() > 4) txt = txt.substring(0, txt.length() - 2);
                    if (!txt.equals(hinweis)) txt = txt + "…";
                    float bw = schrift.measureText(txt) + 2 * pad, bh = 40 * dp;
                    float bx = Math.max(16 * dp, Math.min(cx - bw / 2, getWidth() - 16 * dp - bw));
                    boolean oben = cy - basis - 30 * dp - bh > 60 * dp;
                    float by = oben ? cy - basis - 22 * dp - bh : cy + basis + 22 * dp;
                    c.drawRoundRect(bx, by, bx + bw, by + bh, 20 * dp, 20 * dp, blase);
                    c.drawText(txt, bx + pad, by + bh / 2 + 5.5f * dp, schrift);
                }
                postInvalidateOnAnimation();
            }
        };
        android.view.WindowManager.LayoutParams lp = new android.view.WindowManager.LayoutParams(
                android.view.WindowManager.LayoutParams.MATCH_PARENT, android.view.WindowManager.LayoutParams.MATCH_PARENT,
                android.view.WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | android.view.WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | android.view.WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | android.view.WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                android.graphics.PixelFormat.TRANSLUCENT);
        try { wm.addView(v, lp); zeigView = v; zeigSeit = System.currentTimeMillis(); } catch (Exception ignored) {}
        final android.view.View dieser = v;
        haupt.postDelayed(() -> { if (zeigView == dieser) zeigWeg(); }, 20000);
    }

    void zeigWegExtern() { haupt.post(this::zeigWeg); }
    void zeigWeg() {
        if (zeigView == null) return;
        try { ((android.view.WindowManager) getSystemService(WINDOW_SERVICE)).removeView(zeigView); } catch (Exception ignored) {}
        zeigView = null;
    }
    @Override public void onInterrupt() { }
    @Override public boolean onUnbind(android.content.Intent intent) { instanz = null; return super.onUnbind(intent); }
    @Override public void onDestroy() { instanz = null; super.onDestroy(); }

    /** Bildschirm lesen: sichtbare Texte und bedienbare Elemente mit Nummern. */
    synchronized JSONObject lesen() throws Exception {
        elemente.clear();
        JSONObject out = new JSONObject();
        AccessibilityNodeInfo root = getRootInActiveWindow();
        JSONArray liste = new JSONArray();
        if (root != null) {
            out.put("app", String.valueOf(root.getPackageName()));
            sammeln(root, liste, 0);
        }
        out.put("elemente", liste);
        return out;
    }

    private void sammeln(AccessibilityNodeInfo n, JSONArray liste, int tiefe) throws Exception {
        if (n == null || tiefe > 40 || liste.length() >= 150) return;
        if (!n.isVisibleToUser()) return;
        CharSequence t = n.getText(), d = n.getContentDescription();
        String text = t != null ? t.toString() : (d != null ? d.toString() : "");
        boolean bedienbar = n.isClickable() || n.isEditable() || n.isCheckable() || n.isScrollable() || n.isLongClickable();
        if (!text.trim().isEmpty() || bedienbar) {
            int id = elemente.size();
            elemente.add(n);
            JSONObject e = new JSONObject();
            e.put("nr", id);
            if (!text.trim().isEmpty()) e.put("text", text.length() > 120 ? text.substring(0, 120) + "…" : text);
            String art = n.isEditable() ? "eingabefeld" : n.isCheckable() ? (n.isChecked() ? "schalter_an" : "schalter_aus") : n.isClickable() ? "knopf" : n.isScrollable() ? "liste" : "text";
            e.put("art", art);
            if (n.isPassword()) e.put("passwort", true);
            Rect r = new Rect(); n.getBoundsInScreen(r);
            e.put("x", r.centerX()); e.put("y", r.centerY());
            liste.put(e);
        }
        for (int i = 0; i < n.getChildCount(); i++) sammeln(n.getChild(i), liste, tiefe + 1);
    }

    private AccessibilityNodeInfo element(int nr) {
        if (nr < 0 || nr >= elemente.size()) throw new IllegalArgumentException("Element " + nr + " gibt es nicht – erst den Bildschirm neu lesen.");
        return elemente.get(nr);
    }

    synchronized boolean tippen(int nr, boolean lang) {
        AccessibilityNodeInfo n = element(nr);
        // nach oben gehen, bis ein klickbares Element kommt
        AccessibilityNodeInfo k = n;
        while (k != null && !(lang ? k.isLongClickable() : k.isClickable())) k = k.getParent();
        if (k != null && k.performAction(lang ? AccessibilityNodeInfo.ACTION_LONG_CLICK : AccessibilityNodeInfo.ACTION_CLICK)) return true;
        Rect r = new Rect(); n.getBoundsInScreen(r);
        return geste(r.centerX(), r.centerY(), r.centerX(), r.centerY(), lang ? 700 : 60);
    }

    synchronized boolean schreiben(int nr, String text) {
        AccessibilityNodeInfo n = element(nr);
        if (n.isPassword()) throw new IllegalArgumentException("Passwortfelder fülle ich nicht aus – das machst du bitte selbst.");
        n.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
        Bundle b = new Bundle();
        b.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
        return n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, b);
    }

    boolean wischen(String richtung) {
        android.util.DisplayMetrics m = getResources().getDisplayMetrics();
        int w = m.widthPixels, h = m.heightPixels, cx = w / 2, cy = h / 2;
        switch (richtung) {
            case "runter": return geste(cx, (int) (h * 0.75), cx, (int) (h * 0.25), 350);   // Inhalt nach unten scrollen
            case "hoch": return geste(cx, (int) (h * 0.25), cx, (int) (h * 0.75), 350);
            case "links": return geste((int) (w * 0.85), cy, (int) (w * 0.15), cy, 300);
            case "rechts": return geste((int) (w * 0.15), cy, (int) (w * 0.85), cy, 300);
            default: throw new IllegalArgumentException("Richtung: hoch, runter, links oder rechts");
        }
    }

    boolean geste(int x1, int y1, int x2, int y2, long dauer) {
        if (Build.VERSION.SDK_INT < 24) return false;
        Path p = new Path(); p.moveTo(x1, y1); p.lineTo(x2, y2);
        GestureDescription g = new GestureDescription.Builder().addStroke(new GestureDescription.StrokeDescription(p, 0, Math.max(1, dauer))).build();
        return dispatchGesture(g, null, null);
    }

    boolean global(String was) {
        switch (was) {
            case "zurueck": return performGlobalAction(GLOBAL_ACTION_BACK);
            case "home": return performGlobalAction(GLOBAL_ACTION_HOME);
            case "apps": return performGlobalAction(GLOBAL_ACTION_RECENTS);
            case "benachrichtigungen": return performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS);
            default: throw new IllegalArgumentException("unbekannt: " + was);
        }
    }
}
