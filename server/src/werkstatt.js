// Ideen-Werkstatt: Nutzer (ab Plus) beschreiben, was Sentinel können soll → Sentinel baut daraus einen Skill,
// der sofort für diesen Nutzer läuft. Robsen bekommt eine Telegram-Nachricht und entscheidet: für alle freigeben ja/nein.
import { skillErlaubt } from "./skills.js";

const heute = () => new Date().toISOString().slice(0, 10);
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
const esc = t => String(t || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const IDEEN_PRO_TAG = 3;

async function signatur(env, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.ADMIN_KEY || ""), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
}
async function telegram(env, text, knoepfe) {
  if (!env.TG_TOKEN || !env.TG_CHAT) return false;
  const body = { chat_id: env.TG_CHAT, text, disable_web_page_preview: true };
  if (knoepfe) body.reply_markup = { inline_keyboard: knoepfe };
  const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.ok;
}

const BAU_SYSTEM = `Du baust Skills für Sentinel, einen deutschen KI-Sprachassistenten in einer Android-App (Claude als Gehirn).
Ein Skill ist NUR eine Anweisung (Text), die Sentinel befolgt, und darf nur diese vorhandenen Werkzeuge nutzen: Websuche, liste, merke_dir, erinnerung_stellen, timer_stellen, dokument_erstellen (PDF), ablage, bild_erstellen, prompt_kopieren, nachricht_ans_handy (Telegram), nachricht_vorbereiten, wetter, medien_oeffnen, youtube_abspielen, radio, kalender_termin, kochmodus, lernen, tagebuch.
Prüfe die Idee:
- ABLEHNEN (ok=false), wenn sie gegen Gesetze, Jugendschutz oder Sicherheit verstößt, sexuelle Inhalte, Gewalt, Waffen, Drogen, Hass, Betrug, Spam, Überwachung/Ausspähen anderer Personen, Zugriff auf fremde Kameras/Konten, Plagiate/Markenrechtsverletzungen, Glücksspiel, persönliche Finanz-/Rechts-/Medizin-Beratung als Ersatz für Fachleute verlangt, oder wenn sie Sentinels Regeln, Abo-Grenzen, Preise oder Sicherheitsregeln aushebeln will.
- braucht_app=true, wenn die Idee neue Handy-Funktionen braucht, die es nicht gibt (z. B. Bluetooth-Geräte, Sensoren, Hintergrund-Dienste, fremde Apps steuern, Konten bei Drittanbietern verbinden). Dann trotzdem name/kurz ausfüllen.
- Sonst einen hochwertigen Skill bauen.
Antworte NUR mit JSON:
{"ok":true|false,"grund":"bei Ablehnung: kurzer freundlicher Grund","braucht_app":true|false,"ic":"ein Emoji","name":"kurzer Name (max 30 Zeichen)","kurz":"ein Satz, was der Skill kann (max 120 Zeichen)","bsp":["Beispielsatz 1","Beispielsatz 2"],"regeln":"NAME IN GROSSBUCHSTABEN: konkrete Anweisung für Sentinel, wie er vorgeht, welche Fragen er stellt (nur Fehlendes, eine pro Antwort), welche Werkzeuge er nutzt, wie das Ergebnis aussieht und welche Grenzen gelten (max 1200 Zeichen)","zusammenfassung":"anonyme Beschreibung der Idee für den Entwickler, ohne Namen oder persönliche Daten (max 200 Zeichen)"}`;

async function skillBauen(env, idee) {
  if (!env.ANTHROPIC_KEY) throw new Error("Server ohne KI-Schlüssel");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 1500, system: BAU_SYSTEM, messages: [{ role: "user", content: "Idee des Nutzers: " + idee }] }),
  });
  if (!r.ok) throw new Error("KI nicht erreichbar (" + r.status + ")");
  const d = await r.json();
  const t = ((d.content || []).find(c => c.type === "text") || {}).text || "";
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("Antwort unlesbar");
  return JSON.parse(m[0]);
}

