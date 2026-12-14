// Sentinels eigener Instagram-Account (Instagram API mit Instagram Login).
// Ablauf: App lädt ein Video hoch → Server speichert es kurz (in Stücken in D1) → Robsen gibt per Telegram frei
// (oder das Gerät ist als vertrauenswürdig markiert) → zur geplanten Zeit: Container mit öffentlicher Video-Adresse
// anlegen, warten bis FINISHED, veröffentlichen, Video löschen, Bescheid geben. Täglich: Zahlen holen.
const GRAPH = "https://graph.instagram.com/v25.0";
const STUECK = 900 * 1024;           // D1-Zeilen bleiben unter 1 MB
const MAX_BYTES = 60 * 1024 * 1024;  // 60 MB reichen für Reels bis ~1 Minute

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
const fehler = (s, m) => json({ error: { type: "instagram", message: m } }, s);
async function signatur(env, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.ADMIN_KEY || ""), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
}
const esc = t => String(t || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const seite = (titel, inhalt, s = 200) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titel)}</title><body style="font-family:system-ui;background:#0b0d10;color:#eee;padding:20px;max-width:640px;margin:auto"><h2>${esc(titel)}</h2>${inhalt}`, { status: s, headers: { "content-type": "text/html; charset=utf-8" } });

async function tg(env, text, knoepfe) {
  if (!env.TG_TOKEN || !env.TG_CHAT) return;
  const body = { chat_id: env.TG_CHAT, text, disable_web_page_preview: true };
  if (knoepfe) body.reply_markup = { inline_keyboard: knoepfe };
  await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
}
async function konto(env) { return await env.DB.prepare("SELECT * FROM ig_konto WHERE id = 1").first(); }
const zeitText = ms => new Date(ms).toLocaleString("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// ---------- App-Schnittstelle (/v1/instagram/...) ----------
export async function instagramApi(req, env, uid, url) {
  const p = url.pathname.replace(/^\/v1\/instagram\/?/, "");
  const k = await konto(env);
  if (p === "status" && req.method === "GET") {
    const posts = (await env.DB.prepare("SELECT id, caption, zeit, status, fehler, permalink, zahlen FROM ig_posts ORDER BY zeit DESC LIMIT 20").all()).results || [];
    const vertraut = !!(await env.DB.prepare("SELECT 1 AS x FROM ig_geraete WHERE uid = ?").bind(uid).first());
    return json({ verbunden: !!(k && k.token), name: k && k.username, vertraut, posts: posts.map(x => ({ ...x, zeit_text: zeitText(x.zeit), zahlen: x.zahlen ? JSON.parse(x.zahlen) : null })) });
  }
  if (p === "verbinden" && req.method === "POST") { // schickt Robsen den Einrichtungs-Link (nur er bekommt ihn)
    const sig = await signatur(env, "ig-setup");
    await tg(env, "📸 Instagram mit Sentinel verbinden: Öffne den Link und füge den Zugangsschlüssel aus deiner Meta-App ein (developers.facebook.com → deine App → Instagram → „Token generieren“).", [[{ text: "🔗 Instagram verbinden", url: `${url.origin}/admin/instagram?k=${sig}` }]]);
    return json({ ok: true });
  }
  if (p === "video" && req.method === "POST") {
    if (!k || !k.token) return fehler(409, "Instagram ist noch nicht verbunden.");
    const caption = decodeURIComponent(req.headers.get("x-caption") || "").slice(0, 2200);
    let zeit = Number(req.headers.get("x-zeit")) || Date.now() + 10 * 60000;
    const jetzt = Date.now();
    if (zeit < jetzt + 60000) zeit = jetzt + 60000;
    if (zeit > jetzt + 14 * 86400000) return fehler(400, "Höchstens 14 Tage im Voraus planen.");
    const buf = new Uint8Array(await req.arrayBuffer());
    if (buf.length < 10000) return fehler(400, "Kein Video empfangen.");
    if (buf.length > MAX_BYTES) return fehler(413, "Video zu groß (max. 60 MB).");
    const vertraut = !!(await env.DB.prepare("SELECT 1 AS x FROM ig_geraete WHERE uid = ?").bind(uid).first());
    const r = await env.DB.prepare("INSERT INTO ig_posts (uid, caption, zeit, status, bytes, erstellt) VALUES (?, ?, ?, ?, ?, ?)").bind(uid, caption, zeit, vertraut ? "geplant" : "freigabe", buf.length, jetzt).run();
    const id = r.meta.last_row_id;
    for (let i = 0, n = 0; i < buf.length; i += STUECK, n++) await env.DB.prepare("INSERT INTO ig_video (post_id, nr, daten) VALUES (?, ?, ?)").bind(id, n, buf.slice(i, i + STUECK)).run();
    if (!vertraut) {
      const l = async a => `${url.origin}/admin/instagram-post?id=${id}&a=${a}&k=${await signatur(env, "igp:" + id + ":" + a)}`;
      const v = `${url.origin}/ig/video/${id}?k=${await signatur(env, "igv:" + id)}`;
      await tg(env, `📸 Neuer Instagram-Beitrag wartet auf deine Freigabe\n🕒 ${zeitText(zeit)}\n\n${caption}`, [[{ text: "▶️ Video ansehen", url: v }], [{ text: "✅ Freigeben", url: await l("ok") }, { text: "❌ Verwerfen", url: await l("nein") }], [{ text: "🤝 Freigeben + Gerät darf künftig selbst posten", url: await l("vertrauen") }]]);
    }
    return json({ ok: true, id, status: vertraut ? "geplant" : "freigabe", zeit_text: zeitText(zeit) });
  }
  if (p === "loeschen" && req.method === "POST") {
    const b = await req.json().catch(() => ({}));
    const x = await env.DB.prepare("SELECT uid, status FROM ig_posts WHERE id = ?").bind(Number(b.id)).first();
    if (!x || x.uid !== uid || !["freigabe", "geplant"].includes(x.status)) return fehler(404, "Nicht (mehr) zu löschen.");
    await env.DB.prepare("UPDATE ig_posts SET status = 'verworfen' WHERE id = ?").bind(Number(b.id)).run();
    await env.DB.prepare("DELETE FROM ig_video WHERE post_id = ?").bind(Number(b.id)).run();
    return json({ ok: true });
  }
  return fehler(404, "Gibt es nicht");
}

// ---------- Öffentliche Video-Adresse für Meta (signiert) ----------
export async function igVideo(env, url) {
  const id = Number(url.pathname.split("/").pop());
  if (!id || url.searchParams.get("k") !== await signatur(env, "igv:" + id)) return new Response("Nein", { status: 403 });
  const p = await env.DB.prepare("SELECT bytes FROM ig_posts WHERE id = ?").bind(id).first();
  const teile = (await env.DB.prepare("SELECT nr FROM ig_video WHERE post_id = ? ORDER BY nr").bind(id).all()).results || [];
  if (!p || !teile.length) return new Response("Weg", { status: 404 });
  const strom = new ReadableStream({
    async pull(ctl) {
      const t = teile.shift(); if (!t) { ctl.close(); return; }
      const r = await env.DB.prepare("SELECT daten FROM ig_video WHERE post_id = ? AND nr = ?").bind(id, t.nr).first();
      ctl.enqueue(new Uint8Array(r.daten));
    },
  });
  return new Response(strom, { headers: { "content-type": "video/mp4", "content-length": String(p.bytes) } });
}

// ---------- Admin: Token eintragen, Beiträge freigeben ----------
export async function igAdmin(req, env, url) {
  if (url.pathname === "/admin/instagram") {
    if (url.searchParams.get("k") !== await signatur(env, "ig-setup")) return seite("Ungültiger Link", "", 403);
    if (req.method === "POST") {
      const f = await req.formData(); const token = String(f.get("token") || "").trim();
      const r = await fetch(`${GRAPH}/me?fields=user_id,username&access_token=${encodeURIComponent(token)}`).then(x => x.json()).catch(() => null);
      if (!r || !r.user_id) return seite("❌ Schlüssel passt nicht", `<p>${esc(r && r.error && r.error.message || "Keine Antwort von Instagram.")}</p><p><a style="color:#ffb040" href="">Nochmal</a></p>`, 400);
      // kurzlebige Schlüssel gleich in einen 60-Tage-Schlüssel tauschen (geht nur, wenn er schon lang ist → dann einfach behalten)
      let lang = token, ablauf = Date.now() + 55 * 86400000;
      const t = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`).then(x => x.json()).catch(() => null);
      if (t && t.access_token) { lang = t.access_token; ablauf = Date.now() + (t.expires_in || 5184000) * 1000 - 5 * 86400000; }
      await env.DB.prepare("INSERT INTO ig_konto (id, token, ig_id, username, ablauf) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET token = excluded.token, ig_id = excluded.ig_id, username = excluded.username, ablauf = excluded.ablauf").bind(lang, String(r.user_id), r.username || "", ablauf).run();
      return seite("✅ Verbunden", `<p>Sentinel postet jetzt für <b>@${esc(r.username)}</b>. Der Schlüssel wird automatisch verlängert.</p>`);
    }
    const k = await konto(env);
    return seite("📸 Instagram verbinden", `${k ? `<p>Zurzeit verbunden: <b>@${esc(k.username)}</b></p>` : ""}<p>Füge hier den Zugangsschlüssel (Access Token) aus deiner Meta-App ein. Er wird nur auf dem Sentinel-Server gespeichert.</p><form method="post"><textarea name="token" rows="5" style="width:100%;background:#111;color:#eee;border:1px solid #333;border-radius:8px;padding:8px" placeholder="IGAA…"></textarea><p><button style="background:#ffb040;border:0;border-radius:8px;padding:12px 18px;font-weight:700">Verbinden</button></p></form>`);
  }
  if (url.pathname === "/admin/instagram-post") {
    const id = Number(url.searchParams.get("id")), a = url.searchParams.get("a");
    if (!id || !["ok", "nein", "vertrauen"].includes(a) || url.searchParams.get("k") !== await signatur(env, "igp:" + id + ":" + a)) return seite("Ungültiger Link", "", 403);
    const x = await env.DB.prepare("SELECT * FROM ig_posts WHERE id = ?").bind(id).first();
    if (!x) return seite("Nicht gefunden", "", 404);
    if (x.status !== "freigabe") return seite("Schon erledigt", `<p>Status: ${esc(x.status)}</p>`);
    if (a === "nein") { await env.DB.prepare("UPDATE ig_posts SET status = 'verworfen' WHERE id = ?").bind(id).run(); await env.DB.prepare("DELETE FROM ig_video WHERE post_id = ?").bind(id).run(); return seite("❌ Verworfen", ""); }
    if (a === "vertrauen") await env.DB.prepare("INSERT OR IGNORE INTO ig_geraete (uid, am) VALUES (?, ?)").bind(x.uid, Date.now()).run();
    await env.DB.prepare("UPDATE ig_posts SET status = 'geplant' WHERE id = ?").bind(id).run();
    return seite("✅ Freigegeben", `<p>Wird gepostet: ${esc(zeitText(x.zeit))}${a === "vertrauen" ? "<br>Dieses Gerät darf künftig ohne Rückfrage posten." : ""}</p>`);
  }
  return seite("Gibt es nicht", "", 404);
}

