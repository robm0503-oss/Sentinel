import { sprecher } from "./sprecher.js";
import { gehirn } from "./gehirn.js";
import { eigenerKeyOk } from "./eigenkey.js";
// Sentinel-Server: verwaltet Abo-Stufen, Limits und Budget und spricht mit Claude.
// Die App schickt ihre Anfrage hierher statt direkt zu Anthropic; der API-Key bleibt auf dem Server.

import { wissenMelden, wissenHolen, admin, tagesbericht, codeEinloesen, absturzMelden } from "./schwarm.js";
import { skillListe } from "./skills.js";
import { skillIdee, nutzerSkills, skillAdmin, bonusAdmin, bonusFuer } from "./werkstatt.js";
import { cockpitText } from "./cockpit.js";
import { familie } from "./familie.js";
import { seitenApi, seiteZeigen } from "./seiten.js";
import { instagramApi, igVideo, igAdmin, igTakt, igCallback } from "./instagram.js";

const USD_PRO_EUR = 1.08;

// Preise in US-Dollar je 1 Mio. Tokens
export const PREIS = {
  "claude-haiku-5-5": { in: 0.10, out: 0.50, cr: 0.01, cw: 0.125 },
  "claude-sonnet-5-5": { in: 3, out: 15, cr: 0.30, cw: 3.75 },
  "claude-opus-5-5": { in: 4, out: 20, cr: 0.20, cw: 5 },
  "claude-sonnet-5-6": { in: 2, out: 10, cr: 0.20, cw: 2.5 },
  "claude-opus-5-6": { in: 4, out: 20, cr: 0.20, cw: 5 },
};
const HAIKU = "claude-haiku-5-5", SONNET = "claude-sonnet-5-6", OPUS = "claude-opus-5-6";
// 5.6 ist neu: alte App-Versionen schicken noch 5.5-Namen; klappt 5.6 nicht (z. B. Datenaufbewahrung), Rückfall auf 5.5
const NEU = { "claude-sonnet-5-5": SONNET, "claude-opus-5-5": OPUS };
const ALT = { [SONNET]: "claude-sonnet-5-5", [OPUS]: "claude-opus-5-5" };
let alt56Bis = 0;
const ohneDenken = msgs => (msgs || []).map(m => Array.isArray(m.content) ? { ...m, content: m.content.filter(c => c.type !== "thinking" && c.type !== "redacted_thinking") } : m).filter(m => !Array.isArray(m.content) || m.content.length);

// Abo-Stufen (Budget pro Monat in Euro, Anfragen pro Tag)
export const STUFEN = {
  probe:    { name: "Gratis",   budgetEur: 0,  proTag: 10,   bilderTag: 3,   modelle: [HAIKU],               suche: false, maxTokens: 2000 },
  basis:    { name: "Basis",    budgetEur: 1.5, proTag: 40,  bilderTag: 10,  modelle: [HAIKU],                       suche: false, maxTokens: 3000 },
  plus:     { name: "Plus",     budgetEur: 4,  proTag: 80,   bilderTag: 25, modelle: [HAIKU, SONNET],               suche: true,  maxTokens: 4000, bremse: 0.8 },
  pro:      { name: "Pro",      budgetEur: 9,  proTag: 150,  bilderTag: 60, modelle: [HAIKU, SONNET],               suche: true,  maxTokens: 4000, bremse: 0.9 },
  business: { name: "Business", budgetEur: 25, proTag: null, bilderTag: 150, modelle: [HAIKU, SONNET, OPUS],         suche: true,  maxTokens: 6000, bremse: 0.95 },
};
const EINRICHTUNG_GRATIS = 40;
// Testphase (7 Tage gratis über Google Play): Plus-Funktionen, schlaues Gehirn bevorzugt, aber höchstens 2 € KI-Kosten pro Testnutzer
const TEST_BUDGET_EUR = 2;
export const budgetEurVon = u => { const st = STUFEN[u.tier] || STUFEN.probe; return u.phase === "trial" ? Math.min(st.budgetEur, TEST_BUDGET_EUR) : st.budgetEur; };
const RANG = ["probe", "basis", "plus", "pro", "business"];
// Nachschub-Pakete (Einmalkauf) -> zusätzliches Budget in Euro
export const NACHSCHUB = { nachschub_10: 10 };

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, x-eigener-key, x-key-hash, x-caption, x-zeit", "access-control-allow-methods": "GET, POST, OPTIONS" },
});
const fehler = (status, type, message, extra = {}) => json({ type: "error", error: { type, message }, ...extra }, status);
const heute = () => new Date().toISOString().slice(0, 10);
const monat = () => heute().slice(0, 7);

