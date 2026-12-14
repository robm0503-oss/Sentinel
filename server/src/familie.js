// Familien-Sentinel: Home-Sentinel (Tablet) gründet die Familie, Mitglieder treten per Code bei.
// Jeder behält seinen eigenen Sentinel; geteilt werden nur Nachrichten, die Familien-Einkaufsliste
// und – nur wer es selbst einschaltet – der Standort. Die geheime Geräte-ID (uid) wird nie weitergegeben.

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
const fehler = (status, msg) => json({ error: { type: "familie", message: msg } }, status);
const CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const zufall = (n, abc = CODE_ABC) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => abc[b % abc.length]).join("");
const sha = async t => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, "0")).join("");
const sauber = (t, max = 60) => String(t || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const ONLINE_MS = 90 * 1000;

async function ich(env, uid) { return await env.DB.prepare("SELECT * FROM fam_mitglied WHERE uid = ?").bind(uid).first(); }
async function mitglieder(env, famId) { return (await env.DB.prepare("SELECT * FROM fam_mitglied WHERE fam_id = ? ORDER BY rolle DESC, name").bind(famId).all()).results || []; }
const oeffentlich = (m, jetzt) => ({ id: m.mid, name: m.name, rolle: m.rolle, online: jetzt - (m.zuletzt || 0) < ONLINE_MS, standort_teilen: !!m.standort_teilen, telegram: !!(m.tg_token && m.tg_chat) });

function finde(liste, wer) {
  const q = sauber(wer).toLowerCase(); if (!q) return null;
  return liste.find(m => m.mid === wer) || liste.find(m => m.name.toLowerCase() === q) || liste.find(m => m.name.toLowerCase().startsWith(q)) || liste.find(m => q.startsWith(m.name.toLowerCase())) || null;
}

async function tgAn(m, text) {
  if (!m.tg_token || !m.tg_chat) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${m.tg_token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: m.tg_chat, text }) });
    return r.ok;
  } catch (e) { return false; }
}