// ---------- Zeitplan (Cron alle 10 Minuten) ----------
export async function igTakt(env, basis, taeglich) {
  const k = await konto(env); if (!k || !k.token) return;
  const jetzt = Date.now();
  // Schlüssel rechtzeitig verlängern
  if (k.ablauf && k.ablauf - jetzt < 10 * 86400000) {
    const t = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(k.token)}`).then(x => x.json()).catch(() => null);
    if (t && t.access_token) await env.DB.prepare("UPDATE ig_konto SET token = ?, ablauf = ? WHERE id = 1").bind(t.access_token, jetzt + (t.expires_in || 5184000) * 1000 - 5 * 86400000).run();
    else await tg(env, "⚠️ Instagram-Schlüssel läuft bald ab und ließ sich nicht verlängern – bitte neu verbinden (zu Sentinel: „Verbinde Instagram“).");
  }
  const tok = encodeURIComponent(k.token);
  // 1) fällige Beiträge (15 Min. vorher) als Container anlegen
  const faellig = (await env.DB.prepare("SELECT * FROM ig_posts WHERE status = 'geplant' AND zeit <= ? ORDER BY zeit LIMIT 3").bind(jetzt + 15 * 60000).all()).results || [];
  for (const x of faellig) {
    const v = `${basis}/ig/video/${x.id}?k=${await signatur(env, "igv:" + x.id)}`;
    const r = await fetch(`${GRAPH}/${k.ig_id}/media?access_token=${tok}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ media_type: "REELS", video_url: v, caption: x.caption, share_to_feed: true }) }).then(y => y.json()).catch(e => ({ error: { message: e.message } }));
    if (r && r.id) await env.DB.prepare("UPDATE ig_posts SET status = 'verarbeitung', container = ? WHERE id = ?").bind(r.id, x.id).run();
    else await igFehler(env, x, r && r.error && r.error.message);
  }
  // 2) fertige Container zur geplanten Zeit veröffentlichen
  const inArbeit = (await env.DB.prepare("SELECT * FROM ig_posts WHERE status = 'verarbeitung' LIMIT 5").all()).results || [];
  for (const x of inArbeit) {
    const s = await fetch(`${GRAPH}/${x.container}?fields=status_code&access_token=${tok}`).then(y => y.json()).catch(() => null);
    const code = s && s.status_code;
    if (code === "ERROR" || code === "EXPIRED") { await igFehler(env, x, "Instagram meldet " + code + " beim Verarbeiten des Videos"); continue; }
    if (code !== "FINISHED" || x.zeit > jetzt) continue;
    const r = await fetch(`${GRAPH}/${k.ig_id}/media_publish?access_token=${tok}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ creation_id: x.container }) }).then(y => y.json()).catch(e => ({ error: { message: e.message } }));
    if (!r || !r.id) { await igFehler(env, x, r && r.error && r.error.message); continue; }
    const m = await fetch(`${GRAPH}/${r.id}?fields=permalink&access_token=${tok}`).then(y => y.json()).catch(() => ({}));
    await env.DB.prepare("UPDATE ig_posts SET status = 'gepostet', media_id = ?, permalink = ? WHERE id = ?").bind(r.id, m.permalink || "", x.id).run();
    await env.DB.prepare("DELETE FROM ig_video WHERE post_id = ?").bind(x.id).run();
    await tg(env, `✅ Auf Instagram gepostet${m.permalink ? "\n" + m.permalink : ""}`);
  }
  // 3) einmal täglich: Zahlen der letzten 14 Tage holen und berichten
  if (taeglich) {
    const posts = (await env.DB.prepare("SELECT * FROM ig_posts WHERE status = 'gepostet' AND zeit > ? ORDER BY zeit DESC").bind(jetzt - 14 * 86400000).all()).results || [];
    const zeilen = [];
    for (const x of posts) {
      const r = await fetch(`${GRAPH}/${x.media_id}/insights?metric=views,reach,likes,comments,shares,saved&access_token=${tok}`).then(y => y.json()).catch(() => null);
      if (!r || !r.data) continue;
      const z = Object.fromEntries(r.data.map(d => [d.name, (d.values && d.values[0] && d.values[0].value) ?? d.total_value?.value ?? 0]));
      await env.DB.prepare("UPDATE ig_posts SET zahlen = ? WHERE id = ?").bind(JSON.stringify(z), x.id).run();
      zeilen.push(`• ${zeitText(x.zeit)}: 👁 ${z.views ?? "?"} · ❤️ ${z.likes ?? "?"} · 💬 ${z.comments ?? "?"} · 🔁 ${z.shares ?? "?"} · 🔖 ${z.saved ?? "?"}`);
    }
    if (zeilen.length) await tg(env, `📸 Instagram – Zahlen der letzten 14 Tage (@${k.username})\n` + zeilen.join("\n"));
  }
}
async function igFehler(env, x, msg) {
  await env.DB.prepare("UPDATE ig_posts SET status = 'fehler', fehler = ? WHERE id = ?").bind(String(msg || "unbekannt").slice(0, 300), x.id).run();
  await tg(env, `❌ Instagram-Beitrag (${zeitText(x.zeit)}) ging nicht: ${msg || "unbekannt"}`);
}
