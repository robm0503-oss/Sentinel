// Lokaler Test des Servers mit SQLite statt D1 und nachgebautem Anthropic/RevenueCat
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import assert from "node:assert";
import worker from "../src/index.js";

const sql = new DatabaseSync(":memory:");
sql.exec(fs.readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
const DB = { prepare: q => { const st = sql.prepare(q); let args = []; const o = { bind: (...a) => { args = a; return o; }, first: async () => st.get(...args) ?? null, run: async () => { const r = st.run(...args); return { meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; }, all: async () => ({ results: st.all(...args) }) }; return o; } };

let rc = {}; const gesendet = [], tgNachrichten = [];
globalThis.fetch = async (url, opt) => {
  if (String(url).includes("revenuecat")) return new Response(JSON.stringify({ subscriber: rc }), { status: 200 });
  if (String(url).includes("api.instagram.com/oauth/access_token")) return new Response(JSON.stringify({ access_token: "KURZ2", user_id: 1784 }));
  if (String(url).includes("ig_exchange_token")) return new Response(JSON.stringify({ access_token: "LANG2", expires_in: 5184000 }));
  if (String(url).includes("graph.instagram.com")) {
    const u = String(url);
    if (u.includes("/me?")) return new Response(JSON.stringify({ user_id: "1784", username: "sentinel.ki" }));
    if (u.includes("refresh_access_token")) return new Response(JSON.stringify({ access_token: "LANG", expires_in: 5184000 }));
    if (u.includes("/media_publish")) return new Response(JSON.stringify({ id: "M1" }));
    if (u.includes("/media?")) { globalThis.igContainer = JSON.parse(opt.body); return new Response(JSON.stringify({ id: "C1" })); }
    if (u.includes("fields=status_code")) return new Response(JSON.stringify({ status_code: "FINISHED" }));
    if (u.includes("fields=permalink")) return new Response(JSON.stringify({ permalink: "https://instagram.com/reel/x" }));
    if (u.includes("/insights")) return new Response(JSON.stringify({ data: [{ name: "views", values: [{ value: 123 }] }] }));
  }
  if (String(url).includes("api.telegram.org")) { tgNachrichten.push(JSON.parse(opt.body)); return new Response(JSON.stringify({ ok: true }), { status: 200 }); }
  const b = JSON.parse(opt.body);
  if (typeof b.system === "string" && b.system.includes("Lernkarten")) {
    const k = b.messages[0].content, persoenlich = /Lisa|Mama/.test(k);
    const antw = persoenlich ? { ok: false } : { ok: true, text: "Bei Govee heißt der Farbbefehl colorRgb.", schluessel: "govee-farbe-befehl", thema: "licht" };
    return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(antw) }], usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
  }
  gesendet.push(b);
  if (JSON.stringify(b.messages).includes("RUECKFALL-TEST") && b.model.endsWith("5-6")) return new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "This model requires 30-day data retention" } }), { status: 400 });
  if (JSON.stringify(b.messages).includes("EXTRA-TEST")) return new Response(JSON.stringify({ content: [{ type: "text", text: "[extra] Hello means Hallo." }], stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 10 } }), { status: 200 });
  if (JSON.stringify(b.messages).includes("NAME-TEST")) return new Response(JSON.stringify({ content: [{ type: "tool_use", id: "t2", name: "ich_kenne_dich", input: {} }], stop_reason: "tool_use", usage: { input_tokens: 100, output_tokens: 10 } }), { status: 200 });
  if (JSON.stringify(b.messages).includes("BILD-TEST")) return new Response(JSON.stringify({ content: [{ type: "tool_use", id: "t1", name: "bild_erstellen", input: {} }], stop_reason: "tool_use", usage: { input_tokens: 100, output_tokens: 10 } }), { status: 200 });
  return new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 200000, output_tokens: 20000 } }), { status: 200 });
};
const env = { DB, ANTHROPIC_KEY: "k", RC_SECRET: "rc", PROBE_DAY_CAP: "3000", TG_TOKEN: "t", TG_CHAT: "1", ADMIN_KEY: "geheim", SERVER_URL: "https://x" };
const uid = "11111111-2222-4333-8444-555555555555";
const call = (path, body) => worker.fetch(new Request("https://x" + path, { method: body ? "POST" : "GET", headers: { authorization: "Bearer " + uid }, body: body && JSON.stringify(body) }), env).then(async r => ({ status: r.status, j: await r.json() }));
const msg = { model: "claude-sonnet-5-5", max_tokens: 9000, messages: [{ role: "user", content: "hi" }], tools: [{ type: "web_search_20250305", name: "web_search" }, { name: "x", input_schema: {} }] };