export function kosten(u, model) {
  if (!u) return 0;
  const p = PREIS[model] || PREIS[SONNET];
  return ((u.input_tokens || 0) * p.in + (u.output_tokens || 0) * p.out + (u.cache_read_input_tokens || 0) * p.cr + (u.cache_creation_input_tokens || 0) * p.cw) / 1e6
    + ((u.server_tool_use && u.server_tool_use.web_search_requests) || 0) * 0.01;
}

// Welche Stufe hat der Nutzer laut RevenueCat? (10 Minuten zwischengespeichert)
async function stufeHolen(env, user, frisch) {
  if (!env.RC_SECRET) return { stufe: user.tier || "probe", topups: [] };
  const cacheMs = (user.tier || "probe") === "probe" ? 60000 : 10 * 60000; // Gratis nur 1 Min. merken, damit ein Kauf schnell greift
  if (!frisch && Date.now() - (user.tier_checked || 0) < cacheMs) return { stufe: user.tier, topups: null };
  const r = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(user.uid)}`, { headers: { authorization: `Bearer ${env.RC_SECRET}` } });
  if (!r.ok) { user.rc_diag = "RevenueCat HTTP " + r.status; return { stufe: user.tier || "probe", topups: null }; }
  const s = (await r.json()).subscriber || {};
  user.rc_diag = "ok, Berechtigungen: " + (Object.entries(s.entitlements || {}).map(([k, e]) => k + " bis " + (e.expires_date || "∞")).join(", ") || "keine");
  let stufe = "probe", phase = "", seit = 0;
  for (const [id, e] of Object.entries(s.entitlements || {})) {
    if (RANG.includes(id) && (!e.expires_date || Date.parse(e.expires_date) > Date.now()) && RANG.indexOf(id) > RANG.indexOf(stufe)) {
      stufe = id;
      // Testphase/Einstiegspreis erkennen (RevenueCat: period_type trial | intro | normal)
      const abo = (s.subscriptions || {})[e.product_identifier] || {};
      phase = abo.period_type === "trial" || abo.period_type === "intro" ? abo.period_type : "";
      seit = Date.parse(abo.purchase_date || e.purchase_date || "") || Date.now();
    }
  }
  const topups = [];
  for (const [prod, kaeufe] of Object.entries(s.non_subscriptions || {})) {
    if (!NACHSCHUB[prod]) continue;
    for (const k of kaeufe) if ((k.purchase_date || "").slice(0, 7) === monat()) topups.push({ tx: k.id || k.store_transaction_id, eur: NACHSCHUB[prod] });
  }
  return { stufe, topups, phase, seit };
}

async function nutzerLaden(env, uid, frisch) {
  let u = await env.DB.prepare("SELECT * FROM users WHERE uid = ?").bind(uid).first();
  if (!u) {
    await env.DB.prepare("INSERT INTO users (uid, tier, created) VALUES (?, 'probe', ?)").bind(uid, Date.now()).run();
    u = await env.DB.prepare("SELECT * FROM users WHERE uid = ?").bind(uid).first();
  }
  if (u.month !== monat()) { u.month = monat(); u.used_usd = 0; u.topup_usd = 0; }
  if (u.day !== heute()) { u.day = heute(); u.req_day = 0; }
  const vip = await env.DB.prepare("SELECT uid FROM vip WHERE uid = ?").bind(uid).first();
  if (vip) { u.vip = true; u.tier = "business"; return u; } // Robsens eigene Geräte: alles frei
  const { stufe, topups, phase, seit } = await stufeHolen(env, u, frisch);
  if (stufe !== u.tier || topups) { u.tier = stufe; u.tier_checked = Date.now(); }
  // Abo-Phase merken (nur frisch von RevenueCat geholt), sonst die gespeicherte nehmen
  try {
    if (phase !== undefined) {
      if (phase) await env.DB.prepare("INSERT INTO abo_phase (uid, phase, seit) VALUES (?, ?, ?) ON CONFLICT(uid) DO UPDATE SET phase = excluded.phase, seit = CASE WHEN abo_phase.phase = excluded.phase THEN abo_phase.seit ELSE excluded.seit END").bind(uid, phase, seit).run();
      else await env.DB.prepare("DELETE FROM abo_phase WHERE uid = ?").bind(uid).run();
    }
    const ph = await env.DB.prepare("SELECT phase, seit FROM abo_phase WHERE uid = ?").bind(uid).first();
    if (ph && u.tier !== "probe") { u.phase = ph.phase; u.phase_seit = ph.seit; }
  } catch (e) { /* Tabelle fehlt noch – ohne Phase weiter */ }
  if (topups) for (const t of topups) {
    const neu = await env.DB.prepare("INSERT OR IGNORE INTO topups (tx, uid, month, usd) VALUES (?, ?, ?, ?)").bind(String(t.tx), uid, monat(), t.eur * USD_PRO_EUR).run();
    if (neu.meta && neu.meta.changes) u.topup_usd += t.eur * USD_PRO_EUR;
  }
  return u;
}
const speichern = (env, u) => env.DB.prepare("UPDATE users SET tier=?, tier_checked=?, month=?, used_usd=?, topup_usd=?, day=?, req_day=?, probe_used=? WHERE uid=?")
  .bind(u.tier, u.tier_checked || 0, u.month, u.used_usd, u.topup_usd, u.day, u.req_day, u.probe_used || 0, u.uid).run();

export function stand(u) {
  const st = STUFEN[u.tier] || STUFEN.probe;
  const budgetUsd = budgetEurVon(u) * USD_PRO_EUR + (u.topup_usd || 0);
  return {
    stufe: u.tier, name: u.vip ? "VIP" : st.name, vip: !!u.vip,
    phase: u.phase || "", tour_tag: u.phase ? Math.min(31, Math.floor((Date.now() - (u.phase_seit || Date.now())) / 86400000) + 1) : 0,
    verbraucht_eur: +(u.used_usd / USD_PRO_EUR).toFixed(2), budget_eur: +(budgetUsd / USD_PRO_EUR).toFixed(2),
    anfragen_heute: u.req_day, limit_heute: st.proTag, probe_rest: u.tier === "probe" ? Math.max(0, st.proTag - (u.req_day || 0)) : null,
  };
}

// Welches Gehirn darf diese Anfrage nutzen?
export function modellWaehlen(u, gewuenscht) {
  const st = STUFEN[u.tier] || STUFEN.probe;
  gewuenscht = NEU[gewuenscht] || gewuenscht;
  let m = st.modelle.includes(gewuenscht) ? gewuenscht : st.modelle[Math.min(st.modelle.length - 1, gewuenscht === OPUS ? 2 : gewuenscht === SONNET ? 1 : 0)];
  if (u.phase === "trial" && m === HAIKU && st.modelle.includes(SONNET)) m = SONNET; // Testwoche: bester Eindruck
  const budgetUsd = budgetEurVon(u) * USD_PRO_EUR + (u.topup_usd || 0);
  if (st.bremse && budgetUsd > 0 && u.used_usd >= budgetUsd * st.bremse) m = HAIKU; // Budget-Bremse
  return m;
}

const NUTZ_WERKZEUGE = new Set(["bild_erstellen", "lernen", "wetter", "web_search", "dokument_erstellen", "reise_suchen", "navigation_starten", "radio", "kochmodus", "kochschritt", "prompt_kopieren", "tagebuch", "koerper_tagebuch", "scannen", "dolmetscher", "mhd", "ablage", "liste", "timer_stellen", "erinnerung_stellen", "anrufen", "nachricht_vorbereiten", "schritte", "app_oeffnen", "youtube_abspielen", "medien_steuern"]);
// Gratis beim Kennenlernen sind nur die Antworten auf „Wie soll ich dich nennen?“ und „Wo wohnst du?“
const GRATIS_WERKZEUGE = new Set(["ich_kenne_dich", "ort_setzen"]);
export function nurNameOderOrt(data) {
  const t = ((data && data.content) || []).filter(c => c.type === "tool_use" || c.type === "server_tool_use");
  return t.length > 0 && t.every(c => GRATIS_WERKZEUGE.has(c.name));
}
export function ausserhalbEinrichtung(data) {
  for (const c of (data && data.content) || []) {
    if (c.type === "text" && /\[extra\]/i.test(c.text || "")) return true;
    if ((c.type === "tool_use" || c.type === "server_tool_use") && NUTZ_WERKZEUGE.has(c.name)) return true;
  }
  return false;
}

// Folgeschritt = letzte Nachricht ist eine Werkzeug-Antwort oder ein interner [System]-Nachfass-Hinweis derselben Frage
const FOLGE_MAX = { probe: 100, basis: 400, plus: 800, pro: 1500, business: 4000 };
export function istFolgeschritt(messages) {
  const m = Array.isArray(messages) && messages.length ? messages[messages.length - 1] : null;
  if (!m || m.role !== "user" || messages.length < 2) return false;
  if (typeof m.content === "string") return m.content.startsWith("[System]");
  if (!Array.isArray(m.content)) return false;
  return m.content.some(c => c && (c.type === "tool_result" || (c.type === "text" && String(c.text || "").startsWith("[System]"))));
}

async function chat(req, env, uid) {
  const u = await nutzerLaden(env, uid);
  const st = STUFEN[u.tier] || STUFEN.probe;
  let body;
  try { body = await req.json(); } catch (e) { return fehler(400, "invalid_request_error", "Ungültige Anfrage"); }
  // Das Kennenlernen bei der Einrichtung zählt in der Probe nicht mit (höchstens EINRICHTUNG_GRATIS Anfragen)
  const einrWunsch = !!body.sentinel_einrichtung; delete body.sentinel_einrichtung;
  // Folgeschritte derselben Frage (Werkzeug-Runden) zählen nicht als neue Frage und werden nicht vom Tageslimit gestoppt
  let folge = !!body.sentinel_folge; delete body.sentinel_folge;
  // Sicherheit: Das Handy-Feld allein reicht nicht – der Server prüft selbst, ob es wirklich ein Folgeschritt ist, und deckelt sie pro Tag
  if (folge && !istFolgeschritt(body.messages)) folge = false;
  if (folge) {
    const f = await env.DB.prepare("SELECT n FROM folge_tag WHERE uid = ? AND day = ?").bind(u.uid, heute()).first();
    const max = u.vip ? Infinity : (FOLGE_MAX[u.tier] ?? FOLGE_MAX.probe);
    if (f && f.n >= max) folge = false;
    else await env.DB.prepare("INSERT INTO folge_tag (uid, day, n) VALUES (?, ?, 1) ON CONFLICT(uid, day) DO UPDATE SET n = n + 1").bind(u.uid, heute()).run();
  }
  // Seit 14.12.: alles zählt – 10 Gratisfragen am Tag, egal wofür (auch Einrichtung)
  let gratisEinr = false; void einrWunsch;
  // Limits prüfen
  if (u.tier === "probe") {
    if (gratisEinr) { /* Kennenlernen – zählt nicht */ } else {
    const s = await env.DB.prepare("SELECT probe_req FROM stats WHERE day = ?").bind(heute()).first();
    if (!folge && (u.req_day || 0) >= st.proTag) { await speichern(env, u); return fehler(429, "tageslimit", `Deine ${st.proTag} Gratisfragen für heute sind aufgebraucht. Wähl ein Abo, dann geht's sofort weiter – oder warte bis morgen, dann hast du wieder ${st.proTag} neue Gratisfragen.`, { stand: stand(u) }); }
    if (s && s.probe_req >= Number(env.PROBE_DAY_CAP || 3000)) return fehler(429, "probe_voll", "Die Probe ist heute ausgelastet. Versuch es morgen oder wähle ein Abo.");
    // Bot-Schutz: viele neue Geräte-IDs vom selben Anschluss an einem Tag → keine Gratisfragen für diese IDs
    if (!folge && await env.DB.prepare("SELECT 1 AS x FROM gesperrt WHERE uid = ?").bind(u.uid).first()) return fehler(429, "geraete_limit", "Von diesem Internetanschluss wurden heute sehr viele neue Geräte angemeldet. Gratisfragen gibt es wieder morgen – mit einem Abo geht es sofort.", { stand: stand(u) });
    }
  } else {
    if (!folge && st.proTag && u.req_day >= st.proTag) { await speichern(env, u); return fehler(429, "tageslimit", `Tageslimit von ${st.proTag} Anfragen erreicht. Morgen geht's weiter – oder nimm eine höhere Stufe.`, { stand: stand(u) }); }
    const budgetUsd = budgetEurVon(u) * USD_PRO_EUR + (u.topup_usd || 0);
    if (u.used_usd >= budgetUsd) { await speichern(env, u); return fehler(402, u.tier === "business" ? "nachschub_noetig" : "budget_leer", u.tier === "business" ? "Das Monatsbudget ist aufgebraucht. Ein Nachschub-Paket macht sofort weiter." : "Das Monatsbudget deiner Stufe ist aufgebraucht. Ab nächstem Monat geht's weiter – oder nimm eine höhere Stufe.", { stand: stand(u) }); }
  }
  const gewaehlt = modellWaehlen(u, body.model);
  const tools = (body.tools || []).filter(t => st.suche || !String(t.type || "").startsWith("web_search"));
  const grossErlaubt = body.sentinel_gross && (u.vip || ["plus", "pro", "business"].includes(u.tier)); // Webseiten bauen braucht lange Antworten
  delete body.sentinel_gross;
  const anfrage = { ...body, model: gewaehlt, max_tokens: Math.min(Number(body.max_tokens) || 1000, grossErlaubt ? 16000 : st.maxTokens), ...(tools.length ? { tools } : { tools: undefined }) };
  if (!anfrage.tools) delete anfrage.tools;
  const senden = a => fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify(a),
  });
  let model = gewaehlt;
  if (ALT[model] && Date.now() < alt56Bis) { model = ALT[model]; anfrage.model = model; anfrage.messages = ohneDenken(anfrage.messages); }
  let r = await senden(anfrage);
  let data = await r.json().catch(() => null);
  if (!r.ok && ALT[model] && (r.status === 400 || r.status === 403 || r.status === 404)) { // 5.6 abgelehnt → mit 5.5 nochmal
    if (/retention|aufbewahr|data sharing|not_found|model/i.test(JSON.stringify(data || {}))) alt56Bis = Date.now() + 6 * 3600000;
    model = ALT[model];
    r = await senden({ ...anfrage, model, messages: ohneDenken(anfrage.messages) });
    data = await r.json().catch(() => null);
  }
  if (!r.ok || !data) return json(data || { type: "error", error: { type: "api_error", message: "Gehirn nicht erreichbar" } }, r.status || 502);
  const usd = kosten(data.usage, model);
  // Beim Kennenlernen ist nur das Kennenlernen gratis – fremde Themen ([extra] oder Nutz-Werkzeuge) zählen normal
  if (gratisEinr && !folge && !nurNameOderOrt(data)) gratisEinr = false;
  u.used_usd += usd; if (!gratisEinr && !folge) u.req_day += 1;
  if (gratisEinr) await env.DB.prepare("INSERT INTO einrichtung (uid, n) VALUES (?, 1) ON CONFLICT(uid) DO UPDATE SET n = n + 1").bind(u.uid).run();
  else if (u.tier === "probe") u.probe_used = (u.probe_used || 0) + 1;
  await speichern(env, u);
  await env.DB.prepare("INSERT INTO stats (day, probe_req, req, usd) VALUES (?, ?, 1, ?) ON CONFLICT(day) DO UPDATE SET probe_req = probe_req + excluded.probe_req, req = req + 1, usd = usd + excluded.usd")
    .bind(heute(), u.tier === "probe" ? 1 : 0, usd).run();
  data.sentinel = { ...stand(u), modell: model };
  return json(data);
}