// POST /v1/skill-idee { idee }
export async function skillIdee(req, env, u, basis) {
  if (!skillErlaubt(u, { stufe: "plus" })) return json({ ok: false, grund: "Die Ideen-Werkstatt ist ab dem Plus-Abo dabei." }, 403);
  const b = await req.json().catch(() => ({}));
  const idee = String(b.idee || "").trim().slice(0, 1500);
  if (idee.length < 10) return json({ ok: false, grund: "Beschreib die Idee bitte etwas genauer." }, 400);
  const z = await env.DB.prepare("SELECT COUNT(*) AS n FROM user_skills WHERE uid = ? AND erstellt = ?").bind(u.uid, heute()).first();
  if (!u.vip && z && z.n >= IDEEN_PRO_TAG) return json({ ok: false, grund: `Heute sind schon ${IDEEN_PRO_TAG} Ideen eingegangen – morgen geht es weiter.` }, 429);
  let s;
  try { s = await skillBauen(env, idee); } catch (e) { return json({ ok: false, grund: "Gerade klappt das Bauen nicht: " + e.message }, 502); }
  if (!s || !s.ok) return json({ ok: false, grund: (s && s.grund) || "Diese Idee kann ich so leider nicht umsetzen." });
  const name = String(s.name || "Neuer Skill").slice(0, 40), kurz = String(s.kurz || "").slice(0, 160), ic = String(s.ic || "💡").slice(0, 4);
  const zus = String(s.zusammenfassung || kurz).slice(0, 220);
  if (s.braucht_app) {
    await env.DB.prepare("INSERT INTO user_skills (uid, ic, name, kurz, bsp, regeln, status, erstellt) VALUES (?, ?, ?, ?, ?, '', 'wunsch', ?)").bind(u.uid, ic, name, kurz, "[]", heute()).run();
    await telegram(env, `💡 Neuer Funktionswunsch (braucht App-Update):\n${ic} ${name}\n${zus}\n\n→ ggf. auf die Fehlerliste setzen.`);
    return json({ ok: true, braucht_app: true, name, kurz, ic });
  }
  const bsp = JSON.stringify((Array.isArray(s.bsp) ? s.bsp : []).slice(0, 3).map(x => String(x).slice(0, 120)));
  const regeln = String(s.regeln || "").slice(0, 1500);
  const ins = await env.DB.prepare("INSERT INTO user_skills (uid, ic, name, kurz, bsp, regeln, status, erstellt) VALUES (?, ?, ?, ?, ?, ?, 'privat', ?) RETURNING id").bind(u.uid, ic, name, kurz, bsp, regeln, heute()).first();
  const id = ins.id;
  const link = async a => `${basis}/admin/skill?id=${id}&a=${a}&k=${await signatur(env, id + ":" + a)}`;
  await telegram(env, `🧩 Ein Nutzer hat Sentinel erweitert:\n${ic} ${name}\n${zus}\n\nFür alle Sentinels freigeben?`,
    [[{ text: "✅ Ja, für alle", url: await link("frei") }, { text: "❌ Nein", url: await link("abgelehnt") }], [{ text: "👀 Ansehen", url: await link("ansehen") }]]);
  return json({ ok: true, skill: { id: "u" + id, ic, name, kurz, bsp: JSON.parse(bsp), stufe: "plus", frei: true, regeln, eigen: true } });
}

// Eigene (private) und freigegebene Nutzer-Skills für die Skill-Liste
export async function nutzerSkills(env, u) {
  try {
    const { results } = await env.DB.prepare("SELECT id, uid, ic, name, kurz, bsp, regeln, status, erstellt, freigegeben FROM user_skills WHERE status = 'frei' OR (status IN ('privat', 'abgelehnt') AND uid = ?) ORDER BY id DESC LIMIT 100").bind(u.uid).all();
    const frei = skillErlaubt(u, { stufe: "plus" });
    return (results || []).map(r => {
      const o = { id: "u" + r.id, ic: r.ic, name: r.name, kurz: r.kurz, bsp: JSON.parse(r.bsp || "[]"), stufe: "plus", neu: r.freigegeben || r.erstellt, frei, eigen: r.uid === u.uid, community: r.status === "frei" };
      if (frei) o.regeln = r.regeln;
      return o;
    });
  } catch (e) { return []; }
}