// Gratis: Haiku, keine Websuche, 10 Anfragen pro Tag
let r = await call("/v1/messages", msg);
assert.equal(r.status, 200); assert.equal(gesendet.at(-1).model, "claude-haiku-5-5"); assert.equal(gesendet.at(-1).tools.length, 1); assert.equal(gesendet.at(-1).max_tokens, 2000);
console.log("Probe:", r.j.sentinel);

// Plus-Abo: Sonnet erlaubt, Bremse ab 80 %
rc = { entitlements: { plus: { expires_date: "2099-01-01T00:00:00Z" } } };
sql.exec("UPDATE users SET tier_checked = 0");
r = await call("/v1/messages", msg);
assert.equal(gesendet.at(-1).model, "claude-sonnet-5-6"); console.log("Plus:", r.j.sentinel);
r = await call("/v1/messages", { ...msg, messages: [{ role: "user", content: "RUECKFALL-TEST" }, { role: "assistant", content: [{ type: "thinking", thinking: "x", signature: "s" }, { type: "text", text: "a" }] }, { role: "user", content: "weiter" }] });
assert.equal(r.status, 200); assert.equal(gesendet.at(-1).model, "claude-sonnet-5-5"); assert.ok(!JSON.stringify(gesendet.at(-1).messages).includes("thinking")); assert.equal(r.j.sentinel.modell, "claude-sonnet-5-5");
console.log("Rückfall 5.6 → 5.5 ok");
for (let i = 0; i < 12 && r.status === 200; i++) r = await call("/v1/messages", msg);
console.log("Plus nach vielen Anfragen:", r.status, r.j.error?.type || r.j.sentinel, "letztes Modell:", gesendet.at(-1).model);

// Business, Budget leer -> Nachschub nötig; Nachschub gekauft -> weiter
rc = { entitlements: { business: { expires_date: null } } };
sql.exec("UPDATE users SET tier_checked = 0, used_usd = 30");
r = await call("/v1/messages", msg); console.log("Business leer:", r.status, r.j.error?.type);
rc = { entitlements: { business: { expires_date: null } }, non_subscriptions: { nachschub_10: [{ id: "tx1", purchase_date: new Date().toISOString() }] } };
sql.exec("UPDATE users SET tier_checked = 0");
r = await call("/v1/messages", { ...msg, model: "claude-opus-5-5" }); console.log("Business mit Nachschub:", r.status, r.j.sentinel, gesendet.at(-1).model);
sql.exec("UPDATE users SET tier_checked = 0");
r = await call("/v1/me"); console.log("Gleicher Nachschub nicht doppelt:", r.j.budget_eur);
r = await worker.fetch(new Request("https://x/v1/me", { headers: { authorization: "Bearer quatsch" } }), env); assert.equal(r.status, 401);
console.log("ALLE TESTS OK");

// Bilder: Workers AI nachgebaut, Tageslimit Probe = 3
{
  const runs = [];
  const env2 = { ...env, AI: { run: async (m, o) => { runs.push({ m, ct: o.multipart.contentType, len: (await new Response(o.multipart.body).arrayBuffer()).byteLength }); return { image: "QUJD" }; } } };
  const uid2 = "22222222-2222-4333-8444-555555555555";
  const bildCall = body => worker.fetch(new Request("https://x/v1/bild", { method: "POST", headers: { authorization: "Bearer " + uid2 }, body: JSON.stringify(body) }), env2).then(async r => ({ status: r.status, j: await r.json() }));
  rc = {};
  let r1 = await bildCall({ prompt: "ein Hund", format: "quer" });
  assert.equal(r1.status, 200); assert.equal(r1.j.data, "QUJD"); assert.ok(runs[0].ct.startsWith("multipart/form-data"));
  r1 = await bildCall({ prompt: "blauer Himmel", bild: "QUJD" }); assert.equal(r1.status, 200); assert.ok(runs[1].len > runs[0].len - 40);
  r1 = await bildCall({ prompt: "x" }); assert.equal(r1.status, 200); assert.equal(r1.j.rest, 0);
  r1 = await bildCall({ prompt: "x" }); assert.equal(r1.status, 429);
  console.log("Bilder ok:", runs.map(x => x.m));
}