// Bilder malen/bearbeiten mit Cloudflare Workers AI (FLUX.2) – im Gratis-Kontingent von Cloudflare
const BILD_MODELL = "@cf/black-forest-labs/flux-2-klein-4b";
const GRAU = { quadrat: [1024, 1024], hoch: [768, 1344], quer: [1344, 768] };
const b64ZuBytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
async function zuB64(x) {
  if (typeof x === "string") return x;
  if (x && typeof x.image === "string") return x.image;
  if (x && x.result && typeof x.result.image === "string") return x.result.image;
  const buf = x instanceof ReadableStream ? await new Response(x).arrayBuffer() : x instanceof ArrayBuffer ? x : x && x.buffer ? x.buffer : null;
  if (!buf) throw new Error("Unbekannte Bild-Antwort");
  let bin = ""; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) bin += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(bin);
}
async function bild(req, env, uid) {
  if (!env.AI) return fehler(503, "api_error", "Bilder sind auf dem Server nicht eingerichtet.");
  const u = await nutzerLaden(env, uid); await speichern(env, u);
  const st = STUFEN[u.tier] || STUFEN.probe;
  const z = await env.DB.prepare("SELECT n FROM bilder WHERE uid = ? AND day = ?").bind(uid, heute()).first();
  const bilderMax = u.vip ? 1000 : st.bilderTag;
  if (z && z.n >= bilderMax) return fehler(429, "bilder_limit", `Heute sind ${st.bilderTag} Bilder drin – morgen geht's weiter${u.tier === "business" ? "" : " oder mit einer höheren Stufe"}.`);
  let b; try { b = await req.json(); } catch (e) { return fehler(400, "invalid_request_error", "Ungültige Anfrage"); }
  const prompt = String(b.prompt || "").slice(0, 2000);
  if (!prompt) return fehler(400, "invalid_request_error", "Beschreibung fehlt");
  const [w, h] = GRAU[b.format] || GRAU.quadrat;
  const form = new FormData();
  form.append("prompt", prompt); form.append("width", String(w)); form.append("height", String(h));
  // Sicherheit: nur echte Bilder bis ca. 6 MB annehmen
  if (b.bild) {
    if (typeof b.bild !== "string" || b.bild.length > 8_000_000) return fehler(413, "invalid_request_error", "Das Bild ist zu groß (höchstens ca. 6 MB).");
    if (b.mime && !/^image\/(jpeg|png|webp)$/.test(String(b.mime))) return fehler(400, "invalid_request_error", "Nur JPG, PNG oder WebP.");
  }
  if (b.bild) form.append("input_image_0", new Blob([b64ZuBytes(b.bild)], { type: b.mime || "image/jpeg" }), "eingabe.jpg");
  const fr = new Response(form);
  let out;
  try { out = await env.AI.run(BILD_MODELL, { multipart: { body: fr.body, contentType: fr.headers.get("content-type") } }); }
  catch (e) { return fehler(502, "api_error", "Die Bild-KI hat abgelehnt: " + String(e.message || e).slice(0, 200)); }
  const data = await zuB64(out);
  await env.DB.prepare("INSERT INTO bilder (uid, day, n) VALUES (?, ?, 1) ON CONFLICT(uid, day) DO UPDATE SET n = n + 1").bind(uid, heute()).run();
  return json({ mime: "image/jpeg", data, rest: bilderMax - ((z && z.n) || 0) - 1 });
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === "OPTIONS") return json({});
    const url = new URL(req.url);
    if (url.pathname === "/app" || url.pathname === "/app/") return appSeite();
    if (url.pathname === "/" || url.pathname === "/v1/health") return json({ ok: true, name: "Sentinel-Server" });
    if (url.pathname === "/admin/skill") return await skillAdmin(env, url);
    if (url.pathname === "/admin/bonus") return await bonusAdmin(env, url);
    if (url.pathname === "/admin/instagram" || url.pathname === "/admin/instagram-post") return await igAdmin(req, env, url);
    if (url.pathname.startsWith("/ig/video/")) return await igVideo(env, url);
    if (url.pathname === "/ig/callback") return await igCallback(env, url);
    if (url.pathname.startsWith("/s/")) return await seiteZeigen(env, url, ctx);
    if (url.pathname === "/admin/cockpit") {
      if (!env.ADMIN_KEY || url.searchParams.get("k") !== env.ADMIN_KEY) return new Response("Kein Zugriff", { status: 403 });
      const t = await cockpitText(env);
      if (url.searchParams.get("senden") === "1") await tgSenden(env, t);
      return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;background:#0b0d10;color:#eee;padding:20px"><pre style="white-space:pre-wrap">${t.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]))}</pre></body>`, { headers: { "content-type": "text/html; charset=utf-8" } });
    }
    if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) return await admin(req, env, url);
    const uid = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid)) return fehler(401, "authentication_error", "Unbekanntes Gerät");
    try {
      if (url.pathname === "/v1/me" || url.pathname === "/v1/messages") await geraetMerken(env, uid, req.headers.get("cf-connecting-ip") || "");
      if (url.pathname === "/v1/me" && req.method === "GET") { const u = await nutzerLaden(env, uid, url.searchParams.get("frisch") === "1"); await speichern(env, u); return json(Object.assign(stand(u), u.rc_diag ? { rc: u.rc_diag } : {})); }
      if (url.pathname === "/v1/messages" && req.method === "POST") return await chat(req, env, uid);
      if (url.pathname === "/v1/bild" && req.method === "POST") return await bild(req, env, uid);
      if (url.pathname === "/v1/code" && req.method === "POST") return await codeEinloesen(req, env, uid);
      if (url.pathname === "/v1/absturz" && req.method === "POST") return await absturzMelden(req, env, uid);
      if (url.pathname === "/v1/wissen" && req.method === "POST") return await wissenMelden(req, env, uid, url.origin);
      if (url.pathname === "/v1/wissen" && req.method === "GET") return await wissenHolen(env);
      if (url.pathname === "/v1/skills" && req.method === "GET") { const u = await nutzerLaden(env, uid); const ek = url.searchParams.get("eigenerKey") === "1"; return json({ skills: [...skillListe(u, ek), ...await nutzerSkills(env, u)], stufe: u.tier, vip: !!u.vip, werkstatt: ek || u.vip || ["plus", "pro", "business"].includes(u.tier), bonus: await bonusFuer(env, uid) }); }
      if (url.pathname === "/v1/transkript" && req.method === "POST") { const u = await nutzerLaden(env, uid); return await transkript(req, env, u); }
      if (url.pathname === "/v1/seite") { const u = await nutzerLaden(env, uid); return await seitenApi(req, env, u, url); }
      if (url.pathname.startsWith("/v1/instagram/")) return await instagramApi(req, env, uid, url);
      if (url.pathname === "/v1/sprecher" && req.method === "POST") return await sprecher(req, env, uid);
      if (url.pathname === "/v1/gehirn" || url.pathname.startsWith("/v1/gehirn/")) return await gehirn(req, env, uid, url);
      if (url.pathname === "/v1/familie" || url.pathname.startsWith("/v1/familie/")) return await familie(req, env, uid, url);
      if (url.pathname === "/v1/teilen" && req.method === "POST") return await teilenAblegen(req, env);
      if (url.pathname === "/v1/teilen" && req.method === "GET") return await teilenHolen(env, url.searchParams.get("id") || "");
      if (url.pathname === "/v1/skill-idee" && req.method === "POST") { const u = await nutzerLaden(env, uid); return await skillIdee(req, env, u, url.origin); }
      return fehler(404, "not_found", "Gibt es nicht");
    } catch (e) { return fehler(500, "api_error", "Serverfehler: " + e.message); }
  },
  async scheduled(event, env, ctx) {
    const basis = env.SERVER_URL || "https://sentinel-server.robsen-sentinel.workers.dev";
    if (event.cron && event.cron !== "0 19 * * *") { ctx.waitUntil(igTakt(env, basis, false).catch(e => console.log("Instagram: " + e.message))); return; }
    ctx.waitUntil(igTakt(env, basis, true).catch(e => console.log("Instagram: " + e.message)));
    ctx.waitUntil(tagesbericht(env));
    // Sonntags zusätzlich das Finanz-Cockpit
    if (new Date().getUTCDay() === 0) ctx.waitUntil(cockpitText(env).then(t => tgSenden(env, t)).catch(e => console.log("Cockpit: " + e.message)));
  },
};

