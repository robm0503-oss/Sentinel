// Gemeinsames Gehirn: Ein Sentinel auf Handy, Tablet und PC.
// Gedächtnis, Projekte und Chats liegen hier und werden von allen Geräten abgeglichen.
// Regel: Wer den neueren Stand hat, gewinnt („stand“ = Zeitpunkt der letzten Änderung in ms).
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
const ID_RE = /^[a-z0-9_-]{1,40}$/i;
const MAX_VERLAUF = 150000, MAX_GEDAECHTNIS = 60000, MAX_NOTIZEN = 20000, MAX_CHATS = 200;
const kurz = (s, n) => String(s == null ? "" : s).slice(0, n);

export async function gehirn(req, env, uid, url) {
  const db = env.DB;
  const teil = url.pathname.replace(/^\/v1\/gehirn\/?/, "");
  let body = {};
  if (req.method === "POST") { try { body = await req.json(); } catch (e) { return json({ error: "Kein JSON" }, 400); } }

  // Überblick: alles außer den kompletten Chat-Verläufen
  if (teil === "" && req.method === "GET") {
    const seit = Number(url.searchParams.get("seit")) || 0;
    const g = await db.prepare("SELECT daten, stand FROM gehirn_gedaechtnis WHERE uid = ?").bind(uid).first();
    const p = await db.prepare("SELECT id, name, notizen, stand, geloescht FROM gehirn_projekt WHERE uid = ? AND stand > ? ORDER BY stand DESC").bind(uid, seit).all();
    const c = await db.prepare("SELECT id, titel, projekt, geraet, zuletzt, stand, geloescht FROM gehirn_chat WHERE uid = ? AND stand > ? ORDER BY stand DESC LIMIT ?").bind(uid, seit, MAX_CHATS).all();
    return json({ jetzt: Date.now(), gedaechtnis: g ? { daten: JSON.parse(g.daten), stand: g.stand } : null, projekte: p.results || [], chats: c.results || [] });
  }
  if (teil === "chat" && req.method === "GET") {
    const id = url.searchParams.get("id") || "";
    if (!ID_RE.test(id)) return json({ error: "Ungültige ID" }, 400);
    const c = await db.prepare("SELECT id, titel, projekt, geraet, zuletzt, verlauf, stand, geloescht FROM gehirn_chat WHERE uid = ? AND id = ?").bind(uid, id).first();
    if (!c) return json({ error: "Gibt es nicht" }, 404);
    return json({ ...c, verlauf: c.verlauf ? JSON.parse(c.verlauf) : [] });
  }
  if (teil === "gedaechtnis" && req.method === "POST") {
    const daten = JSON.stringify(body.daten || {}), stand = Number(body.stand) || Date.now();
    if (daten.length > MAX_GEDAECHTNIS) return json({ error: "Zu groß" }, 413);
    const alt = await db.prepare("SELECT stand FROM gehirn_gedaechtnis WHERE uid = ?").bind(uid).first();
    if (alt && alt.stand >= stand) return json({ ok: false, aelter: true, stand: alt.stand });
    await db.prepare("INSERT INTO gehirn_gedaechtnis (uid, daten, stand) VALUES (?, ?, ?) ON CONFLICT(uid) DO UPDATE SET daten = excluded.daten, stand = excluded.stand").bind(uid, daten, stand).run();
    return json({ ok: true, stand });
  }
  if (teil === "projekt" && req.method === "POST") {
    const id = String(body.id || ""); if (!ID_RE.test(id)) return json({ error: "Ungültige ID" }, 400);
    const stand = Number(body.stand) || Date.now();
    await db.prepare(`INSERT INTO gehirn_projekt (uid, id, name, notizen, stand, geloescht) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(uid, id) DO UPDATE SET name = excluded.name, notizen = excluded.notizen, stand = excluded.stand, geloescht = excluded.geloescht WHERE excluded.stand > gehirn_projekt.stand`)
      .bind(uid, id, kurz(body.name || id, 80), kurz(body.notizen, MAX_NOTIZEN), stand, body.geloescht ? 1 : 0).run();
    return json({ ok: true, stand });
  }
  if (teil === "chat" && req.method === "POST") {
    const id = String(body.id || ""); if (!ID_RE.test(id)) return json({ error: "Ungültige ID" }, 400);
    const verlauf = JSON.stringify(Array.isArray(body.verlauf) ? body.verlauf : []);
    if (verlauf.length > MAX_VERLAUF) return json({ error: "Verlauf zu groß" }, 413);
    const stand = Number(body.stand) || Date.now();
    await db.prepare(`INSERT INTO gehirn_chat (uid, id, titel, projekt, geraet, zuletzt, verlauf, stand, geloescht) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(uid, id) DO UPDATE SET titel = excluded.titel, projekt = excluded.projekt, geraet = excluded.geraet, zuletzt = excluded.zuletzt, verlauf = excluded.verlauf, stand = excluded.stand, geloescht = excluded.geloescht WHERE excluded.stand > gehirn_chat.stand`)
      .bind(uid, id, kurz(body.titel, 80), kurz(body.projekt, 80), kurz(body.geraet, 20), kurz(body.zuletzt, 400), verlauf, stand, body.geloescht ? 1 : 0).run();
    return json({ ok: true, stand });
  }
  return json({ error: "Unbekannt" }, 404);
}