// Seit 14.12.: alles zählt – auch die Einrichtung; bei 0 ist Schluss
{
  const uid3 = "33333333-2222-4333-8444-555555555555";
  const c3 = body => worker.fetch(new Request("https://x/v1/messages", { method: "POST", headers: { authorization: "Bearer " + uid3 }, body: JSON.stringify(body) }), env).then(async r => ({ status: r.status, j: await r.json() }));
  rc = {};
  let r3;
  const name = { ...msg, messages: [{ role: "user", content: "NAME-TEST" }], sentinel_einrichtung: true };
  r3 = await c3(name); assert.equal(r3.status, 200); assert.equal(r3.j.sentinel.probe_rest, 9); assert.equal(gesendet.at(-1).sentinel_einrichtung, undefined);
  // Werkzeug-Runde derselben Frage zählt nicht extra
  r3 = await c3({ ...msg, messages: [{ role: "user", content: "BILD-TEST" }, { role: "assistant", content: [{ type: "tool_use", id: "b1", name: "bild_erstellen", input: {} }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "b1", content: "ok" }] }], sentinel_folge: true }); assert.equal(r3.j.sentinel.probe_rest, 9);
  for (let i = 0; i < 9; i++) r3 = await c3(msg);
  assert.equal(r3.j.sentinel.probe_rest, 0);
  r3 = await c3(msg); assert.equal(r3.status, 429); assert.equal(r3.j.error.type, "tageslimit");
  r3 = await c3(name); assert.equal(r3.status, 429);
  console.log("ok alles zählt, Limit hält");
}

// Schwarmwissen
{
  const u = i => `${i}${i}${i}${i}${i}${i}${i}${i}-2222-4333-8444-555555555555`;
  const melde = (i, karten) => worker.fetch(new Request("https://x/v1/wissen", { method: "POST", headers: { authorization: "Bearer " + u(i) }, body: JSON.stringify({ karten }) }), env).then(r => r.json());
  const hole = () => worker.fetch(new Request("https://x/v1/wissen", { headers: { authorization: "Bearer " + u(1) } }), env).then(r => r.json());
  let r = await melde(4, [{ art: "korrektur", text: "Govee Farbe geht mit colorRgb, nicht color" }, { art: "tipp", text: "Lisa mag keine Pilze, das merke ich mir" }, { art: "tipp", text: "Ruf mich an unter 0170 1234567 bitte" }, { art: "fehler", thema: "licht", text: "Govee Fehler 429 zu viele Anfragen" }]);
  assert.deepEqual(r, { angenommen: 2, abgelehnt: 2 });
  assert.equal(tgNachrichten.length, 1); assert.ok(tgNachrichten[0].reply_markup.inline_keyboard[0][0].url.includes("/admin/wissen?id=1&a=frei&k="));
  assert.equal((await hole()).karten.length, 0);              // noch nicht frei
  await melde(5, [{ art: "korrektur", text: "colorRgb für Govee Farben" }]);
  await melde(5, [{ art: "korrektur", text: "colorRgb für Govee Farben nochmal" }]); // gleiches Gerät zählt nicht doppelt
  assert.equal((await hole()).karten.length, 0);
  await melde(6, [{ art: "korrektur", text: "Govee: colorRgb verwenden" }]);
  const h = await hole(); assert.equal(h.karten.length, 1); assert.equal(h.karten[0].text, "Bei Govee heißt der Farbbefehl colorRgb.");
  assert.ok(tgNachrichten.at(-1).text.includes("automatisch freigegeben"));
  // Admin: Link mit falscher Signatur, dann zurückziehen per Telegram-Link
  let a = await worker.fetch(new Request("https://x/admin/wissen?id=1&a=abgelehnt&k=falsch"), env); assert.equal(a.status, 403);
  const link = tgNachrichten[0].reply_markup.inline_keyboard[0][1].url.replace("https://x", "https://x");
  a = await worker.fetch(new Request(link), env); assert.equal(a.status, 200);
  assert.equal((await hole()).karten.length, 0);
  a = await worker.fetch(new Request("https://x/admin?k=geheim"), env); const seite = await a.text();
  assert.ok(seite.includes("Fehler-Hitliste") && seite.includes("licht"));
  assert.equal((await worker.fetch(new Request("https://x/admin?k=nein"), env)).status, 403);
  // Tagesbericht
  const vorher = tgNachrichten.length; await worker.scheduled({}, env, { waitUntil: p => p }); await new Promise(r => setTimeout(r, 10));
  assert.ok(tgNachrichten.slice(vorher).some(m => String(m.text).includes("Tagesbericht"))); // sonntags kommt zusätzlich das Finanz-Cockpit
  // Tageslimit 20
  const viele = Array.from({ length: 5 }, (_, i) => ({ art: "fehler", thema: "x", text: "Fehler Nummer " + i }));
  for (let i = 0; i < 4; i++) await melde(7, viele);
  r = await melde(7, viele); assert.equal(r.abgelehnt, 5);
  console.log("Schwarmwissen ok");
}

