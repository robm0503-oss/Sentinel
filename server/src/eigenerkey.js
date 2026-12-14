// Eigener API-Key nur für Freigegebene: Jeder neue Key (nur sein SHA-256-Fingerabdruck, nie der Key selbst)
// muss von Robsen per Telegram-Knopf freigegeben werden. Alle anderen nutzen Sentinel über Abo.
async function signatur(env, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.ADMIN_KEY || ""), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
}
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });

export async function keyFrei(env, hash) {
  if (!/^[0-9a-f]{64}$/.test(hash || "")) return false;
  const r = await env.DB.prepare("SELECT status FROM eigene_keys WHERE hash = ?").bind(hash).first();
  return !!(r && r.status === "frei");
}

export async function keyPruefen(req, env, uid, basis) {
  const b = await req.json().catch(() => ({}));
  const hash = String(b.hash || "");
  if (!/^[0-9a-f]{64}$/.test(hash)) return json({ error: { message: "Ungültig" } }, 400);
  const r = await env.DB.prepare("SELECT status FROM eigene_keys WHERE hash = ?").bind(hash).first();
  if (r) return json({ frei: r.status === "frei", status: r.status });
  await env.DB.prepare("INSERT INTO eigene_keys (hash, status, uid, am) VALUES (?, 'wartet', ?, ?)").bind(hash, uid, Date.now()).run();
  if (env.TG_TOKEN && env.TG_CHAT) {
    const link = async a => `${basis}/admin/eigenerkey?h=${hash}&a=${a}&k=${await signatur(env, hash + ":" + a)}`;
    await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
      chat_id: env.TG_CHAT, disable_web_page_preview: true,
      text: `🔑 Auf einem Gerät wurde ein eigener API-Key eingetragen (Fingerabdruck ${hash.slice(0, 8)}…).\nNur freigeben, wenn das DEIN Key bzw. dein Gerät ist – dann ist dort alles frei. Sonst ablehnen: das Gerät läuft dann normal über Gratis/Abo.`,
      reply_markup: { inline_keyboard: [[{ text: "✅ Mein Key – freigeben", url: await link("frei") }, { text: "❌ Ablehnen", url: await link("nein") }]] },
    }) }).catch(() => {});
  }
  return json({ frei: false, status: "wartet" });
}

export async function keyAdmin(env, url) {
  const h = url.searchParams.get("h") || "", a = url.searchParams.get("a");
  const html = (t, s = 200) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;background:#0b0d10;color:#eee;padding:24px"><h2>${t}</h2>`, { status: s, headers: { "content-type": "text/html; charset=utf-8" } });
  if (!/^[0-9a-f]{64}$/.test(h) || !["frei", "nein"].includes(a) || url.searchParams.get("k") !== await signatur(env, h + ":" + a)) return html("Ungültiger Link", 403);
  await env.DB.prepare("UPDATE eigene_keys SET status = ? WHERE hash = ?").bind(a, h).run();
  return html(a === "frei" ? "✅ Freigegeben – auf dem Gerät ist jetzt alles frei (App einmal neu öffnen)." : "❌ Abgelehnt – das Gerät läuft über Gratis/Abo.");
}