async function tgSenden(env, text) {
  if (!env.TG_TOKEN || !env.TG_CHAT) return false;
  const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: env.TG_CHAT, text, disable_web_page_preview: true }) });
  return r.ok;
}

// Bot-Schutz: neue Geräte pro Internetanschluss und Tag zählen (großzügig, wegen Mobilfunk-Sammel-IPs)
const NEU_PRO_IP = 25;
async function geraetMerken(env, uid, ip) {
  if (!ip) return;
  const r = await env.DB.prepare("INSERT OR IGNORE INTO geraete (uid, ip, day) VALUES (?, ?, ?)").bind(uid, ip, heute()).run();
  if (!(r.meta && r.meta.changes)) return; // schon bekannt
  const z = await env.DB.prepare("INSERT INTO neu_ip (ip, day, n) VALUES (?, ?, 1) ON CONFLICT(ip, day) DO UPDATE SET n = n + 1 RETURNING n").bind(ip, heute()).first();
  if (z && z.n > NEU_PRO_IP) await env.DB.prepare("INSERT OR IGNORE INTO gesperrt (uid, day) VALUES (?, ?)").bind(uid, heute()).run();
}

// ---- Sentinel teilen: verschlüsseltes Paket (Schlüssel = Kopplungscode, kennt nur das Gerät), 15 Min., einmal abholbar ----
async function teilenAblegen(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!/^[0-9a-f]{64}$/.test(b.id || "") || typeof b.daten !== "string" || !b.daten || b.daten.length > 4_000_000) return fehler(400, "invalid_request_error", "Ungültiges Paket");
  const jetzt = Date.now();
  await env.DB.prepare("DELETE FROM teilen WHERE bis < ?").bind(jetzt).run();
  await env.DB.prepare("INSERT OR REPLACE INTO teilen (id, daten, bis) VALUES (?, ?, ?)").bind(b.id, b.daten, jetzt + 15 * 60000).run();
  return json({ ok: true, minuten: 15 });
}
async function teilenHolen(env, id) {
  if (!/^[0-9a-f]{64}$/.test(id)) return fehler(400, "invalid_request_error", "Ungültiger Code");
  const r = await env.DB.prepare("SELECT daten, bis FROM teilen WHERE id = ?").bind(id).first();
  if (!r || r.bis < Date.now()) return fehler(404, "not_found", "Code unbekannt oder abgelaufen");
  await env.DB.prepare("DELETE FROM teilen WHERE id = ?").bind(id).run();
  return json({ daten: r.daten });
}