// VIP: eigenes Gerät über die Admin-Seite freischalten
{
  const uidV = "99999999-2222-4333-8444-555555555555";
  let a = await worker.fetch(new Request("https://x/admin/vip?k=geheim&uid=" + uidV), env); assert.equal(a.status, 200);
  const me = await worker.fetch(new Request("https://x/v1/me", { headers: { authorization: "Bearer " + uidV } }), env).then(r => r.json());
  assert.equal(me.stufe, "business"); assert.equal(me.vip, true);
  assert.ok((await (await worker.fetch(new Request("https://x/admin?k=geheim"), env)).text()).includes(uidV));
  a = await worker.fetch(new Request("https://x/admin/vip?k=geheim&weg=1&uid=" + uidV), env); assert.equal(a.status, 200);
  assert.equal((await worker.fetch(new Request("https://x/admin/vip?k=falsch&uid=" + uidV), env)).status, 403);
  console.log("VIP ok");
}

// Freischaltcode
{
  const uidC = "88888888-2222-4333-8444-555555555555";
  assert.equal((await worker.fetch(new Request("https://x/admin/code?k=geheim&code=kurz"), env)).status, 400);
  assert.equal((await worker.fetch(new Request("https://x/admin/code?k=geheim&code=pruefer-abc123&name=Google"), env)).status, 200);
  const post = code => worker.fetch(new Request("https://x/v1/code", { method: "POST", headers: { authorization: "Bearer " + uidC, "content-type": "application/json" }, body: JSON.stringify({ code }) }), env);
  assert.equal((await post("FALSCH-12345")).status, 400);
  const ok = await post(" Pruefer-ABC123 "); assert.equal(ok.status, 200);
  const me = await worker.fetch(new Request("https://x/v1/me", { headers: { authorization: "Bearer " + uidC } }), env).then(r => r.json());
  assert.equal(me.vip, true);
  assert.ok((await (await worker.fetch(new Request("https://x/admin?k=geheim"), env)).text()).includes("1× benutzt"));
  console.log("Freischaltcode ok");
}

