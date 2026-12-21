// Webseiten, die Sentinel baut, sofort veröffentlichen: https://<server>/s/<name>
// Schutz: nur Pro/Business/VIP (bzw. eigener Key), max. 10 Seiten à 400 KB, keine Formulare (form-action 'none'), Hinweis-Leiste unten.
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
const fehler = (s, m) => json({ error: { type: "seite", message: m } }, s);
const MAX = 1800 * 1024; // D1-Zeile bleibt unter 2 MB – reicht für ~8 eingebettete Fotos

import { eigenerKeyOk } from "./eigenkey.js";
export async function seitenApi(req, env, u, url) {
  const darf = u.vip || ["pro", "business"].includes(u.tier) || await eigenerKeyOk(req, env);
  if (req.method === "GET") {
    const r = (await env.DB.prepare("SELECT slug, titel, aktualisiert, aufrufe FROM seiten WHERE uid = ? ORDER BY aktualisiert DESC").bind(u.uid).all()).results || [];
    return json({ seiten: r.map(x => ({ ...x, url: `${url.origin}/s/${x.slug}` })) });
  }
  const b = await req.json().catch(() => ({}));
  if (b.loeschen) { await env.DB.prepare("DELETE FROM seiten WHERE slug = ? AND uid = ?").bind(String(b.loeschen), u.uid).run(); return json({ ok: true }); }
  if (!darf) return fehler(403, "Webseiten veröffentlichen gibt es ab Pro.");
  const html = String(b.html || "");
  if (!/<html|<body|<!doctype/i.test(html)) return fehler(400, "Das ist keine vollständige HTML-Seite.");
  if (html.length > MAX) return fehler(413, "Seite zu groß (max. 1,8 MB) – weniger oder kleinere Fotos verwenden.");
  if (/<form[\s>]/i.test(html) && /type\s*=\s*["']?password/i.test(html)) return fehler(400, "Seiten mit Passwort-Feldern werden nicht veröffentlicht.");
  const titel = String(b.titel || "Meine Seite").slice(0, 80);
  let slug = String(b.slug || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
  const jetzt = Date.now();
  if (slug) {
    const da = await env.DB.prepare("SELECT uid FROM seiten WHERE slug = ?").bind(slug).first();
    if (da && da.uid !== u.uid) slug = "";
    if (da && da.uid === u.uid) { await env.DB.prepare("UPDATE seiten SET titel = ?, html = ?, aktualisiert = ? WHERE slug = ?").bind(titel, html, jetzt, slug).run(); return json({ ok: true, slug, url: `${url.origin}/s/${slug}`, neu: false }); }
  }
  const anz = await env.DB.prepare("SELECT COUNT(*) AS n FROM seiten WHERE uid = ?").bind(u.uid).first();
  if (anz && anz.n >= 10) return fehler(409, "Höchstens 10 Seiten – lösch erst eine alte.");
  if (!slug) slug = (titel.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "seite") + "-" + [...crypto.getRandomValues(new Uint8Array(3))].map(x => (x % 36).toString(36)).join("");
  await env.DB.prepare("INSERT INTO seiten (slug, uid, titel, html, erstellt, aktualisiert, aufrufe) VALUES (?, ?, ?, ?, ?, ?, 0)").bind(slug, u.uid, titel, html, jetzt, jetzt).run();
  return json({ ok: true, slug, url: `${url.origin}/s/${slug}`, neu: true });
}

export async function seiteZeigen(env, url, ctx) {
  const slug = url.pathname.slice(3).replace(/\/$/, "");
  const r = await env.DB.prepare("SELECT html FROM seiten WHERE slug = ?").bind(slug).first();
  if (!r) return new Response("<!doctype html><meta charset=utf-8><body style='font-family:system-ui;padding:40px'>Diese Seite gibt es nicht (mehr).", { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
  if (ctx) ctx.waitUntil(env.DB.prepare("UPDATE seiten SET aufrufe = aufrufe + 1 WHERE slug = ?").bind(slug).run());
  const leiste = `<div style="position:fixed;left:0;right:0;bottom:0;z-index:2147483647;font:12px system-ui,sans-serif;background:rgba(0,0,0,.72);color:#fff;text-align:center;padding:4px 8px">Erstellt mit Sentinel – dein KI-Kumpel · <a href="mailto:rob.m0503@googlemail.com?subject=Seite%20melden%3A%20${slug}" style="color:#ffb040">Seite melden</a></div>`;
  const html = /<\/body>/i.test(r.html) ? r.html.replace(/<\/body>/i, leiste + "</body>") : r.html + leiste;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": "form-action 'none'; frame-ancestors *", "x-content-type-options": "nosniff", "cache-control": "public, max-age=60" } });
}