export async function familie(req, env, uid, url) {
  const jetzt = Date.now();
  const p = url.pathname.replace(/^\/v1\/familie\/?/, "");
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  let m = await ich(env, uid);

  if (p === "gruenden" && req.method === "POST") {
    if (m) return fehler(409, "Du bist schon in einer Familie.");
    const famId = zufall(16), mid = zufall(10);
    await env.DB.prepare("INSERT INTO familie (id, name, erstellt) VALUES (?, ?, ?)").bind(famId, sauber(body.familienname || "Familie", 40), jetzt).run();
    await env.DB.prepare("INSERT INTO fam_mitglied (uid, mid, fam_id, name, rolle, zuletzt) VALUES (?, ?, ?, ?, 'home', ?)").bind(uid, mid, famId, sauber(body.name || "Zuhause", 30), jetzt).run();
    return json({ ok: true });
  }
  if (p === "beitreten" && req.method === "POST") {
    if (m) return fehler(409, "Du bist schon in einer Familie – erst austreten.");
    const roh = String(body.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (roh.length !== 6) return fehler(400, "Der Code hat 6 Zeichen.");
    const c = await env.DB.prepare("SELECT fam_id, bis FROM fam_code WHERE id = ?").bind(await sha("fam:" + roh)).first();
    if (!c || c.bis < jetzt) return fehler(404, "Code unbekannt oder abgelaufen – lass dir einen neuen zeigen.");
    const name = sauber(body.name, 30); if (!name) return fehler(400, "Name fehlt.");
    const schon = await mitglieder(env, c.fam_id);
    if (schon.length >= 12) return fehler(409, "Die Familie ist voll (12).");
    if (schon.some(x => x.name.toLowerCase() === name.toLowerCase())) return fehler(409, `„${name}“ gibt es schon in der Familie – nimm z. B. einen Spitznamen.`);
    await env.DB.prepare("INSERT INTO fam_mitglied (uid, mid, fam_id, name, rolle, zuletzt) VALUES (?, ?, ?, ?, 'mitglied', ?)").bind(uid, zufall(10), c.fam_id, name, jetzt).run();
    for (const x of schon) await env.DB.prepare("INSERT INTO fam_nachricht (fam_id, von, an_uid, text, am) VALUES (?, 'Sentinel', ?, ?, ?)").bind(c.fam_id, x.uid, `${name} ist jetzt in der Familie 🎉`, jetzt).run();
    return json({ ok: true });
  }
  if (!m) return p === "" ? json({ familie: null }) : fehler(404, "Du bist noch in keiner Familie.");
  const fam = await env.DB.prepare("SELECT * FROM familie WHERE id = ?").bind(m.fam_id).first();
  const alle = await mitglieder(env, m.fam_id);

  if (p === "" && req.method === "GET") return json({ familie: { name: fam && fam.name }, ich: oeffentlich(m, jetzt), mitglieder: alle.filter(x => x.uid !== uid).map(x => oeffentlich(x, jetzt)) });

  if (p === "code" && req.method === "POST") {
    if (m.rolle !== "home") return fehler(403, "Neue Mitglieder kann nur der Home-Sentinel einladen.");
    const code = zufall(6);
    await env.DB.prepare("DELETE FROM fam_code WHERE bis < ?").bind(jetzt).run();
    await env.DB.prepare("INSERT INTO fam_code (id, fam_id, bis) VALUES (?, ?, ?)").bind(await sha("fam:" + code), m.fam_id, jetzt + 30 * 60000).run();
    return json({ code: code.slice(0, 3) + "-" + code.slice(3), minuten: 30 });
  }

  if (p === "nachricht" && req.method === "POST") {
    const text = sauber(body.text, 600); if (!text) return fehler(400, "Text fehlt.");
    const ziele = String(body.an || "").toLowerCase() === "alle" ? alle.filter(x => x.uid !== uid) : [finde(alle.filter(x => x.uid !== uid), body.an)].filter(Boolean);
    if (!ziele.length) return fehler(404, `„${sauber(body.an)}“ ist nicht in der Familie. Mitglieder: ${alle.filter(x => x.uid !== uid).map(x => x.name).join(", ") || "noch niemand"}.`);
    const erg = [];
    for (const z of ziele) {
      const online = jetzt - (z.zuletzt || 0) < ONLINE_MS;
      let tg = false;
      if (!online) tg = await tgAn(z, `👨‍👩‍👧 ${m.name}: ${text}`);
      await env.DB.prepare("INSERT INTO fam_nachricht (fam_id, von, an_uid, text, am, per_tg) VALUES (?, ?, ?, ?, ?, ?)").bind(m.fam_id, m.name, z.uid, text, jetzt, tg ? 1 : 0).run();
      erg.push({ name: z.name, weg: online ? "app" : tg ? "telegram" : "wartet" });
    }
    return json({ ok: true, zugestellt: erg });
  }

  if (p === "neu" && req.method === "GET") {
    await env.DB.prepare("UPDATE fam_mitglied SET zuletzt = ? WHERE uid = ?").bind(jetzt, uid).run();
    const r = (await env.DB.prepare("SELECT id, von, text, am, per_tg FROM fam_nachricht WHERE an_uid = ? AND abgeholt = 0 ORDER BY id LIMIT 20").bind(uid).all()).results || [];
    if (r.length) await env.DB.prepare(`UPDATE fam_nachricht SET abgeholt = 1 WHERE id IN (${r.map(() => "?").join(",")})`).bind(...r.map(x => x.id)).run();
    await env.DB.prepare("DELETE FROM fam_nachricht WHERE am < ?").bind(jetzt - 14 * 86400000).run();
    return json({ nachrichten: r.map(x => ({ von: x.von, text: x.text, am: x.am, schon_telegram: !!x.per_tg })) });
  }

  if (p === "einstellungen" && req.method === "POST") {
    if ("standort_teilen" in body) await env.DB.prepare("UPDATE fam_mitglied SET standort_teilen = ?, lat = CASE WHEN ? = 0 THEN NULL ELSE lat END, lon = CASE WHEN ? = 0 THEN NULL ELSE lon END WHERE uid = ?").bind(body.standort_teilen ? 1 : 0, body.standort_teilen ? 1 : 0, body.standort_teilen ? 1 : 0, uid).run();
    if ("telegram" in body) {
      const t = body.telegram && /^\d{6,}:[\w-]{30,}$/.test(body.telegram.token || "") && /^-?\d{3,}$/.test(String(body.telegram.chat || "")) ? body.telegram : null;
      await env.DB.prepare("UPDATE fam_mitglied SET tg_token = ?, tg_chat = ? WHERE uid = ?").bind(t ? t.token : null, t ? String(t.chat) : null, uid).run();
    }
    if (body.name) await env.DB.prepare("UPDATE fam_mitglied SET name = ? WHERE uid = ?").bind(sauber(body.name, 30), uid).run();
    return json({ ok: true });
  }

  if (p === "standort" && req.method === "POST") {
    if (!m.standort_teilen) return fehler(403, "Standort teilen ist aus.");
    const lat = Number(body.lat), lon = Number(body.lon);
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return fehler(400, "Ungültiger Standort.");
    await env.DB.prepare("UPDATE fam_mitglied SET lat = ?, lon = ?, genau = ?, standort_am = ?, zuletzt = ? WHERE uid = ?").bind(lat, lon, Math.round(Number(body.genau) || 0), jetzt, jetzt, uid).run();
    return json({ ok: true });
  }
  if (p === "standort" && req.method === "GET") {
    const z = finde(alle.filter(x => x.uid !== uid), url.searchParams.get("wer"));
    if (!z) return fehler(404, "Das Mitglied gibt es nicht.");
    if (!z.standort_teilen) return json({ name: z.name, teilt: false });
    if (z.lat == null) return json({ name: z.name, teilt: true, bekannt: false });
    return json({ name: z.name, teilt: true, bekannt: true, lat: z.lat, lon: z.lon, genau: z.genau, vor_minuten: Math.round((jetzt - z.standort_am) / 60000) });
  }

  if (p === "liste") {
    if (req.method === "POST") {
      const item = sauber(body.item, 80);
      if (body.aktion === "hinzu" && item) await env.DB.prepare("INSERT OR IGNORE INTO fam_liste (fam_id, item, von, am) VALUES (?, ?, ?, ?)").bind(m.fam_id, item, m.name, jetzt).run();
      else if (body.aktion === "weg" && item) await env.DB.prepare("DELETE FROM fam_liste WHERE fam_id = ? AND lower(item) = lower(?)").bind(m.fam_id, item).run();
      else if (body.aktion === "leeren") await env.DB.prepare("DELETE FROM fam_liste WHERE fam_id = ?").bind(m.fam_id).run();
      else return fehler(400, "aktion: hinzu | weg | leeren");
    }
    const r = (await env.DB.prepare("SELECT item, von FROM fam_liste WHERE fam_id = ? ORDER BY am").bind(m.fam_id).all()).results || [];
    return json({ liste: r });
  }

  if (p === "verlassen" && req.method === "POST") {
    await env.DB.prepare("DELETE FROM fam_mitglied WHERE uid = ?").bind(uid).run();
    if (m.rolle === "home") { // Home weg → ältestes Mitglied wird Home, sonst Familie auflösen
      const rest = await mitglieder(env, m.fam_id);
      if (rest.length) await env.DB.prepare("UPDATE fam_mitglied SET rolle = 'home' WHERE uid = ?").bind(rest[0].uid).run();
      else for (const t of ["familie WHERE id", "fam_liste WHERE fam_id", "fam_nachricht WHERE fam_id", "fam_code WHERE fam_id"]) await env.DB.prepare(`DELETE FROM ${t} = ?`).bind(m.fam_id).run();
    }
    return json({ ok: true });
  }
  return fehler(404, "Gibt es nicht");
}