// Folgeschritte zählen nicht als neue Frage
{
  const uidF = "77777777-2222-4333-8444-555555555555";
  const frage = folge => worker.fetch(new Request("https://x/v1/messages", { method: "POST", headers: { authorization: "Bearer " + uidF, "content-type": "application/json" }, body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 50, messages: folge === "falsch" ? [{ role: "user", content: "hi" }] : folge ? [{ role: "user", content: "hi" }, { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "wetter", input: {} }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "sonnig" }] }] : [{ role: "user", content: "hi" }], ...(folge ? { sentinel_folge: true } : {}) }) }), env);
  await frage(false); await frage(true); await frage(true);
  let me = await worker.fetch(new Request("https://x/v1/me", { headers: { authorization: "Bearer " + uidF } }), env).then(r => r.json());
  assert.equal(me.anfragen_heute, 1);
  // Gefälschter Folgeschritt (keine Werkzeug-Antwort) zählt trotzdem als Frage
  await frage("falsch");
  me = await worker.fetch(new Request("https://x/v1/me", { headers: { authorization: "Bearer " + uidF } }), env).then(r => r.json());
  assert.equal(me.anfragen_heute, 2);
  console.log("Folgeschritte ok");
}

// Absturzbericht -> Telegram
{
  const n0 = tgNachrichten.length;
  const r = await call("/v1/absturz", { version: "1.89", geraet: "Pixel 9", android: "16", trace: "java.lang.NullPointerException at x" });
  assert.equal(r.status, 200); assert.equal(tgNachrichten.length, n0 + 1); assert.match(tgNachrichten.at(-1).text, /NullPointerException/);
  console.log("Absturzbericht ok");
}

// Skill-Bibliothek: Gratis sieht alle Skills, aber keine Anweisungen
{
  const uidS = crypto.randomUUID();
  const r = await worker.fetch(new Request("https://x/v1/skills", { headers: { authorization: "Bearer " + uidS } }), env).then(r => r.json());
  assert.ok(r.skills.length >= 10);
  assert.ok(r.skills.every(s => s.immer || (!s.frei && !s.regeln)));
  console.log("ok skills");
}

// Ideen-Werkstatt: Gratis darf nicht
{
  const uidW = crypto.randomUUID();
  const r = await worker.fetch(new Request("https://x/v1/skill-idee", { method: "POST", headers: { authorization: "Bearer " + uidW, "content-type": "application/json" }, body: JSON.stringify({ idee: "Hilf mir beim Angeln mit Beißzeiten und Ködern" }) }), env);
  assert.equal(r.status, 403);
  const l = await worker.fetch(new Request("https://x/v1/skills", { headers: { authorization: "Bearer " + uidW } }), env).then(r => r.json());
  assert.equal(l.werkstatt, false);
  console.log("ok werkstatt");
}

// Finanz-Cockpit-Text lässt sich bauen
{
  const { cockpitText } = await import("../src/cockpit.js");
  const t = await cockpitText(env);
  assert.ok(t.includes("Finanz-Cockpit"));
  console.log("ok cockpit");
}

// Bot-Schutz: ab 26 neuen Geräten vom selben Anschluss keine Gratisfragen mehr
{
  let letzte;
  for (let i = 0; i < 27; i++) {
    letzte = crypto.randomUUID();
    await worker.fetch(new Request("https://x/v1/me", { headers: { authorization: "Bearer " + letzte, "cf-connecting-ip": "9.9.9.9" } }), env);
  }
  const r = await worker.fetch(new Request("https://x/v1/messages", { method: "POST", headers: { authorization: "Bearer " + letzte, "cf-connecting-ip": "9.9.9.9", "content-type": "application/json" }, body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 50, messages: [{ role: "user", content: "hi" }] }) }), env);
  assert.equal(r.status, 429);
  const fremd = crypto.randomUUID();
  const r2 = await worker.fetch(new Request("https://x/v1/me", { headers: { authorization: "Bearer " + fremd, "cf-connecting-ip": "8.8.4.4" } }), env);
  assert.equal(r2.status, 200);
  console.log("ok bot-schutz");
}

{ // Sentinel teilen
  const id = "a".repeat(64);
  let r = await call("/v1/teilen", { id, daten: "geheim" }); if (r.status !== 200) throw new Error("teilen ablegen " + r.status);
  r = await call("/v1/teilen?id=" + id); if (r.j.daten !== "geheim") throw new Error("teilen holen");
  r = await call("/v1/teilen?id=" + id); if (r.status !== 404) throw new Error("teilen zweimal");
  console.log("ok teilen");
}