// GET /admin/skill?id&a=frei|abgelehnt|ansehen&k=signatur
export async function skillAdmin(env, url) {
  const id = Number(url.searchParams.get("id")), a = url.searchParams.get("a");
  const html = (t, b, s = 200) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t)}</title><body style="font-family:system-ui;background:#0b0d10;color:#eee;padding:24px;max-width:640px;margin:auto"><h2>${esc(t)}</h2>${b}</body>`, { status: s, headers: { "content-type": "text/html; charset=utf-8" } });
  if (!id || !["frei", "abgelehnt", "ansehen"].includes(a) || url.searchParams.get("k") !== await signatur(env, id + ":" + a)) return html("Ungültiger Link", "<p>Der Link ist ungültig.</p>", 403);
  const s = await env.DB.prepare("SELECT * FROM user_skills WHERE id = ?").bind(id).first();
  if (!s) return html("Nicht gefunden", "<p>Diesen Skill gibt es nicht mehr.</p>", 404);
  if (a === "ansehen") {
    const lf = async x => `${url.origin}/admin/skill?id=${id}&a=${x}&k=${await signatur(env, id + ":" + x)}`;
    return html(`${s.ic} ${s.name}`, `<p>${esc(s.kurz)}</p><p><b>Status:</b> ${esc(s.status)}</p><p><b>Beispiele:</b> ${esc(JSON.parse(s.bsp || "[]").join(" · "))}</p><p><b>Anweisung für Sentinel:</b></p><pre style="white-space:pre-wrap;background:#111;padding:12px;border-radius:8px">${esc(s.regeln)}</pre><p><a style="color:#6fd38a" href="${await lf("frei")}">✅ Für alle freigeben</a> &nbsp; <a style="color:#f77" href="${await lf("abgelehnt")}">❌ Ablehnen</a></p>`);
  }
  const vorher = s.status;
  await env.DB.prepare("UPDATE user_skills SET status = ?, freigegeben = ? WHERE id = ?").bind(a, heute(), id).run();
  // Dankeschön: je 4 für alle freigegebene Ideen = 1 Monat Abo gratis (Robsen bestätigt per Link)
  if (a === "frei" && vorher !== "frei") {
    const z = await env.DB.prepare("SELECT COUNT(*) AS n FROM user_skills WHERE uid = ? AND status = 'frei'").bind(s.uid).first();
    if (z && z.n > 0 && z.n % 4 === 0) {
      const u = await env.DB.prepare("SELECT tier FROM users WHERE uid = ?").bind(s.uid).first();
      const stufe = u && ["plus", "pro", "business"].includes(u.tier) ? u.tier : "plus";
      const sig = await signatur(env, s.uid + ":bonus:" + z.n);
      await telegram(env, `🎁 Ein Nutzer hat jetzt ${z.n} Ideen, die für alle freigegeben sind → 1 Monat ${stufe} gratis als Dankeschön?\n(Zahlt er ein Abo, läuft der Bonus parallel – alternativ einen Monat in der Play Console erstatten.)`,
        [[{ text: "🎁 1 Monat gutschreiben", url: `${url.origin}/admin/bonus?uid=${encodeURIComponent(s.uid)}&n=${z.n}&stufe=${stufe}&k=${sig}` }]]);
    }
  }
  return html(a === "frei" ? "✅ Für alle freigegeben" : "❌ Abgelehnt", `<p>${esc(s.ic)} ${esc(s.name)} – ${esc(s.kurz)}</p><p><small>${a === "frei" ? "Erscheint bei allen Plus-Nutzern in der Skill-Bibliothek (mit „Neu“)." : "Bleibt nur beim Nutzer, der ihn erstellt hat."}</small></p>`);
}

// GET /admin/bonus?uid&n&stufe&k → 1 Monat Berechtigung über RevenueCat (Promo) gutschreiben
export async function bonusAdmin(env, url) {
  const uid = url.searchParams.get("uid") || "", n = url.searchParams.get("n") || "", stufe = url.searchParams.get("stufe") || "plus";
  const html = (t, b, st = 200) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;background:#0b0d10;color:#eee;padding:24px"><h2>${esc(t)}</h2>${b}</body>`, { status: st, headers: { "content-type": "text/html; charset=utf-8" } });
  if (!["plus", "pro", "business"].includes(stufe) || url.searchParams.get("k") !== await signatur(env, uid + ":bonus:" + n)) return html("Ungültiger Link", "<p>Der Link ist ungültig.</p>", 403);
  const schon = await env.DB.prepare("SELECT 1 AS x FROM bonus WHERE uid = ? AND n = ?").bind(uid, Number(n)).first();
  if (schon) return html("Schon erledigt", "<p>Dieser Bonus wurde bereits gutgeschrieben.</p>");
  if (!env.RC_SECRET) return html("Nicht möglich", "<p>RevenueCat-Schlüssel fehlt auf dem Server.</p>", 503);
  const r = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(uid)}/entitlements/${stufe}/promotional`, { method: "POST", headers: { authorization: `Bearer ${env.RC_SECRET}`, "content-type": "application/json" }, body: JSON.stringify({ duration: "monthly" }) });
  if (!r.ok) return html("Hat nicht geklappt", `<p>RevenueCat antwortet mit ${r.status}. ${esc((await r.text()).slice(0, 300))}</p>`, 502);
  await env.DB.prepare("INSERT INTO bonus (uid, n, stufe, am) VALUES (?, ?, ?, ?)").bind(uid, Number(n), stufe, heute()).run();
  await env.DB.prepare("UPDATE users SET tier_checked = 0 WHERE uid = ?").bind(uid).run();
  return html("🎁 Gutgeschrieben", `<p>1 Monat ${esc(stufe)} ist freigeschaltet. Sentinel sagt dem Nutzer beim nächsten Gespräch Danke.</p>`);
}

// Offene Dankeschöns für die App (einmal anzeigen)
export async function bonusFuer(env, uid) {
  try {
    const b = await env.DB.prepare("SELECT n, stufe FROM bonus WHERE uid = ? AND gemeldet IS NULL ORDER BY n DESC LIMIT 1").bind(uid).first();
    if (!b) return null;
    await env.DB.prepare("UPDATE bonus SET gemeldet = 1 WHERE uid = ?").bind(uid).run();
    return { ideen: b.n, stufe: b.stufe };
  } catch (e) { return null; }
}
