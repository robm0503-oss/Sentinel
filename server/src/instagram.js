// Sentinels eigener Instagram-Account (Instagram API mit Instagram Login).
// Ablauf: App lädt ein Video hoch → Server speichert es kurz (in Stücken in D1) → Robsen gibt per Telegram frei
// (oder das Gerät ist als vertrauenswürdig markiert) → zur geplanten Zeit: Container mit öffentlicher Video-Adresse
// anlegen, warten bis FINISHED, veröffentlichen, Video löschen, Bescheid geben. Täglich: Zahlen holen.
const GRAPH = "https://graph.instagram.com/v25.0";
const FBGRAPH = "https://graph.facebook.com/v25.0"; // Systemnutzer-Schlüssel (EAA…) aus der Unified-Login-Einrichtung
const graphFuer = t => String(t || "").startsWith("EAA") ? FBGRAPH : GRAPH;
const STUECK = 900 * 1024;           // D1-Zeilen bleiben unter 1 MB
const MAX_BYTES = 60 * 1024 * 1024;  // 60 MB reichen für Reels bis ~1 Minute

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
const fehler = (s, m) => json({ error: { type: "instagram", message: m } }, s);
async function signatur(env, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.ADMIN_KEY || ""), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
}
const esc = t => String(t || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const BTN = "background:#ffb040;color:#111;border:0;border-radius:10px;padding:12px 16px;font-weight:700;font-size:15px";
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
    await tg(env, "📸 Instagram mit Sentinel verbinden – die Seite führt dich in 3 Schritten durch: 1) Meta-App anlegen (Links und Text zum Kopieren sind dabei), 2) App-ID + Geheimcode eintragen, 3) „Mit Instagram verbinden“ tippen und zulassen.", [[{ text: "🔗 Instagram verbinden", url: `${url.origin}/admin/instagram?k=${sig}` }]]);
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
    const sig = url.searchParams.get("k");
    if (sig !== await signatur(env, "ig-setup")) return seite("Ungültiger Link", "", 403);
    const app = await env.DB.prepare("SELECT * FROM ig_app WHERE id = 1").first();
    const cb = `${url.origin}/ig/callback`;
    if (req.method === "POST") {
      const f = await req.formData();
      if (f.get("app_id")) { // Schritt 2: App-Daten speichern
        const id = String(f.get("app_id")).trim(), geheim = String(f.get("app_secret") || "").trim();
        if (!/^\d{6,}$/.test(id) || geheim.length < 16) return seite("❌ Bitte prüfen", `<p>Die Instagram-App-ID besteht nur aus Ziffern, der App-Geheimcode ist lang (32 Zeichen).</p><p><a style="color:#ffb040" href="">Zurück</a></p>`, 400);
        await env.DB.prepare("INSERT INTO ig_app (id, app_id, app_secret) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET app_id = excluded.app_id, app_secret = excluded.app_secret").bind(id, geheim).run();
        return Response.redirect(url.toString(), 303);
      }
      const token = String(f.get("token") || "").trim(); // Notweg: Token direkt
      if (token.startsWith("EAA")) { // Systemnutzer-Schlüssel (läuft nie ab)
        let igid = String(f.get("ig_id") || "").trim();
        if (!igid) {
          const a = await fetch(`${FBGRAPH}/me/accounts?fields=instagram_business_account&access_token=${encodeURIComponent(token)}`).then(x => x.json()).catch(() => null);
          const t = a && (a.data || []).find(x => x.instagram_business_account);
          igid = t ? t.instagram_business_account.id : "";
        }
        const me = igid ? await fetch(`${FBGRAPH}/${igid}?fields=id,username&access_token=${encodeURIComponent(token)}`).then(x => x.json()).catch(() => null) : null;
        if (!me || !me.id) return seite("❌ Schlüssel passt nicht", `<p>${esc(me && me.error && me.error.message || "Instagram-Konto-ID nicht gefunden – bitte die Konto-ID mit eintragen.")}</p><p><a style="color:#ffb040" href="">Nochmal</a></p>`, 400);
        await env.DB.prepare("INSERT INTO ig_konto (id, token, ig_id, username, ablauf) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET token = excluded.token, ig_id = excluded.ig_id, username = excluded.username, ablauf = excluded.ablauf").bind(token, String(me.id), me.username || "", Date.now() + 3650 * 86400000).run();
        await tg(env, `✅ Instagram verbunden: @${me.username}. Sentinel kann jetzt posten.`);
        return seite("✅ Verbunden", `<p>Sentinel postet jetzt für <b>@${esc(me.username)}</b>.</p>`);
      }
      const r = await fetch(`${GRAPH}/me?fields=user_id,username&access_token=${encodeURIComponent(token)}`).then(x => x.json()).catch(() => null);
      if (!r || !r.user_id) return seite("❌ Schlüssel passt nicht", `<p>${esc(r && r.error && r.error.message || "Keine Antwort von Instagram.")}</p><p><a style="color:#ffb040" href="">Nochmal</a></p>`, 400);
      await kontoSpeichern(env, token, r);
      return seite("✅ Verbunden", `<p>Sentinel postet jetzt für <b>@${esc(r.username)}</b>.</p>`);
    }
    const k = await konto(env);
    const kopier = t => `<div style="display:flex;gap:6px;margin:6px 0"><input readonly value="${esc(t)}" style="flex:1;background:#111;color:#eee;border:1px solid #333;border-radius:8px;padding:10px;font-size:14px"><button onclick="navigator.clipboard.writeText('${esc(t)}');this.textContent='✓ kopiert'" style="${BTN}">Kopieren</button></div>`;
    const stil = "background:#15181d;border:1px solid #2a2f37;border-radius:14px;padding:14px;margin:14px 0";
    const auth = app ? `https://www.instagram.com/oauth/authorize?enable_fb_login=0&force_authentication=1&client_id=${app.app_id}&redirect_uri=${encodeURIComponent(cb)}&response_type=code&scope=instagram_business_basic,instagram_business_content_publish,instagram_business_manage_insights&state=${await signatur(env, "ig-state")}` : "";
    return seite("📸 Instagram mit Sentinel verbinden", `
${k ? `<p style="${stil}">✅ Zurzeit verbunden: <b>@${esc(k.username)}</b> – du kannst unten neu verbinden.</p>` : ""}
<div style="${stil}"><b>1. Meta-App anlegen</b> (einmalig, ca. 5 Min.)
<ol style="line-height:1.6;padding-left:20px">
<li><b>Zuerst Handynummer bestätigen</b> (sonst kommt bei Meta keine SMS): Facebook-App → Menü → ⚙️ Einstellungen → Kontenübersicht → Persönliche Angaben → Kontaktinformationen → „Neue Kontaktinformation hinzufügen“ → Nummer mit +49 ohne erste Null → Code eingeben.</li>
<li>Instagram-Konto auf <b>Creator</b> stellen: Instagram → Einstellungen → Kontotyp und Tools → Zu professionellem Konto wechseln → Creator.</li>
<li><a style="color:#ffb040" href="https://developers.facebook.com/apps/creation/" target="_blank">Hier tippen: App erstellen</a> → Name „Sentinel“ → Anwendungsfall <b>„Nachrichten und Inhalte auf Instagram verwalten“</b> → Weiter bis „App erstellen“.</li>
<li>Links <b>„Instagram“ → „API-Einrichtung mit Instagram-Login“</b> öffnen.</li>
<li>Bei <b>„Business-Login einrichten“</b> als Weiterleitungs-URL das hier einfügen und speichern:${kopier(cb)}</li>
<li>Dein Sentinel-Instagram-Konto unter <b>„App-Rollen → Rollen → Instagram-Tester hinzufügen“</b> eintragen und in der Instagram-App unter Einstellungen → Apps und Websites → Tester-Einladungen annehmen.</li>
</ol></div>
<div style="${stil}"><b>2. App-Daten eintragen</b> – stehen auf derselben Seite unter „Instagram-App-ID“ und „Instagram-App-Geheimcode“ (auf „Anzeigen“ tippen):
<form method="post"><input name="app_id" inputmode="numeric" placeholder="Instagram-App-ID" value="${esc(app ? app.app_id : "")}" style="width:100%;margin:6px 0;background:#111;color:#eee;border:1px solid #333;border-radius:8px;padding:10px">
<input name="app_secret" type="password" placeholder="Instagram-App-Geheimcode" style="width:100%;margin:6px 0;background:#111;color:#eee;border:1px solid #333;border-radius:8px;padding:10px">
<button style="${BTN}">Speichern</button></form>${app ? "<p>✅ Gespeichert.</p>" : ""}</div>
<div style="${stil};${app ? "" : "opacity:.4"}"><b>3. Verbinden</b> – ein Tipp, bei Instagram anmelden, „Zulassen“:
<p>${app ? `<a href="${auth}" style="${BTN};display:inline-block;text-decoration:none">📸 Mit Instagram verbinden</a>` : "(erst Schritt 2)"}</p></div>
<details style="${stil}" open><summary>Schlüssel direkt einfügen (Meta-App-Dashboard → „Token generieren“)</summary><form method="post"><textarea name="token" rows="4" style="width:100%;background:#111;color:#eee;border:1px solid #333;border-radius:8px;padding:8px" placeholder="EAA… oder IGAA…"></textarea><input name="ig_id" inputmode="numeric" placeholder="Instagram-Konto-ID (nur falls verlangt)" style="width:100%;margin:6px 0;background:#111;color:#eee;border:1px solid #333;border-radius:8px;padding:10px"><button style="${BTN}">Verbinden</button></form></details>`);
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
  if (!String(k.token).startsWith("EAA") && k.ablauf && k.ablauf - jetzt < 10 * 86400000) {
    const t = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(k.token)}`).then(x => x.json()).catch(() => null);
    if (t && t.access_token) await env.DB.prepare("UPDATE ig_konto SET token = ?, ablauf = ? WHERE id = 1").bind(t.access_token, jetzt + (t.expires_in || 5184000) * 1000 - 5 * 86400000).run();
    else await tg(env, "⚠️ Instagram-Schlüssel läuft bald ab und ließ sich nicht verlängern – bitte neu verbinden (zu Sentinel: „Verbinde Instagram“).");
  }
  const tok = encodeURIComponent(k.token), G = graphFuer(k.token);
  // 1) fällige Beiträge (15 Min. vorher) als Container anlegen
  const faellig = (await env.DB.prepare("SELECT * FROM ig_posts WHERE status = 'geplant' AND zeit <= ? ORDER BY zeit LIMIT 3").bind(jetzt + 15 * 60000).all()).results || [];
  for (const x of faellig) {
    const v = `${basis}/ig/video/${x.id}?k=${await signatur(env, "igv:" + x.id)}`;
    const r = await fetch(`${G}/${k.ig_id}/media?access_token=${tok}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ media_type: "REELS", video_url: v, caption: x.caption, share_to_feed: true }) }).then(y => y.json()).catch(e => ({ error: { message: e.message } }));
    if (r && r.id) await env.DB.prepare("UPDATE ig_posts SET status = 'verarbeitung', container = ? WHERE id = ?").bind(r.id, x.id).run();
    else await igFehler(env, x, r && r.error && r.error.message);
  }
  // 2) fertige Container zur geplanten Zeit veröffentlichen
  const inArbeit = (await env.DB.prepare("SELECT * FROM ig_posts WHERE status = 'verarbeitung' LIMIT 5").all()).results || [];
  for (const x of inArbeit) {
    const s = await fetch(`${G}/${x.container}?fields=status_code&access_token=${tok}`).then(y => y.json()).catch(() => null);
    const code = s && s.status_code;
    if (code === "ERROR" || code === "EXPIRED") { await igFehler(env, x, "Instagram meldet " + code + " beim Verarbeiten des Videos"); continue; }
    if (code !== "FINISHED" || x.zeit > jetzt) continue;
    const r = await fetch(`${G}/${k.ig_id}/media_publish?access_token=${tok}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ creation_id: x.container }) }).then(y => y.json()).catch(e => ({ error: { message: e.message } }));
    if (!r || !r.id) { await igFehler(env, x, r && r.error && r.error.message); continue; }
    const m = await fetch(`${G}/${r.id}?fields=permalink&access_token=${tok}`).then(y => y.json()).catch(() => ({}));
    await env.DB.prepare("UPDATE ig_posts SET status = 'gepostet', media_id = ?, permalink = ? WHERE id = ?").bind(r.id, m.permalink || "", x.id).run();
    await env.DB.prepare("DELETE FROM ig_video WHERE post_id = ?").bind(x.id).run();
    await tg(env, `✅ Auf Instagram gepostet${m.permalink ? "\n" + m.permalink : ""}`);
  }
  // 3) einmal täglich: Zahlen der letzten 14 Tage holen und berichten
  if (taeglich) {
    const posts = (await env.DB.prepare("SELECT * FROM ig_posts WHERE status = 'gepostet' AND zeit > ? ORDER BY zeit DESC").bind(jetzt - 14 * 86400000).all()).results || [];
    const zeilen = [];
    for (const x of posts) {
      const r = await fetch(`${G}/${x.media_id}/insights?metric=views,reach,likes,comments,shares,saved&access_token=${tok}`).then(y => y.json()).catch(() => null);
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

async function kontoSpeichern(env, token, me) {
  let lang = token, ablauf = Date.now() + 55 * 86400000;
  const t = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`).then(x => x.json()).catch(() => null);
  if (t && t.access_token) { lang = t.access_token; ablauf = Date.now() + (t.expires_in || 5184000) * 1000 - 5 * 86400000; }
  await env.DB.prepare("INSERT INTO ig_konto (id, token, ig_id, username, ablauf) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET token = excluded.token, ig_id = excluded.ig_id, username = excluded.username, ablauf = excluded.ablauf").bind(lang, String(me.user_id), me.username || "", ablauf).run();
}