{ // Familie
  const a = "aaaaaaaa-2222-4333-8444-555555555555", b = "bbbbbbbb-2222-4333-8444-555555555555";
  const f = (u, path, body) => worker.fetch(new Request("https://x/v1/familie" + path, { method: body ? "POST" : "GET", headers: { authorization: "Bearer " + u }, body: body && JSON.stringify(body) }), env).then(async r => ({ status: r.status, j: await r.json() }));
  let r = await f(a, "", null); assert.equal(r.j.familie, null);
  r = await f(a, "/gruenden", { name: "Zuhause", familienname: "Löper" }); assert.equal(r.status, 200);
  r = await f(a, "/code", {}); assert.match(r.j.code, /^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
  r = await f(b, "/beitreten", { code: r.j.code, name: "Debby" }); assert.equal(r.status, 200, JSON.stringify(r.j));
  r = await f(b, "/code", {}); assert.equal(r.status, 403);
  r = await f(a, "", null); assert.equal(r.j.mitglieder[0].name, "Debby"); assert.ok(!JSON.stringify(r.j).includes(b));
  r = await f(a, "/neu", null); assert.match(r.j.nachrichten[0].text, /Debby ist jetzt/);
  r = await f(b, "/neu", null); // Debby ist jetzt online
  r = await f(a, "/nachricht", { an: "debby", text: "Bitte Milch mitbringen" }); assert.equal(r.j.zugestellt[0].weg, "app");
  r = await f(b, "/neu", null); assert.equal(r.j.nachrichten[0].text, "Bitte Milch mitbringen"); assert.equal(r.j.nachrichten[0].von, "Zuhause");
  r = await f(b, "/neu", null); assert.equal(r.j.nachrichten.length, 0);
  r = await f(a, "/standort?wer=Debby", null); assert.equal(r.j.teilt, false);
  r = await f(b, "/standort", { lat: 52.99, lon: 11.75 }); assert.equal(r.status, 403);
  await f(b, "/einstellungen", { standort_teilen: true });
  await f(b, "/standort", { lat: 52.99, lon: 11.75, genau: 20 });
  r = await f(a, "/standort?wer=deb", null); assert.equal(r.j.bekannt, true); assert.equal(r.j.lat, 52.99);
  r = await f(a, "/liste", { aktion: "hinzu", item: "Milch" }); r = await f(b, "/liste", null); assert.equal(r.j.liste[0].item, "Milch");
  r = await f(b, "/verlassen", {}); r = await f(a, "", null); assert.equal(r.j.mitglieder.length, 0);
  console.log("ok familie");
}

{ // Instagram: verbinden, Video hochladen, freigeben, posten
  const sig = async t => { const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.ADMIN_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(t)))].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join(""); };
  const fd = new FormData(); fd.append("token", "KURZ");
  let a = await worker.fetch(new Request(`https://x/admin/instagram?k=${await sig("ig-setup")}`, { method: "POST", body: fd }), env); assert.equal(a.status, 200);
  const vid = new Uint8Array(2_000_000).fill(7);
  let r = await worker.fetch(new Request("https://x/v1/instagram/video", { method: "POST", headers: { authorization: "Bearer " + uid, "x-caption": encodeURIComponent("Hallo #Sentinel"), "x-zeit": String(Date.now() + 5 * 60000) }, body: vid }), env).then(x => x.json());
  if (r.status !== "freigabe") console.log("IG", JSON.stringify(r)); assert.equal(r.status, "freigabe");
  a = await worker.fetch(new Request(`https://x/admin/instagram-post?id=${r.id}&a=ok&k=${await sig("igp:" + r.id + ":ok")}`), env); assert.equal(a.status, 200);
  const v = await worker.fetch(new Request(`https://x/ig/video/${r.id}?k=${await sig("igv:" + r.id)}`), env); assert.equal((await v.arrayBuffer()).byteLength, 2_000_000);
  await worker.scheduled({ cron: "*/10 * * * *" }, env, { waitUntil: p => p });
  await new Promise(z => setTimeout(z, 50));
  assert.equal(globalThis.igContainer.media_type, "REELS");
  let st = await call("/v1/instagram/status"); assert.equal(st.j.posts[0].status, "verarbeitung");
  await sql.exec(`UPDATE ig_posts SET zeit = ${Date.now() - 1000}`);
  await worker.scheduled({ cron: "*/10 * * * *" }, env, { waitUntil: p => p });
  await new Promise(z => setTimeout(z, 50));
  st = await call("/v1/instagram/status"); assert.equal(st.j.posts[0].status, "gepostet"); assert.equal(st.j.posts[0].permalink, "https://instagram.com/reel/x");
  console.log("ok instagram");
}