// Kleine Landingpage für Instagram-Bio & Co. – öffnet direkt die Play-Store-App
function appSeite() {
  const play = "https://play.google.com/store/apps/details?id=de.robsen.sentinel";
  const intent = "intent://details?id=de.robsen.sentinel#Intent;scheme=market;package=com.android.vending;S.browser_fallback_url=" + encodeURIComponent(play) + ";end";
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sentinel – dein KI-Kumpel</title><meta name="description" content="Sentinel – dein KI-Kumpel fürs Handy. Jetzt im Google Play Store.">
<meta property="og:title" content="Sentinel – dein KI-Kumpel"><meta property="og:description" content="Jetzt im Google Play Store – 10 Fragen am Tag gratis.">
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#000;color:#fff;font-family:system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:32px 22px}
.g{display:flex;gap:26px;margin-bottom:26px}.a{width:74px;height:62px;background:#ffb43c;border-radius:22px 22px 8px 8px;box-shadow:0 0 28px #ffb43c88;position:relative;overflow:hidden;animation:b 5s infinite}
.a:after{content:"";position:absolute;left:-10%;right:-10%;bottom:-38px;height:52px;background:#000;border-radius:50%}
.m{width:64px;height:14px;background:#ffb43c;border-radius:50%;box-shadow:0 0 18px #ffb43c88;margin:0 auto 38px;animation:s 2.4s infinite}
@keyframes b{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}@keyframes s{0%,100%{transform:scaleY(1)}50%{transform:scaleY(1.9)}}
h1{font-size:44px;letter-spacing:.06em;margin:0;color:#ffb43c}p{font-size:18px;line-height:1.5;opacity:.85;max-width:420px;margin:12px 0 30px}
a.k{display:inline-block;background:#ffb43c;color:#000;font-weight:800;font-size:19px;padding:17px 30px;border-radius:16px;text-decoration:none;box-shadow:0 8px 30px #ffb43c44}
ul{list-style:none;padding:0;margin:34px 0 0;opacity:.8;font-size:15px;line-height:2}small{margin-top:28px;opacity:.5}</style></head><body>
<div class="g"><div class="a"></div><div class="a"></div></div><div class="m"></div>
<h1>SENTINEL</h1><p>Dein KI-Kumpel fürs Handy – er hört zu, denkt mit und packt an.<br><b>10 Fragen am Tag gratis.</b></p>
<a class="k" id="k" href="${play}">📲 Jetzt im Play Store laden</a>
<ul><li>✍️ Briefe, Bewerbungen &amp; Texte</li><li>🍳 Kochen Schritt für Schritt</li><li>💡 Smart Home per Stimme</li><li>🗺️ Ausflüge, Reisen &amp; Geschenkideen</li></ul>
<small>Sentinel – dein KI-Kumpel</small>
<script>if(/android/i.test(navigator.userAgent))document.getElementById("k").href=${JSON.stringify(intent)};</script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } });
}

// ---------- Untertitel: Sprache → Wörter mit Zeitstempel (Cloudflare Workers AI / Whisper) ----------
async function transkript(req, env, u) {
  const frei = u.vip || ["plus", "pro", "business"].includes(u.tier) || await eigenerKeyOk(req, env);
  if (!frei) return fehler(403, "abo", "Untertitel gibt es ab Plus.");
  if (!env.AI) return fehler(503, "ki", "Spracherkennung gerade nicht verfügbar.");
  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.length < 1000) return fehler(400, "leer", "Kein Ton.");
  if (buf.length > 4500000) return fehler(413, "zu_gross", "Abschnitt zu lang (max. ca. 2 Minuten).");
  let woerter = [], text = "";
  try {
    let b64 = ""; for (let i = 0; i < buf.length; i += 32768) b64 += String.fromCharCode.apply(null, buf.subarray(i, i + 32768));
    const r = await env.AI.run("@cf/openai/whisper-large-v3-turbo", { audio: btoa(b64), language: "de", vad_filter: true });
    text = r.text || "";
    for (const sg of r.segments || []) for (const w of sg.words || []) woerter.push({ w: String(w.word).trim(), a: +w.start, e: +w.end });
    if (!woerter.length && Array.isArray(r.words)) woerter = r.words.map(w => ({ w: String(w.word).trim(), a: +w.start, e: +w.end }));
  } catch (e) { woerter = []; }
  if (!woerter.length) {
    try {
      const r = await env.AI.run("@cf/openai/whisper", { audio: [...buf] });
      text = r.text || text;
      woerter = (r.words || []).map(w => ({ w: String(w.word).trim(), a: +w.start, e: +w.end }));
    } catch (e) { return fehler(502, "ki", "Spracherkennung fehlgeschlagen: " + e.message); }
  }
  return json({ text, woerter: woerter.filter(w => w.w) });
}