// ---------- Rückkehr von Instagram nach „Zulassen“ (OAuth) ----------
export async function igCallback(env, url) {
  if (url.searchParams.get("state") !== await signatur(env, "ig-state")) return seite("Ungültiger Link", "", 403);
  if (url.searchParams.get("error")) return seite("❌ Abgebrochen", `<p>${esc(url.searchParams.get("error_description") || "Instagram hat die Verbindung nicht erlaubt.")}</p>`, 400);
  const app = await env.DB.prepare("SELECT * FROM ig_app WHERE id = 1").first();
  if (!app) return seite("❌ App-Daten fehlen", "", 400);
  const form = new URLSearchParams({ client_id: app.app_id, client_secret: app.app_secret, grant_type: "authorization_code", redirect_uri: `${url.origin}/ig/callback`, code: String(url.searchParams.get("code") || "").replace(/#_$/, "") });
  const kurz = await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", body: form }).then(x => x.json()).catch(e => ({ error_message: e.message }));
  const k = kurz && (kurz.access_token ? kurz : kurz.data && kurz.data[0]);
  if (!k || !k.access_token) return seite("❌ Verbinden ging nicht", `<p>${esc((kurz && (kurz.error_message || kurz.error && kurz.error.message)) || "unbekannt")}</p><p>Meist: Weiterleitungs-URL nicht gespeichert oder Konto nicht als Tester bestätigt.</p>`, 400);
  const lang = await fetch(`https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(app.app_secret)}&access_token=${encodeURIComponent(k.access_token)}`).then(x => x.json()).catch(() => null);
  const token = lang && lang.access_token ? lang.access_token : k.access_token;
  const me = await fetch(`${GRAPH}/me?fields=user_id,username&access_token=${encodeURIComponent(token)}`).then(x => x.json()).catch(() => null);
  if (!me || !me.user_id) return seite("❌ Konto nicht lesbar", "", 400);
  await env.DB.prepare("INSERT INTO ig_konto (id, token, ig_id, username, ablauf) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET token = excluded.token, ig_id = excluded.ig_id, username = excluded.username, ablauf = excluded.ablauf").bind(token, String(me.user_id), me.username || "", Date.now() + ((lang && lang.expires_in) || 5184000) * 1000 - 5 * 86400000).run();
  await tg(env, `✅ Instagram verbunden: @${me.username}. Sentinel kann jetzt posten.`);
  return seite("✅ Verbunden!", `<p>Sentinel postet jetzt für <b>@${esc(me.username)}</b>. Du kannst dieses Fenster schließen.</p>`);
}