{ // Webseiten veröffentlichen
  const neu = crypto.randomUUID();
  const S = (b, h = {}) => worker.fetch(new Request("https://x/v1/seite", { method: "POST", headers: { authorization: "Bearer " + neu, ...h }, body: JSON.stringify(b) }), env).then(async r => ({ status: r.status, j: await r.json() }));
  let r = await S({ titel: "SUP Verleih", html: "<!doctype html><html><body><h1>Hallo</h1></body></html>" }); assert.equal(r.status, 403);
  r = await S({ titel: "SUP Verleih", html: "<html></html>" }, { "x-eigener-key": "1" }); assert.equal(r.status, 403); // Header allein reicht nicht mehr
  await DB.prepare("INSERT OR IGNORE INTO vip (uid, seit) VALUES (?, ?)").bind(neu, "2026-12-20").run();
  r = await S({ titel: "SUP Verleih Wittenberge", html: "<!doctype html><html><body><h1>Hallo</h1></body></html>" }); assert.equal(r.status, 200); assert.match(r.j.slug, /^sup-verleih-wittenberge-/);
  const seite = await worker.fetch(new Request("https://x/s/" + r.j.slug), env); const t = await seite.text();
  assert.ok(t.includes("<h1>Hallo</h1>") && t.includes("Erstellt mit Sentinel")); assert.match(seite.headers.get("content-security-policy"), /form-action 'none'/);
  const r2 = await S({ titel: "SUP", slug: r.j.slug, html: "<html><body>Neu</body></html>" }, { "x-eigener-key": "1" }); assert.equal(r2.j.neu, false);
  console.log("ok seiten");
}

{ // CORS: eigene Kopfzeilen müssen erlaubt sein, sonst blockt der Browser (Failed to fetch)
  const r = await worker.fetch(new Request("https://x/v1/seite", { method: "OPTIONS" }), env);
  const h = r.headers.get("access-control-allow-headers");
  for (const k of ["x-eigener-key", "x-caption", "x-zeit", "authorization", "content-type"]) assert.ok(h.includes(k), k);
  console.log("ok cors");
}

{ // Instagram verbinden per Ein-Tipp-Login (OAuth)
  const sig = async t => { const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.ADMIN_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(t)))].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join(""); };
  const fd = new FormData(); fd.append("app_id", "123456789"); fd.append("app_secret", "abcdefabcdefabcdefabcdefabcdef12");
  let a = await worker.fetch(new Request(`https://x/admin/instagram?k=${await sig("ig-setup")}`, { method: "POST", body: fd }), env); assert.equal(a.status, 303);
  a = await worker.fetch(new Request(`https://x/admin/instagram?k=${await sig("ig-setup")}`), env); const t = await a.text(); assert.ok(t.includes("instagram.com/oauth/authorize") && t.includes("x%2Fig%2Fcallback"));
  a = await worker.fetch(new Request(`https://x/ig/callback?code=abc#_&state=falsch`), env); assert.equal(a.status, 403);
  a = await worker.fetch(new Request(`https://x/ig/callback?code=abc&state=${await sig("ig-state")}`), env); assert.equal(a.status, 200, await a.clone().text());
  console.log("ok instagram-login");
}

{ // Untertitel-Transkript
  const env3 = { ...env, AI: { run: async (m, o) => { if (m.includes("turbo")) return { text: "Hallo Welt", segments: [{ words: [{ word: " Hallo", start: 0.1, end: 0.5 }, { word: " Welt", start: 0.6, end: 1.0 }] }] }; throw new Error("x"); } } };
  const u3 = uid;
  const tk = (h) => worker.fetch(new Request("https://x/v1/transkript", { method: "POST", headers: Object.assign({ authorization: "Bearer " + u3 }, h || {}), body: new Uint8Array(5000) }), env3);
  let r;
  r = await tk(); assert.equal(r.status, 200, await r.clone().text());
  const j = await r.json(); assert.equal(j.woerter.length, 2); assert.equal(j.woerter[1].w, "Welt");
  console.log("ok transkript");
}

{ // Eigener Key per Fingerabdruck
  const env4 = { ...env, ANTHROPIC_KEY: "sk-ant-test-123", AI: { run: async () => ({ text: "Hi", segments: [{ words: [{ word: "Hi", start: 0, end: 0.3 }] }] }) } };
  const neu = crypto.randomUUID();
  const fp = async k => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(k)))].map(b => b.toString(16).padStart(2, "0")).join("");
  const tk = h => worker.fetch(new Request("https://x/v1/transkript", { method: "POST", headers: { authorization: "Bearer " + neu, ...h }, body: new Uint8Array(5000) }), env4);
  assert.equal((await tk({ "x-eigener-key": "1" })).status, 403);
  assert.equal((await tk({ "x-key-hash": await fp("falsch") })).status, 403);
  assert.equal((await tk({ "x-key-hash": await fp("sk-ant-test-123") })).status, 200);
  console.log("ok eigener-key");
}

// Gemeinsames Gehirn: Gedächtnis, Projekte, Chats zwischen Geräten
{
  let g = await call("/v1/gehirn");
  assert.equal(g.status, 200); assert.equal(g.j.gedaechtnis, null);
  await call("/v1/gehirn/gedaechtnis", { daten: { name: "Robsen", fakten: ["SUP an der Elbe"] }, stand: 1000 });
  let alt = await call("/v1/gehirn/gedaechtnis", { daten: { name: "Alt" }, stand: 500 });
  assert.equal(alt.j.aelter, true);
  await call("/v1/gehirn/projekt", { id: "merch", name: "Merch", notizen: "Fourthwall-Shop", stand: 1100 });
  await call("/v1/gehirn/chat", { id: "pc-1", titel: "Hoodies anlegen", projekt: "merch", geraet: "pc", zuletzt: "Robsen: leg die Hoodies an", verlauf: [{ role: "user", content: "leg die Hoodies an" }], stand: 1200 });
  await call("/v1/gehirn/chat", { id: "pc-1", titel: "ALT", verlauf: [], stand: 1150 });
  g = await call("/v1/gehirn");
  assert.equal(g.j.gedaechtnis.daten.name, "Robsen"); assert.equal(g.j.projekte[0].name, "Merch"); assert.equal(g.j.chats[0].titel, "Hoodies anlegen"); assert.ok(!("verlauf" in g.j.chats[0]));
  const c = await call("/v1/gehirn/chat?id=pc-1");
  assert.equal(c.j.verlauf[0].content, "leg die Hoodies an");
  g = await call("/v1/gehirn?seit=1150");
  assert.equal(g.j.chats.length, 1); assert.equal(g.j.projekte.length, 0);
  let a = await call("/v1/gehirn/auftrag", { text: "Leg am PC die Hoodies an", projekt: "merch", von: "handy" });
  assert.ok(a.j.id);
  let l = await call("/v1/gehirn/auftraege?offen=1&geraet=pc");
  assert.equal(l.j.auftraege.length, 1); assert.ok(l.j.pc > 0);
  let u1 = await call("/v1/gehirn/auftrag/status", { id: a.j.id, status: "laeuft", uebernehmen: true });
  let u2 = await call("/v1/gehirn/auftrag/status", { id: a.j.id, status: "laeuft", uebernehmen: true });
  assert.equal(u1.j.ok, true); assert.equal(u2.j.ok, false);
  await call("/v1/gehirn/auftrag/status", { id: a.j.id, status: "fertig", ergebnis: "3 Hoodies angelegt" });
  l = await call("/v1/gehirn/auftraege");
  assert.equal(l.j.auftraege[0].status, "fertig"); assert.equal(l.j.auftraege[0].ergebnis, "3 Hoodies angelegt");
  console.log("Gehirn ok");
}
